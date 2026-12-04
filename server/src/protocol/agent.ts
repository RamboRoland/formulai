import type { Envelope } from './envelope';
import type { GameState } from './state';


// Where a stage is raced.
export type StageInfo = { index: number; track: string; layout: string; loop: boolean; laps: number };

// One car's controls. forward (gas), backward (reverse), brake: 0 (off) .. 1
// (fully pressed); true / false are taken as 1 / 0. steering: -1 (full
// left) .. 1 (full right) × the car's steering lock.
export type CarControls = { forward: number; backward: number; steering: number; brake: number };

// Join a lobby with one or more cars. `token` rejoins later as the same
// agent with the same cars (req:agent/rejoin, phase 4). name: the client's
// name, shown to viewers (up to 40 characters; not set / empty → "agent
// <first 6 of its id>"). stateMs: get the state every this many ms of real
// time (whole number 16–1000, default 150); ignored in fast training
// (every tick). repeat (training lobbies): true = endless (every stage
// completed → stage 1 again, never completed), false / not set = once
// through. Race lobbies: always once through (one shared progress).
// inputDelay: your controls for the state at tick T drive from tick T +
// inputDelay (whole ticks 1–60; 0 / not set = off: they drive from the
// step after they arrive). Every action then lasts the same game time
// whatever the network does; an answer that comes after its tick drives
// from the next step and counts as late (`timing.late`). Ignored in fast
// training (lockstep is exact already).
export type ReqAgentJoin = Envelope<'req:agent', 'join', { lobbyId: string; name?: string; cars: { name: string; kart: string }[]; stateMs?: number; repeat?: boolean; inputDelay?: number }>;
export type ResAgentJoin = Envelope<'res:agent', 'join', {
    agentId: string;
    token: string;
    cars: { carId: string; name: string; kart: string }[];
    stateMs: number | null; // null = fast training (every tick)
    repeat: boolean; // the one used (a rejoin keeps the join's)
    inputDelay: number; // ticks, 0 = off (always 0 in fast training)
}>;
export type ResAgentJoinError = Envelope<'res:agent', 'joinError', { reason: string }>;
// stateMs, inputDelay: as in join; not set → the ones from before.
export type ReqAgentRejoin = Envelope<'req:agent', 'rejoin', { token: string; stateMs?: number; inputDelay?: number }>;
export type ReqAgentLeave = Envelope<'req:agent', 'leave'>;

// The race: the server pushes the state of the agent's own cars every
// stateMs (fast training: every tick, and waits for the answer); the agent
// answers with controls (for that tick). `tick` is the agent's own: 0 at
// the first step after its join / rejoin / a restart (req:agent/restart,
// any of its cars), +1 per step — not the lobby's age.
export type EvtAgentStart = Envelope<'evt:agent', 'start', { stage: StageInfo }>;
// `timing` (not in fast training): rttMs = the last answered state's round
// trip (state sent → controls with its tick in), ms, null before the first;
// late = answers that came after their tick + inputDelay since this join /
// rejoin (only counted with an input delay).
export type AgentTiming = { rttMs: number | null; late: number };
export type EvtAgentState = Envelope<'evt:agent', 'state', { tick: number; cars: (GameState & { carId: string })[]; timing?: AgentTiming }>;
export type ReqAgentControls = Envelope<'req:agent', 'controls', { tick: number; cars: (CarControls & { carId: string })[] }>;

// Decisions: restart some of your OWN cars (other ids are ignored; nobody
// else is touched; `restarted` lists the cars restarted, after one step);
// leave the stage (completed or skipped).
// Each restarted car: `startPosition` 'grid' (default) = its grid box, 'random'
// = a random point on the route facing the direction of travel (loop
// layouts; one-way → the grid box); nothing counts until it crosses the
// start line. `startSpeed` 0..1 of maxSpeed (default 0), rolling straight
// from the random place; in the grid box always 0. `controls` (optional,
// as in req:agent/controls): what the car drives with from the restart on,
// set at once (also with an input delay) until your first answer after
// the restart takes over; not set → it keeps its last controls.
export type RestartPosition = 'grid' | 'random';
export type RestartCar = { carId: string; startPosition?: RestartPosition; startSpeed?: number; controls?: CarControls };
export type ReqAgentRestart = Envelope<'req:agent', 'restart', { cars: RestartCar[] }>;
export type EvtAgentRestarted = Envelope<'evt:agent', 'restarted', { carIds: string[] }>;
// With an input delay, the cars that move on start with idle controls (no
// gas, brake or steering) until your first answer after it takes over.
export type ReqAgentNextStage = Envelope<'req:agent', 'nextStage', { completed: boolean }>;

// Pause some of your OWN cars in place (other ids are ignored): frozen —
// no physics, no lap clock, no car.tick; every value kept — and left out of
// evt:agent/state until resumed. Viewers see them grey. Restart / nextStage
// respawn a paused car but it stays paused. Resume: it carries on exactly
// where it was; after the next step the agent gets evt:agent/state at once
// (its stateMs schedule continues from then). Resume's `stateMs` (optional,
// as in join): the agent's new interval from then on (a rejoin without
// stateMs keeps it) — set only when a listed car was paused; a bad one →
// evt:system/error and nothing resumes. `inputDelay` (optional, as in
// join) the same way. Input delay: pausing keeps a car's controls still
// waiting for their tick (answers to states from before the pause too;
// later ones are ignored for it); the resume moves them on by the paused
// ticks (a different inputDelay drops them instead). Fast training: still answer every tick (all cars paused →
// cars: []).
export type ReqAgentPause = Envelope<'req:agent', 'pause', { carIds: string[] }>;
export type ReqAgentResume = Envelope<'req:agent', 'resume', { carIds: string[]; stateMs?: number; inputDelay?: number }>;
export type EvtAgentStage = Envelope<'evt:agent', 'stage', { stage: StageInfo }>;
export type EvtAgentCompleted = Envelope<'evt:agent', 'completed'>;

export type AgentMessage =
    | ReqAgentJoin | ResAgentJoin | ResAgentJoinError | ReqAgentRejoin | ReqAgentLeave
    | EvtAgentStart | EvtAgentState | ReqAgentControls
    | ReqAgentRestart | EvtAgentRestarted | ReqAgentNextStage | EvtAgentStage | EvtAgentCompleted
    | ReqAgentPause | ReqAgentResume;
