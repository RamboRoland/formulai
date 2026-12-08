import type { DrawTrack } from './DrawTrack';

// The frame-scoped payload the render layer consumes. Grown as needed by
// each migration phase.

// Discipline: numeric fields must be linearly interpolatable (coordinates,
// angles, scalars) so a future WS-driven Interpolator is a drop-in. Non-numeric
// refs like `Track` are treated as identity (stable within a stage, not
// interpolated between frames).

// Per-HUD stats for one car — consumed by StatsBox and similar widgets.
export type CarStatsSnapshot = {
    speed: number;
    angle: number;
    x: number;
    y: number;
    hasCollision: boolean;
    lapTime: number;    // current lap's running time (sec)
    stageTime: number;  // total time in current stage (sec)
    sector: number;     // main sector 1–3 (0 before the start line)
    completedLaps: number;
};

// Per-car geometry the Renderer needs to paint one frame.
export type CarRenderState = {
    id: string;
    x: number;
    y: number;
    angle: number;
    wheelAngle: number; // front wheels, degrees, + = right (3D model only)
    lateralG: number;      // g, + = right (3D body roll)
    longitudinalG: number; // g, + = speeding up (3D body pitch)
    spawnId: number;    // changes when the car is reset / respawned (3D wreck → car)
    lengthPx: number;  // along direction of travel
    widthPx: number;   // across direction of travel
    hasCollision: boolean;
    paused: boolean;  // its agent paused it: frozen in place, drawn grey
    rays: number[];   // 12 distances from the car's body (a corner or an edge middle), engine ray order
    wheels: [number, number, number, number, number]; // px: front track, rear track, wheelbase, front / rear tyre width (tyre marks)
    scrub: [number, number, number, number];          // rubber each tyre scrubs off, 0..1: FL, FR, RR, RL
    locked: boolean;  // the rear wheels are locked (tyre marks)
    color: string;    // reserved for multi-actor
};

// Camera state for the frame — where and how far to look.
export type CameraState = {
    zoom: number;
    focusX: number;
    focusY: number;
    // Lead-change glide, eased 0 → 1 (1 = settled on selfId's car).
    transition: number;
};

// Full frame payload the Renderer draws.
export type RenderSnapshot = {
    track: DrawTrack;
    cars: CarRenderState[];
    selfId?: string;  // car the camera follows (the leader)
    camera: CameraState;
    showBoundingBox: boolean;
    fps: number;
};
