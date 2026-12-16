import { performance } from 'perf_hooks';
import { LobbyGame } from '../LobbyGame';
import type { SessionJSON } from '../game/sessions/types';
import { SessionProgress } from '../game/sessions/SessionProgress';
import type { Track } from '../game/tracks/Track';
import type { CarControls, Follow, HudStats, LapDelta, LapTimeEntry, LobbyMember, LobbySummary, Message, RenderCar, StageInfo } from '../protocol';
import type { Player, RestartStart } from '../game/Player';
import { fromPixelsToMeters } from '../game/helper';
import { buildGameState } from './gameState';
import { IncidentRecorder, SAMPLE_TICKS } from './incidentLog';
import { config } from '../config';
import { renderTrack } from './renderTrack';
import { offerLap, worldRecord, worldRecordSplits } from '../recordStore';
import { SplitRecorder, type Splits } from './lapSplits';
import { SectorTimer, sessionSectors, wrSectorTimes } from './sectorTimes';

// Car colours, in join order (as the old multiplayer host).
const COLORS = ['#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF'];

// Fast training: an agent without controls for the tick this long is
// dropped (ms); a finished session (no step) is checked again after (ms).
const AGENT_TIMEOUT_MS = 5000;
const IDLE_RETRY_MS = 100;

// Viewer frames: a driver watching its own lobby (Player mode) gets every
// step (60/s); everyone else watches at 10/s — every VIEW_FRAME_TICKS-th
// step, fast training at most one per VIEW_FRAME_MS of real time. The App
// blends between frames (ServerRacingView: frames ≤ FAST_TICKS = 6 apart
// are timed by tick — keep them in step).
const VIEW_FRAME_TICKS = 6;
const VIEW_FRAME_MS = 1000 / 10;

// Normal lobbies: an agent gets the state every `stateMs` of real time
// (chosen in its join; whole ms in this range).
export const STATE_MS = { default: 150, min: 16, max: 1000 };
// An agent's input delay (ticks): its controls for the state at tick T
// drive from tick T + inputDelay. 0 = off (from the step after they come).
export const INPUT_DELAY = { min: 0, max: 60 };
// How long the send time of a state is kept (the round trip; an answer
// later than this is applied at once, untimed).
const SENT_KEEP_MS = 5000;

// No gas, brake or steering.
const IDLE_CONTROLS: CarControls = { forward: 0, backward: 0, steering: 0, brake: 0 };

// Controls waiting for their lobby tick (input delay).
type QueuedControls = { due: number; carId: string; controls: CarControls };

// Sends a message to one connection. `text` (optional) = the message as
// JSON, already written (exactly JSON.stringify(message)'s text; `message`
// then only needs its ns + action): one text for many recipients, or one
// put together from parts several recipients share (viewer frames).
export type MessageHead = Pick<Message, 'ns' | 'action'>;
export type Send = {
    (message: Message): void;
    (head: MessageHead, text: string): void;
};
const VIEW_FRAME: MessageHead = { ns: 'evt:view', action: 'frame' };
// A value inside a message's JSON text, as JSON.stringify writes it.
const json = (value: unknown): string => JSON.stringify(value);

// Who owns cars in a lobby: an agent (one or more cars) or the App's
// keyboard player (one car). `send` reaches its connection.
type Owner = {
    id: string;          // agentId / playerId
    kind: 'agent' | 'player';
    client: string;      // its name for viewers (LobbyMember.client)
    carIds: string[];
    token?: string;      // agents: rejoin later (phase 4)
    send: Send;
    drop?: (reason: string) => void; // closes its connection (fast training timeout)
    // Agents in a normal lobby: the state every `stateMs`, on a fixed
    // schedule (`nextState`) — the time a step and the sending take doesn't
    // add up.
    stateMs?: number;
    nextState?: number;
    // Its own tick: the lobby tick it counts from (its tick 0). Joining or
    // a restart sets `tickReset` → the next step becomes its tick 0 (the
    // base only changes at a step, so a fast answer for the tick it just
    // got still counts).
    tickBase?: number;
    tickReset?: boolean;
    // Resumed cars: the state goes out after the next step, off schedule.
    stateNow?: boolean;
    // Agents in a normal lobby: the input delay (ticks, 0 = off), the
    // controls waiting for their tick, when each state was sent (by its
    // tick, since the last tick-base change), the last round trip and the
    // late answers (since join / rejoin). `pausedAt`: its paused cars and
    // the lobby tick each paused at (the last step it drove) — their queued
    // controls wait and move on by the paused ticks at the resume.
    inputDelay?: number;
    queue?: QueuedControls[];
    pausedAt?: Map<string, number>;
    sentAt?: Map<number, number>;
    rttMs?: number | null;
    late?: number;
};

// Someone watching the lobby (the App): what it follows and the render
// track it has (a new one is sent when the followed layout changes).
type Viewer = {
    follow: Follow | null; // null = the first client
    carOwner: string | null; // following a car: its client (followed instead once the car is gone)
    trackKey: string | null;
    timesSent: string | null; // the lap records it has (JSON of what was sent)
    carId: string | null; // the car it showed last (kept while all of a client's cars are crashed)
    driver: boolean; // drives in this lobby (Player mode): a frame every step
    send: Send;
};

// One lobby: its race (LobbyGame) and who drives in it. The race starts
// when the first driver joins; drivers can join a running race; each agent
// gets the state of its own cars every `stateMs` it chose (fast training:
// every tick), each player the state of its car every tick.
export class Lobby {
    public readonly game: LobbyGame;
    private readonly owners = new Map<string, Owner>();
    // Training: each client's own progress, by owner id — kept after it
    // leaves, so a rejoin continues at its stage (until the lobby goes).
    private readonly progresses = new Map<string, SessionProgress>();
    private readonly members = new Map<string, Omit<LobbyMember, 'stage'>>(); // by carId
    // The members' stages last sent, in member order (members are re-sent
    // when one changes).
    private memberStages: { carId: string; stage: number }[] = [];
    private readonly viewers = new Map<string, Viewer>();      // by connection id
    private colorIndex = 0;
    private wired = false;
    // Someone has driven here (a single-player lobby goes when they're gone).
    public hadDriver = false;
    // Since when nobody drives or watches (null = someone does).
    public emptySince: number | null = Date.now();
    // Restarted cars, announced after the next step (state is then real).
    private pendingRestarts: { ownerId: string; carIds: string[] }[] = [];
    // Session best by stage: the fastest lap per kart class, with its splits
    // (the live delta's reference; null if its lap wasn't fully recorded).
    // Gone with the lobby.
    private readonly fastest = new Map<number, Map<string, { entry: LapTimeEntry; splits: Splits | null }>>();
    // Every car's lap in progress, for the live delta.
    private readonly splits = new SplitRecorder();
    // Sector times + colours from the splits (the followed car's go to viewers).
    private readonly sectors = new SectorTimer();
    // Fast training (lockstep): the agents that still owe controls for this
    // tick, the timeout that drops them, a step already on its way, and when
    // viewers last got a frame.
    private readonly waiting = new Set<string>();
    private waitTimer: NodeJS.Timeout | null = null;
    private stepPending = false;
    private lastFrames = 0;
    // Spins and crashes to the bucket (config.logIncidents; not fast
    // training — it runs many times real time).
    private readonly incidents: IncidentRecorder | null;

    public constructor(public readonly id: string, session: string | SessionJSON, public readonly autoAdvance = false, public readonly fast = false) {
        this.game = new LobbyGame(session, autoAdvance, fast);
        this.incidents = config.logIncidents && !fast ? new IncidentRecorder(id, this.game.session.name) : null;
    }

    public summary(): LobbySummary {
        return {
            id: this.id,
            session: { name: this.game.session.name, displayName: this.game.session.displayName, cars: [...this.game.session.cars] },
            autoAdvance: this.autoAdvance,
            fast: this.fast,
            mode: this.game.session.mode,
            stages: this.game.session.stages.length,
            stageList: this.game.session.stages.map((_, index) => this.stageInfoAt(index)),
            members: this.memberList(),
        };
    }

    // Adds an owner with its cars; checks every kart against the session.
    // Returns the cars, or an error reason (nothing added then). repeat:
    // a training client's own choice (see progressFor).
    public join(owner: Omit<Owner, 'carIds'>, cars: { carId: string; name: string; kart: string }[], repeat?: boolean): { reason: string } | null {
        if (this.owners.has(owner.id)) return { reason: 'Already in this lobby.' };
        if (this.fast && owner.kind === 'player') return { reason: 'This is a fast training lobby: agents only.' };
        if (cars.length === 0) return { reason: 'Join with at least one car.' };
        for (const car of cars) {
            if (!this.game.session.cars.includes(car.kart)) {
                return { reason: `Kart "${car.kart}" is not in this session (karts: ${this.game.session.cars.join(', ')}).` };
            }
        }
        this.owners.set(owner.id, { ...owner, carIds: cars.map(c => c.carId), tickReset: true, queue: [], sentAt: new Map(), rttMs: null, late: 0 });
        const progress = this.progressFor(owner.id, repeat);
        for (const car of cars) {
            this.game.addPlayer(car.carId, car.name, car.kart, COLORS[this.colorIndex++ % COLORS.length], progress);
            this.members.set(car.carId, { carId: car.carId, name: car.name, kart: car.kart, kind: owner.kind, ownerId: owner.id, client: owner.client });
        }
        this.game.start();
        this.wireEngine();
        // Fast training: the first step (or the first after a pause); a
        // join mid-race just answers from the next tick on.
        if (this.fast && !this.waitTimer && !this.stepPending) this.scheduleStep();
        this.hadDriver = true;
        this.updateEmpty();
        this.broadcastMembers();
        return null;
    }

    // The owner's cars leave the race (connection closed or leave request).
    public leave(ownerId: string): void {
        const owner = this.owners.get(ownerId);
        if (!owner) return;
        this.owners.delete(ownerId);
        for (const carId of owner.carIds) {
            this.members.delete(carId);
            this.splits.forget(carId);
            this.sectors.forget(carId);
            this.game.removePlayer(carId);
        }
        if (this.fast) {
            // Nobody waits for it any more; the last one out paused the race.
            this.waiting.delete(ownerId);
            if (!this.game.isRunning()) this.clearWait();
            else if (this.waitTimer && this.waiting.size === 0) this.scheduleStep();
        }
        this.updateEmpty();
        this.broadcastMembers();
    }

    // Fast training: an agent's controls for `tick` (its own tick) are in.
    // Once every agent has answered the current tick, the next step runs.
    public answered(ownerId: string, tick: number): void {
        const base = this.owners.get(ownerId)?.tickBase;
        if (!this.fast || base === undefined || tick + base !== this.game.tick || !this.waiting.delete(ownerId)) return;
        if (this.waiting.size === 0) this.scheduleStep();
    }

    // After a step: wait for every agent's controls for it (agents that
    // stay silent AGENT_TIMEOUT_MS are dropped).
    private armWait(): void {
        this.clearWait();
        for (const o of this.owners.values()) if (o.kind === 'agent') this.waiting.add(o.id);
        if (this.waiting.size === 0) {
            this.scheduleStep();
            return;
        }
        const tick = this.game.tick;
        this.waitTimer = setTimeout(() => {
            // Its connection is closed and its cars leave now; the others go on.
            for (const id of [...this.waiting]) {
                console.log(`Lobby ${this.id}: agent ${id} dropped (no controls for tick ${tick} in ${AGENT_TIMEOUT_MS / 1000} s).`);
                this.owners.get(id)?.drop?.(`No controls for tick ${tick} in ${AGENT_TIMEOUT_MS / 1000} s (fast training).`);
                this.leave(id);
            }
        }, AGENT_TIMEOUT_MS);
    }

    private clearWait(): void {
        if (this.waitTimer) clearTimeout(this.waitTimer);
        this.waitTimer = null;
        this.waiting.clear();
    }

    // The next step, after the current I/O (never inside a message handler).
    // No step happened (the session is finished) → look again a bit later.
    private scheduleStep(): void {
        this.clearWait();
        if (this.stepPending) return;
        this.stepPending = true;
        setImmediate(() => {
            this.stepPending = false;
            if (!this.game.isRunning()) return;
            const before = this.game.tick;
            this.game.step();
            if (this.game.tick === before) {
                this.stepPending = true;
                setTimeout(() => { this.stepPending = false; if (this.game.isRunning()) this.scheduleStep(); }, IDLE_RETRY_MS);
            }
        });
    }

    public has(ownerId: string): boolean {
        return this.owners.has(ownerId);
    }

    // Controls for some of the owner's cars; other car ids are ignored.
    public setControls(ownerId: string, carId: string, c: CarControls): void {
        const owner = this.owners.get(ownerId);
        if (!owner || !owner.carIds.includes(carId)) return;
        this.game.setControls(carId, { ...c, restart: false });
    }

    // An agent's controls answering the state at its `tick` (other car ids
    // are ignored). Real time: the round trip of that state. With an input
    // delay they drive from tick + inputDelay: queued until then; that tick
    // is now → set now (on time); already past → set now, counted late. A
    // tick it wasn't sent (since its last restart / join, or older than
    // SENT_KEEP_MS) → set now, untimed. Fast training: set now, as before.
    // A paused car (with a delay, timed): an answer to a state from before
    // its pause is always queued (it drives after the resume, see setPaused);
    // one to a state after its pause is ignored (the car wasn't in it).
    public agentControls(ownerId: string, tick: number, cars: { carId: string; controls: CarControls }[]): void {
        const owner = this.owners.get(ownerId);
        if (!owner) return;
        const own = cars.filter(c => owner.carIds.includes(c.carId));
        const sent = this.fast ? undefined : owner.sentAt?.get(tick);
        if (sent !== undefined) owner.rttMs = Math.round((performance.now() - sent) * 10) / 10;
        const delay = owner.inputDelay ?? 0;
        if (sent !== undefined && delay > 0 && owner.tickBase !== undefined) {
            const stateTick = owner.tickBase + tick;
            const due = stateTick + delay;
            if (due < this.game.tick) owner.late = (owner.late ?? 0) + 1;
            for (const c of own) {
                const pausedAt = owner.pausedAt?.get(c.carId);
                if (pausedAt !== undefined && stateTick > pausedAt) continue;
                if (due > this.game.tick || pausedAt !== undefined) owner.queue!.push({ due, carId: c.carId, controls: c.controls });
                else this.game.setControls(c.carId, { ...c.controls, restart: false });
            }
            return;
        }
        for (const c of own) this.game.setControls(c.carId, { ...c.controls, restart: false });
    }

    // After a step: queued controls whose tick has come drive from now (in
    // tick order; one car twice → the later tick, same tick → the later one).
    // A paused car's entries wait for its resume.
    private applyDueControls(): void {
        for (const o of this.owners.values()) {
            if (!o.queue?.length) continue;
            const isDue = (q: QueuedControls) => q.due <= this.game.tick && !o.pausedAt?.has(q.carId);
            const due = o.queue.filter(isDue).sort((a, b) => a.due - b.due);
            if (due.length === 0) continue;
            o.queue = o.queue.filter(q => !isDue(q));
            for (const q of due) this.game.setControls(q.carId, { ...q.controls, restart: false });
        }
    }

    // Queued controls for these cars are dropped (restart, nextStage: they
    // were meant for what came before).
    private dropQueued(owner: Owner, carIds: string[]): void {
        if (owner.queue?.length) owner.queue = owner.queue.filter(q => !carIds.includes(q.carId));
    }

    public ownCarIds(ownerId: string): string[] {
        return this.owners.get(ownerId)?.carIds ?? [];
    }

    // Restart some of the owner's own cars (other car ids are ignored);
    // nobody else is touched; a car listed twice → the last one. `controls`
    // (agents): set at once — what the car drives with until the owner's
    // first answer after the restart (not set → its last ones). Returns the
    // cars restarted.
    public restart(ownerId: string, cars: { carId: string; start: RestartStart; controls?: CarControls }[]): string[] {
        const owned = new Set(this.ownCarIds(ownerId));
        const restarts = new Map(cars.filter(c => owned.has(c.carId)).map(c => [c.carId, c]));
        const own = [...restarts.keys()];
        if (own.length === 0) return [];
        this.game.restartCars([...restarts.values()].map(({ carId, start }) => ({ carId, start })));
        for (const { carId, controls } of restarts.values()) {
            if (controls) this.game.setControls(carId, { ...controls, restart: false });
        }
        this.pendingRestarts.push({ ownerId, carIds: own });
        const owner = this.owners.get(ownerId)!;
        owner.tickReset = true;
        // Its ticks start again: answers to the states before are applied at
        // once, untimed (they can't be told from the new ticks).
        this.dropQueued(owner, own);
        owner.sentAt?.clear();
        return own;
    }

    // Pause / resume some of the owner's own cars (other car ids are
    // ignored). A resume sends the owner its state after the next step, then
    // every stateMs — the new `stateMs` / `inputDelay` if given (checked by
    // the caller; set only when a car actually resumed). Pausing keeps the
    // cars' queued controls; the resume moves them on by the ticks the car
    // was paused (it drives them at the same steps of its own as without the
    // pause) and sets what is due now. A new inputDelay (different) drops the
    // queued controls of the owner's paused cars instead (timed for the old
    // one). Returns whether any car changed.
    public setPaused(ownerId: string, carIds: string[], paused: boolean, settings: { stateMs?: number; inputDelay?: number } = {}): boolean {
        const owner = this.owners.get(ownerId);
        if (!owner) return false;
        let changed = false;
        const own = owner.carIds.filter(id => carIds.includes(id));
        const pausedAt = owner.pausedAt ??= new Map();
        const resumed: { carId: string; ticks: number }[] = [];
        for (const id of own) {
            const player = this.game.players.get(id);
            if (!player || player.paused === paused) continue;
            player.paused = paused;
            changed = true;
            if (paused) pausedAt.set(id, this.game.tick);
            else {
                owner.stateNow = true;
                resumed.push({ carId: id, ticks: this.game.tick - (pausedAt.get(id) ?? this.game.tick) });
            }
        }
        if (!changed || paused) return changed;
        if (settings.stateMs !== undefined) owner.stateMs = settings.stateMs;
        if (settings.inputDelay !== undefined && settings.inputDelay !== (owner.inputDelay ?? 0)) {
            this.dropQueued(owner, [...pausedAt.keys()]);
            owner.inputDelay = settings.inputDelay;
        }
        for (const { carId, ticks } of resumed) {
            pausedAt.delete(carId);
            for (const q of owner.queue ?? []) if (q.carId === carId) q.due += ticks;
        }
        this.applyDueControls();
        return changed;
    }

    // Where this client is in the session: race → the lobby's one shared
    // progress (once through); training → its own, made on first join
    // (`repeat` true = endless, else once through), kept for a rejoin (its
    // repeat with it).
    public progressFor(ownerId: string, repeat?: boolean): SessionProgress {
        if (this.game.session.mode === 'race') return this.game.progress;
        let progress = this.progresses.get(ownerId);
        if (!progress) {
            progress = new SessionProgress(this.game.session, repeat === true);
            this.progresses.set(ownerId, progress);
        }
        return progress;
    }

    // `ownerId` leaves the stage (completed or skipped). Race: every car in
    // the lobby moves on; training: only this client's cars.
    public nextStage(ownerId: string, completed: boolean): void {
        const engine = this.game.getEngine();
        if (!engine || !this.owners.has(ownerId)) return;
        const progress = this.progressFor(ownerId);
        const before = progress.currentStage;
        engine.nextStage(progress, completed);
        if (progress.currentStage !== before || progress.repeat) {
            for (const o of this.ownersOn(progress)) {
                this.dropQueued(o, o.carIds); // meant for the stage before
                // With an input delay: idle until its first answer on this
                // stage takes over (not its last controls from the old one).
                if (!this.fast && (o.inputDelay ?? 0) > 0) for (const carId of o.carIds) this.game.setControls(carId, { ...IDLE_CONTROLS, restart: false });
                if (o.kind === 'agent') o.send({ ns: 'evt:agent', action: 'stage', data: { stage: this.stageInfo(o.id) } });
            }
        }
    }

    // The clients on a progress (race: everyone; training: one).
    private ownersOn(progress: SessionProgress): Owner[] {
        return [...this.owners.values()].filter(o => this.progressFor(o.id) === progress);
    }

    // Watch the lobby: the render track now, then the frames (a driver
    // every step, others at 10/s).
    public watch(viewerId: string, follow: Follow | null, send: Send, driver = false): void {
        const carOwner = follow && 'car' in follow ? this.members.get(follow.car)?.ownerId ?? null : null;
        const viewer: Viewer = { follow, carOwner, trackKey: null, timesSent: null, carId: null, driver, send };
        this.viewers.set(viewerId, viewer);
        this.updateEmpty();
        this.sendTrackIfNew(viewer);
    }

    public unwatch(viewerId: string): void {
        this.viewers.delete(viewerId);
        this.updateEmpty();
    }

    // The race stops for good (the lobby is being deleted).
    public close(): void {
        this.game.stop();
        this.clearWait();
        this.incidents?.close();
    }

    private updateEmpty(): void {
        const empty = this.owners.size === 0 && this.viewers.size === 0;
        if (!empty) this.emptySince = null;
        else this.emptySince ??= Date.now();
    }

    public isEmpty(): boolean {
        return this.owners.size === 0;
    }

    // The stage this client is on now.
    public stageInfo(ownerId: string): StageInfo {
        return this.stageInfoAt(this.progressFor(ownerId).currentStage);
    }

    private stageInfoAt(index: number): StageInfo {
        const stage = this.game.session.stages[index];
        const track: Track = stage.track;
        return { index, track: track.name, layout: track.layoutName, loop: track.isLoop, laps: stage.stageLaps };
    }

    // The members with the stage each car is on now.
    private memberList(): LobbyMember[] {
        return [...this.members.values()].map(m => ({ ...m, stage: this.game.players.get(m.carId)?.currentStageId ?? 0 }));
    }

    // Once: push state after every step, announce restarts and the end.
    private wireEngine(): void {
        const engine = this.game.getEngine();
        if (!engine || this.wired) return;
        this.wired = true;
        engine.on('stepped', () => {
            this.resetTicks();
            this.applyDueControls();
            this.announceRestarts();
            // Fast training: wait for every agent's answer to this state.
            if (this.fast) this.armWait();
            for (const player of this.game.players.values()) {
                this.splits.sample(player);
                this.timeSectors(player, this.splits.current(player));
            }
            this.pushState();
            this.pushFrames();
            if (this.incidents && this.game.tick % SAMPLE_TICKS === 0) {
                this.incidents.sample(this.game.tick, this.game.players.values(), carId => {
                    const m = this.members.get(carId);
                    return m ? { client: m.client, kind: m.kind, kart: m.kart } : null;
                });
            }
            // Someone changed stage (nextStage, auto-advance) → members again.
            if (this.membersMoved()) this.broadcastMembers();
        });
        engine.on('lapCompleted', ({ playerId, lapTime }) => this.recordLap(playerId, lapTime));
        engine.on('sessionCompleted', ({ playerId, stageTimes, totalTime }) => {
            // Only the clients on the progress that just completed.
            const progress = this.game.players.get(playerId)?.progress;
            if (!progress) return;
            for (const o of this.ownersOn(progress)) {
                if (o.kind === 'agent') o.send({ ns: 'evt:agent', action: 'completed' });
                else o.send({ ns: 'evt:player', action: 'completed', data: { stageTimes, totalTime } });
            }
        });
    }

    // Clients that joined or restarted since the last step: this step is
    // their tick 0.
    private resetTicks(): void {
        for (const o of this.owners.values()) {
            if (!o.tickReset) continue;
            o.tickBase = this.game.tick;
            o.tickReset = false;
            o.sentAt?.clear();
        }
    }

    // One step has run since these cars were restarted: tell their agents.
    private announceRestarts(): void {
        for (const { ownerId, carIds } of this.pendingRestarts) {
            const o = this.owners.get(ownerId);
            if (o?.kind === 'agent') o.send({ ns: 'evt:agent', action: 'restarted', data: { carIds } });
        }
        this.pendingRestarts = [];
    }

    // A lap (or a one-way run) is done: the world record for its track,
    // layout and kart if it beats it (not in fast lobbies), and the session
    // best for its stage and kart if it's faster.
    private recordLap(carId: string, seconds: number): void {
        const player = this.game.players.get(carId);
        const member = this.members.get(carId);
        const lapTime = Math.round(seconds * 1000) / 1000;
        if (!player || !member || !(lapTime > 0)) return;
        const splits = this.splits.finish(carId, lapTime);
        this.timeSectors(player, splits); // its last sectors (before a new WR replaces the reference)
        const track = player.progress.stage().track;
        if (!this.fast) offerLap(track.name, track.layoutId, member.kart, { name: member.name, client: member.client, lapTime }, splits);
        let karts = this.fastest.get(player.currentStageId);
        if (!karts) this.fastest.set(player.currentStageId, karts = new Map());
        const best = karts.get(member.kart);
        if (best && best.entry.lapTime <= lapTime) return;
        karts.set(member.kart, { entry: { carId, name: member.name, client: member.client, ownerId: member.ownerId, lapTime }, splits });
    }

    // Players: every tick. Agents: every tick in fast training, else when
    // their schedule says so (more than one interval behind → again from now).
    // Each with its own tick (from its join / last restart).
    private pushState(): void {
        const now = performance.now();
        for (const o of this.owners.values()) {
            if (o.kind === 'agent' && !this.fast) {
                const stateMs = o.stateMs ?? STATE_MS.default;
                if (o.stateNow) o.nextState = now; // resumed: now, the schedule from here
                o.stateNow = false;
                if (now < (o.nextState ?? 0)) continue;
                o.nextState = (o.nextState ?? now) + stateMs;
                if (o.nextState <= now) o.nextState = now + stateMs;
            }
            // Paused cars are left out until resumed.
            const states = o.carIds.flatMap(carId => {
                const player = this.game.players.get(carId);
                return player && !player.paused ? [{ carId, ...buildGameState(player) }] : [];
            });
            const tick = this.game.tick - (o.tickBase ?? this.game.tick);
            if (o.kind === 'agent' && !this.fast) {
                // When each state went out (its answer's round trip).
                const sentAt = o.sentAt ??= new Map();
                sentAt.set(tick, now);
                for (const [t, at] of sentAt) {
                    if (now - at <= SENT_KEEP_MS) break;
                    sentAt.delete(t);
                }
                o.send({ ns: 'evt:agent', action: 'state', data: { tick, cars: states, timing: { rttMs: o.rttMs ?? null, late: o.late ?? 0 } } });
            } else if (o.kind === 'agent') o.send({ ns: 'evt:agent', action: 'state', data: { tick, cars: states } });
            else if (states[0]) o.send({ ns: 'evt:player', action: 'state', data: { tick, car: states[0] } });
        }
    }

    // What a viewer sees: a stage, and the car it follows on it (null =
    // none on the track → no HUD).
    // - follow a client (default: the first): that client's stage; its
    //   front car (`front`) that isn't crashed (colliding) or paused — a crash
    //   moves on to the next in line, back when it's free and ahead again.
    //   All crashed → the car shown last. None running (finished, waiting
    //   for nextStage) → stay on its stage. The client left → the first
    //   client.
    // - follow a stage: that stage; the leader on it (`front`).
    // - follow a car: that car on its stage, crashed or paused too; none
    //   while it's finished (its stage stays). Gone from the lobby → its
    //   client as above (`carOwner`), else the first client.
    // Front = more laps done, then less of the lap left (lapDistance); still
    // behind the start line (all at 1) → nearer to it.
    // `kart` (whose lap records are shown): the followed car's — a followed
    // client's first car when none runs.
    private view(viewer: Viewer): { stage: number; player: Player | null; ownerId: string | null; kart: string | null } {
        const kartOf = (carId: string | undefined) => (carId && this.members.get(carId)?.kart) || null;
        const onTrack = (p: Player | undefined): p is Player => !!p && !p.isStageCompleted(p.stage());
        const position = (p: Player) => {
            const track = p.progress.stage().track;
            const toStart = fromPixelsToMeters(p.leadIn(track)) - p.stage().completedMeters;
            return { laps: p.stage().lapsCompleted, left: p.lapDistance(track), toStart };
        };
        const ahead = (a: ReturnType<typeof position>, b: ReturnType<typeof position>) =>
            a.laps !== b.laps ? a.laps > b.laps : a.left !== b.left ? a.left < b.left : a.toStart < b.toStart;
        const front = (players: Iterable<Player>): Player | null => {
            let lead: { p: Player; at: ReturnType<typeof position> } | null = null;
            for (const p of players) {
                const at = position(p);
                if (!lead || ahead(at, lead.at)) lead = { p, at };
            }
            return lead?.p ?? null;
        };
        if (viewer.follow && 'stage' in viewer.follow) {
            const stage = Math.max(0, Math.min(this.game.session.stages.length - 1, viewer.follow.stage));
            const leader = front([...this.game.players.values()].filter(p => p.currentStageId === stage && onTrack(p)));
            return { stage, player: leader, ownerId: leader ? this.members.get(leader.id)?.ownerId ?? null : null, kart: kartOf(leader?.id) };
        }
        if (viewer.follow && 'car' in viewer.follow) {
            const car = this.game.players.get(viewer.follow.car);
            const member = this.members.get(viewer.follow.car);
            if (car && member) {
                const shown = onTrack(car) ? car : null;
                viewer.carId = shown?.id ?? null;
                return { stage: car.currentStageId, player: shown, ownerId: member.ownerId, kart: member.kart };
            }
        }
        const want = viewer.follow && 'client' in viewer.follow ? viewer.follow.client
            : viewer.follow && 'car' in viewer.follow ? viewer.carOwner : null;
        const owners = [...this.owners.values()];
        const owner = owners.find(o => o.id === want) ?? owners[0];
        if (!owner) return { stage: this.game.progress.currentStage, player: null, ownerId: null, kart: null };
        const cars = owner.carIds.map(id => this.game.players.get(id)).filter(onTrack);
        const running = front(cars.filter(p => !p.car.hasCollision && !p.paused))
            ?? cars.find(p => p.id === viewer.carId)
            ?? front(cars);
        viewer.carId = running?.id ?? null;
        return { stage: this.progressFor(owner.id).currentStage, player: running, ownerId: owner.id, kart: kartOf(running?.id ?? owner.carIds[0]) };
    }

    // The watched layout changed (or first watch) → send its render track.
    private sendTrackIfNew(viewer: Viewer, stage = this.view(viewer).stage): string {
        const track = renderTrack(this.game.session.stages[stage].track);
        if (viewer.trackKey !== track.key) {
            viewer.trackKey = track.key;
            viewer.send({ ns: 'evt:view', action: 'track', data: track });
        }
        return track.key;
    }

    // The lap records the viewer sees (its stage + the followed kart; no WR
    // in a fast lobby): sent when they differ from what it has (another
    // stage or kart, a new record).
    private sendTimesIfNew(viewer: Viewer, stage: number, kart: string | null): void {
        const best = kart ? this.fastest.get(stage)?.get(kart) : undefined;
        const session = best?.entry ?? null;
        const track = this.game.session.stages[stage].track;
        const wr = kart ? worldRecord(track.name, track.layoutId, kart) : null;
        const wrSplits = !this.fast && wr && kart ? worldRecordSplits(track.name, track.layoutId, kart) : null;
        const sectors = sessionSectors(track, best?.splits ?? null, wrSplits);
        const data = this.fast
            ? { stage, kart, session, sessionSectors: sectors }
            : { stage, kart, session, wr, wrSectors: wrSectorTimes(track, wrSplits), sessionSectors: sectors };
        const sent = JSON.stringify(data);
        if (viewer.timesSent === sent) return;
        viewer.timesSent = sent;
        viewer.send({ ns: 'evt:view', action: 'times', data });
    }

    private pushFrames(): void {
        // Fast training (agents only, no drivers watch): by real time.
        if (this.fast) {
            const now = performance.now();
            if (now - this.lastFrames < VIEW_FRAME_MS) return;
            this.lastFrames = now;
        }
        const due = [...this.viewers.values()].filter(v => this.fast || v.driver || this.game.tick % VIEW_FRAME_TICKS === 0);
        if (due.length === 0) return;
        const engine = this.game.getEngine();
        if (!engine) return;
        const cars: RenderCar[] = engine.renderCars();
        // What viewers share is written once per frame: the cars of a stage
        // (most of a frame) and the deltas of a stage + kart. Nothing in the
        // lobby changes between two viewers here.
        const carsText = new Map<number, string>();
        const deltasText = new Map<string, string>();
        for (const viewer of due) {
            const view = this.view(viewer);
            const key = this.sendTrackIfNew(viewer, view.stage);
            this.sendTimesIfNew(viewer, view.stage, view.kart);
            let stageCars = carsText.get(view.stage);
            if (stageCars === undefined) {
                // Only the cars on the watched stage (others are on other tracks).
                stageCars = json(cars.filter(c => this.game.players.get(c.id)?.currentStageId === view.stage));
                carsText.set(view.stage, stageCars);
            }
            // Player mode's own viewer shows no lap records; no kart → none.
            let deltas = '[]';
            if (!viewer.driver && view.kart) {
                const deltasKey = `${view.stage}:${view.kart}`;
                deltas = deltasText.get(deltasKey) ?? json(this.deltas(view.stage, view.kart));
                deltasText.set(deltasKey, deltas);
            }
            const followed = { carId: view.player?.id ?? null, ownerId: view.ownerId, stage: view.stage, kart: view.kart };
            const hud = view.player ? this.hud(view.player) : null;
            const sectors = viewer.driver || !view.player ? null : this.sectors.view(view.player);
            // As JSON.stringify({ ns, action, data: { tick, key, cars,
            // followed, hud, deltas, sectors } }) wrote it.
            viewer.send(VIEW_FRAME, `{"ns":"evt:view","action":"frame","data":{"tick":${json(this.game.tick)},"key":${json(key)},"cars":${stageCars},"followed":${json(followed)},"hud":${json(hud)},"deltas":${deltas},"sectors":${json(sectors)}}}`);
        }
    }

    // The live delta of every car of `kart` on `stage`, ahead first, "–"
    // (null) last: against the session best's splits, else the WR's (not in
    // a fast lobby); null when the car isn't in a timed lap (before the
    // line, crashed, paused, finished) or there's no reference. wrPace = the
    // projected lap (the reference lap's time + the delta) beats the WR —
    // one reference for both, so WR pace (WR ≤ session best) is always
    // session best pace too; with the WR as the reference: delta < 0.
    private deltas(stage: number, kart: string | null): LapDelta[] {
        if (!kart) return [];
        const track = this.game.session.stages[stage].track;
        const wr = this.fast ? null : worldRecord(track.name, track.layoutId, kart);
        const wrSplits = wr ? worldRecordSplits(track.name, track.layoutId, kart) : null;
        const best = this.fastest.get(stage)?.get(kart);
        const [reference, referenceLap] = best?.splits ? [best.splits, best.entry.lapTime] : [wrSplits, wr?.lapTime ?? null];
        const rows: LapDelta[] = [];
        for (const m of this.members.values()) {
            const player = this.game.players.get(m.carId);
            if (m.kart !== kart || !player || player.currentStageId !== stage) continue;
            const timed = !player.car.hasCollision && !player.paused;
            const delta = timed ? this.splits.delta(player, reference) : null;
            const wrPace = delta !== null && wr !== null && referenceLap !== null && referenceLap + delta < wr.lapTime;
            rows.push({ carId: m.carId, ownerId: m.ownerId, name: m.name, client: m.client, color: player.color, delta, wrPace });
        }
        return rows.sort((a, b) => (a.delta ?? Infinity) - (b.delta ?? Infinity) || a.name.localeCompare(b.name));
    }

    // The car's sectors just finished (its splits so far, or a finished
    // lap's), against the WR lap's splits (none in a fast lobby).
    private timeSectors(player: Player, splits: Splits | null): void {
        const kart = this.members.get(player.id)?.kart;
        if (!kart || !splits) return;
        const track = player.progress.stage().track;
        this.sectors.update(player, kart, splits, this.fast ? null : worldRecordSplits(track.name, track.layoutId, kart));
    }

    // The followed car's HUD (as the App's StatsBox + steering wheel showed).
    private hud(player: Player): HudStats {
        const stage = player.stage();
        return {
            speed: player.car.speed,
            angle: player.car.angle,
            x: player.car.x,
            y: player.car.y,
            hasCollision: player.car.hasCollision,
            lapTime: player.lapTime(),
            stageTime: stage.stageTime,
            sector: player.mainSector(player.progress.stage().track),
            completedLaps: stage.lapsCompleted,
            steeringAngle: player.car.steeringAngle,
            forward: player.car.controls.forward,
            backward: player.car.controls.backward,
            brake: player.car.controls.brake,
        };
    }

    // Whether the members or their stages differ from the ones last sent
    // (after every step: no lists or strings built for it).
    private membersMoved(): boolean {
        if (this.memberStages.length !== this.members.size) return true;
        let i = 0;
        for (const m of this.members.values()) {
            const sent = this.memberStages[i++];
            if (sent.carId !== m.carId || sent.stage !== (this.game.players.get(m.carId)?.currentStageId ?? 0)) return true;
        }
        return false;
    }

    // One message, the same text to every owner and viewer.
    private broadcastMembers(): void {
        const members = this.memberList();
        this.memberStages = members.map(m => ({ carId: m.carId, stage: m.stage }));
        const message: Message = { ns: 'evt:lobby', action: 'members', data: { lobbyId: this.id, members } };
        const text = JSON.stringify(message);
        for (const o of this.owners.values()) o.send(message, text);
        for (const v of this.viewers.values()) v.send(message, text);
    }
}
