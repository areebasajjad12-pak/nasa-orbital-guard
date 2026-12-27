import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CELESTIAL_BODIES } from '../data/solarSystem';

interface GalacticHelixProps {
  visible: boolean;
  timeScale: number;
  planetAnglesRef: React.MutableRefObject<Record<string, number>>;
}

// Galactic travel vector tilted ~60° from the ecliptic (XZ) plane.
// Points up/right/away so trails sweep dramatically downward/left behind the Sun.
const TILT_RAD = THREE.MathUtils.degToRad(60);
const AZIMUTH_RAD = THREE.MathUtils.degToRad(-32);
export const SUN_VELOCITY_DIR = new THREE.Vector3(
  Math.cos(TILT_RAD) * Math.cos(AZIMUTH_RAD),
  Math.sin(TILT_RAD),
  Math.cos(TILT_RAD) * Math.sin(AZIMUTH_RAD)
).normalize();

const TRAIL_COLOR: Record<string, string> = {
  mercury: '#dce3ed',
  venus: '#ffd485',
  earth: '#5ce1ff',
  mars: '#ff8a61',
  jupiter: '#f0c992',
  saturn: '#f5dc95',
  uranus: '#7ef2f5',
  neptune: '#6ba8ff',
};

// Number of spiral revolutions trailed behind the Sun along the travel axis.
const TRAIL_TURNS: Record<string, number> = {
  mercury: 3.4,
  venus: 2.5,
  earth: 1.9,
  mars: 1.5,
  jupiter: 0.98,
  saturn: 0.74,
  uranus: 0.54,
  neptune: 0.44,
};

const TRAIL_SEGMENTS = 140;
const TRAIL_LENGTH = 132;

const STREAK_COUNT = 420;
const STREAK_VOLUME = 300;

const RIBBON_VERT = `
  attribute float aProgress;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAG = `
  uniform vec3 uColor;
  uniform float uTime;
  varying float vProgress;
  void main() {
    // Bright right behind the planet (vProgress = 0), fading smoothly into the tail (1).
    float fade = pow(1.0 - vProgress, 1.35);
    // Flowing plasma pulses racing backward from planet into wake
    float wave = sin((vProgress * 4.5 - uTime * 2.4) * 6.2831853);
    float pulse = pow(max(0.0, wave), 3.0) * 0.55;
    float headBoost = smoothstep(0.18, 0.0, vProgress) * 0.5;
    vec3 col = mix(uColor, vec3(1.0), headBoost + pulse * 0.45);
    float alpha = clamp((0.68 + pulse) * fade + headBoost * 0.3, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const BOW_WAVE_VERT = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BOW_WAVE_FRAG = `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 viewDir = normalize(vViewPos);
    float rim = 1.0 - max(0.0, abs(dot(normalize(vNormal), viewDir)));
    // vUv.y: 1 = nose tip pointing into interstellar wind, 0 = trailing flared skirt
    float nose = smoothstep(0.05, 0.92, vUv.y);
    float tailFade = smoothstep(0.0, 0.38, vUv.y);
    float shimmer = 0.78 + 0.22 * sin(uTime * 3.2 - vUv.y * 12.0 + vUv.x * 12.566);
    float alpha = (0.18 + pow(rim, 1.8) * 0.52) * tailFade * (0.45 + 0.55 * nose) * shimmer;
    vec3 col = mix(vec3(1.0, 0.72, 0.34), vec3(1.0, 0.95, 0.8), nose);
    gl_FragColor = vec4(col, alpha);
  }
`;

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function GalacticHelix({
  visible,
  timeScale,
  planetAnglesRef,
}: GalacticHelixProps) {
  const planets = useMemo(() => CELESTIAL_BODIES.filter((b) => !b.isSun), []);

  // Build true 3D thick tapered ribbons (2 triangles per segment) so trails render
  // thick, bright, and identical across every GPU (WebGL locks Line width to 1px).
  const trails = useMemo(() => {
    return planets.map((body) => {
      const vertCount = (TRAIL_SEGMENTS + 1) * 2;
      const positions = new Float32Array(vertCount * 3);
      const progressAttr = new Float32Array(vertCount);
      const indices: number[] = [];

      for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
        const s = i / TRAIL_SEGMENTS;
        progressAttr[i * 2] = s;
        progressAttr[i * 2 + 1] = s;
        if (i < TRAIL_SEGMENTS) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('aProgress', new THREE.BufferAttribute(progressAttr, 1));
      geo.setIndex(indices);

      const uniforms = {
        uColor: { value: new THREE.Color(TRAIL_COLOR[body.id] ?? '#9fd4f0') },
        uTime: { value: 0 },
      };

      const mat = new THREE.ShaderMaterial({
        vertexShader: RIBBON_VERT,
        fragmentShader: RIBBON_FRAG,
        uniforms,
        transparent: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const baseWidth = Math.max(0.26, Math.min(0.85, body.sceneRadius * 0.42));
      return { body, geo, mat, uniforms, baseWidth };
    });
  }, [planets]);

  // Sun's thick glowing straight central wake ribbon
  const sunWake = useMemo(() => {
    const segs = 32;
    const vertCount = (segs + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const progressAttr = new Float32Array(vertCount);
    const indices: number[] = [];
    // Perpendicular vector to SUN_VELOCITY_DIR
    const side = new THREE.Vector3(0, 1, 0).cross(SUN_VELOCITY_DIR).normalize();

    for (let i = 0; i <= segs; i++) {
      const s = i / segs;
      const halfW = 1.65 * (1 - s * 0.85);
      const center = SUN_VELOCITY_DIR.clone().multiplyScalar(-s * TRAIL_LENGTH);
      positions[i * 6] = center.x + side.x * halfW;
      positions[i * 6 + 1] = center.y + side.y * halfW;
      positions[i * 6 + 2] = center.z + side.z * halfW;
      positions[i * 6 + 3] = center.x - side.x * halfW;
      positions[i * 6 + 4] = center.y - side.y * halfW;
      positions[i * 6 + 5] = center.z - side.z * halfW;
      progressAttr[i * 2] = s;
      progressAttr[i * 2 + 1] = s;
      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progressAttr, 1));
    geo.setIndex(indices);

    const uniforms = {
      uColor: { value: new THREE.Color('#ffcf78') },
      uTime: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERT,
      fragmentShader: RIBBON_FRAG,
      uniforms,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return { geo, mat, uniforms };
  }, []);

  // ~420 high-speed stretched star streaks rushing continuously past the Solar System
  const streaks = useMemo(() => {
    const rand = seededRand(2027);
    const anchors: THREE.Vector3[] = [];
    const speeds: number[] = [];
    const lengths: number[] = [];
    const positions = new Float32Array(STREAK_COUNT * 2 * 3);
    const colors = new Float32Array(STREAK_COUNT * 2 * 3);

    const coolWhite = new THREE.Color('#dceaff');
    const warmTint = new THREE.Color('#ffe7c2');
    const cyanTint = new THREE.Color('#9be0ff');

    for (let i = 0; i < STREAK_COUNT; i++) {
      anchors.push(
        new THREE.Vector3(
          (rand() - 0.5) * STREAK_VOLUME,
          (rand() - 0.5) * STREAK_VOLUME,
          (rand() - 0.5) * STREAK_VOLUME
        )
      );
      speeds.push(72 + rand() * 98);
      lengths.push(11 + rand() * 19);

      const pick = rand();
      const base = pick < 0.6 ? coolWhite : pick < 0.85 ? cyanTint : warmTint;
      const b = 0.45 + rand() * 0.5;
      colors[i * 6] = base.r * b;
      colors[i * 6 + 1] = base.g * b;
      colors[i * 6 + 2] = base.b * b;
      colors[i * 6 + 3] = 0;
      colors[i * 6 + 4] = 0;
      colors[i * 6 + 5] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;

    return { anchors, speeds, lengths, geo, mat, lines };
  }, []);

  // Solar bow-wave shock cone ahead of the Sun pointing into the Solar Apex
  const bowWave = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = wide trailing skirt, 1 = nose tip
      const y = (t - 0.5) * 18;
      // Smooth parabolic heliopause shock curve
      const r = Math.sqrt(Math.max(0, 1 - t)) * 16.5;
      pts.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(pts, 40);
    const uniforms = { uTime: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      vertexShader: BOW_WAVE_VERT,
      fragmentShader: BOW_WAVE_FRAG,
      uniforms,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      SUN_VELOCITY_DIR
    );
    const pos = SUN_VELOCITY_DIR.clone().multiplyScalar(11);
    const arrowStart = SUN_VELOCITY_DIR.clone().multiplyScalar(16);
    const arrowTip = SUN_VELOCITY_DIR.clone().multiplyScalar(33);
    const arrowGeo = new THREE.BufferGeometry().setFromPoints([arrowStart, arrowTip]);
    const arrowMat = new THREE.LineBasicMaterial({
      color: '#ffe099',
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const labelPos = SUN_VELOCITY_DIR.clone().multiplyScalar(37.5);
    return { geo, mat, uniforms, quat, pos, arrowGeo, arrowMat, arrowTip, labelPos };
  }, []);

  const halfVol = STREAK_VOLUME * 0.5;
  const wrapCoord = (val: number) => {
    if (val < -halfVol) return val + STREAK_VOLUME;
    if (val > halfVol) return val - STREAK_VOLUME;
    return val;
  };

  // Scratch vectors reused inside useFrame for zero GC pressure
  const centerVec = useMemo(() => new THREE.Vector3(), []);
  const tangentVec = useMemo(() => new THREE.Vector3(), []);
  const sideVec = useMemo(() => new THREE.Vector3(), []);
  const upRef = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const pulseTimeRef = useRef(0);

  useEffect(() => {
    return () => {
      trails.forEach((t) => {
        t.geo.dispose();
        t.mat.dispose();
      });
      sunWake.geo.dispose();
      sunWake.mat.dispose();
      streaks.geo.dispose();
      streaks.mat.dispose();
      bowWave.geo.dispose();
      bowWave.mat.dispose();
      bowWave.arrowGeo.dispose();
      bowWave.arrowMat.dispose();
    };
  }, [trails, sunWake, streaks, bowWave]);

  useFrame((_, delta) => {
    if (!visible) return;
    const clampedDelta = Math.min(delta, 0.05);

    // Advance flowing trail & bow-wave shaders whenever unpaused
    if (timeScale > 0) {
      pulseTimeRef.current += clampedDelta * (1.0 + Math.min(timeScale, 20) * 0.08);
    }
    sunWake.uniforms.uTime.value = pulseTimeRef.current;
    bowWave.uniforms.uTime.value = pulseTimeRef.current;

    // Update each planet's thick glowing corkscrew ribbon trailing behind the Sun.
    for (let p = 0; p < trails.length; p++) {
      const { body, geo, uniforms, baseWidth } = trails[p];
      uniforms.uTime.value = pulseTimeRef.current;
      const attr = geo.attributes.position as THREE.BufferAttribute;
      const headAngle = body.isEarth
        ? 0
        : planetAnglesRef.current[body.id] ?? body.initialAngle;
      const turns = TRAIL_TURNS[body.id] ?? 1.2;

      for (let i = 0; i <= TRAIL_SEGMENTS; i++) {
        const s = i / TRAIL_SEGMENTS;
        const angle = headAngle - s * turns * Math.PI * 2;
        const drift = s * TRAIL_LENGTH;
        const cx = Math.cos(angle) * body.orbitRadius - SUN_VELOCITY_DIR.x * drift;
        const cy = -SUN_VELOCITY_DIR.y * drift;
        const cz = Math.sin(angle) * body.orbitRadius - SUN_VELOCITY_DIR.z * drift;
        centerVec.set(cx, cy, cz);

        // Local tangent along spiral for crisp ribbon orientation
        tangentVec.set(
          -Math.sin(angle) * body.orbitRadius * 0.25 - SUN_VELOCITY_DIR.x,
          -SUN_VELOCITY_DIR.y,
          Math.cos(angle) * body.orbitRadius * 0.25 - SUN_VELOCITY_DIR.z
        );
        sideVec.crossVectors(tangentVec, upRef);
        if (sideVec.lengthSq() < 0.001) sideVec.set(1, 0, 0);
        sideVec.normalize();

        // Taper smoothly from full width behind the planet down to a fine tail
        const halfW = baseWidth * (1 - s * 0.88);
        attr.setXYZ(
          i * 2,
          cx + sideVec.x * halfW,
          cy + sideVec.y * halfW,
          cz + sideVec.z * halfW
        );
        attr.setXYZ(
          i * 2 + 1,
          cx - sideVec.x * halfW,
          cy - sideVec.y * halfW,
          cz - sideVec.z * halfW
        );
      }
      attr.needsUpdate = true;
    }

    // Rush 420 stretched star streaks past the Solar System continuously
    const sAttr = streaks.geo.attributes.position as THREE.BufferAttribute;
    const motionFactor =
      timeScale === 0 ? 0 : 0.72 + Math.min(timeScale, 40) * 0.09;

    for (let i = 0; i < STREAK_COUNT; i++) {
      const a = streaks.anchors[i];
      const step = streaks.speeds[i] * clampedDelta * motionFactor;
      a.x = wrapCoord(a.x - SUN_VELOCITY_DIR.x * step);
      a.y = wrapCoord(a.y - SUN_VELOCITY_DIR.y * step);
      a.z = wrapCoord(a.z - SUN_VELOCITY_DIR.z * step);

      const len = streaks.lengths[i] * (timeScale === 0 ? 0.55 : 1 + Math.min(timeScale, 25) * 0.03);
      sAttr.setXYZ(i * 2, a.x, a.y, a.z);
      sAttr.setXYZ(
        i * 2 + 1,
        a.x - SUN_VELOCITY_DIR.x * len,
        a.y - SUN_VELOCITY_DIR.y * len,
        a.z - SUN_VELOCITY_DIR.z * len
      );
    }
    sAttr.needsUpdate = true;
  });

  if (!visible) return null;

  return (
    <group>
      {/* Sun's thick central glowing wake */}
      <mesh geometry={sunWake.geo} material={sunWake.mat} frustumCulled={false} />

      {/* Thick glowing helical ribbons for all 8 planets */}
      {trails.map((t) => (
        <mesh key={t.body.id} geometry={t.geo} material={t.mat} frustumCulled={false} />
      ))}

      {/* High-speed stretched star streaks rushing past */}
      <primitive object={streaks.lines} />

      {/* Translucent shimmering Solar Bow-Wave ahead of the Sun */}
      <mesh
        geometry={bowWave.geo}
        material={bowWave.mat}
        position={bowWave.pos}
        quaternion={bowWave.quat}
      />

      {/* Solar Apex direction vector arrow */}
      <lineSegments geometry={bowWave.arrowGeo} material={bowWave.arrowMat} />
      <mesh position={bowWave.arrowTip} quaternion={bowWave.quat}>
        <coneGeometry args={[1.15, 3.6, 18]} />
        <meshBasicMaterial
          color="#ffe6ab"
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      <Html position={bowWave.labelPos} center zIndexRange={[1, 10]}>
        <div className="solar-apex-badge">
          SOLAR APEX &middot; ~230 km/s &middot; 60&deg; TILT
        </div>
      </Html>
    </group>
  );
}
