// √(x² + y²) — Math.hypot for two numbers, the same algorithm V8 uses for
// Math.hypot (src/builtins/math.tq, MathHypot: scale by the larger |value|,
// sum the squares, √, scale back; Infinity before NaN), so the result is the
// same to the last bit, without the builtin's call for any number of
// arguments (~8× faster; the tyre forces call it ~20× per substep).
export const hypot = (x: number, y: number): number => {
    const a = Math.abs(x), b = Math.abs(y);
    let max = 0;
    if (a > max) max = a;
    if (b > max) max = b;
    if (max === Infinity) return Infinity;
    if (a !== a || b !== b) return NaN;
    if (max === 0) return 0;
    const scaledA = a / max, scaledB = b / max;
    return Math.sqrt(scaledA * scaledA + scaledB * scaledB) * max;
};
