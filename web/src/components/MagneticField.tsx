import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

interface MagneticFieldProps {
  planetId: string;
  radius: number;
  color: string;
  tiltDeg: number;
}

const DIPOLE_LINE_VERT = `
  attribute float aProgress;
  varying float vProgress;
  void main() {
    vProgress = aProgress;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DIPOLE_LINE_FRAG = `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uBaseOpacity;
  uniform float uSpeed;
  varying float vProgress;
  void main() {
    // vProgress runs 0 (North pole) -> 1 (South pole); adding uTime pushes pulses
    // from South pole (1) out through space and back into the North pole (0).
    float wave = sin((vProgress + uTime * uSpeed) * 6.2831853 * 2.0);
    float pulse = pow(max(0.0, wave), 4.0);
    // Fade gracefully right inside the poles
    float ends = smoothstep(0.0, 0.08, vProgress) * smoothstep(1.0, 0.92, vProgress);
    float alpha = (uBaseOpacity + pulse * 0.62) * ends;
    vec3 col = mix(uColor, vec3(1.0), pulse * 0.38);
    gl_FragColor = vec4(col, alpha);
  }
`;

const BOW_SHOCK_VERT = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  void main() {
    vLocalDir = normalize(position);
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BOW_SHOCK_FRAG = `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalDir;
  void main() {
    // Only render the sunward dome (+X points toward Sun in bowShock group)
    float sunFacing = smoothstep(-0.15, 0.72, vLocalDir.x);
    vec3 viewDir = normalize(vViewPos);
    float rim = 1.0 - max(0.0, abs(dot(normalize(vNormal), viewDir)));
    float shimmer = 0.85 + 0.15 * sin(uTime * 1.4 + vLocalDir.y * 5.0);
    float alpha = pow(rim, 2.2) * sunFacing * 0.34 * shimmer;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const AURORA_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FRAG = `
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float angle = vUv.x * 6.2831853;
    float curtain = 0.55 + 0.45 * sin(angle * 7.0 + uTime * 2.1) * cos(angle * 3.0 - uTime * 1.2);
    float band = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
    float alpha = curtain * band * 0.62;
    vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(angle * 4.0 - uTime * 1.6));
    gl_FragColor = vec4(col, alpha);
  }
`;

interface CurveSample {
  L: number;
  phi: number;
  thetaMin: number;
  thetaMax: number;
  phase: number;
  speed: number;
}

const AURORA_PALETTES: Record<string, [string, string]> = {
  earth: ['#3ef5a8', '#4dc8ff'],
  jupiter: ['#66a6ff', '#d47cff'],
  saturn: ['#a68cff', '#5ee6e6'],
};

export function MagneticField({ planetId, radius, color, tiltDeg }: MagneticFieldProps) {
  const bowShockRef = useRef<THREE.Group>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const sunLocal = useMemo(() => new THREE.Vector3(), []);
  const bowQuat = useMemo(() => new THREE.Quaternion(), []);
  const plusX = useMemo(() => new THREE.Vector3(1, 0, 0), []);

  const hasAurora = planetId === 'earth' || planetId === 'jupiter' || planetId === 'saturn';

  const lineUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
      uBaseOpacity: { value: 0.2 },
      uSpeed: { value: 0.26 },
    }),
    [color]
  );

  const bowUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
    }),
    [color]
  );

  const auroraUniforms = useMemo(() => {
    const [a, b] = AURORA_PALETTES[planetId] ?? ['#4df0c0', '#5eb8ff'];
    return {
      uColorA: { value: new THREE.Color(a) },
      uColorB: { value: new THREE.Color(b) },
      uTime: { value: 0 },
    };
  }, [planetId]);

  const { lineObjects, curves, particleGeo, particleMat, bowGeo, auroraGeo } = useMemo(() => {
    const objs: THREE.Line[] = [];
    const sampleCurves: CurveSample[] = [];
    const shells = [
      { lFactor: 2.1, azimuthCount: 10, opacity: 0.22 },
      { lFactor: 3.05, azimuthCount: 8, opacity: 0.14 },
    ];

    const sharedLineMat = new THREE.ShaderMaterial({
      vertexShader: DIPOLE_LINE_VERT,
      fragmentShader: DIPOLE_LINE_FRAG,
      uniforms: lineUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (const shell of shells) {
      const L = radius * shell.lFactor;
      const sinMin = Math.sqrt((radius * 0.92) / L);
      const thetaMin = Math.asin(Math.min(0.95, sinMin));
      const thetaMax = Math.PI - thetaMin;
      const steps = 42;

      for (let k = 0; k < shell.azimuthCount; k++) {
        const phi = (k / shell.azimuthCount) * Math.PI * 2;
        const pts: number[] = [];
        const progress: number[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const theta = thetaMin + u * (thetaMax - thetaMin);
          const s = Math.sin(theta);
          const r = L * s * s;
          pts.push(r * s * Math.cos(phi), r * Math.cos(theta), r * s * Math.sin(phi));
          progress.push(u);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        geo.setAttribute('aProgress', new THREE.Float32BufferAttribute(progress, 1));
        objs.push(new THREE.Line(geo, sharedLineMat));

        // 2 traveling particles per field line
        sampleCurves.push(
          {
            L,
            phi,
            thetaMin,
            thetaMax,
            phase: (k * 0.17) % 1,
            speed: 0.22 + (k % 3) * 0.04,
          },
          {
            L,
            phi,
            thetaMin,
            thetaMax,
            phase: (k * 0.17 + 0.5) % 1,
            speed: 0.22 + (k % 3) * 0.04,
          }
        );
      }
    }

    // Soft glowing sprite dot for traveling magnetospheric particles
    const dotCanvas = document.createElement('canvas');
    dotCanvas.width = 64;
    dotCanvas.height = 64;
    const dctx = dotCanvas.getContext('2d')!;
    const dg = dctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    dg.addColorStop(0, 'rgba(255,255,255,1)');
    dg.addColorStop(0.35, 'rgba(255,255,255,0.55)');
    dg.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = dg;
    dctx.fillRect(0, 0, 64, 64);
    const dotTex = new THREE.CanvasTexture(dotCanvas);

    const pPositions = new Float32Array(sampleCurves.length * 3);
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      map: dotTex,
      color,
      size: Math.max(0.14, radius * 0.11),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    // Bow-shock parabolic shell facing the Sun
    const bGeo = new THREE.SphereGeometry(radius * 3.15, 32, 24);
    // Open thin aurora curtain cylinder hovering above magnetic poles
    const aGeo = new THREE.CylinderGeometry(
      radius * 0.48,
      radius * 0.36,
      radius * 0.18,
      36,
      1,
      true
    );

    return {
      lineObjects: objs,
      curves: sampleCurves,
      particleGeo: pGeo,
      particleMat: pMat,
      bowGeo: bGeo,
      auroraGeo: aGeo,
    };
  }, [radius, color, lineUniforms]);

  useEffect(() => {
    return () => {
      lineObjects.forEach((line) => line.geometry.dispose());
      if (lineObjects[0]) (lineObjects[0].material as THREE.Material).dispose();
      particleGeo.dispose();
      particleMat.map?.dispose();
      particleMat.dispose();
      bowGeo.dispose();
      auroraGeo.dispose();
    };
  }, [lineObjects, particleGeo, particleMat, bowGeo, auroraGeo]);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    lineUniforms.uTime.value = t;
    bowUniforms.uTime.value = t;
    auroraUniforms.uTime.value = t;

    // Animate particles continuously from South magnetic pole (thetaMax) out through
    // equatorial space and back into the North magnetic pole (thetaMin).
    const attr = particleGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < curves.length; i++) {
      const c = curves[i];
      const u = (c.phase + t * c.speed) % 1;
      const theta = c.thetaMax - u * (c.thetaMax - c.thetaMin);
      const s = Math.sin(theta);
      const r = c.L * s * s;
      attr.setXYZ(i, r * s * Math.cos(c.phi), r * Math.cos(theta), r * s * Math.sin(c.phi));
    }
    attr.needsUpdate = true;

    // Orient bow-shock dome (+X) accurately toward the Sun at (0, 0, 0) in parent-local space
    // so tilted planets (Earth, Saturn, Uranus, Neptune) always face the solar wind properly.
    if (bowShockRef.current && bowShockRef.current.parent) {
      sunLocal.set(0, 0, 0);
      bowShockRef.current.parent.worldToLocal(sunLocal);
      if (sunLocal.lengthSq() > 1e-6) {
        sunLocal.normalize();
        bowQuat.setFromUnitVectors(plusX, sunLocal);
        bowShockRef.current.quaternion.copy(bowQuat);
      }
    }
  });

  return (
    <group>
      {/* Tilted dipole lines, particles, and polar auroras */}
      <group rotation={[0, 0, THREE.MathUtils.degToRad(tiltDeg)]}>
        {lineObjects.map((line, idx) => (
          <primitive key={idx} object={line} />
        ))}
        <points ref={pointsRef} geometry={particleGeo} material={particleMat} />

        {hasAurora && (
          <>
            <mesh geometry={auroraGeo} position={[0, radius * 0.94, 0]}>
              <shaderMaterial
                vertexShader={AURORA_VERT}
                fragmentShader={AURORA_FRAG}
                uniforms={auroraUniforms}
                transparent
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
            <mesh
              geometry={auroraGeo}
              position={[0, -radius * 0.94, 0]}
              rotation={[Math.PI, 0, 0]}
            >
              <shaderMaterial
                vertexShader={AURORA_VERT}
                fragmentShader={AURORA_FRAG}
                uniforms={auroraUniforms}
                transparent
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          </>
        )}
      </group>

      {/* Sunward solar wind bow-shock shell */}
      <group ref={bowShockRef}>
        <mesh geometry={bowGeo} scale={[0.92, 1.0, 1.0]}>
          <shaderMaterial
            vertexShader={BOW_SHOCK_VERT}
            fragmentShader={BOW_SHOCK_FRAG}
            uniforms={bowUniforms}
            transparent
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
    </group>
  );
}
