import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { EXOPLANET_SYSTEMS, type ExoplanetSystem } from '../data/exoplanets';
import { createGlowTexture } from '../lib/textures';

// Position the Galactic Core so our Solar System at (0,0,0) rests naturally
// inside the Orion Arm (~26,000 ly scaled to ~360 scene units).
export const GALAXY_CENTER = new THREE.Vector3(-180, -32, -310);

interface MilkyWayGalaxyProps {
  selectedExoId: string | null;
  onSelectExo: (id: string) => void;
  galaxyForced: boolean;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ExoplanetMarker({
  system,
  isSelected,
  visibleFactor,
  onSelect,
  glowTex,
}: {
  system: ExoplanetSystem;
  isSelected: boolean;
  visibleFactor: number;
  onSelect: (id: string) => void;
  glowTex: THREE.CanvasTexture;
}) {
  const [hovered, setHovered] = useState(false);
  const planetRef = useRef<THREE.Mesh>(null);
  const angleRef = useRef(system.position[0] * 0.05);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    angleRef.current += delta * 0.55;
    if (planetRef.current) {
      planetRef.current.position.set(
        Math.cos(angleRef.current) * 4.8,
        0,
        Math.sin(angleRef.current) * 4.8
      );
    }
  });

  const starOpacity = Math.min(1, Math.max(0, (visibleFactor - 0.05) * 1.4));
  if (starOpacity < 0.04 && !isSelected) return null;

  return (
    <group position={system.position}>
      {/* Comfortable invisible click target */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect(system.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[8.5, 12, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Host star core */}
      <mesh>
        <sphereGeometry args={[1.65, 20, 20]} />
        <meshBasicMaterial
          color={system.starColor}
          transparent
          opacity={Math.max(isSelected ? 1 : 0, starOpacity)}
        />
      </mesh>

      {/* Soft spectral star glow */}
      <sprite scale={[isSelected || hovered ? 24 : 16, isSelected || hovered ? 24 : 16, 1]}>
        <spriteMaterial
          map={glowTex}
          color={system.starColor}
          transparent
          opacity={Math.max(isSelected ? 0.95 : 0, starOpacity * 0.78)}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>

      {/* Orbiting exoplanet preview dot when focused/hovered */}
      {(isSelected || hovered) && (
        <>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[4.75, 4.92, 48]} />
            <meshBasicMaterial
              color={system.planetColor}
              transparent
              opacity={0.48}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh ref={planetRef} position={[4.8, 0, 0]}>
            <sphereGeometry args={[0.62, 18, 18]} />
            <meshBasicMaterial color={system.planetColor} />
          </mesh>
        </>
      )}

      {(starOpacity > 0.25 || hovered || isSelected) && (
        <Html position={[0, 6.2, 0]} center zIndexRange={[1, 10]}>
          <div
            className={`exo-label ${hovered || isSelected ? 'active' : ''}`}
            style={{ opacity: isSelected || hovered ? 1 : Math.min(0.88, starOpacity) }}
          >
            {system.name.toUpperCase()}
          </div>
        </Html>
      )}
    </group>
  );
}

export function MilkyWayGalaxy({
  selectedExoId,
  onSelectExo,
  galaxyForced,
}: MilkyWayGalaxyProps) {
  const { camera } = useThree();
  const pointsRef = useRef<THREE.Points>(null);
  const coreSpriteRef = useRef<THREE.Sprite>(null);
  const [fadeLevel, setFadeLevel] = useState(0);
  const smoothFadeRef = useRef(0);
  const lastFadeRef = useRef(0);

  const glowTex = useMemo(
    () => createGlowTexture('rgba(255, 250, 235, 1)', 'rgba(180, 208, 255, 0.35)'),
    []
  );
  const coreTex = useMemo(
    () => createGlowTexture('rgba(255, 232, 184, 0.95)', 'rgba(255, 174, 96, 0.28)'),
    []
  );

  // Volumetric-feeling 4-arm logarithmic spiral Milky Way particle disk (~14,000 stars)
  const { geo, mat } = useMemo(() => {
    const count = 14000;
    const rand = seededRand(8888);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const coreColor = new THREE.Color('#ffe0a8');
    const midColor = new THREE.Color('#b6cff5');
    const outerColor = new THREE.Color('#5a86d6');
    const c = new THREE.Color();

    const branches = 4;
    const maxRadius = 620;
    const spin = 0.0085;

    for (let i = 0; i < count; i++) {
      // Concentrate stars smoothly toward core and along spiral arms
      const r = Math.pow(rand(), 1.45) * maxRadius;
      const branchAngle = ((i % branches) / branches) * Math.PI * 2;
      const spinAngle = r * spin;

      const spread = (14 + r * 0.14) * Math.pow(rand(), 2.2) * (rand() > 0.5 ? 1 : -1);
      const spreadY = (9 + r * 0.045) * Math.pow(rand(), 2.0) * (rand() > 0.5 ? 1 : -1);
      const spreadZ = (14 + r * 0.14) * Math.pow(rand(), 2.2) * (rand() > 0.5 ? 1 : -1);

      positions[i * 3] = Math.cos(branchAngle + spinAngle) * r + spread;
      positions[i * 3 + 1] = spreadY * (1 - (r / maxRadius) * 0.45);
      positions[i * 3 + 2] = Math.sin(branchAngle + spinAngle) * r + spreadZ;

      const normR = r / maxRadius;
      if (normR < 0.25) {
        c.copy(coreColor).lerp(midColor, normR / 0.25);
      } else {
        c.copy(midColor).lerp(outerColor, (normR - 0.25) / 0.75);
      }
      const bright = 0.55 + rand() * 0.45;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 6.2,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    return { geo: geometry, mat: material };
  }, [glowTex]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
      glowTex.dispose();
      coreTex.dispose();
    };
  }, [geo, mat, glowTex, coreTex]);

  useFrame((_, delta) => {
    const camDist = camera.position.length();
    // Fade galaxy in smoothly as user zooms far past Neptune (185 -> 320 units)
    const raw = Math.min(1, Math.max(0, (camDist - 185) / 140));
    const goalFade = galaxyForced || selectedExoId ? Math.max(raw, 0.88) : raw;

    // Lerp fade smoothly so clicking Galaxy View blossoms gently instead of popping in 1 frame.
    const step = 1 - Math.exp(-Math.min(delta, 0.05) * 3.5);
    smoothFadeRef.current += (goalFade - smoothFadeRef.current) * step;
    const currentFade = smoothFadeRef.current;

    mat.opacity = currentFade * 0.78;
    if (coreSpriteRef.current) {
      const sMat = coreSpriteRef.current.material as THREE.SpriteMaterial;
      sMat.opacity = currentFade * 0.85;
    }
    if (pointsRef.current) {
      pointsRef.current.rotation.y += delta * 0.004;
    }

    if (Math.abs(currentFade - lastFadeRef.current) > 0.04 || (currentFade < 0.01 && lastFadeRef.current !== 0)) {
      lastFadeRef.current = currentFade < 0.01 ? 0 : currentFade;
      setFadeLevel(lastFadeRef.current);
    }
  });

  return (
    <group>
      {/* Spiral Milky Way disk offset so our Solar System rests in the Orion Arm */}
      <group position={GALAXY_CENTER} rotation={[0.22, 0.35, -0.16]}>
        <points ref={pointsRef} geometry={geo} material={mat} />
        <sprite ref={coreSpriteRef} scale={[220, 145, 1]}>
          <spriteMaterial
            map={coreTex}
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      </group>

      {/* Subtle Orion Arm home marker visible when zoomed out */}
      {fadeLevel > 0.32 && (
        <Html position={[0, 16, 0]} center zIndexRange={[1, 10]}>
          <div
            className="orion-marker"
            style={{ opacity: Math.min(0.95, (fadeLevel - 0.3) * 1.6) }}
          >
            YOU ARE HERE &middot; ORION ARM (~26,000 ly from core)
          </div>
        </Html>
      )}

      {/* Real clickable NASA Exoplanet Archive systems */}
      {EXOPLANET_SYSTEMS.map((sys) => (
        <ExoplanetMarker
          key={sys.id}
          system={sys}
          isSelected={selectedExoId === sys.id}
          visibleFactor={fadeLevel}
          onSelect={onSelectExo}
          glowTex={glowTex}
        />
      ))}
    </group>
  );
}
