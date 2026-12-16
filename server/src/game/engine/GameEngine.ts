import { BaseEngine } from './BaseEngine';
import type { Session } from '../sessions/Session';
import type { SessionProgress } from '../sessions/SessionProgress';
import type { Player } from '../Player';
import type { Car } from '../cars/Car';
import type { Track } from '../tracks/Track';
import type { ControlsState } from '../types';
import type { CarRenderState, CarStatsSnapshot } from './RenderSnapshot';
import { fromKmhToPixels, fromMetersToPixels, fromPixelsToMeters } from '../helper';
import { RAY_ANGLE_OFFSETS, RAY_START_INDEX, RAY_START_POINTS } from './rays';
import { carPointAt } from './carBody';
import { pointAtArc, type RouteLeg } from '../tracks/vector/route';

// One step of game time: the game always advances in exactly this much
// (the app runs as many steps per browser frame as fit; the server ticks
// at this rate).
export const STEP_SECONDS = 1 / 60;
// After a long pause (e.g. a background tab) at most this many steps are
// caught up in one go; the rest of the time is dropped.
export const MAX_CATCH_UP_STEPS = 10;

const RAY_LENGTH = 1000;
// tickPlayer's ray start points (x, y, what each is on), reused every tick.
const rayStartX = new Float64Array(RAY_START_POINTS.length);
const rayStartY = new Float64Array(RAY_START_POINTS.length);
const rayStartOn = new Float64Array(RAY_START_POINTS.length);
// completedMeters: how far ahead of its best point a car is looked for on
// the route leg each tick (far more than a car moves in one frame).
const METERS_WINDOW_PX = fromMetersToPixels(10);
// completedMeters: how much of the previous leg's end is still searched just
// after a sector line (its line counts the car's front, with a tolerance, so
// the centre can be ~2 m before it).
const METERS_LOOKBACK_PX = fromMetersToPixels(5);
// car.heading / car.facing: the track's direction at the car is taken from
// the nearest route point to the point this far ahead along the route.
const DIRECTION_SPAN_PX = fromMetersToPixels(1);

// Events the engine publishes each frame or on notable moments. Views/HUDs
// subscribe via `engine.on('...', handler)` to receive typed payloads.
export type GameEngineEvents = {
    // A step ran (physics done; before 'stats') — views draw the frame here.
    stepped: { deltaTimeSeconds: number };
    stats: { playerId: string; stats: CarStatsSnapshot };
    lapCompleted: { playerId: string; lapTime: number };
    stageCompleted: { playerId: string };
    sessionCompleted: {
        playerId: string;
        stageTimes: { stageTime: number; lapTimes: number[] }[];
        totalTime: number;
    };
    collision: { playerId: string };
    actorRemoved: { playerId: string };
    // A restart is applied and the next tick has run (start position, 0
    // counters, real rays) — game state is ready to fetch.
    restarted: Record<string, never>;
};

type GameMode = 'player' | 'ai';

// Runs the physics tick, collision detection, ray casting (physics only),
// and sector line tracking for one or more actors (Players) against a Session's
// current stage. Emits typed events for HUDs and views to consume. Draws
// nothing: views draw on 'stepped' (cars via renderCars, their own camera).
export class GameEngine extends BaseEngine<GameEngineEvents> {
    private resetRequested = false;
    // Set on the reset tick (physics skipped, rays 0); 'restarted' is emitted
    // at the end of the next tick, once the rays are real.
    private restartPending = false;
    private sessionFinished = false;

    public constructor(
        private readonly session: Session,
        private readonly players: Map<string, Player>,
        private readonly getControlsFor: (playerId: string) => ControlsState,
        private readonly gameMode: GameMode,
    ) {
        super();
        this.assignGrid();
    }

    public requestReset(): void { this.resetRequested = true; }
    public isSessionFinished(): boolean { return this.sessionFinished; }

    // Per-player state getters for views/HUDs that need to query the engine
    // outside the frame loop (e.g., AiView.buildGameState).
    public getPlayer(playerId: string): Player | undefined { return this.players.get(playerId); }

    // Move one player to the next stage and respawn the car at its start line.
    // Single player: a finish completes the stage and moves on.
    private finishStage(player: Player): void {
        const progress = player.progress;
        progress.stageCompleted[progress.currentStage] = true;
        progress.advance();
        this.enterStage(player);
    }

    // The player to the stage its progress picked (SessionProgress.advance),
    // started fresh. Completed (it stays put): the car only goes back to its box.
    private enterStage(player: Player): void {
        const progress = player.progress;
        player.car.track = progress.stage().track;
        if (player.currentStageId === progress.currentStage && progress.isCompleted()) player.car.reset();
        else player.enterStage(progress.currentStage);
    }

    // nextStage: the client decides when to move on, and whether the stage
    // was completed or skipped. Moves every player on `progress` (race: the
    // whole lobby; training: one client's cars) to its next stage
    // (SessionProgress.advance: skipped stages come round again). Completed:
    // only the flag is stored — step announces the end. Repeat: never ends.
    public nextStage(progress: SessionProgress, completed: boolean): void {
        progress.stageCompleted[progress.currentStage] = completed;
        if (progress.isCompleted()) return;
        progress.advance();
        const moved = [...this.players.values()].filter(p => p.progress === progress);
        for (const player of moved) this.enterStage(player);
        this.assignGrid(moved);
    }

    // Start grid, new every stage: the players in random order, filled from
    // pole (more cars than boxes → round again from pole), each respawned
    // in its box — per progress (cars on the same progress share a stage).
    // One player → pole. A restart keeps the box (Car.gridSlot).
    private assignGrid(players: Player[] = [...this.players.values()]): void {
        const groups = new Map<SessionProgress, Player[]>();
        for (const p of players) groups.set(p.progress, [...(groups.get(p.progress) ?? []), p]);
        for (const [progress, group] of groups) {
            for (let i = group.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [group[i], group[j]] = [group[j], group[i]];
            }
            const count = Math.max(1, progress.stage().track.grid.length);
            group.forEach((p, i) => {
                p.car.gridSlot = i % count;
                p.car.reset();
            });
        }
    }

    // Called from AI mode's WS `startStage` event.
    public startStage(playerId: string): void {
        const player = this.players.get(playerId);
        if (!player) return;
        player.resetStage();
    }

    // Remove an actor from the engine (e.g., when the controlling AI drops).
    // Views listen on 'actorRemoved' to clean up their HUDs / tracked player.
    public removeActor(playerId: string): void {
        if (!this.players.has(playerId)) return;
        this.players.delete(playerId);
        this.emit('actorRemoved', { playerId });
    }

    // Multiplayer rejoin: the session starts over with a new set of players
    // (the view resets the Session and builds them on stage 1 first).
    public restartSession(players: Player[]): void {
        this.players.clear();
        for (const p of players) this.players.set(p.id, p);
        this.resetRequested = false;
        this.restartPending = false;
        this.assignGrid();
    }

    public step(deltaTimeSeconds: number): void {
        if (this.players.size === 0) return;

        // Session completion — every stage completed, per progress (race:
        // the lobby's one; training: each client's). Announced once, with
        // the first player's times; a finished progress' cars stand still,
        // and while every progress is done the engine pauses (a new or reset
        // progress — e.g. a client joining training — carries on).
        const progresses = new Set([...this.players.values()].map(p => p.progress));
        for (const progress of progresses) {
            if (progress.announced || !progress.isCompleted()) continue;
            progress.announced = true;
            const firstPlayer = [...this.players.values()].find(p => p.progress === progress)!;
            const stageTimes = [...firstPlayer.stages.values()].map(s => ({
                stageTime: s.lapTimes.reduce((sum: number, t: number) => sum + t, 0),
                lapTimes: s.lapTimes,
            }));
            const totalTime = stageTimes.reduce((sum: number, s) => sum + s.stageTime, 0);
            this.emit('sessionCompleted', { playerId: firstPlayer.id, stageTimes, totalTime });
        }
        this.sessionFinished = [...progresses].every(p => p.announced);
        if (this.sessionFinished) return;

        // Reset request applies to all actors this tick (consume the flag once).
        const resetThisTick = this.resetRequested;
        this.resetRequested = false;

        // Per-actor physics + sector line progression.
        for (const player of this.players.values()) {
            if (player.progress.announced) continue; // finished its session
            this.tickPlayer(player, deltaTimeSeconds, resetThisTick);
        }

        // Views draw the frame now (after all actors ticked, before 'stats').
        this.emit('stepped', { deltaTimeSeconds });

        // Stats event per player — HUD subscribers filter by playerId. Built
        // only when someone listens (the server doesn't; the getters are pure).
        if (this.hasListeners('stats')) for (const player of this.players.values()) {
            const stageTime = player.stage().stageTime;
            this.emit('stats', {
                playerId: player.id,
                stats: {
                    speed: player.car.speed,
                    angle: player.car.angle,
                    x: player.car.x,
                    y: player.car.y,
                    hasCollision: player.car.hasCollision,
                    lapTime: player.lapTime(),
                    stageTime,
                    sector: player.mainSector(player.progress.stage().track),
                    completedLaps: player.stage().lapsCompleted,
                },
            });
        }

        // Restart: wait one real tick after the reset tick, then announce it.
        if (resetThisTick) {
            this.restartPending = true;
        } else if (this.restartPending) {
            this.restartPending = false;
            this.emit('restarted', {});
        }
    }

    private tickPlayer(player: Player, deltaTimeSeconds: number, reset: boolean): void {
        if (reset) {
            player.resetLap();
            return; // skip physics for the reset tick
        }

        // Stage completed: the car is off the track (not drawn, see
        // buildSnapshot) and frozen until restart or nextStage respawns it.
        // No controls, physics, rays or sector lines — every value (speed
        // included) keeps what it was at the finish.
        if (player.isStageCompleted(player.stage())) return;
        // Paused: frozen in place until resumed — no controls, physics,
        // clocks, rays or sector lines; every value (speed, slide, wheel spin
        // included) kept, so it carries on exactly where it was.
        if (player.paused) return;
        player.stage().tick++;

        // Controls
        const controls = this.getControlsFor(player.id);
        player.car.controls = controls;
        // A crashed car stays where it crashed until it restarts (Robin
        // 2026-11-13: once collided, collided until the next restart — no
        // steering or reversing out): no physics, no move; car.reset()
        // (restart, next stage) clears hasCollision.
        const crashed = player.car.hasCollision;
        if (crashed) {
            player.car.speed = 0;
            player.car.stopSliding();
        } else {
            player.car.applyControls(deltaTimeSeconds);
        }

        // Physics: move along the velocity — speed along the nose +
        // lateralSpeed to its right (0 unless the car slides, Car.slide).
        const rad = (player.car.angle * Math.PI) / 180;
        const forward = fromKmhToPixels(player.car.speed);
        const sideways = fromMetersToPixels(player.car.lateralSpeed);
        const newX = player.car.x + (Math.cos(rad) * forward - Math.sin(rad) * sideways) * deltaTimeSeconds;
        const newY = player.car.y + (Math.sin(rad) * forward + Math.cos(rad) * sideways) * deltaTimeSeconds;

        // A crashed car, or one that collides where it stands, doesn't move
        // and stops sliding. hasCollision is then checked where the car is
        // after the move — the same position x / y, corners and rays describe.
        const blocked = crashed || this.checkCarCollision(player.car, player.car.x, player.car.y);
        if (!blocked) {
            player.car.x = newX;
            player.car.y = newY;
        } else {
            player.car.stopSliding();
        }
        const wasColliding = player.car.hasCollision;
        player.car.hasCollision = blocked || this.checkCarCollision(player.car, player.car.x, player.car.y);
        if (player.car.hasCollision && !wasColliding) {
            this.emit('collision', { playerId: player.id });
        }

        // Rays: distance from the car's body (a corner or an edge middle,
        // RAY_ORIGINS) to the edge of the drivable surface (outline + kerbs,
        // Robin 2026-12-13: kerbs drivable) or a tyre wall.
        // Rays from one point share what it is on (drivableRayStart).
        // One cos / sin for every start point (carPoint's own, same rad).
        const track = player.progress.stage().track;
        const car = player.car;
        const rayRad = (car.angle * Math.PI) / 180;
        const rayCos = Math.cos(rayRad), raySin = Math.sin(rayRad);
        for (let k = 0; k < RAY_START_POINTS.length; k++) {
            const origin = carPointAt(car, RAY_START_POINTS[k][0], RAY_START_POINTS[k][1], rayCos, raySin);
            rayStartX[k] = origin.x;
            rayStartY[k] = origin.y;
            rayStartOn[k] = track.drivableRayStart(origin.x, origin.y);
        }
        const rays: number[] = [];
        for (let i = 0; i < RAY_ANGLE_OFFSETS.length; i++) {
            const k = RAY_START_INDEX[i];
            const d = track.castDrivableRayFrom(rayStartX[k], rayStartY[k], rayStartOn[k], car.angle + RAY_ANGLE_OFFSETS[i], RAY_LENGTH);
            rays.push(Math.round(d * 100) / 100);
        }
        car.rays = rays;

        // Player lap-time bucket (Player expects ms).
        player.addLapTime(deltaTimeSeconds * 1000);

        // Sector line progression (may fire lapCompleted / stageCompleted events).
        this.checkSectorLinePass(player);

        this.updateCompletedMeters(player);

        this.updateDirection(player, blocked);
    }

    // car.heading / car.facing: the car's angle against the track's direction
    // where the car is now, on the centreline route (as completedMeters).
    // Leg = currentSectorLine - 1; leg 0 before the start line, where the
    // projection clamps to its first point = the start direction. Before the
    // start line after a random start (stage.randomStart): the leg the car
    // is on (nearLeg, set at the spawn), moving on to the next / previous leg
    // as it drives / backs off this one's end / start. The nearest
    // point is searched 10 m back and ahead of the last one (the car may
    // reverse). Finish tick (one-way: no leg left) → the last values stay.
    private updateDirection(player: Player, blocked: boolean): void {
        const track = player.progress.stage().track;
        const route = track.route;
        if (!route) return;
        const stage = player.stage();
        const car = player.car;
        const freeLeg = stage.currentSectorLine === 0 && stage.randomStart;

        let leg = freeLeg ? Math.max(0, stage.nearLeg) : Math.max(0, stage.currentSectorLine - 1);
        let points = route.legs[leg]?.points;
        let arcs = track.routeArcs[leg];
        if (!points || !arcs || points.length < 2) return;
        if (stage.nearLeg !== leg) {
            stage.nearLeg = leg;
            stage.nearSample = 0;
        }

        const cx = car.x + car.widthPx / 2;
        const cy = car.y + car.lengthPx / 2;
        const at = stage.nearSample;
        let from = at;
        while (from > 0 && arcs[at] - arcs[from - 1] <= METERS_WINDOW_PX) from--;
        let near = nearestOnLeg(points, arcs, cx, cy, from, arcs[at], METERS_WINDOW_PX, at);
        if (near.dist === Infinity) return;
        if (freeLeg) {
            const other = nearOnNeighbourLeg(route.legs, track.routeArcs, leg, near.arc, cx, cy);
            if (other && other.near.dist < near.dist) {
                leg = other.leg;
                points = route.legs[leg].points;
                arcs = track.routeArcs[leg];
                near = other.near;
                stage.nearLeg = leg;
            }
        }
        const bestArc = near.arc, bestSeg = near.seg;
        stage.nearSample = bestSeg;

        // Track direction: nearest point → 1 m further on (the leg's last 1 m
        // at its end).
        const legEnd = arcs[arcs.length - 1];
        const s0 = Math.max(0, Math.min(bestArc, legEnd - DIRECTION_SPAN_PX));
        const p = pointAtArc(points, arcs, s0, bestSeg);
        const q = pointAtArc(points, arcs, Math.min(legEnd, s0 + DIRECTION_SPAN_PX), bestSeg);
        const trackAngle = Math.atan2(q.y - p.y, q.x - p.x);
        const c = Math.cos((car.angle * Math.PI) / 180 - trackAngle);

        car.facing = c > 0;
        // The nose vs the track's direction, -180..180° (+ = right of it:
        // angles grow clockwise on screen).
        const offset = car.angle - (trackAngle * 180) / Math.PI;
        car.centerAngle = offset - 360 * Math.round(offset / 360);
        // Direction of travel: 1 = the correct way, -1 = the wrong way, 0 =
        // standing still or blocked. Reversing moves opposite to the nose.
        // `|| 0` turns -0 into 0.
        car.heading = blocked ? 0 : ((Math.sign(c) * Math.sign(car.speed)) || 0) as -1 | 0 | 1;
    }

    // completedMeters: distance this stage from the spawn, from the car's
    // centre: the lead-in from the spawn to the start line (Player.leadIn:
    // from its grid box along the road, or after a random start along the
    // route; lap 1 only), then
    // along the centreline route. Can't be farmed:
    //  - only the current leg (currentSectorLine - 1) counts, clamped at its
    //    end until the next sector line is crossed
    //  - only the next METERS_WINDOW_PX of the leg ahead of the best point is
    //    searched (no jump to a parallel bit of track)
    //  - it only goes up (reversing / driving a bit twice adds nothing)
    // Just after a sector line the end of the previous leg is searched too, so
    // the value keeps following the centre up to the line (no jump + pause).
    // Stage completed → the full distance; after that tickPlayer stops here.
    private updateCompletedMeters(player: Player): void {
        const track = player.progress.stage().track;
        const route = track.route;
        if (!route) return;
        const stage = player.stage();
        const leadIn = player.leadIn(track);

        if (player.isStageCompleted(stage)) {
            stage.completedMeters = fromPixelsToMeters(leadIn + (track.isLoop ? stage.laps * route.length : route.length));
            return;
        }

        const cx = player.car.x + player.car.widthPx / 2;
        const cy = player.car.y + player.car.lengthPx / 2;
        // Lead-in (lap 1 only): the centre is still behind the start line.
        // Counts how far it has come from the spawn along the road (the
        // start sector line's path, Track.behindStart; after a random start
        // the route, toStartLine), 0..leadIn. Skipped
        // once past it, so a later bit of track can't hold the value.
        if (stage.lapsCompleted === 0 && stage.currentSectorLine <= 1
            && stage.completedMeters < fromPixelsToMeters(leadIn)) {
            const ahead = stage.randomStart ? toStartLine(track, stage, cx, cy) : null;
            const behind = stage.randomStart ? ahead?.px ?? null : track.behindStart(cx, cy);
            if (behind !== null && behind > 0) {
                const meters = fromPixelsToMeters(Math.max(0, leadIn - behind));
                if (meters > stage.completedMeters) {
                    stage.completedMeters = meters;
                    if (ahead) {
                        stage.routeLeg = ahead.leg;
                        stage.routeSample = ahead.seg;
                    }
                }
                return;
            }
        }
        // Not over the start line yet.
        if (stage.currentSectorLine === 0) return;

        const leg = stage.currentSectorLine - 1;
        const points = route.legs[leg]?.points;
        const arcs = track.routeArcs[leg];
        if (!points || !arcs) return;
        if (stage.routeLeg !== leg) {
            stage.routeLeg = leg;
            stage.routeSample = 0;
        }

        const from = stage.routeSample;
        const best = nearestOnLeg(points, arcs, cx, cy, from, 0, arcs[from] + METERS_WINDOW_PX);
        if (best.dist === Infinity) return;
        let meters = fromPixelsToMeters(leadIn + stage.lapsCompleted * route.length + track.routeLegStarts[leg] + best.arc);
        let onLeg = true;

        // Not moved on along the new leg yet: the centre may still be before
        // the line just crossed. Then the previous leg's end (a loop's new
        // lap: the last leg of the lap before) is where it really is. Lap 1's
        // leg 0 has the lead-in instead.
        const prevLeg = leg > 0 ? leg - 1 : (track.isLoop && stage.lapsCompleted > 0 ? route.legs.length - 1 : -1);
        if (from === 0 && prevLeg >= 0) {
            const prevPoints = route.legs[prevLeg].points;
            const prevArcs = track.routeArcs[prevLeg];
            const end = prevArcs[prevArcs.length - 1];
            let start = prevArcs.length - 1;
            while (start > 0 && prevArcs[start - 1] >= end - METERS_LOOKBACK_PX) start--;
            const tail = nearestOnLeg(prevPoints, prevArcs, cx, cy, start, 0, end);
            if (tail.dist < best.dist) {
                const laps = leg > 0 ? stage.lapsCompleted : stage.lapsCompleted - 1;
                meters = fromPixelsToMeters(leadIn + laps * route.length + track.routeLegStarts[prevLeg] + tail.arc);
                onLeg = false;
            }
        }

        if (meters > stage.completedMeters) {
            stage.completedMeters = meters;
            if (onLeg) stage.routeSample = best.seg;
        }
    }

    // What the views draw of each car on the track (a car that finished the
    // stage is removed from the track until it respawns).
    public renderCars(): CarRenderState[] {
        const cars: CarRenderState[] = [];
        for (const p of this.players.values()) {
            if (p.isStageCompleted(p.stage())) continue;
            const c = p.car;
            cars.push({
                id: p.id,
                x: c.x, y: c.y, angle: c.angle, wheelAngle: c.wheelAngle, spawnId: c.spawnId,
                lateralG: Math.round(c.lateralG * 100) / 100,
                longitudinalG: Math.round(c.longitudinalG * 100) / 100,
                lengthPx: c.lengthPx, widthPx: c.widthPx,
                hasCollision: c.hasCollision,
                paused: p.paused,
                rays: [...c.rays],
                wheels: c.wheels(), scrub: c.scrub(), locked: c.rearLocked,
                color: p.color,
            });
        }
        return cars;
    }

    // Colliding = any corner of the car's rectangle is off the track, or any
    // of its sides crosses the track edge (catches a sharp inner corner of
    // the outline poking into the side of the car between two corners).
    // Crashed (Robin 2026-12-13, .claude/tasks/crash-by-wheels.md): on the
    // grass it is the TYRES that count — a kart's body (sidepods, bumpers)
    // hangs over the grass freely, as on a real kerb. So: a crash when a
    // tyre's OUTER edge leaves the drivable surface (asphalt + kerbs) — the
    // quad through the four tyres' outer sides, its corners off or its sides
    // crossing the edge (a sharp inner corner between the wheels) — or when
    // the BODY touches a tyre wall (a bumper on a barrier). (x, y) = the
    // car's box corner as Car.x / y (the position being tested).
    private checkCarCollision(car: Car, x: number, y: number): boolean {
        const rad = (car.angle * Math.PI) / 180;
        const cos = Math.cos(rad), sin = Math.sin(rad);
        const centerX = x + car.widthPx / 2;
        const centerY = y + car.lengthPx / 2;
        const track = car.track;

        // The tyres' outer sides: ± half the wheelbase along, ± half the track
        // + half the tyre width across (front / rear their own). Corners
        // (along the nose, to the right) px → world, around the box's centre,
        // in ring order: front-left, front-right, rear-right, rear-left.
        const halfBase = fromMetersToPixels(car.wheelbaseMeters) / 2;
        const frontTrack = car.slip?.frontTrackMeters ?? car.widthM * 0.8, rearTrack = car.slip?.rearTrackMeters ?? car.widthM * 0.8;
        const [frontTyre, rearTyre] = car.tyreWidthMeters;
        const frontOut = fromMetersToPixels(frontTrack + frontTyre) / 2, rearOut = fromMetersToPixels(rearTrack + rearTyre) / 2;
        quadCorners(centerX, centerY, cos, sin, halfBase, -frontOut, halfBase, frontOut, -halfBase, rearOut, -halfBase, -rearOut);
        for (let i = 0; i < 4; i++) if (track.isPointColliding(quad[2 * i], quad[2 * i + 1])) return true;
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            if (track.segmentCrossesEdge(quad[2 * i], quad[2 * i + 1], quad[2 * j], quad[2 * j + 1])) return true;
        }

        // The body against the tyre walls.
        const walls = track.geometry?.walls;
        if (!walls) return false;
        const halfLength = car.lengthPx / 2, halfWidth = car.widthPx / 2;
        quadCorners(centerX, centerY, cos, sin, -halfLength, -halfWidth, halfLength, -halfWidth, halfLength, halfWidth, -halfLength, halfWidth);
        for (let i = 0; i < 4; i++) if (walls.contains(quad[2 * i], quad[2 * i + 1])) return true;
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            if (walls.segmentHits(quad[2 * i], quad[2 * i + 1], quad[2 * j], quad[2 * j + 1])) return true;
        }
        return false;
    }

    private checkSectorLinePass(player: Player): void {
        const track = player.progress.stage().track;
        let sectorLineIndex = player.stage().currentSectorLine;
        const allSectorLinesPassed = player.stage().passedSectorLines.every((p: boolean) => p);

        // Loop tracks wrap back to sector line[0] after all are passed.
        // One-way tracks: no wrap — once all are passed, there's nothing left
        // to check (stage ended on the last-sector line pass).
        if (track.isLoop && allSectorLinesPassed) sectorLineIndex = 0;
        if (!track.isLoop && allSectorLinesPassed) return;

        const sectorLine = track.sectorLines[sectorLineIndex];
        if (!sectorLine) return;

        const carFrontX = player.car.x + player.car.widthPx / 2
            + Math.cos((player.car.angle * Math.PI) / 180) * (player.car.lengthPx / 2);
        const carFrontY = player.car.y + player.car.lengthPx / 2
            + Math.sin((player.car.angle * Math.PI) / 180) * (player.car.lengthPx / 2);

        if (!this.isPointBetween(carFrontX, carFrontY,
            sectorLine.start.x, sectorLine.start.y,
            sectorLine.end.x, sectorLine.end.y)) return;

        if (track.isLoop) {
            // Loop: all passed + crossed [0] again = lap complete.
            if (allSectorLinesPassed && sectorLineIndex === 0) {
                const lapTime = player.lapTime();
                player.completedLap();
                this.emit('lapCompleted', { playerId: player.id, lapTime });

                if (player.isStageCompleted(player.stage())) {
                    this.emit('stageCompleted', { playerId: player.id });
                    if (this.gameMode === 'player') this.finishStage(player);
                }
            } else {
                player.passedSectorLine(sectorLineIndex);
            }
            return;
        }

        // One-way: mark the sector line passed. If it's the last one, the stage
        // is over (regardless of stageLaps) — force completion.
        player.passedSectorLine(sectorLineIndex);
        const isLastSectorLine = sectorLineIndex === track.sectorLines.length - 1;
        if (!isLastSectorLine) return;

        // One-way tracks are single-run by design: this run completes the
        // stage regardless of the configured stageLaps.
        const lapTime = player.lapTime();
        player.completedLap(true);
        this.emit('lapCompleted', { playerId: player.id, lapTime });

        this.emit('stageCompleted', { playerId: player.id });
        if (this.gameMode === 'player') this.finishStage(player);
    }

    private isPointBetween(px: number, py: number, x1: number, y1: number, x2: number, y2: number): boolean {
        const d1 = Math.sqrt((px - x1) ** 2 + (py - y1) ** 2);
        const d2 = Math.sqrt((px - x2) ** 2 + (py - y2) ** 2);
        const lineLength = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
        const tolerance = 5;
        return Math.abs(d1 + d2 - lineLength) <= tolerance;
    }
}


// checkCarCollision's four corners (x, y interleaved), reused every call.
const quad = new Float64Array(8);

// Fills `quad` with four points given as (along the nose, to the right) px
// around (centerX, centerY) — the same sums as checkCarCollision always
// made.
function quadCorners(centerX: number, centerY: number, cos: number, sin: number,
    a0: number, r0: number, a1: number, r1: number, a2: number, r2: number, a3: number, r3: number): void {
    quad[0] = centerX + a0 * cos - r0 * sin; quad[1] = centerY + a0 * sin + r0 * cos;
    quad[2] = centerX + a1 * cos - r1 * sin; quad[3] = centerY + a1 * sin + r1 * cos;
    quad[4] = centerX + a2 * cos - r2 * sin; quad[5] = centerY + a2 * sin + r2 * cos;
    quad[6] = centerX + a3 * cos - r3 * sin; quad[7] = centerY + a3 * sin + r3 * cos;
}

// Slack for the skip below (px): arcs are sums of hypot lengths, rounded
// ~1e-9 px — far less.
const SKIP_EPS_PX = 1e-6;

// updateCompletedMeters after a random start, before the start line: the
// distance (px) along the route from the car's centre on to the start line
// (route length − its place on the route; the last leg ends at the line),
// and where that is (leg, sample). Searched from the best point so far
// (routeLeg / routeSample, set at the spawn) METERS_WINDOW_PX ahead; near
// the leg's end the next leg's start too (moving on, never back). Null when
// nothing is near.
function toStartLine(track: Track, stage: { routeLeg: number; routeSample: number }, cx: number, cy: number): { px: number; leg: number; seg: number } | null {
    const legs = track.route!.legs;
    let leg = Math.max(0, stage.routeLeg);
    const points = legs[leg]?.points, arcs = track.routeArcs[leg];
    if (!points || !arcs || points.length < 2) return null;
    const from = stage.routeSample;
    let best = nearestOnLeg(points, arcs, cx, cy, from, 0, arcs[from] + METERS_WINDOW_PX);
    if (best.dist === Infinity) return null;
    if (leg < legs.length - 1 && best.arc >= arcs[arcs.length - 1] - METERS_WINDOW_PX && legs[leg + 1].points.length >= 2) {
        const next = nearestOnLeg(legs[leg + 1].points, track.routeArcs[leg + 1], cx, cy, 0, 0, METERS_WINDOW_PX);
        if (next.dist < best.dist) {
            leg++;
            best = next;
        }
    }
    return { px: track.route!.length - (track.routeLegStarts[leg] + best.arc), leg, seg: best.seg };
}

// updateDirection after a random start: the car at `arc` on `leg` may have
// left it. Within METERS_WINDOW_PX of the leg's end → the nearest point on
// the next leg's first stretch (a loop wraps); of its start → on the
// previous leg's last stretch (reversing). Null otherwise / a single leg.
function nearOnNeighbourLeg(legs: RouteLeg[], routeArcs: number[][], leg: number, arc: number, cx: number, cy: number): { leg: number; near: { dist: number; arc: number; seg: number } } | null {
    if (legs.length < 2) return null;
    const legEnd = routeArcs[leg][routeArcs[leg].length - 1];
    if (arc >= legEnd - METERS_WINDOW_PX) {
        const next = (leg + 1) % legs.length;
        if (legs[next].points.length < 2) return null;
        return { leg: next, near: nearestOnLeg(legs[next].points, routeArcs[next], cx, cy, 0, 0, METERS_WINDOW_PX) };
    }
    if (arc <= METERS_WINDOW_PX) {
        const previous = (leg - 1 + legs.length) % legs.length;
        const points = legs[previous].points, arcs = routeArcs[previous];
        if (points.length < 2) return null;
        const end = arcs[arcs.length - 1];
        let start = arcs.length - 1;
        while (start > 0 && arcs[start - 1] >= end - METERS_WINDOW_PX) start--;
        return { leg: previous, near: nearestOnLeg(points, arcs, cx, cy, start, 0, end) };
    }
    return null;
}

// Nearest point to (cx, cy) on a route leg, searching the segments from
// sample `from` while arcs[i] - ref <= limit (px along the leg).
// Returns its distance, arc length along the leg and segment index (the
// first one on a tie).
// Segments that can't be nearer are skipped: a point on segment j is at
// most arcs[j + 1] - arcs[i] along the route from points[i], so at least
// |C - points[i]| minus that from C. The bound is the best so far, or
// segment `seed` (one near the car, inside the window) before that — it
// only decides what is skipped; the scan keeps its order and its strict <,
// so the winner, a tie and their numbers are what the full scan gives.
// The skip test measures |C - points[i]| with sqrt, not hypot (~3× faster
// in V8): the two differ by an ulp, far inside SKIP_EPS_PX, so the skip
// stays safe and only what is skipped could move — never the result.
function nearestOnLeg(points: { x: number; y: number }[], arcs: number[], cx: number, cy: number, from: number, ref: number, limit: number, seed = from): { dist: number; arc: number; seg: number } {
    const last = points.length - 1;
    const inWindow = seed >= from && seed < last && arcs[seed] - ref <= limit;
    let bound = inWindow ? segmentDistance(points, cx, cy, seed) : Infinity;
    let dist = Infinity, arc = 0, seg = from;
    for (let i = from; i < last && arcs[i] - ref <= limit; i++) {
        const a = points[i], b = points[i + 1];
        const ax = cx - a.x, ay = cy - a.y;
        const r = Math.sqrt(ax * ax + ay * ay) - bound - SKIP_EPS_PX;
        if (r > 0 && arcs[i + 1] - arcs[i] < r) {
            const start = arcs[i];
            let j = i + 1;
            while (j < last && arcs[j + 1] - start < r) j++;
            i = j - 1;
            continue;
        }
        const dx = b.x - a.x, dy = b.y - a.y;
        const len2 = dx * dx + dy * dy;
        if (len2 < 1e-12) continue;
        const t = Math.max(0, Math.min(1, (ax * dx + ay * dy) / len2));
        const d = Math.hypot(cx - (a.x + dx * t), cy - (a.y + dy * t));
        if (d < dist) {
            dist = d;
            arc = arcs[i] + Math.sqrt(len2) * t;
            seg = i;
            if (d < bound) bound = d;
        }
    }
    return { dist, arc, seg };
}

// Distance from (cx, cy) to segment i (Infinity if it has no length) — as
// nearestOnLeg measures it.
function segmentDistance(points: { x: number; y: number }[], cx: number, cy: number, i: number): number {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-12) return Infinity;
    const t = Math.max(0, Math.min(1, ((cx - a.x) * dx + (cy - a.y) * dy) / len2));
    return Math.hypot(cx - (a.x + dx * t), cy - (a.y + dy * t));
}
