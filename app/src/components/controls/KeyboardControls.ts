import type { Controls } from './types';
import type { GameState, KartHandling } from '~/protocol';

// What the stability aid reads from the kart's own state (evt:player/state).
export type KartState = Pick<GameState['car'], 'speed' | 'lateralG' | 'slipAngle'>;

// Seconds from 0 to fully pressed while a key is held, and back to 0 after
// it's let go: a tap is a light press, holding it presses all the way.
const GAS_SECONDS = 0.3;
const BRAKE_SECONDS = 0.6;
const RELEASE_SECONDS = 0.1;
// Brake aid: held Space stops at the best brake for the speed and steering
// (handling.braking, the server's table: the hardest deceleration without
// the rear locking or sliding round; Robin 2026-12-08 "my spacebar should
// always brake max what it can"). No table (an older server) → BRAKE_AID ×
// brakeLock. Shift + Space skips the aid: the full pedal, the rear can lock
// (Robin 2026-11-13).
const BRAKE_AID = 0.8;
// Stability aid (a driver's hands; .claude/tasks/lift-off.md): past
// SLIP_DEADBAND_DEG of slip the wheels steer along the slide, COUNTERSTEER ×
// the slip beyond it. (The trim below 0.85 × gripG is gone, 2026-12-08: the
// steering table already gives the best steering, and it held the 270cc
// under the ~1.12 g Torslanda T1 needs; plan keyboard-aid-best.md.)
const COUNTERSTEER = 1.5;
const SLIP_DEADBAND_DEG = 3;
const G = 9.81;

// Linear between the table's points, held outside them.
function interpolate(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}

// Moves a pedal towards held (full) or let go (0) by this frame's share.
function ramp(value: number, held: boolean, seconds: number, dt: number, full = 1): number {
  return held ? Math.min(full, value + full * dt / seconds) : Math.max(0, value - dt / RELEASE_SECONDS);
}

// Keyboard → controls. W / S / Space ramp the gas / reverse / brake (Space
// up to the best brake for the speed and steering, with Shift the full pedal); A / D steer as far as is useful at the
// speed (steeringLimit, the server's table) and countersteer a slide
// (stability aid); the server turns the wheel at its own rate.
// update() once per frame.
export class KeyboardControls {
  private held = { forward: false, backward: false, brake: false, fullBrake: false, left: false, right: false };
  private controls: Controls = { forward: 0, backward: 0, steering: 0, brake: 0, restart: false };
  // The joined kart's handling (res:player/join); not set → full lock.
  private handling: KartHandling | null = null;

  constructor() {
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
  }

  public start() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  public stop() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
  }

  public setHandling(handling: KartHandling) {
    this.handling = handling;
  }

  private handleKeyDown(e: KeyboardEvent) {
    this.setKey(e.key.toLowerCase(), true);
  }

  private handleKeyUp(e: KeyboardEvent) {
    this.setKey(e.key.toLowerCase(), false);
  }

  private setKey(key: string, down: boolean) {
    switch (key) {
      case 'w': this.held.forward = down; break;
      case 's': this.held.backward = down; break;
      case 'a': this.held.left = down; break;
      case 'd': this.held.right = down; break;
      case ' ': this.held.brake = down; break;
      case 'shift': this.held.fullBrake = down; break;
      case 'r': this.controls.restart = down; break;
    }
  }

  // The pedals move along their ramps by dt seconds; steering = the held
  // side × the best steering for the car's speed, + the countersteer
  // (car = its newest state; null → no aid yet).
  public update(dt: number, car: KartState | null) {
    const c = this.controls;
    c.forward = ramp(c.forward, this.held.forward, GAS_SECONDS, dt);
    c.backward = ramp(c.backward, this.held.backward, GAS_SECONDS, dt);
    const side = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0);
    if (!car || !this.handling) {
      c.brake = ramp(c.brake, this.held.brake, BRAKE_SECONDS, dt, this.held.fullBrake ? 1 : BRAKE_AID * (this.handling?.brakeLock ?? 1));
      c.steering = side;
      return;
    }
    const slipDeg = car.slipAngle * 90;
    const counter = Math.abs(slipDeg) > SLIP_DEADBAND_DEG
      ? COUNTERSTEER * (slipDeg - Math.sign(slipDeg) * SLIP_DEADBAND_DEG) / this.handling.wheelLock
      : 0;
    c.steering = Math.max(-1, Math.min(1, side * this.steeringLimit(car.speed, c.forward) + counter));
    c.brake = ramp(c.brake, this.held.brake, BRAKE_SECONDS, dt, this.held.fullBrake ? 1 : this.brakeLimit(car.speed, c.steering));
  }

  // Brake aid: the best brake for the speed and |steering| (the server's
  // table, bilinear between its points, held outside them); no table →
  // BRAKE_AID × brakeLock.
  private brakeLimit(speedKmh: number, steering: number): number {
    const h = this.handling!;
    const table = h.braking;
    if (!table?.speeds.length) return BRAKE_AID * h.brakeLock;
    const speed = Math.abs(speedKmh), turn = Math.abs(steering);
    const row = (i: number) => interpolate(table.steerings, table.best[i], turn);
    return interpolate(table.speeds, table.speeds.map((_, i) => row(i)), speed);
  }

  // Steering aid: the best steering for the speed — the most steady lateral
  // g, from the server's table (handling.steering, found by driving the kart
  // headless), between its coasting and full-gas rows by the gas pedal.
  // No table (an older server) → the old estimate: the wheel angle of the
  // tightest circle the grip allows (wheelbase / radius, radius = v² /
  // (gripG · g)) plus the tyres' peak slip angle, as a share of the lock.
  private steeringLimit(speedKmh: number, gas: number): number {
    const h = this.handling;
    const speed = Math.abs(speedKmh), v = speed / 3.6;
    if (!h || v < 1) return 1;
    const table = h.steering;
    if (table?.speeds.length) {
      const at = (row: number[]) => interpolate(table.speeds, row, speed);
      return at(table.coast) + (at(table.gas) - at(table.coast)) * gas;
    }
    const degrees = h.wheelbaseMeters * h.gripG * G / (v * v) * 180 / Math.PI + h.peakSlipDeg;
    return Math.min(1, degrees / h.wheelLock);
  }

  public getControls(): Controls {
    return { ...this.controls };
  }

  public resetRestart() {
    this.controls.restart = false;
  }

  public cleanup() {
    this.stop();
  }
}
