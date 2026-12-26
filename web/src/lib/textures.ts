import * as THREE from 'three';

export function createGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, inner);
  g.addColorStop(0.32, mid);
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

// RingGeometry uses planar Cartesian UVs by default. Remapping U radially
// from 0 (inner edge) to 1 (outer edge) makes Saturn's 1D ring texture wrap cleanly.
export function createRadialRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments = 96
): THREE.RingGeometry {
  const geometry = new THREE.RingGeometry(innerRadius, outerRadius, thetaSegments, 1);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const v3 = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const radius = v3.length();
    const u = (radius - innerRadius) / Math.max(0.0001, outerRadius - innerRadius);
    uv.setXY(i, u, 0.5);
  }

  uv.needsUpdate = true;
  return geometry;
}

// Deterministic irregular rocky geometry so asteroids read as craggy NEOs,
// never smooth spheres. Reusing a small pool keeps GPU memory tiny.
export function createIrregularAsteroidGeometry(seed: number): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const pos = geometry.attributes.position;
  const v = new THREE.Vector3();

  // Slight triaxial elongation typical of real NEOs (e.g., Itokawa/Eros/Bennu).
  const stretchX = 0.88 + ((seed * 17) % 10) * 0.032;
  const stretchY = 0.72 + ((seed * 31) % 10) * 0.028;
  const stretchZ = 0.86 + ((seed * 47) % 10) * 0.03;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n1 = Math.sin(v.x * 3.1 + seed * 1.7) * Math.cos(v.y * 2.8 - seed * 0.9);
    const n2 = Math.sin(v.z * 5.2 + v.x * 2.9 + seed * 2.3);
    const n3 = Math.cos(v.y * 6.4 - v.z * 4.1 + seed * 0.5);
    const disp = 1.0 + 0.16 * n1 + 0.075 * n2 + 0.035 * n3;
    pos.setXYZ(i, v.x * disp * stretchX, v.y * disp * stretchY, v.z * disp * stretchZ);
  }

  geometry.computeVertexNormals();
  return geometry;
}
