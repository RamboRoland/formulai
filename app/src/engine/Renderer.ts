import type { CarRenderState, RenderSnapshot } from './RenderSnapshot';
import { RAY_ANGLE_OFFSETS, RAY_ORIGINS } from './rays';
import { carPoint } from './carBody';
import { Scene3D, GRASS_COLOR, type CameraMode } from './Scene3D';
import { fromMetersToPixels } from '~/helper';

// Rays: opaque yellow with a dark outline (shows on asphalt and grass);
// sizes in CSS px, the same at every zoom.
const RAY_COLOR = 'rgb(255, 230, 0)';
const RAY_OUTLINE_COLOR = 'rgba(0, 0, 0, 0.7)';
const RAY_WIDTH_CSS = 1;
const RAY_OUTLINE_CSS = 0.5;
const RAY_END_RADIUS_CSS = 2;
const DEBUG_CORNER_STROKE = 'rgba(0, 0, 255, 0.3)';
const DEBUG_CORNER_FILL = 'rgba(0, 0, 255, 0.7)';
const DEBUG_CENTER_FILL = 'rgba(0, 255, 0, 0.7)';
const COLLISION_CHECK_RADIUS = 1;
// Isometric view: rotate the world, then squash its Y axis. View-only —
// all game coordinates stay top-down.
const ISO_ROTATION_DEG = 45;
const ISO_TILT = 0.5;
// Night on the 2D track (isometric): a tint as dark as the 3D lighting, and
// headlight beams painted on top.
const NIGHT_TINT = 'rgba(8, 12, 35, ALPHA)';
const NIGHT_TINT_MAX = 0.75;
const BEAM_LENGTH_PX = fromMetersToPixels(9);
const BEAM_HALF_ANGLE = 0.25;
const BEAM_ALPHA = 0.45;

// Paints one frame from a RenderSnapshot. Zero knowledge of engines, physics,
// or WebSockets — takes a snapshot and writes pixels.
//
// Isometric layers: grass + the 2D track (Track.draw, isometric canvas
// transform), then the 3D layer (models, sun shadows), then debug overlays.
// Chase / cockpit / orbit / free views are all 3D (no debug overlays).
// The layers are stacked canvases on the page (the 2D canvas's parent must be
// positioned and its size): the WebGL canvas is never copied into the 2D one —
// in Firefox that copy read the whole frame back from the GPU every frame
// (isometric 36 fps; `.claude/tasks/render-performance.md`).
export class Renderer {
    private readonly scene = new Scene3D(ISO_ROTATION_DEG, ISO_TILT);
    private cameraMode: CameraMode = 'isometric';
    private headlightsOn = false;
    // Rays / collision points over the 3D layer (made the first time they show).
    private debugCtx: CanvasRenderingContext2D | null = null;

    public constructor(
        private readonly canvasCtx: CanvasRenderingContext2D,
        private readonly fpsCtx: CanvasRenderingContext2D,
        // Canvas pixels per CSS px. Zoom (snapshot camera) is in CSS px.
        private readonly pixelRatio = 1,
    ) {
        this.scene.attachFreeControls(this.canvasCtx.canvas);
        this.canvasCtx.canvas.after(this.overlay(this.scene.canvas));

        // One-time FPS overlay setup.
        const fpsCanvas = this.fpsCtx.canvas;
        fpsCanvas.width = 100;
        fpsCanvas.height = 30;
        this.fpsCtx.font = '16px monospace';
        this.fpsCtx.fillStyle = 'white';
        this.fpsCtx.textAlign = 'left';
        this.fpsCtx.textBaseline = 'top';
    }

    // Sun position, in hours (6 = sunrise in the east, 18 = sunset in the west).
    public setTimeOfDay(hours: number): void {
        this.scene.setTimeOfDay(hours);
    }

    // Distance fog, 0 (none) – 1 (thick). Rain, 0 (dry) – 1 (skyfall).
    public setFog(amount: number): void {
        this.scene.setFog(amount);
    }

    public setRain(amount: number): void {
        this.scene.setRain(amount);
    }

    // Reflections on the track surface, 0 (none) – 1 (mirror-like).
    public setReflections(amount: number): void {
        this.scene.setReflections(amount);
    }

    public setCameraMode(mode: CameraMode): void {
        this.cameraMode = mode;
    }

    public setHeadlights(on: boolean): void {
        this.headlightsOn = on;
        this.scene.setHeadlights(on);
    }

    // See-through mode: cars visible through props in front of them.
    public setSeeThrough(enabled: boolean): void {
        this.scene.setSeeThrough(enabled);
    }

    public dispose(): void {
        this.scene.dispose();
        this.debugCtx?.canvas.remove();
    }

    // `canvas` laid exactly over the 2D canvas; input goes through to the 2D
    // canvas (free camera controls).
    private overlay(canvas: HTMLCanvasElement): HTMLCanvasElement {
        Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
        return canvas;
    }

    private debugLayer(): CanvasRenderingContext2D {
        if (!this.debugCtx) {
            const canvas = this.overlay(document.createElement('canvas'));
            this.scene.canvas.after(canvas);
            this.debugCtx = canvas.getContext('2d')!;
        }
        const canvas = this.debugCtx.canvas;
        if (canvas.width !== this.canvasCtx.canvas.width || canvas.height !== this.canvasCtx.canvas.height) {
            canvas.width = this.canvasCtx.canvas.width;
            canvas.height = this.canvasCtx.canvas.height;
        }
        canvas.style.display = '';
        return this.debugCtx;
    }

    // World → canvas pixels for the isometric view.
    private isoTransform(ctx: CanvasRenderingContext2D, scale: number, focusX: number, focusY: number): void {
        const canvas = ctx.canvas;
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.scale(scale, scale);
        ctx.scale(1, ISO_TILT);
        ctx.rotate((ISO_ROTATION_DEG * Math.PI) / 180);
        ctx.translate(-focusX, -focusY);
    }

    public draw(snap: RenderSnapshot): void {
        const canvas = this.canvasCtx.canvas;
        const zoom = snap.camera.zoom;
        // Canvas pixels per world px.
        const scale = zoom * this.pixelRatio;
        this.scene.setProps(snap.track.props);
        const view = {
            mode: this.cameraMode, track: snap.track, followId: snap.selfId,
            focusX: snap.camera.focusX, focusY: snap.camera.focusY, zoom: scale, transition: snap.camera.transition,
        };
        // Chase / cockpit need a car to ride with; orbit / free don't. The 3D
        // canvas is opaque there: the 2D canvas under it isn't drawn.
        if (this.cameraMode === 'free' || this.cameraMode === 'orbit'
            || (this.cameraMode !== 'isometric' && snap.cars.some(car => car.id === snap.selfId))) {
            this.scene.render(snap.cars, view, canvas.width, canvas.height);
            if (this.debugCtx) this.debugCtx.canvas.style.display = 'none';
            this.drawFps(snap.fps);
            return;
        }

        this.canvasCtx.fillStyle = GRASS_COLOR;
        this.canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

        this.canvasCtx.save();
        this.isoTransform(this.canvasCtx, scale, snap.camera.focusX, snap.camera.focusY);
        snap.track.draw(this.canvasCtx, zoom, snap.showBoundingBox);
        this.drawNight(snap.cars);
        this.canvasCtx.restore();

        // The 3D layer: transparent where there's nothing 3D or shadowed.
        this.scene.render(snap.cars, { ...view, mode: 'isometric' }, canvas.width, canvas.height);

        // Rays and collision debug are both gated by the bounding-box
        // toggle — one switch for all debug visualizations.
        if (snap.showBoundingBox) {
            const debug = this.debugLayer();
            debug.clearRect(0, 0, debug.canvas.width, debug.canvas.height);
            debug.save();
            this.isoTransform(debug, scale, snap.camera.focusX, snap.camera.focusY);
            for (const car of snap.cars) {
                this.drawRays(debug, car);
                this.drawCollisionDebug(debug, car);
            }
            debug.restore();
        } else if (this.debugCtx) {
            this.debugCtx.canvas.style.display = 'none';
        }

        this.drawFps(snap.fps);
    }

    // Darken the 2D layer to match the 3D night, then light it where the
    // headlights point (world space, isometric transform active).
    private drawNight(cars: CarRenderState[]): void {
        const darkness = this.scene.darkness;
        if (darkness <= 0) return;
        const canvas = this.canvasCtx.canvas;
        this.canvasCtx.save();
        this.canvasCtx.resetTransform();
        this.canvasCtx.fillStyle = NIGHT_TINT.replace('ALPHA', String(NIGHT_TINT_MAX * darkness));
        this.canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
        this.canvasCtx.restore();
        if (!this.headlightsOn) return;

        this.canvasCtx.save();
        this.canvasCtx.globalCompositeOperation = 'lighter';
        // One cone per car, from where its headlight sits (as in 3D).
        for (const car of cars) {
            const lamp = this.scene.headlightPoint(car);
            if (!lamp) continue;
            const rad = (car.angle * Math.PI) / 180;
            const gradient = this.canvasCtx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, BEAM_LENGTH_PX);
            gradient.addColorStop(0, `rgba(255, 235, 180, ${BEAM_ALPHA * darkness})`);
            gradient.addColorStop(1, 'rgba(255, 235, 180, 0)');
            this.canvasCtx.fillStyle = gradient;
            this.canvasCtx.beginPath();
            this.canvasCtx.moveTo(lamp.x, lamp.y);
            this.canvasCtx.arc(lamp.x, lamp.y, BEAM_LENGTH_PX, rad - BEAM_HALF_ANGLE, rad + BEAM_HALF_ANGLE);
            this.canvasCtx.closePath();
            this.canvasCtx.fill();
        }
        this.canvasCtx.restore();
    }

    // The ray ends are placed in world px (isometric transform active), then
    // drawn in canvas px: line width and end dots stay round and the same
    // size at every zoom. All outlines first, so none covers another ray.
    private drawRays(ctx: CanvasRenderingContext2D, car: CarRenderState): void {
        const toCanvas = ctx.getTransform();
        const lines = new Path2D();
        const ends: DOMPoint[] = [];
        for (let i = 0; i < RAY_ANGLE_OFFSETS.length; i++) {
            // Same origin as GameEngine casts from (a corner or an edge middle).
            const [fx, fy] = RAY_ORIGINS[i];
            const origin = carPoint(car, fx, fy);
            const distance = car.rays[i] ?? 0;
            const angleRad = ((car.angle + RAY_ANGLE_OFFSETS[i]) * Math.PI) / 180;
            const start = toCanvas.transformPoint(origin);
            const end = toCanvas.transformPoint({
                x: origin.x + Math.cos(angleRad) * distance,
                y: origin.y + Math.sin(angleRad) * distance,
            });
            lines.moveTo(start.x, start.y);
            lines.lineTo(end.x, end.y);
            ends.push(end);
        }

        const px = this.pixelRatio;
        const dots = (radius: number): Path2D => {
            const path = new Path2D();
            for (const end of ends) {
                path.moveTo(end.x + radius, end.y);
                path.arc(end.x, end.y, radius, 0, Math.PI * 2);
            }
            return path;
        };
        ctx.save();
        ctx.resetTransform();
        ctx.lineCap = 'round';

        ctx.strokeStyle = RAY_OUTLINE_COLOR;
        ctx.fillStyle = RAY_OUTLINE_COLOR;
        ctx.lineWidth = (RAY_WIDTH_CSS + 2 * RAY_OUTLINE_CSS) * px;
        ctx.stroke(lines);
        ctx.fill(dots((RAY_END_RADIUS_CSS + RAY_OUTLINE_CSS) * px));

        ctx.strokeStyle = RAY_COLOR;
        ctx.fillStyle = RAY_COLOR;
        ctx.lineWidth = RAY_WIDTH_CSS * px;
        ctx.stroke(lines);
        ctx.fill(dots(RAY_END_RADIUS_CSS * px));
        ctx.restore();
    }

    private drawCollisionDebug(ctx: CanvasRenderingContext2D, car: CarRenderState): void {
        const halfWidth = car.widthPx / 2;
        const halfLength = car.lengthPx / 2;
        const rad = (car.angle * Math.PI) / 180;
        const centerX = car.x + halfWidth;
        const centerY = car.y + halfLength;

        const corners = [
            { x: -halfLength, y: -halfWidth },
            { x:  halfLength, y: -halfWidth },
            { x: -halfLength, y:  halfWidth },
            { x:  halfLength, y:  halfWidth },
        ];
        const rotated = corners.map(c => ({
            x: centerX + c.x * Math.cos(rad) - c.y * Math.sin(rad),
            y: centerY + c.x * Math.sin(rad) + c.y * Math.cos(rad),
        }));

        for (const corner of rotated) {
            ctx.strokeStyle = DEBUG_CORNER_STROKE;
            ctx.beginPath();
            ctx.arc(corner.x, corner.y, COLLISION_CHECK_RADIUS, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = DEBUG_CORNER_FILL;
            ctx.beginPath();
            ctx.arc(corner.x, corner.y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = DEBUG_CENTER_FILL;
        ctx.beginPath();
        ctx.arc(centerX, centerY, 4, 0, Math.PI * 2);
        ctx.fill();
    }

    private drawFps(fps: number): void {
        const canvas = this.fpsCtx.canvas;
        this.fpsCtx.clearRect(0, 0, canvas.width, canvas.height);
        this.fpsCtx.fillText(`FPS: ${fps}`, 10, 10);
    }
}
