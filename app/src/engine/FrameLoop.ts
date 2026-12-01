// The app's game loop: calls `onFrame` once per browser frame
// (requestAnimationFrame) with the seconds since the previous call. With
// `maxFps`, a browser frame sooner than 1 / maxFps after the last call is
// skipped (CAP_SLACK_MS early still counts: rAF times jitter, and a 60 Hz
// screen should give exactly 30, not 20).
const CAP_SLACK_MS = 1;

export class FrameLoop {
    private rafId: number | null = null;
    private lastFrameTime = 0;

    public constructor(
        private readonly onFrame: (deltaTimeSeconds: number) => void,
        private readonly maxFps: number | null = null,
    ) {}

    public start(): void {
        if (this.rafId !== null) return;
        this.lastFrameTime = performance.now();
        const minFrameMs = this.maxFps ? 1000 / this.maxFps - CAP_SLACK_MS : 0;
        const loop = (timestamp: number) => {
            this.rafId = requestAnimationFrame(loop);
            if (timestamp - this.lastFrameTime < minFrameMs) return;
            const deltaTimeSeconds = (timestamp - this.lastFrameTime) / 1000;
            this.lastFrameTime = timestamp;
            this.onFrame(deltaTimeSeconds);
        };
        this.rafId = requestAnimationFrame(loop);
    }

    public stop(): void {
        if (this.rafId === null) return;
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
    }
}
