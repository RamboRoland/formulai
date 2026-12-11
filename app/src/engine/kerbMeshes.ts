import * as THREE from 'three';
import type { DrawTrack } from './DrawTrack';
import { asphaltGeometry } from './trackGround';
import { drawKerb } from '~/tracks/vector/kerbs';

// The kerbs on the 3D ground (.claude/tasks/kerbs.md): each kerb's area as
// a flat mesh, textured with the same red / white painting as the 2D view
// (drawKerb onto a small canvas), so both views match. Flat on the ground
// for now (phase 1: drawn only); over the asphalt and its edge paint.
const TEXTURE_SCALE = 32 / 24;   // texture px per world px (24 px = 1 m → 32 texels per metre: ~10 per 0.3 m block)
const TEXTURE_MAX = 2048;

export function kerbMeshes(track: DrawTrack, gradientMap: THREE.Texture): THREE.Mesh[] {
    return track.kerbs().filter(k => k.ring.length >= 3).map(({ shape, ring }) => {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of ring) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
        const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
        const scale = Math.min(TEXTURE_SCALE, TEXTURE_MAX / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(w * scale) + 2;
        canvas.height = Math.ceil(h * scale) + 2;
        const ctx = canvas.getContext('2d')!;
        ctx.setTransform(scale, 0, 0, scale, -minX * scale + 1, -minY * scale + 1);
        drawKerb(ctx, shape);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const geometry = asphaltGeometry([ring], 0);
        // World x / z → the canvas (flipY: the canvas' top row is v = 1).
        const pos = geometry.getAttribute('position');
        const uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
            uv[i * 2] = ((pos.getX(i) - minX) * scale + 1) / canvas.width;
            uv[i * 2 + 1] = 1 - ((pos.getZ(i) - minY) * scale + 1) / canvas.height;
        }
        geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        const mesh = new THREE.Mesh(geometry, new THREE.MeshToonMaterial({
            map: texture, gradientMap,
            // Over the asphalt AND its edge paint (the kerb replaces the line there).
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8,
        }));
        mesh.receiveShadow = true;
        return mesh;
    });
}

// Frees a kerb mesh's GPU data (geometry, texture, material).
export function disposeKerbMesh(mesh: THREE.Mesh): void {
    mesh.geometry.dispose();
    const material = mesh.material as THREE.MeshToonMaterial;
    material.map?.dispose();
    material.dispose();
}
