// Single source of truth for the car's ray-sensor angle layout.
// Index position == meaning; order is historical and only append-only so AI
// clients that read fixed indices from GameState.car.rays keep working.
//
// Angles are offsets (degrees) added to the car's current heading.
// Positive = clockwise on screen = the car's right (steerRight adds angle).
// (Indices 2 and 4 used to be -90 / 90, i.e. swapped vs. their labels.)
export const RAY_ANGLE_OFFSETS = [0, 45, 90, -45, -90, 180, 135, -135, 10, 25, -10, -25] as const;

// Human-readable labels in the same order as RAY_ANGLE_OFFSETS. Useful for
// docs / debug UI; not used by physics or rendering.
export const RAY_DIRECTION_LABELS = [
    'forward',
    'forward-right',
    'right',
    'forward-left',
    'left',
    'back',
    'back-right',
    'back-left',
    'forward-right-10',
    'forward-right-25',
    'forward-left-10',
    'forward-left-25',
] as const;

// Where each ray starts on the car's body, same index as RAY_ANGLE_OFFSETS:
// diagonal rays at a corner, straight rays at the middle of an edge; the
// narrow front rays (±10°, ±25°) at the front edge middle with the forward
// ray, one fan that shows where the road ahead turns.
// [fx, fy] for carPoint (carBody.ts): fx +1 = front, fy +1 = the car's right.
export const RAY_ORIGINS = [
    [1, 0],   // forward       → front edge middle
    [1, 1],   // forward-right → front-right corner
    [0, 1],   // right         → right edge middle
    [1, -1],  // forward-left  → front-left corner
    [0, -1],  // left          → left edge middle
    [-1, 0],  // back          → rear edge middle
    [-1, 1],  // back-right    → rear-right corner
    [-1, -1], // back-left     → rear-left corner
    [1, 0],   // forward-right-10 → front edge middle
    [1, 0],   // forward-right-25 → front edge middle
    [1, 0],   // forward-left-10  → front edge middle
    [1, 0],   // forward-left-25  → front edge middle
] as const;

export const RAY_COUNT = RAY_ANGLE_OFFSETS.length;

// The distinct points in RAY_ORIGINS, and which of them each ray starts at
// (rays from one point share its on-surface check, Track.drivableRayStart).
export const RAY_START_POINTS: readonly (readonly [number, number])[] =
    RAY_ORIGINS.filter(([fx, fy], i) => RAY_ORIGINS.findIndex(([gx, gy]) => gx === fx && gy === fy) === i);
export const RAY_START_INDEX: readonly number[] =
    RAY_ORIGINS.map(([fx, fy]) => RAY_START_POINTS.findIndex(([gx, gy]) => gx === fx && gy === fy));
