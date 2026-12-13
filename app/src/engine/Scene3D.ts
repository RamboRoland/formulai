import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CarRenderState } from './RenderSnapshot';
import { CollisionEffects } from './collisionEffects';
import { CrashDrivers } from './crashDrivers';
import { SeeThroughHoles } from './seeThrough';
import { Headlights, type HeadlightMount } from './headlights';
import { Rain } from './rain';
import { TrackReflection } from './trackReflection';
import { TireMarks } from './tireMarks';
import type { DrawTrack, Prop } from './DrawTrack';
import { fromMetersToPixels } from '~/helper';
import { paintGeometry } from './paintStrips';
import { disposeKerbMesh, kerbMeshes } from './kerbMeshes';
import { KerbGround } from './kerbGround';
import { carPoint } from './carBody';
import { wheelsOf } from './tireMarks';
import { asphaltGeometry } from './trackGround';
import { RubberLine } from './rubberLine';
import { Crowd, STAND_MODELS } from './crowd';
import { TYRE_RADIUS_PX } from '~/tracks/vector/tyreWalls';
import { TRACK_FILL } from './DrawTrack';

// orbit: the free camera locked onto the leader (same switching / glide as
// the other views, via the snapshot focus); free: unattached.
export type CameraMode = 'isometric' | 'chase' | 'cockpit' | 'orbit' | 'free';
export const CAMERA_MODES: CameraMode[] = ['isometric', 'chase', 'cockpit', 'orbit', 'free'];
// Ground outside the track (2D canvas, track texture and 3D ground plane).
export const GRASS_COLOR = '#6f9e4c';
// Painted lines on the track (the 2D edge line's colour).
const PAINT_COLOR = '#d8d8d8';

const smoothstep = (edge0: number, edge1: number, x: number): number => {
    const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
    return t * t * (3 - 2 * t);
};

// 1 = full day, 0 = night, smooth through dawn / dusk. `hours` 0–24.
export const daylight = (hours: number): number =>
    smoothstep(DAWN[0], DAWN[1], hours) * (1 - smoothstep(DUSK[0], DUSK[1], hours));

export type SceneView = {
    mode: CameraMode;
    track: DrawTrack;
    followId?: string;  // car the chase / cockpit camera rides with
    focusX: number;     // isometric camera centre + zoom
    focusY: number;
    zoom: number;
    transition: number; // followId just changed: eased 0 → 1 glide from the old car's camera
};

const MODEL_DIR = '/assets/models/';
// Race car nodes turned by the steering (wheelAngle).
const FRONT_WHEEL_NODES = ['wheelFrontLeft', 'wheelFrontRight'];
// The headlight sits midway between the front wheel hubs (on the centre
// line, at the front axle), lifted this far (model units) up on the body:
// about level with the top of the wheel (body is ~0.05–0.37 high).
const HEADLIGHT_LIFT = 0.12;
// Race car nodes that fly apart in a collision.
const CAR_PART_NODES = ['body', 'wheelBackLeft', 'wheelBackRight', ...FRONT_WHEEL_NODES];
const CAR_MODEL = 'raceCar';
// The body leans with the forces on it (display only; a kart frame is
// stiff): nose down braking / up on the gas, rolls to the outside of a turn.
// lateralG is the tyres' real side force, so speed and turn radius (v² / r)
// are already in it.
const PITCH_DEG_PER_G = 3.2;
const ROLL_DEG_PER_G = 3;
const MAX_TILT_DEG = 5;
const CAR_BODY_MATERIAL = 'red';
// The car model's tyres (its own grey) drawn rubber-coloured, as the tyre walls.
const CAR_TYRE_MATERIAL = 'carTire';
// A paused car's body (its agent froze it in place).
const PAUSED_CAR_COLOR = '#8a8a8a';
const CAMERA_DISTANCE = 5000;
const SHADOW_MAP_SIZE = 4096;
// Casters just outside the view still throw shadows into it.
const SHADOW_MARGIN_PX = 600;
const SHADOW_OPACITY = 0.35;
// Sun path: rises in the east (+x) at 6, south (+y) at 12, sets west at 18.
// The moon takes the same path 12 hours later (night light, bluish, dim).
const SUNRISE_HOUR = 6;
const SUNSET_HOUR = 18;
// Twilight: daylight fades in / out over these hours (see daylight()).
const DAWN: [number, number] = [5.5, 7];
const DUSK: [number, number] = [17, 18.5];
const MOON_COLOR = new THREE.Color(0x8fa8ff);
const MOON_INTENSITY = 0.5;
const NIGHT_SKY_COLOR = new THREE.Color(0x0b1430);
const DAY_AMBIENT_SKY = new THREE.Color(0xdde8ff);
const NIGHT_AMBIENT_SKY = new THREE.Color(0x4a5a8a);
const DAY_AMBIENT_INTENSITY = 1.2;
const NIGHT_AMBIENT_INTENSITY = 0.35;
const MAX_SUN_ELEVATION = (60 * Math.PI) / 180;
const MIN_SUN_ELEVATION = (8 * Math.PI) / 180;
const NOON_SUN_COLOR = new THREE.Color(0xffffff);
const LOW_SUN_COLOR = new THREE.Color(0xffa060);
// Cel shading: three flat light bands.
const TOON_BANDS = [110, 190, 255];
// Chase camera (a drone): flies towards a point behind and above the car,
// looking a little ahead of it; position and look-at catch up with
// time constant CHASE_LAG_S (≈ 0.5 s to get there), so steering twitches,
// braking and a new car to follow are smoothed.
const CHASE_BEHIND_PX = fromMetersToPixels(10);
const CHASE_HEIGHT_PX = fromMetersToPixels(6);
const CHASE_LOOK_AHEAD_PX = fromMetersToPixels(4);
const CHASE_FOV = 60;
const CHASE_LAG_S = 0.17;
// Cockpit camera: the driver's eye, just behind the car's centre.
const COCKPIT_EYE_HEIGHT_PX = fromMetersToPixels(1);
const COCKPIT_EYE_BACK = 0.2; // × car length
const COCKPIT_LOOK_AHEAD_PX = fromMetersToPixels(10);
const COCKPIT_FOV = 75;
// Free camera (orbit controls): starts this far from what the view looked
// at, along the isometric view direction.
const FREE_FOV = 60;
const FREE_START_DISTANCE_PX = fromMetersToPixels(60);
const FREE_MIN_DISTANCE_PX = fromMetersToPixels(2);
const FREE_MAX_DISTANCE_PX = fromMetersToPixels(600);
// Perspective views: shadows within this distance, sky and haze beyond.
// (One shadow map: a smaller area keeps the shadows near the car crisp.)
const PERSPECTIVE_SHADOW_REACH_PX = fromMetersToPixels(50);
const SKY_COLOR = new THREE.Color(0x9fd4ff);
// Fog amount 0–1 sets the visibility: the distance where objects are ~95%
// fogged, from barely there to thick (exponentially); 0 is no fog at all.
// Exponential-squared fog thickens gradually from the camera outwards (depth),
// where linear fog is clear up to a point and then a wall.
const FOG_CLEAR_VISIBILITY_PX = fromMetersToPixels(3000);
const FOG_THICK_VISIBILITY_PX = fromMetersToPixels(25);
const FOG_95_PERCENT = 1.73; // density × distance where exp² fog is ~95%
const GROUND_SIZE_PX = fromMetersToPixels(5000);
// Tyre walls in the perspective views: tyres stacked TYRE_STACK high.
const TYRE_STACK = 2;
const TYRE_HEIGHT_PX = fromMetersToPixels(0.22);
const TYRE_COLOR = '#1c1c1c';
const TYRE_HOLE_COLOR = '#0a0a0a';
// Wet-road reflection plane: the track's bounds plus this on every side.
const REFLECTION_MARGIN_PX = fromMetersToPixels(1);

type ModelTemplate = { object: THREE.Object3D; size: THREE.Vector3; animations: THREE.AnimationClip[] };
type CarInstance = {
    pivot: THREE.Group;
    bodyMaterial: THREE.MeshToonMaterial | null;
    frontWheels: THREE.Object3D[];
    tilt: THREE.Group | null; // holds the body: pitch / roll about its centre at ground level
    colliding: boolean;
    spawnId: number;
    wrecked: boolean; // hidden (its parts lie around as debris) until a respawn
    velocity: THREE.Vector3; // three X / Z px/s, measured frame to frame (the wreck flies on with it)
    movedAt: number;         // seconds, when the position was last set
};

// The 3D world (Kenney racing kit models): props, cars, a sun and the
// shadows they cast. Visual only — plays no part in physics. Ground is y=0;
// world (x, y) maps to three (X, Z).
//
// Isometric mode: a transparent layer over the Renderer's 2D track. Its
// orthographic camera matches the 2D isometric canvas transform (rotate
// isoRotationDeg, then squash Y by isoTilt), so it lines up pixel-for-pixel;
// the ground is an invisible shadow catcher.
// Chase / cockpit: a perspective camera on the followed car; the ground is a
// grass plane plus the 2D track (Track.draw) baked into a texture.
export class Scene3D {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.OrthographicCamera();
    private readonly perspectiveCamera = new THREE.PerspectiveCamera(CHASE_FOV, 1, 1, FOG_CLEAR_VISIBILITY_PX * 2);
    private readonly skyColor = SKY_COLOR.clone();
    private readonly fog = new THREE.FogExp2(SKY_COLOR, 0);
    private fogAmount = 0.4;
    private dark = 0; // 1 − daylight
    private headlightsOn = false;
    private readonly freeCamera = new THREE.PerspectiveCamera(FREE_FOV, 1, 1, FOG_CLEAR_VISIBILITY_PX * 2);
    private freeControls: OrbitControls | null = null;
    private readonly viewDirection: THREE.Vector3;
    private readonly sun = new THREE.DirectionalLight();
    private readonly sunDirection = new THREE.Vector3();
    private readonly ambient = new THREE.HemisphereLight(DAY_AMBIENT_SKY, 0x557744, DAY_AMBIENT_INTENSITY);
    // Invisible ground that only shows the shadows falling on it.
    private readonly shadowCatcher = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new THREE.ShadowMaterial({ opacity: SHADOW_OPACITY }),
    );
    private readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshToonMaterial>;
    // The track for the perspective views, all real geometry (sharp at any
    // distance), built once per track (buildTrack): the asphalt, its paint
    // (edge + grid boxes as strips, start / finish squares) and the tyre
    // walls as stacked 3D tyres. Isometric draws the 2D track instead.
    private readonly trackSurface: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
    private trackSurfaceFor: DrawTrack | null = null;
    private readonly trackPaint: THREE.Mesh<THREE.BufferGeometry, THREE.MeshToonMaterial>;
    // The kerbs (kerbMeshes), rebuilt per track, and the ground they make
    // for the karts to sit on (display only; null = flat).
    private kerbs: THREE.Mesh[] = [];
    private kerbGround: KerbGround | null = null;
    private readonly tyreGeometry = new THREE.CylinderGeometry(TYRE_RADIUS_PX, TYRE_RADIUS_PX, TYRE_HEIGHT_PX, 20);
    private readonly tyreHoleGeometry = new THREE.CylinderGeometry(TYRE_RADIUS_PX * 0.45, TYRE_RADIUS_PX * 0.45, 0.5, 16);
    private tyres: THREE.InstancedMesh[] = [];
    private readonly loader = new GLTFLoader();
    private readonly templates = new Map<string, Promise<ModelTemplate>>();
    private readonly toonMaterials = new Map<THREE.Material, THREE.MeshToonMaterial>();
    private readonly gradientMap: THREE.DataTexture;
    private readonly propsGroup = new THREE.Group();
    private props: Prop[] | null = null;
    private carTemplate: ModelTemplate | null = null;
    // Headlight position in car model space (null until the model loads).
    private headlightMount: THREE.Vector3 | null = null;
    private readonly cars = new Map<string, CarInstance>();
    private readonly collisionEffects = new CollisionEffects(this.scene);
    private readonly crashDrivers = new CrashDrivers(this.scene, name => this.template(name));
    private readonly seeThrough = new SeeThroughHoles();
    private readonly crowd = new Crowd(name => this.template(name), object => this.seeThrough.patch(object));
    private readonly headlights = new Headlights(this.scene);
    private readonly rain = new Rain(this.scene);
    private readonly trackReflection = new TrackReflection(this.scene);
    private readonly tireMarks = new TireMarks(this.scene);
    private readonly rubberLine = new RubberLine(this.scene);
    private reflectionAmount = 0;
    private lastRenderSeconds: number | null = null;
    // Chase / cockpit: car the camera was on last frame, and the camera pose
    // a change of car glides from (null = settled).
    private followId: string | undefined;
    private switchFrom: { position: THREE.Vector3; quaternion: THREE.Quaternion } | null = null;
    // Chase (drone): where it is and looks now (null = not in chase → jumps
    // straight into place on the next chase frame).
    private drone: { position: THREE.Vector3; look: THREE.Vector3 } | null = null;
    private droneTrack: SceneView['track'] | null = null;

    public constructor(isoRotationDeg: number, private readonly isoTilt: number) {
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;

        // Camera elevation θ foreshortens the ground plane by sin θ, so
        // sin θ = isoTilt. Azimuth: the world direction that the 2D rotation
        // maps to "screen down" (towards the viewer).
        const elevation = Math.asin(isoTilt);
        const azimuth = (isoRotationDeg * Math.PI) / 180;
        this.viewDirection = new THREE.Vector3(
            Math.sin(azimuth) * Math.cos(elevation),
            Math.sin(elevation),
            Math.cos(azimuth) * Math.cos(elevation),
        );
        this.camera.near = 1;
        this.camera.far = CAMERA_DISTANCE * 2;

        this.gradientMap = new THREE.DataTexture(new Uint8Array(TOON_BANDS), TOON_BANDS.length, 1, THREE.RedFormat);
        this.gradientMap.minFilter = THREE.NearestFilter;
        this.gradientMap.magFilter = THREE.NearestFilter;
        this.gradientMap.needsUpdate = true;

        this.sun.castShadow = true;
        this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
        // Shadow-map texels are ~1 world px; a small bias keeps cars from
        // shadowing themselves. Props don't receive shadows at all (their
        // big flat walls would stripe — "shadow acne"); the toon bands
        // shade them instead.
        this.sun.shadow.bias = -0.001;
        this.sun.shadow.normalBias = 1.5;
        this.shadowCatcher.receiveShadow = true;

        // Ground just below the asphalt. A 1 px gap is too small for the
        // depth buffer far from the camera (the two flicker), so the ground
        // draws first and writes no depth: everything else covers it.
        this.ground = new THREE.Mesh(
            new THREE.PlaneGeometry(GROUND_SIZE_PX, GROUND_SIZE_PX).rotateX(-Math.PI / 2),
            new THREE.MeshToonMaterial({ color: GRASS_COLOR, gradientMap: this.gradientMap, depthWrite: false }),
        );
        this.ground.position.y = -1;
        this.ground.renderOrder = -1;
        this.trackSurface = new THREE.Mesh(
            new THREE.BufferGeometry(),
            new THREE.MeshToonMaterial({ color: TRACK_FILL, gradientMap: this.gradientMap }),
        );
        // Drawn over the asphalt (same height; polygonOffset wins the depth
        // test). Colours per vertex (white lines, black / white squares).
        this.trackPaint = new THREE.Mesh(
            new THREE.BufferGeometry(),
            new THREE.MeshToonMaterial({
                vertexColors: true, gradientMap: this.gradientMap,
                polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
            }),
        );
        this.ground.receiveShadow = true;
        this.trackSurface.receiveShadow = true;
        this.trackPaint.receiveShadow = true;

        this.scene.add(this.ambient, this.sun, this.sun.target, this.shadowCatcher, this.ground, this.trackSurface, this.trackPaint, this.propsGroup);
        this.setTimeOfDay(15);

        this.template(CAR_MODEL).then(template => {
            this.carTemplate = template;
            // Only the wheels: the body shares the tyre material for its trim.
            const rubber = new THREE.MeshToonMaterial({ name: CAR_TYRE_MATERIAL, color: TYRE_COLOR, gradientMap: this.gradientMap });
            for (const name of [...FRONT_WHEEL_NODES, 'wheelBackLeft', 'wheelBackRight']) {
                template.object.getObjectByName(name)?.traverse(obj => {
                    const mesh = obj as THREE.Mesh;
                    if (mesh.isMesh && (mesh.material as THREE.Material).name === CAR_TYRE_MATERIAL) mesh.material = rubber;
                });
            }
            template.object.updateMatrixWorld(true);
            const hubs = FRONT_WHEEL_NODES.flatMap(name =>
                template.object.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()) ?? []);
            if (hubs.length === 0) return;
            this.headlightMount = hubs.reduce((sum, hub) => sum.add(hub), new THREE.Vector3())
                .divideScalar(hubs.length);
            this.headlightMount.y += HEADLIGHT_LIFT;
        });
    }

    // Moves the sun along its arc. `hours` in [SUNRISE_HOUR, SUNSET_HOUR].
    // 0–24 h. By day the sun, at night the moon (same light, path 12 h on).
    public setTimeOfDay(hours: number): void {
        const day = daylight(hours);
        this.dark = 1 - day;
        const sunUp = hours >= SUNRISE_HOUR && hours <= SUNSET_HOUR;
        const pathHours = sunUp ? hours : (hours + 12) % 24;
        const dayFraction = Math.min(Math.max((pathHours - SUNRISE_HOUR) / (SUNSET_HOUR - SUNRISE_HOUR), 0), 1);
        const elevation = Math.max(MIN_SUN_ELEVATION, MAX_SUN_ELEVATION * Math.sin(Math.PI * dayFraction));
        // Compass bearing from north (-y), clockwise: east → south → west.
        const bearing = Math.PI / 2 + dayFraction * Math.PI;
        this.sunDirection.set(
            Math.sin(bearing) * Math.cos(elevation),
            Math.sin(elevation),
            -Math.cos(bearing) * Math.cos(elevation),
        );
        const height = elevation / MAX_SUN_ELEVATION;
        if (sunUp) {
            this.sun.color.copy(LOW_SUN_COLOR).lerp(NOON_SUN_COLOR, Math.sqrt(height));
            this.sun.intensity = (1.6 + 1.4 * height) * Math.max(day, 0.15);
        } else {
            this.sun.color.copy(MOON_COLOR);
            this.sun.intensity = MOON_INTENSITY * Math.max(this.dark, 0.3);
        }
        this.ambient.color.copy(NIGHT_AMBIENT_SKY).lerp(DAY_AMBIENT_SKY, day);
        this.ambient.intensity = NIGHT_AMBIENT_INTENSITY + (DAY_AMBIENT_INTENSITY - NIGHT_AMBIENT_INTENSITY) * day;
        this.skyColor.copy(NIGHT_SKY_COLOR).lerp(SKY_COLOR, day);
        this.fog.color.copy(this.skyColor);
        this.shadowCatcher.material.opacity = SHADOW_OPACITY * (0.4 + 0.6 * day);
    }

    // 0 = day, 1 = night (for the 2D layer the Renderer darkens to match).
    public get darkness(): number {
        return this.dark;
    }

    // 0 = no fog at all, 1 = thick. Shows in the perspective views.
    public setFog(amount: number): void {
        this.fogAmount = amount;
    }

    // 0 = dry, 1 = skyfall.
    public setRain(amount: number): void {
        this.rain.intensity = amount;
    }

    // 0 = none, 1 = mirror-like. Only the track surface reflects, in the perspective views.
    public setReflections(amount: number): void {
        this.reflectionAmount = amount;
    }

    public setHeadlights(on: boolean): void {
        this.headlightsOn = on;
    }

    // World position of `car`'s headlight, same fit as the 3D model; null
    // until the model has loaded.
    public headlightPoint(car: CarRenderState): HeadlightMount | null {
        const template = this.carTemplate;
        const mount = this.headlightMount;
        if (!template || !mount) return null;
        const scale = car.widthPx / template.size.x;
        const rad = (car.angle * Math.PI) / 180;
        const forwardX = Math.cos(rad);
        const forwardY = Math.sin(rad);
        const centerX = car.x + car.widthPx / 2;
        const centerY = car.y + car.lengthPx / 2;
        // Model faces +Z with +X on its left; the car's right is (−forwardY, forwardX).
        const ahead = mount.z * scale;
        const right = -mount.x * scale;
        return {
            x: centerX + forwardX * ahead - forwardY * right,
            y: centerY + forwardY * ahead + forwardX * right,
            height: mount.y * scale,
        };
    }

    // Swaps the decorative props (one array per track; same array = no-op).
    public setProps(props: Prop[]): void {
        if (props === this.props) return;
        this.props = props;
        this.propsGroup.clear();
        for (const prop of props) {
            this.template(prop.model).then(template => {
                if (this.props !== props) return;
                this.seeThrough.patch(template.object);
                const scale = prop.diameterPx / Math.max(template.size.x, template.size.z);
                const pivot = this.instance(template, prop.x, prop.y, prop.rotationY, scale);
                this.propsGroup.add(pivot);
                if (STAND_MODELS.includes(prop.model)) this.crowd.seat(pivot, prop, () => this.props === props);
            });
        }
    }

    // Renders one frame at canvas size and returns the canvas. Isometric:
    // transparent where there's nothing 3D or shadowed. Chase / cockpit: the
    // whole picture (falls back to isometric without a car to follow).
    public render(cars: CarRenderState[], view: SceneView, width: number, height: number): HTMLCanvasElement {
        const now = performance.now() / 1000;
        const dt = this.lastRenderSeconds === null ? 0 : Math.min(now - this.lastRenderSeconds, 0.1);
        this.syncCars(cars, now);
        this.collisionEffects.update(now, dt);
        this.crashDrivers.update(now);
        this.lastRenderSeconds = now;
        this.crowd.update(now);

        const canvas = this.renderer.domElement;
        if (canvas.width !== width || canvas.height !== height) this.renderer.setSize(width, height, false);

        const free = view.mode === 'free' || view.mode === 'orbit';
        const follow = view.mode === 'chase' || view.mode === 'cockpit' ? cars.find(car => car.id === view.followId) : undefined;
        const perspective = free || !!follow;
        if (!free && this.freeControls) this.freeControls.enabled = false;
        this.shadowCatcher.visible = !perspective;
        this.ground.visible = perspective;
        this.trackSurface.visible = perspective;
        this.trackPaint.visible = perspective;
        for (const kerb of this.kerbs) kerb.visible = perspective;
        for (const mesh of this.tyres) mesh.visible = perspective;
        this.trackReflection.update(this.reflectionAmount, perspective, width, height);
        this.scene.background = perspective ? this.skyColor : null;
        this.scene.fog = perspective && this.fogAmount > 0 ? this.fog : null;
        const visibility = FOG_CLEAR_VISIBILITY_PX * (FOG_THICK_VISIBILITY_PX / FOG_CLEAR_VISIBILITY_PX) ** this.fogAmount;
        this.fog.density = FOG_95_PERCENT / visibility;
        const farPlane = visibility * 2;

        let camera: THREE.Camera;
        const shadowCenter = new THREE.Vector3();
        let reach: number;
        // Out of chase, or onto another track: the drone starts in place again.
        if (!follow || view.track !== this.droneTrack) this.drone = null;
        this.droneTrack = view.track;
        if (!follow) {
            this.followId = undefined;
            this.switchFrom = null;
        } else if (follow.id !== this.followId) {
            if (this.followId !== undefined) {
                this.switchFrom = {
                    position: this.perspectiveCamera.position.clone(),
                    quaternion: this.perspectiveCamera.quaternion.clone(),
                };
            }
            this.followId = follow.id;
        }
        if (free) {
            this.buildTrack(view.track);
            const cam = this.freeCamera;
            const controls = this.freeControls;
            // Entering free mode: start over what the view was looking at.
            if (controls && !controls.enabled) {
                const followed = cars.find(car => car.id === view.followId);
                controls.target.set(
                    followed ? followed.x + followed.widthPx / 2 : view.focusX,
                    0,
                    followed ? followed.y + followed.lengthPx / 2 : view.focusY,
                );
                cam.position.copy(controls.target).addScaledVector(this.viewDirection, FREE_START_DISTANCE_PX);
                controls.enabled = true;
            }
            // Orbit: carry target and camera along with the leader (focus).
            if (controls && view.mode === 'orbit') {
                const shift = new THREE.Vector3(view.focusX - controls.target.x, 0, view.focusY - controls.target.z);
                controls.target.add(shift);
                cam.position.add(shift);
            }
            if (controls) controls.enablePan = view.mode === 'free';
            controls?.update();
            const target = controls?.target ?? new THREE.Vector3(view.focusX, 0, view.focusY);
            // Fog and shadows scale with how far out the camera is.
            const distance = cam.position.distanceTo(target);
            this.fog.density = FOG_95_PERCENT / (visibility + distance);
            cam.far = (visibility + distance) * 2;
            cam.aspect = width / height;
            cam.updateProjectionMatrix();
            camera = cam;
            reach = Math.max(PERSPECTIVE_SHADOW_REACH_PX, distance);
            shadowCenter.set(target.x, 0, target.z);
        } else if (follow) {
            this.buildTrack(view.track);
            const centerX = follow.x + follow.widthPx / 2;
            const centerY = follow.y + follow.lengthPx / 2;
            const forwardX = Math.cos((follow.angle * Math.PI) / 180);
            const forwardY = Math.sin((follow.angle * Math.PI) / 180);
            const cam = this.perspectiveCamera;
            if (view.mode === 'chase') {
                cam.fov = CHASE_FOV;
                const position = new THREE.Vector3(centerX - forwardX * CHASE_BEHIND_PX, CHASE_HEIGHT_PX, centerY - forwardY * CHASE_BEHIND_PX);
                const look = new THREE.Vector3(centerX + forwardX * CHASE_LOOK_AHEAD_PX, 0, centerY + forwardY * CHASE_LOOK_AHEAD_PX);
                if (!this.drone) {
                    this.drone = { position, look };
                } else {
                    const k = 1 - Math.exp(-dt / CHASE_LAG_S);
                    this.drone.position.lerp(position, k);
                    this.drone.look.lerp(look, k);
                }
                cam.position.copy(this.drone.position);
                cam.lookAt(this.drone.look);
                // The drone flies over to a new car itself (no switch glide).
                this.switchFrom = null;
            } else {
                this.drone = null;
                const back = follow.lengthPx * COCKPIT_EYE_BACK;
                cam.fov = COCKPIT_FOV;
                cam.position.set(centerX - forwardX * back, COCKPIT_EYE_HEIGHT_PX, centerY - forwardY * back);
                cam.lookAt(centerX + forwardX * COCKPIT_LOOK_AHEAD_PX, 0, centerY + forwardY * COCKPIT_LOOK_AHEAD_PX);
            }
            if (this.switchFrom && view.transition < 1) {
                cam.position.lerpVectors(this.switchFrom.position, cam.position, view.transition);
                cam.quaternion.slerpQuaternions(this.switchFrom.quaternion, cam.quaternion, view.transition);
            } else {
                this.switchFrom = null;
            }
            cam.far = farPlane;
            cam.aspect = width / height;
            cam.updateProjectionMatrix();
            camera = cam;
            // Shadows where the camera looks: mostly ahead of the car.
            reach = PERSPECTIVE_SHADOW_REACH_PX;
            shadowCenter.set(centerX + forwardX * reach * 0.6, 0, centerY + forwardY * reach * 0.6);
        } else {
            shadowCenter.set(view.focusX, 0, view.focusY);
            this.camera.left = -width / 2 / view.zoom;
            this.camera.right = width / 2 / view.zoom;
            this.camera.top = height / 2 / view.zoom;
            this.camera.bottom = -height / 2 / view.zoom;
            this.camera.position.copy(shadowCenter).addScaledVector(this.viewDirection, CAMERA_DISTANCE);
            this.camera.lookAt(shadowCenter);
            this.camera.updateProjectionMatrix();
            camera = this.camera;
            // Everything visible (the squashed screen height covers
            // 1/isoTilt as much ground) plus a margin.
            reach = Math.hypot(width, height / this.isoTilt) / 2 / view.zoom + SHADOW_MARGIN_PX;
        }

        // Sun and shadow area follow the view.
        this.sun.target.position.copy(shadowCenter);
        this.sun.position.copy(shadowCenter).addScaledVector(this.sunDirection, CAMERA_DISTANCE);
        const shadowCamera = this.sun.shadow.camera;
        shadowCamera.left = -reach;
        shadowCamera.right = reach;
        shadowCamera.top = reach;
        shadowCamera.bottom = -reach;
        shadowCamera.near = Math.max(1, CAMERA_DISTANCE - reach * 2);
        shadowCamera.far = CAMERA_DISTANCE + reach * 2;
        shadowCamera.updateProjectionMatrix();
        this.shadowCatcher.position.copy(shadowCenter);
        this.shadowCatcher.scale.set(reach * 2, 1, reach * 2);
        this.ground.position.x = shadowCenter.x;
        this.ground.position.z = shadowCenter.z;
        this.rain.update(now, shadowCenter.x, shadowCenter.z, reach);
        this.rubberLine.update(cars, view.track, this.renderer, this.sunDirection);
        this.tireMarks.update(cars, now, view.track);

        this.headlights.update(cars.map(car => ({
            car,
            mount: this.cars.get(car.id)?.wrecked ? null : this.headlightPoint(car),
        })), this.headlightsOn);
        this.seeThrough.update(cars, camera, this.renderer);
        this.renderer.render(this.scene, camera);
        return canvas;
    }

    // See-through mode: props get a hole around each car on screen.
    public setSeeThrough(enabled: boolean): void {
        this.seeThrough.enabled = enabled;
    }

    // Free mode input on `element` (the visible game canvas): left drag
    // rotates, right / shift drag pans along the ground, wheel zooms.
    public attachFreeControls(element: HTMLElement): void {
        this.freeControls?.dispose();
        const controls = new OrbitControls(this.freeCamera, element);
        controls.enabled = false;
        controls.enableDamping = true;
        controls.screenSpacePanning = false;
        controls.minDistance = FREE_MIN_DISTANCE_PX;
        controls.maxDistance = FREE_MAX_DISTANCE_PX;
        controls.maxPolarAngle = Math.PI / 2 - 0.05; // stay above the ground
        this.freeControls = controls;
    }

    // The track's 3D ground for the perspective views, once per track:
    // asphalt mesh, paint, tyre walls.
    private buildTrack(track: DrawTrack): void {
        if (this.trackSurfaceFor === track) return;
        this.trackSurfaceFor = track;
        // Wrecks lie on the old track.
        this.collisionEffects.clearDebris();
        this.crashDrivers.clear();
        const rings = track.rings;
        this.trackSurface.geometry.dispose();
        this.trackSurface.geometry = asphaltGeometry(rings, 0);
        this.trackPaint.geometry.dispose();
        this.trackPaint.geometry = paintGeometry(track.paintStrips(), track.paintQuads(), 0, PAINT_COLOR);
        for (const kerb of this.kerbs) { this.scene.remove(kerb); disposeKerbMesh(kerb); }
        this.kerbs = kerbMeshes(track, this.gradientMap);
        this.kerbGround = new KerbGround(track);
        for (const kerb of this.kerbs) { kerb.visible = this.trackPaint.visible; this.scene.add(kerb); }

        for (const mesh of this.tyres) {
            this.scene.remove(mesh);
            mesh.dispose();
        }
        const centres = track.tyres();
        const body = new THREE.InstancedMesh(this.tyreGeometry,
            new THREE.MeshToonMaterial({ color: TYRE_COLOR, gradientMap: this.gradientMap }), centres.length * TYRE_STACK);
        const hole = new THREE.InstancedMesh(this.tyreHoleGeometry,
            new THREE.MeshToonMaterial({ color: TYRE_HOLE_COLOR, gradientMap: this.gradientMap }), centres.length);
        const m = new THREE.Matrix4();
        centres.forEach((c, i) => {
            for (let k = 0; k < TYRE_STACK; k++) {
                body.setMatrixAt(i * TYRE_STACK + k, m.makeTranslation(c.x, TYRE_HEIGHT_PX * (k + 0.5), c.y));
            }
            // A dark disc just on top of the stack: the tyre's hole.
            hole.setMatrixAt(i, m.makeTranslation(c.x, TYRE_HEIGHT_PX * TYRE_STACK, c.y));
        });
        body.castShadow = true;
        body.receiveShadow = true;
        this.tyres = [body, hole];
        this.scene.add(body, hole);

        // Wet-road reflection: masked to the asphalt (outline), over the
        // track's bounds plus a margin.
        const minX = track.bounds.minX - REFLECTION_MARGIN_PX;
        const minY = track.bounds.minY - REFLECTION_MARGIN_PX;
        this.trackReflection.bake(track, minX, minY,
            track.bounds.maxX - track.bounds.minX + REFLECTION_MARGIN_PX * 2,
            track.bounds.maxY - track.bounds.minY + REFLECTION_MARGIN_PX * 2);
    }

    // The WebGL canvas: shown on the page itself, over the 2D track canvas.
    public get canvas(): HTMLCanvasElement {
        return this.renderer.domElement;
    }

    public dispose(): void {
        this.freeControls?.dispose();
        this.collisionEffects.dispose();
        this.rain.dispose();
        this.trackReflection.dispose();
        this.rubberLine.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this.renderer.domElement.remove();
    }

    // `now` (seconds): hasCollision turning true → explosion + smoke there.
    private syncCars(cars: CarRenderState[], now: number): void {
        const template = this.carTemplate;
        if (!template) return;
        const seen = new Set<string>();
        for (const car of cars) {
            seen.add(car.id);
            let instance = this.cars.get(car.id);
            if (!instance) {
                const pivot = this.instance(template, 0, 0, 0, 1);
                // Own body material per car so each can carry its colour.
                let bodyMaterial: THREE.MeshToonMaterial | null = null;
                pivot.traverse(obj => {
                    const mesh = obj as THREE.Mesh;
                    // Cars drive through prop shadows.
                    mesh.receiveShadow = true;
                    if ((mesh.material as THREE.Material | undefined)?.name !== CAR_BODY_MATERIAL) return;
                    bodyMaterial ??= (mesh.material as THREE.MeshToonMaterial).clone();
                    mesh.material = bodyMaterial;
                });
                const frontWheels = FRONT_WHEEL_NODES.flatMap(name => pivot.getObjectByName(name) ?? []);
                instance = { pivot, bodyMaterial, frontWheels, tilt: this.tiltGroup(pivot), colliding: car.hasCollision, spawnId: car.spawnId, wrecked: false, velocity: new THREE.Vector3(), movedAt: now };
                this.cars.set(car.id, instance);
                this.scene.add(pivot);
            }
            // The class's width (along model X), keeping the model's aspect
            // ratio: its wheels sit on the class's wheel tracks (rubber line,
            // tyre marks); longer than the car's box. Model faces +Z; car
            // angle 0 faces world +X.
            const centreX = car.x + car.widthPx / 2;
            const centreZ = car.y + car.lengthPx / 2;
            const elapsed = now - instance.movedAt;
            // Until it crashes (the crash frame stands still).
            if (!car.hasCollision && elapsed > 0) {
                instance.velocity.set((centreX - instance.pivot.position.x) / elapsed, 0, (centreZ - instance.pivot.position.z) / elapsed);
            }
            instance.movedAt = now;
            // On a raised kerb (display only, .claude/tasks/kerbs-3d.md step 2):
            // a rigid kart on the ground under its four wheels — one plane
            // through their heights: lift, pitch, roll. Heading first (YXZ).
            const ride = this.kerbRide(car);
            instance.pivot.position.set(centreX, ride.lift, centreZ);
            instance.pivot.rotation.order = 'YXZ';
            instance.pivot.rotation.y = Math.PI / 2 - (car.angle * Math.PI) / 180;
            // Model: +Z = nose, +X = the car's left: + rotation.x dips the
            // nose, + rotation.z lifts the left side.
            instance.pivot.rotation.x = -ride.pitch;
            instance.pivot.rotation.z = ride.roll;
            instance.pivot.scale.setScalar(car.widthPx / template.size.x);
            instance.bodyMaterial?.color.set(car.paused ? PAUSED_CAR_COLOR : car.color);
            // + wheelAngle = right = clockwise from above = −Y rotation.
            for (const wheel of instance.frontWheels) wheel.rotation.y = (-car.wheelAngle * Math.PI) / 180;
            if (instance.tilt) {
                // Model: +Z = nose, +X = the car's left. + rotation.x dips
                // the nose (braking: longitudinalG < 0); − rotation.z drops
                // the left side (turning right: lateralG > 0).
                const tilt = (degreesPerG: number, g: number) =>
                    (Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, degreesPerG * g)) * Math.PI) / 180;
                instance.tilt.rotation.x = -tilt(PITCH_DEG_PER_G, car.longitudinalG);
                instance.tilt.rotation.z = -tilt(ROLL_DEG_PER_G, car.lateralG);
            }
            // Respawned (reset / restart / next stage): back in one piece.
            if (car.spawnId !== instance.spawnId) {
                instance.spawnId = car.spawnId;
                instance.wrecked = false;
            }
            // Collision: explosion, and the car breaks into its parts (unless
            // it is already wrecked): a wreck with its own 10 s clock.
            if (car.hasCollision && !instance.colliding) {
                const centerX = car.x + car.widthPx / 2;
                const centerY = car.y + car.lengthPx / 2;
                this.collisionEffects.spawn(centerX, centerY, car.lengthPx, now);
                if (!instance.wrecked) {
                    instance.pivot.updateMatrixWorld(true);
                    const parts = CAR_PART_NODES.flatMap(name => instance.pivot.getObjectByName(name) ?? []);
                    this.collisionEffects.breakApart(now, parts, centerX, centerY, instance.velocity);
                    this.crashDrivers.eject(now, centerX, centerY, instance.velocity);
                    instance.wrecked = true;
                }
            }
            instance.colliding = car.hasCollision;
            instance.pivot.visible = !instance.wrecked;
        }
        for (const [id, instance] of this.cars) {
            if (seen.has(id)) continue;
            this.scene.remove(instance.pivot);
            this.cars.delete(id);
        }
    }

    // The kart's pose on the kerbs: the ground height under each wheel (FL,
    // FR, RR, RL, from the frame's `wheels`, as the tyre marks), a plane
    // through them — lift (px), pitch (rad, + = nose up), roll (rad, + = left
    // side up). Flat ground / crashed → 0.
    private kerbRide(car: CarRenderState): { lift: number; pitch: number; roll: number } {
        if (!this.kerbGround || car.hasCollision) return { lift: 0, pitch: 0, roll: 0 };
        const h = wheelsOf(car).map(w => { const p = carPoint(car, w.fx, w.fy); return this.kerbGround!.heightAt(p.x, p.y); });
        if (h.every(v => v === 0)) return { lift: 0, pitch: 0, roll: 0 };
        const [frontTrack, rearTrack, wheelbase] = car.wheels;
        const track = (frontTrack + rearTrack) / 2;
        const front = (h[0] + h[1]) / 2, rear = (h[2] + h[3]) / 2;
        const left = (h[0] + h[3]) / 2, right = (h[1] + h[2]) / 2;
        return {
            lift: (h[0] + h[1] + h[2] + h[3]) / 4,
            pitch: wheelbase > 0 ? Math.atan((front - rear) / wheelbase) : 0,
            roll: track > 0 ? Math.atan((left - right) / track) : 0,
        };
    }

    // A placed copy of a model (geometry and materials shared).
    // Moves the car's body node into a group at the body's centre, ground
    // level (the node's own origin is a corner), so it tilts in place.
    private tiltGroup(pivot: THREE.Group): THREE.Group | null {
        const body = pivot.getObjectByName('body');
        const parent = body?.parent;
        if (!body || !parent) return null;
        pivot.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(body);
        const centre = box.getCenter(new THREE.Vector3()).setY(box.min.y);
        const tilt = new THREE.Group();
        tilt.position.copy(parent.worldToLocal(centre));
        parent.add(tilt);
        tilt.attach(body);
        return tilt;
    }

    private instance(template: ModelTemplate, x: number, y: number, rotationY: number, scale: number): THREE.Group {
        const pivot = new THREE.Group();
        pivot.add(template.object.clone());
        pivot.position.set(x, 0, y);
        pivot.rotation.y = rotationY;
        pivot.scale.setScalar(scale);
        return pivot;
    }

    private template(name: string): Promise<ModelTemplate> {
        let template = this.templates.get(name);
        if (!template) {
            template = this.loader.loadAsync(`${MODEL_DIR}${name}.glb`).then(gltf => {
                const object = gltf.scene;
                // Centre on the ground plane: XZ-centred, base at y=0.
                const box = new THREE.Box3().setFromObject(object);
                const center = box.getCenter(new THREE.Vector3());
                object.position.set(-center.x, -box.min.y, -center.z);
                object.traverse(obj => {
                    const mesh = obj as THREE.Mesh;
                    if (!mesh.isMesh) return;
                    mesh.castShadow = true;
                    const source = mesh.material as THREE.MeshStandardMaterial;
                    // Character textures are a tiny colour palette: mipmapping blurs
                    // the small swatches to near white once the character is small.
                    if (source.map && name.startsWith('character-')) {
                        source.map.generateMipmaps = false;
                        source.map.minFilter = THREE.NearestFilter;
                        source.map.needsUpdate = true;
                    }
                    mesh.material = this.toon(source);
                });
                return { object, size: box.getSize(new THREE.Vector3()), animations: gltf.animations };
            });
            this.templates.set(name, template);
        }
        return template;
    }

    private toon(source: THREE.MeshStandardMaterial): THREE.MeshToonMaterial {
        let material = this.toonMaterials.get(source);
        if (!material) {
            material = new THREE.MeshToonMaterial({
                name: source.name,
                color: source.color,
                map: source.map,
                gradientMap: this.gradientMap,
            });
            this.toonMaterials.set(source, material);
        }
        return material;
    }
}
