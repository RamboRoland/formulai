import type { Envelope, Point } from './envelope';

// A bezier outline node (world px): the asphalt edge, drawn sharp at any zoom.
export type OutlineNode = { pos: Point; in?: Point; out?: Point; asymmetric?: boolean };

// Everything the App needs to draw one layout, ready-made by the server.
// Sent only when the viewer's layout changes; `key` = track + layout +
// content hash (the App keeps it in memory for one page load).
// A raised kerb's cross-section (metres / degrees): from the asphalt it rises
// at firstAngleDeg for firstWidthM, then at secondAngleDeg, up to heightM.
export type KerbProfileView = { heightM: number; firstAngleDeg: number; firstWidthM: number; secondAngleDeg: number; level?: boolean };   // level = heightM all over (a kerb that inherits its height)

export type RenderTrack = {
    key: string;
    name: string;    // track file name (props are seeded by it)
    layout: string;
    bounds: { minX: number; minY: number; maxX: number; maxY: number };
    outline: OutlineNode[][] | null; // bezier rings (2D fill + edge line)
    rings: Point[][];                // the same rings flattened (3D asphalt mesh)
    walls: Point[][];                // tyre wall centre lines
    gridLines: Point[][];            // painted start-grid box lines
    sectorLines: { start: Point; end: Point }[];
    startIndex: number;
    finishIndex: number;
    paintStrips: { line: Point[]; closed: boolean; a: number; b: number }[]; // 3D paint
    paintQuads: { corners: Point[]; color: string }[];                       // 3D start / finish squares
    tyres: Point[];                  // every tyre centre (3D)
    kerbs: { nodes: OutlineNode[]; ring: Point[]; flat: boolean; stripes: 'across' | 'along'; profile: KerbProfileView | null }[]; // kerb areas: as drawn (nodes) + their shape (ring: follows the track edge where connected; 2D + 3D draw it); flat = painted, no rise; stripes across / along the edge; profile = its cross-section, defaults filled in (null = flat; the 3D mesh rises by it)
    props: { model: string; x: number; y: number; rotationY: number; diameterPx: number }[];
};

// One car as drawn.
export type RenderCar = {
    id: string;          // carId
    x: number;           // car x / y (world px, NOT the centre: centre = x + widthPx / 2, y + lengthPx / 2)
    y: number;
    angle: number;
    wheelAngle: number;  // front wheels, degrees, + = right
    // The forces on the body (the 3D body tilts with them), g: + = right /
    // speeding up (physics lateralG / longitudinalG, 0 in reverse).
    lateralG: number;
    longitudinalG: number;
    spawnId: number;     // changes when the car is reset / respawned
    lengthPx: number;
    widthPx: number;
    hasCollision: boolean;
    paused: boolean;     // its agent paused it: frozen in place (drawn grey)
    rays: number[];
    // Tyre marks: where the tyres are (px: front track, rear track,
    // wheelbase centred on the body, front / rear tyre width) and how much
    // rubber each scrubs off, 0..1 (FL, FR, RR, RL): grip in use × how far
    // its contact patch slides per metre (rolling at slip angle α: sin α;
    // locked rear: the sliding grip, ~0.75; a lifted wheel 0).
    wheels: [number, number, number, number, number];
    scrub: [number, number, number, number];
    locked: boolean;     // the rear wheels are locked (only they leave tyre marks)
    color: string;
};

// The HUD for the followed car.
export type HudStats = {
    speed: number;
    angle: number;
    x: number;
    y: number;
    hasCollision: boolean;
    lapTime: number;
    stageTime: number;
    sector: number; // main sector 1–3 (0 before the start line)
    completedLaps: number;
    steeringAngle: number; // steering wheel, degrees (the App's wheel)
    // The pedals the car drove with on its last step, 0..1 (the control-panel bars).
    forward: number;
    backward: number;
    brake: number;
};

export type Follow = { client: string } | { stage: number } | { car: string };

// Watch a lobby: follow a client (default: the first), a stage, or one car
// (by carId; crashed / paused it stays on it; gone → its client, else the
// first).
export type ReqViewWatch = Envelope<'req:view', 'watch', { lobbyId: string; follow?: Follow }>;
export type ResViewWatchError = Envelope<'res:view', 'watchError', { reason: string }>;
export type ReqViewStop = Envelope<'req:view', 'stop'>;
export type EvtViewTrack = Envelope<'evt:view', 'track', RenderTrack>;
export type EvtViewFrame = Envelope<'evt:view', 'frame', {
    tick: number;
    key: string;          // the RenderTrack this frame is on
    cars: RenderCar[];    // the cars on the followed stage
    // kart: the followed car's (a followed client's first car when none runs) — whose lap records are shown
    followed: { carId: string | null; ownerId: string | null; stage: number; kart: string | null };
    hud: HudStats | null; // the followed car (null = none on the track)
    deltas: LapDelta[];   // the live delta of the followed kart's cars on this stage (Player mode: [])
    sectors: SectorView | null; // the followed car's sectors (null = none running / Player mode)
}>;

// Sector colours, as F1: `wr` faster than the world record lap there (not
// in fast lobbies), `purple` the fastest anyone has done it this session
// (same stage + kart), `green` the car's own best, `yellow` slower than
// its own best. A sector gets its colour when it ends and keeps it.
export type SectorColour = 'wr' | 'purple' | 'green' | 'yellow';
// A main sector's time (s) and its colour.
export type SectorTime = { time: number; colour: SectorColour };
// The followed car's sectors, as F1 this lap only: the main sector it is
// in (1–3, 0 before the start line), S1–S3 (null = not run yet this lap;
// the lap just completed until this lap's first mini-sector), the colours of this
// lap's mini-sectors in lap order (null = not yet) and how many of them
// each main sector has (S1's first).
export type SectorView = {
    sector: number;
    mains: (SectorTime | null)[];
    minis: (SectorColour | null)[];
    miniCounts: [number, number, number];
};

// One car's live delta, worked out by the server from split times (the
// lap's time at every point along it): its time at the last point it passed
// − the reference's there, the reference = the session best's splits, else
// the WR's. delta in s (− = ahead); null = none (not in a timed lap —
// before the line, crashed, paused, finished — or no reference). wrPace =
// the projected lap (the reference lap's time + delta) beats the WR, so WR
// pace is always ahead of the reference too. Sorted: ahead first, null last.
// color = the car's colour in the 3D view (the row's stripe).
export type LapDelta = { carId: string; ownerId: string; name: string; client: string; color: string; delta: number | null; wrPace: boolean };

// A lap record (one-way stages: the run, start → finish). name = the car's,
// client = its agent's / player's.
export type LapTimeEntry = { carId: string; name: string; client: string; ownerId: string; lapTime: number /* seconds */ };
// A world record: the fastest lap ever on a track layout with a kart class,
// from any real-time lobby (kept in the server's S3). name = the car's,
// client = its agent's / player's; at = when (ISO 8601).
export type WorldRecord = { name: string; client: string; lapTime: number /* seconds */; at: string };
// The lap records the viewer sees, chosen by the server: its stage and the
// followed kart (`kart`, as the frame's `followed.kart`). `session` = this
// lobby's best lap there while it runs; `wr` = the world record (null: none
// yet; left out in a fast lobby — no WR there). Sent when the stage, the
// kart or a record changes.
export type EvtViewTimes = Envelope<'evt:view', 'times', {
    stage: number;
    kart: string | null;
    session: LapTimeEntry | null;
    wr?: WorldRecord | null;
    // The records' main sectors (shown when the viewer opens a record row):
    // the WR lap's S1 / S2 / S3 times (null = none / no splits; left out in
    // a fast lobby) and the session best's, against the WR.
    wrSectors?: number[] | null;
    sessionSectors: RecordSectors | null;
}>;

// The session best lap's sectors against the WR lap: S1–S3 with the time
// and a colour (`wr` faster than the WR there, `purple` equal, `yellow`
// slower; null = no WR to compare); its mini-sectors' colours the same
// way, in lap order, and how many each main sector has.
export type RecordSectors = {
    mains: { time: number; colour: SectorColour | null }[];
    minis: (SectorColour | null)[];
    miniCounts: [number, number, number];
};

export type ViewMessage = ReqViewWatch | ResViewWatchError | ReqViewStop | EvtViewTrack | EvtViewFrame | EvtViewTimes;
