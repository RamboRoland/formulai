// Points on the car's body in world px. Shared by the rays (origins), the
// renderer and GameState `car.corners`.
//
// Car local frame: +x = heading (along the length), +y = the car's right
// (angle +90, clockwise on screen). `x / y` is not the centre:
// centre = x + widthPx/2, y + lengthPx/2 (see Car.reset).

// Car and CarRenderState both fit this.
export type CarPose = { x: number; y: number; widthPx: number; lengthPx: number; angle: number };

// (fx, fy) in half-length / half-width units: (1, 0) = front edge middle,
// (1, 1) = front-right corner, (0, -1) = left edge middle, (0, 0) = centre.
export function carPoint(car: CarPose, fx: number, fy: number): { x: number; y: number } {
    const rad = (car.angle * Math.PI) / 180;
    return carPointAt(car, fx, fy, Math.cos(rad), Math.sin(rad));
}

// carPoint with the cos / sin of the car's angle given (several points of
// one pose: one cos / sin for all; carPointsAt).
export function carPointAt(car: CarPose, fx: number, fy: number, cos: number, sin: number): { x: number; y: number } {
    const lx = fx * car.lengthPx / 2;
    const ly = fy * car.widthPx / 2;
    return {
        x: car.x + car.widthPx / 2 + lx * cos - ly * sin,
        y: car.y + car.lengthPx / 2 + lx * sin + ly * cos,
    };
}

// carPointAt for several points of one pose (Car.kerbDiagonalAt, every
// tick): the pose read once — Car's widthPx / lengthPx are getters — each
// point the same arithmetic as carPointAt. points: [fx, fy, fx, fy, …];
// out: [x, y, x, y, …] (filled and returned, no allocation).
export function carPointsAt(car: CarPose, points: readonly number[], cos: number, sin: number, out: number[]): number[] {
    const x = car.x, y = car.y, widthPx = car.widthPx, lengthPx = car.lengthPx;
    for (let i = 0; i < points.length; i += 2) {
        const lx = points[i] * lengthPx / 2;
        const ly = points[i + 1] * widthPx / 2;
        out[i] = x + widthPx / 2 + lx * cos - ly * sin;
        out[i + 1] = y + lengthPx / 2 + lx * sin + ly * cos;
    }
    return out;
}

// Clockwise on screen, front-left first: front-left, front-right,
// rear-right, rear-left.
// One cos / sin for all four (carPoint's own).
export function carCorners(car: CarPose): { x: number; y: number }[] {
    const rad = (car.angle * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return [
        carPointAt(car, 1, -1, cos, sin),
        carPointAt(car, 1, 1, cos, sin),
        carPointAt(car, -1, 1, cos, sin),
        carPointAt(car, -1, -1, cos, sin),
    ];
}
