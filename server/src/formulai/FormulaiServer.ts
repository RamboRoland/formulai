import { randomBytes } from 'crypto';
import { steeringTable } from "../game/cars/steeringTable";
import { brakeTable } from "../game/cars/brakeTable";
import type { WebSocket } from 'ws';
import type { CarControls, Message, SessionDefinition } from '../protocol';
import { INPUT_DELAY, Lobby, STATE_MS, type MessageHead } from './Lobby';
import { config } from '../config';
import { validateSession } from '../sessionStore';
import type { SessionJSON } from '../game/sessions/types';
import { GRID_START, type RestartStart } from '../game/Player';

// Max length of an agent's client name.
const MAX_CLIENT_NAME = 40;
// How often empty lobbies are looked for (ms).
const SWEEP_MS = 1000;
// A client that reads slower than the server sends: what waits for it piles
// up in the server's memory (ws.bufferedAmount, bytes) — a busy trainer did
// that until the Droplet killed the server (.claude/tasks/server-memory.md).
// Past SKIP_BYTES its states and viewer frames are skipped (each is a fresh
// snapshot; the next one replaces it), everything else still goes; past
// STUCK_BYTES the connection is closed (its cars leave; a token rejoins).
const SKIP_BYTES = 1024 * 1024;
const STUCK_BYTES = 16 * 1024 * 1024;
const SKIPPABLE = new Set(['evt:agent/state', 'evt:player/state', 'evt:view/frame']);

// What a token rejoins: the same agent with the same cars in that lobby
// (its client name, and the state interval it last asked for).
type AgentRecord = { lobbyId: string; agentId: string; client: string; cars: { carId: string; name: string; kart: string }[]; stateMs: number; repeat?: boolean; inputDelay: number };

type Connection = {
    id: string;
    ws: WebSocket;
    agent: { id: string; lobby: Lobby } | null;
    player: { id: string; lobby: Lobby } | null;
    watching: Lobby | null;
};

const newId = (bytes = 5): string => randomBytes(bytes).toString('hex');
const validStateMs = (ms: unknown): ms is number => Number.isInteger(ms) && (ms as number) >= STATE_MS.min && (ms as number) <= STATE_MS.max;
const STATE_MS_ERROR = `"stateMs" must be a whole number of ms, ${STATE_MS.min}–${STATE_MS.max}.`;
const validInputDelay = (ticks: unknown): ticks is number => Number.isInteger(ticks) && (ticks as number) >= INPUT_DELAY.min && (ticks as number) <= INPUT_DELAY.max;
const INPUT_DELAY_ERROR = `"inputDelay" must be a whole number of ticks, ${INPUT_DELAY.min}–${INPUT_DELAY.max} (0 = off).`;

// Steering -1..1 (anything else → 0); the pedals 0..1 (toPedal).
function toCarControls(c: any): CarControls {
    const s = c?.steering;
    return {
        forward: toPedal(c?.forward),
        backward: toPedal(c?.backward),
        steering: typeof s === 'number' && Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0,
        brake: toPedal(c?.brake),
    };
}

// A pedal 0..1: a number is clamped, true / false (older agents) → 1 / 0,
// anything else → 0.
function toPedal(v: unknown): number {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
    return v === true ? 1 : 0;
}

// A restart's start: startPosition 'random' or else the grid; startSpeed 0..1
// (anything else → 0).
function toRestartStart(c: any): RestartStart {
    const s = c?.startSpeed;
    return {
        position: c?.startPosition === 'random' ? 'random' : 'grid',
        speed: typeof s === 'number' && Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : 0,
    };
}

// The `formulai` WebSocket protocol (protocol/): lobbies, agents, players.
// What a connection may do follows from what it joined: an agent drives its
// own cars, a player its one car, a viewer watches a lobby.
export class FormulaiServer {
    private readonly lobbies = new Map<string, Lobby>();
    private readonly connections = new Map<string, Connection>();
    // Agent tokens (valid until their lobby is deleted).
    private readonly tokens = new Map<string, AgentRecord>();

    public constructor() {
        setInterval(() => this.sweepLobbies(), SWEEP_MS).unref();
    }

    // Delete lobbies nobody needs: a single-player lobby (autoAdvance) once
    // its player is gone; any lobby nobody has driven in or watched for
    // config.emptyLobbySeconds. Its race stops; its tokens stop working.
    private sweepLobbies(): void {
        const now = Date.now();
        for (const [id, lobby] of this.lobbies) {
            const singlePlayerGone = lobby.autoAdvance && lobby.hadDriver && lobby.isEmpty();
            const longEmpty = lobby.emptySince !== null && now - lobby.emptySince >= config.emptyLobbySeconds * 1000;
            if (!singlePlayerGone && !longEmpty) continue;
            this.deleteLobby(id, singlePlayerGone ? 'single player left' : `empty ${config.emptyLobbySeconds} s`);
        }
    }

    // Remove a lobby (nobody drives in it): its race stops, its tokens stop
    // working, its viewers stop watching.
    private deleteLobby(id: string, why: string): void {
        const lobby = this.lobbies.get(id);
        if (!lobby) return;
        lobby.close();
        this.lobbies.delete(id);
        for (const [token, record] of this.tokens) if (record.lobbyId === id) this.tokens.delete(token);
        for (const conn of this.connections.values()) {
            if (conn.watching === lobby) {
                lobby.unwatch(conn.id);
                conn.watching = null;
            }
        }
        console.log(`Lobby ${id} deleted (${why}).`);
    }

    public handleConnection(ws: WebSocket): void {
        const conn: Connection = { id: newId(), ws, agent: null, player: null, watching: null };
        this.connections.set(conn.id, conn);
        ws.on('message', raw => {
            let message: any;
            try {
                message = JSON.parse(String(raw));
            } catch {
                this.send(conn, { ns: 'evt:system', action: 'error', data: { reason: 'Not JSON.' } });
                return;
            }
            try {
                this.handle(conn, message);
            } catch (err) {
                console.error(`[formulai ${conn.id}]`, err);
                this.send(conn, { ns: 'evt:system', action: 'error', data: { reason: err instanceof Error ? err.message : String(err), ns: message?.ns, action: message?.action } });
            }
        });
        ws.on('close', () => {
            this.leaveAll(conn);
            this.connections.delete(conn.id);
        });
        this.send(conn, { ns: 'evt:system', action: 'welcome', data: { clientId: conn.id } });
    }

    private handle(conn: Connection, m: { ns?: string; action?: string; data?: any }): void {
        const d = m.data ?? {};
        switch (`${m.ns}/${m.action}`) {
            // ---- lobby
            case 'req:lobby/list':
                this.send(conn, { ns: 'res:lobby', action: 'list', data: { lobbies: [...this.lobbies.values()].map(l => l.summary()) } });
                return;
            case 'req:lobby/create':
                this.createLobby(conn, d.session, d.autoAdvance === true, d.fast === true);
                return;
            case 'req:lobby/delete': {
                // Anyone, but only an empty lobby (viewers don't count).
                const lobby = this.lobbies.get(String(d.lobbyId));
                const reason = !lobby ? `No lobby "${d.lobbyId}".`
                    : !lobby.isEmpty() ? `Lobby ${lobby.id} has clients driving in it.` : null;
                if (reason) {
                    this.send(conn, { ns: 'res:lobby', action: 'deleteError', data: { reason } });
                    return;
                }
                this.deleteLobby(lobby!.id, 'by request');
                this.send(conn, { ns: 'res:lobby', action: 'delete', data: { lobbyId: lobby!.id } });
                return;
            }

            // ---- agent
            case 'req:agent/join':
                this.agentJoin(conn, d);
                return;
            case 'req:agent/leave':
                if (conn.agent) conn.agent.lobby.leave(conn.agent.id);
                conn.agent = null;
                return;
            case 'req:agent/controls':
                if (!conn.agent || !Array.isArray(d.cars)) return;
                conn.agent.lobby.agentControls(conn.agent.id, Number(d.tick), d.cars.map((car: any) => ({ carId: String(car?.carId), controls: toCarControls(car) })));
                conn.agent.lobby.answered(conn.agent.id, Number(d.tick));
                return;
            case 'req:agent/restart':
                // Only the listed cars that are this agent's own.
                if (conn.agent && Array.isArray(d.cars)) conn.agent.lobby.restart(conn.agent.id, d.cars.map((c: any) => ({ carId: String(c?.carId), start: toRestartStart(c), controls: c?.controls != null ? toCarControls(c.controls) : undefined })));
                return;
            case 'req:agent/pause':
            case 'req:agent/resume': {
                // Only the listed cars that are this agent's own. Resume's
                // `stateMs` / `inputDelay` (optional): the agent's new
                // interval / input delay, kept for a rejoin; a bad one →
                // nothing resumes.
                if (!conn.agent || !Array.isArray(d.carIds)) return;
                const resume = m.action === 'resume';
                if (resume && d.stateMs != null && !validStateMs(d.stateMs)) return this.error(conn, m, STATE_MS_ERROR);
                if (resume && d.inputDelay != null && !validInputDelay(d.inputDelay)) return this.error(conn, m, INPUT_DELAY_ERROR);
                const stateMs = resume ? d.stateMs ?? undefined : undefined;
                const inputDelay = resume ? d.inputDelay ?? undefined : undefined;
                const agentId = conn.agent.id;
                const changed = conn.agent.lobby.setPaused(agentId, d.carIds.map(String), !resume, { stateMs, inputDelay });
                if (changed) {
                    for (const record of this.tokens.values()) {
                        if (record.agentId !== agentId) continue;
                        if (stateMs !== undefined) record.stateMs = stateMs;
                        if (inputDelay !== undefined) record.inputDelay = inputDelay;
                    }
                }
                return;
            }
            case 'req:agent/nextStage':
                if (!conn.agent || typeof d.completed !== 'boolean') {
                    this.error(conn, m, 'nextStage needs { completed: true | false } and a joined lobby.');
                    return;
                }
                conn.agent.lobby.nextStage(conn.agent.id, d.completed);
                return;
            case 'req:agent/rejoin':
                this.agentRejoin(conn, d);
                return;

            // ---- view (the App watching a lobby)
            case 'req:view/watch': {
                const lobby = this.lobbies.get(String(d.lobbyId));
                if (!lobby) {
                    this.send(conn, { ns: 'res:view', action: 'watchError', data: { reason: `No lobby "${d.lobbyId}".` } });
                    return;
                }
                conn.watching?.unwatch(conn.id);
                conn.watching = lobby;
                const follow = d.follow && typeof d.follow.client === 'string' ? { client: d.follow.client }
                    : d.follow && typeof d.follow.stage === 'number' ? { stage: d.follow.stage }
                    : d.follow && typeof d.follow.car === 'string' ? { car: d.follow.car } : null;
                lobby.watch(conn.id, follow, (message: Message | MessageHead, text?: string) => this.send(conn, message, text), conn.player?.lobby === lobby);
                return;
            }
            case 'req:view/stop':
                conn.watching?.unwatch(conn.id);
                conn.watching = null;
                return;

            // ---- player (the App's keyboard car)
            case 'req:player/join':
                this.playerJoin(conn, d);
                return;
            case 'req:player/leave':
                if (conn.player) conn.player.lobby.leave(conn.player.id);
                conn.player = null;
                return;
            case 'req:player/controls':
                if (!conn.player) return;
                for (const carId of conn.player.lobby.ownCarIds(conn.player.id)) {
                    conn.player.lobby.setControls(conn.player.id, carId, toCarControls(d));
                }
                return;
            case 'req:player/restart':
                // The player's own car only.
                if (conn.player) conn.player.lobby.restart(conn.player.id, conn.player.lobby.ownCarIds(conn.player.id).map(carId => ({ carId, start: GRID_START })));
                return;
        }
        this.error(conn, m, `Unknown message ${m.ns}/${m.action}.`);
    }

    // `session`: a session's name, or a whole session (e.g. from the lobby
    // editor, saved or not) — checked like a saved one.
    private createLobby(conn: Connection, session: string | SessionDefinition, autoAdvance: boolean, fast: boolean): void {
        if (fast && !config.fastLobbies) {
            this.send(conn, { ns: 'res:lobby', action: 'createError', data: { reason: 'Fast training is off on this server — run it locally.' } });
            return;
        }
        let source: string | SessionJSON = String(session);
        if (session && typeof session === 'object') {
            const valid = validateSession(session);
            if ('error' in valid) {
                this.send(conn, { ns: 'res:lobby', action: 'createError', data: { reason: valid.error } });
                return;
            }
            source = valid.json;
        }
        let id = newId(3).toUpperCase();
        while (this.lobbies.has(id)) id = newId(3).toUpperCase();
        try {
            this.lobbies.set(id, new Lobby(id, source, autoAdvance, fast));
        } catch (err) {
            this.send(conn, { ns: 'res:lobby', action: 'createError', data: { reason: err instanceof Error ? err.message : String(err) } });
            return;
        }
        this.send(conn, { ns: 'res:lobby', action: 'create', data: { lobbyId: id } });
    }

    private agentJoin(conn: Connection, d: any): void {
        const fail = (reason: string) => this.send(conn, { ns: 'res:agent', action: 'joinError', data: { reason } });
        if (conn.agent) return fail('This connection is already an agent in a lobby (leave first).');
        const lobby = this.lobbies.get(String(d.lobbyId));
        if (!lobby) return fail(`No lobby "${d.lobbyId}".`);
        if (!Array.isArray(d.cars) || d.cars.length === 0) return fail('Join with cars: [{ name, kart }].');
        const stateMs = d.stateMs ?? STATE_MS.default;
        if (!validStateMs(stateMs)) return fail(STATE_MS_ERROR);
        const inputDelay = d.inputDelay ?? 0;
        if (!validInputDelay(inputDelay)) return fail(INPUT_DELAY_ERROR);
        if (d.name != null && (typeof d.name !== 'string' || d.name.trim().length > MAX_CLIENT_NAME)) return fail(`"name" must be text, at most ${MAX_CLIENT_NAME} characters.`);
        if (d.repeat != null && typeof d.repeat !== 'boolean') return fail('"repeat" must be true or false.');
        const agentId = newId();
        const client = (d.name ?? '').trim() || `agent ${agentId.slice(0, 6)}`;
        const token = newId(16);
        const cars = d.cars.map((c: any, i: number) => ({
            carId: `${agentId}-${i + 1}`,
            name: typeof c?.name === 'string' && c.name ? c.name : `Car ${i + 1}`,
            kart: String(c?.kart),
        }));
        const record = { lobbyId: lobby.id, agentId, client, cars, stateMs, repeat: d.repeat ?? undefined, inputDelay };
        const error = this.attachAgent(conn, lobby, record, token);
        if (error) return fail(error);
        this.tokens.set(token, record);
    }

    // Back as the same agent with the same cars (new cars in free boxes on
    // the current stage). If the agent is still on another connection, that
    // connection loses it first.
    private agentRejoin(conn: Connection, d: any): void {
        const fail = (reason: string) => this.send(conn, { ns: 'res:agent', action: 'joinError', data: { reason } });
        if (conn.agent) return fail('This connection is already an agent in a lobby (leave first).');
        const token = String(d.token);
        const record = this.tokens.get(token);
        const lobby = record && this.lobbies.get(record.lobbyId);
        if (!record || !lobby) return fail('Unknown or expired token.');
        if (d.stateMs != null) {
            if (!validStateMs(d.stateMs)) return fail(STATE_MS_ERROR);
            record.stateMs = d.stateMs;
        }
        if (d.inputDelay != null) {
            if (!validInputDelay(d.inputDelay)) return fail(INPUT_DELAY_ERROR);
            record.inputDelay = d.inputDelay;
        }
        for (const other of this.connections.values()) {
            if (other.agent?.id === record.agentId) {
                other.agent.lobby.leave(record.agentId);
                other.agent = null;
            }
        }
        const error = this.attachAgent(conn, lobby, record, token);
        if (error) fail(error);
    }

    // Joins the agent's cars to the lobby on this connection and answers
    // res:agent/join + evt:agent/start. Returns an error reason instead.
    private attachAgent(conn: Connection, lobby: Lobby, record: AgentRecord, token: string): string | null {
        const { agentId, client, cars, stateMs, repeat, inputDelay } = record;
        // Messages for this agent only while this connection still is it.
        const send = (message: Message | MessageHead, text?: string) => { if (conn.agent?.id === agentId) this.send(conn, message, text); };
        // Fast training timeout: say why, then close (its cars leave; the
        // token rejoins).
        const drop = (reason: string) => {
            if (conn.agent?.id !== agentId) return;
            this.send(conn, { ns: 'evt:system', action: 'error', data: { reason } });
            conn.ws.close(4000, 'No controls in time');
        };
        conn.agent = { id: agentId, lobby };
        const error = lobby.join({ id: agentId, kind: 'agent', client, token, send, drop, stateMs, inputDelay: lobby.fast ? 0 : inputDelay }, cars, repeat);
        if (error) {
            conn.agent = null;
            return error.reason;
        }
        this.send(conn, { ns: 'res:agent', action: 'join', data: { agentId, token, cars, stateMs: lobby.fast ? null : stateMs, repeat: lobby.progressFor(agentId).repeat, inputDelay: lobby.fast ? 0 : inputDelay } });
        this.send(conn, { ns: 'evt:agent', action: 'start', data: { stage: lobby.stageInfo(agentId) } });
        return null;
    }

    private playerJoin(conn: Connection, d: any): void {
        const fail = (reason: string) => this.send(conn, { ns: 'res:player', action: 'joinError', data: { reason } });
        if (conn.player) return fail('This connection already drives a car (leave first).');
        const lobby = this.lobbies.get(String(d.lobbyId));
        if (!lobby) return fail(`No lobby "${d.lobbyId}".`);
        const playerId = newId();
        const carId = `${playerId}-1`;
        const name = typeof d.name === 'string' && d.name ? d.name : 'Player';
        const send = (message: Message | MessageHead, text?: string) => { if (conn.player?.id === playerId) this.send(conn, message, text); };
        conn.player = { id: playerId, lobby };
        const error = lobby.join({ id: playerId, kind: 'player', client: name, send }, [{ carId, name, kart: String(d.kart) }]);
        if (error) {
            conn.player = null;
            return fail(error.reason);
        }
        const car = lobby.game.players.get(carId)!.car;
        const handling = { wheelbaseMeters: car.wheelbaseMeters, gripG: car.gripG, wheelLock: car.wheelLock, peakSlipDeg: car.slip?.peakSlipDeg ?? 0, brakeLock: car.brakeLock(), steering: steeringTable(car), braking: brakeTable(car) };
        this.send(conn, { ns: 'res:player', action: 'join', data: { playerId, carId, handling } });
    }

    private leaveAll(conn: Connection): void {
        if (conn.agent) conn.agent.lobby.leave(conn.agent.id);
        if (conn.player) conn.player.lobby.leave(conn.player.id);
        conn.watching?.unwatch(conn.id);
        conn.agent = null;
        conn.player = null;
        conn.watching = null;
    }

    private error(conn: Connection, m: { ns?: string; action?: string }, reason: string): void {
        this.send(conn, { ns: 'evt:system', action: 'error', data: { reason, ns: m.ns, action: m.action } });
    }

    // Fast training's states are never skipped: the lobby waits for the
    // agent's answer to each one (lockstep), so they can't pile up.
    // `text`: the message already as JSON (Lobby's Send) — `message` is then
    // only its ns + action.
    private send(conn: Connection, message: Message | MessageHead, text?: string): void {
        const ws = conn.ws;
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > STUCK_BYTES) {
            console.log(`Connection ${conn.id} closed: ${(ws.bufferedAmount / 1048576).toFixed(0)} MB waiting (it doesn't read).`);
            ws.terminate();
            return;
        }
        if (ws.bufferedAmount > SKIP_BYTES && SKIPPABLE.has(`${message.ns}/${message.action}`) && !(message.ns === 'evt:agent' && conn.agent?.lobby.fast)) return;
        ws.send(text ?? JSON.stringify(message));
    }
}
