import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { MAJOR_MOONS, MOON_BY_ID, SPACECRAFT_BY_ID, type MoonData } from '../data/catalog';
import { BODY_BY_ID, CELESTIAL_BODIES, type CelestialBodyData } from '../data/solarSystem';
import {
  EARTH_POS,
  EARTH_RADIUS,
  getAsteroidLocalPosition,
  hashString,
  mapDiameterToScene,
  mapMissDistanceToScene,
} from '../lib/ml';
import { createMoonTextureSet } from '../lib/moonTextures';
import {
  createGlowTexture,
  createIrregularAsteroidGeometry,
  createRadialRingGeometry,
} from '../lib/textures';
import { EXOPLANET_BY_ID } from '../data/exoplanets';
import { AsteroidBelts } from './AsteroidBelts';
import { GalacticHelix } from './GalacticHelix';
import { MagneticField } from './MagneticField';
import { GALAXY_CENTER, MilkyWayGalaxy } from './MilkyWayGalaxy';
import { SpacecraftLayer } from './SpacecraftLayer';
import { UserDataCloud, type UserPlotPoint } from './UserDataCloud';
import type {
  Asteroid,
  CameraTargetMode,
  LayerVisibility,
  NeoFilterMode,
  PlanetaryAsteroid,
  SandboxParams,
  ViewReferenceMode,
} from '../types';

interface SpaceSceneProps {
  asteroids: Asteroid[];
  planetaryAsteroids: PlanetaryAsteroid[];
  neoFilter: NeoFilterMode;
  layers: LayerVisibility;
  viewMode: ViewReferenceMode;
  showAsteroids: boolean;
  showMagnetic: boolean;
  timeScale: number;
  selectedAsteroid: Asteroid | null;
  onSelectAsteroid: (asteroid: Asteroid | null) => void;
  selectedPlanetaryAsteroid: PlanetaryAsteroid | null;
  onSelectPlanetaryAsteroid: (asteroid: PlanetaryAsteroid | null) => void;
  selectedBodyId: string | null;
  onSelectBody: (bodyId: string | null) => void;
  selectedMoonId: string | null;
  onSelectMoon: (moonId: string | null) => void;
  selectedCraftId: string | null;
  onSelectCraft: (craftId: string | null) => void;
  selectedExoId?: string | null;
  onSelectExo?: (exoId: string) => void;
  onClearSelection?: () => void;
  galaxyForced?: boolean;
  dataSourceMode?: 'nasa' | 'user';
  userPlotPoints?: UserPlotPoint[];
  selectedUserPointIdx?: number | null;
  onSelectUserPoint?: (idx: number | null) => void;
  showSandbox?: boolean;
  sandbox: SandboxParams;
  sandboxHazardProb: number;
  deflected: boolean;
  impactTrigger: number;
  onImpactPhaseChange: (phase: 'idle' | 'approaching' | 'impacted') => void;
  cameraMode: CameraTargetMode;
  cameraTrigger: number;
  launchTrigger: number;
  skipIntroTrigger: number;
  onLaunchTelemetry: (progress: number, active: boolean) => void;
}

const ATMOSPHERE_VERTEX = `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ATMOSPHERE_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uPower;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vec3 viewDir = normalize(vViewPos);
    float rim = 1.0 - max(0.0, dot(normalize(vNormal), viewDir));
    float alpha = pow(rim, uPower) * uIntensity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

function MilkyWaySkybox() {
  const skyTex = useTexture('/textures/milky_way.jpg');
  useEffect(() => {
    skyTex.colorSpace = THREE.SRGBColorSpace;
  }, [skyTex]);

  return (
    <mesh rotation={[0.42, 0.8, 0.18]} scale={[-1, 1, 1]}>
      <sphereGeometry args={[1950, 48, 32]} />
      <meshBasicMaterial
        map={skyTex}
        color="#c6d4f2"
        side={THREE.FrontSide}
        transparent
        opacity={0.85}
        depthWrite={false}
      />
    </mesh>
  );
}

function OrbitRing({
  radius,
  color = '#7fa6d1',
  opacity = 0.28,
  tiltZ = 0,
  gradient = false,
}: {
  radius: number;
  color?: string;
  opacity?: number;
  tiltZ?: number;
  gradient?: boolean;
}) {
  const { points, vertexColors } = useMemo(() => {
    const segments = 144;
    const pts: THREE.Vector3[] = [];
    const cols: THREE.Color[] = [];
    const base = new THREE.Color(color);
    const dim = base.clone().multiplyScalar(0.28);
    const bright = base.clone().lerp(new THREE.Color('#d8eeff'), 0.35);

    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
      if (gradient) {
        // Subtle sweeping brightness gradient around the orbit ring
        const wave = 0.5 + 0.5 * Math.sin(a - 0.65);
        cols.push(dim.clone().lerp(bright, Math.pow(wave, 1.35)));
      }
    }
    return { points: pts, vertexColors: gradient ? cols : undefined };
  }, [radius, color, gradient]);

  return (
    <group rotation={[0, 0, tiltZ]}>
      <Line
        points={points}
        color={gradient ? '#ffffff' : color}
        vertexColors={vertexColors}
        transparent
        opacity={opacity}
        lineWidth={gradient ? 1.15 : 1}
      />
    </group>
  );
}

const PLANET_ATMOS_GLOW: Record<string, { color: string; intensity: number; power: number }> = {
  venus: { color: '#e8c47e', intensity: 0.42, power: 3.2 },
  earth: { color: '#5ec8ff', intensity: 0.85, power: 3.0 },
  mars: { color: '#d87f57', intensity: 0.28, power: 3.6 },
  jupiter: { color: '#d9c3a5', intensity: 0.24, power: 3.8 },
  saturn: { color: '#e0cfa2', intensity: 0.22, power: 3.8 },
  uranus: { color: '#8ae8f0', intensity: 0.34, power: 3.4 },
  neptune: { color: '#5d95ff', intensity: 0.46, power: 3.2 },
};

function AtmosphereRim({
  radius,
  color,
  intensity,
  power,
}: {
  radius: number;
  color: string;
  intensity: number;
  power: number;
}) {
  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(color) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    }),
    [color, intensity, power]
  );
  return (
    <mesh>
      <sphereGeometry args={[radius, 40, 40]} />
      <shaderMaterial
        vertexShader={ATMOSPHERE_VERTEX}
        fragmentShader={ATMOSPHERE_FRAGMENT}
        uniforms={uniforms}
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </mesh>
  );
}

function MoonOrbit({
  data,
  parentPos,
  showLabels,
  timeScale,
  isSelected,
  onSelect,
  bodyPositions,
  moonTex,
  asteroidAlbedo,
  asteroidBump,
  irregularGeo,
}: {
  data: MoonData;
  parentPos: [number, number, number];
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
  moonTex: THREE.Texture;
  asteroidAlbedo: THREE.Texture;
  asteroidBump: THREE.Texture;
  irregularGeo: THREE.BufferGeometry;
}) {
  const [hovered, setHovered] = useState(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const angleRef = useRef(data.initialAngle);
  const worldVec = useMemo(() => new THREE.Vector3(), []);

  const isIrregular = data.id === 'phobos' || data.id === 'deimos';
  const customTexSet = useMemo(
    () => (data.useMoonTexture || isIrregular ? null : createMoonTextureSet(data.id)),
    [data.id, data.useMoonTexture, isIrregular]
  );

  useEffect(() => {
    return () => {
      customTexSet?.map.dispose();
      customTexSet?.bumpMap?.dispose();
    };
  }, [customTexSet]);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    const simDelta = delta * timeScale;
    angleRef.current += simDelta * data.speed;
    const lx = Math.cos(angleRef.current) * data.orbitRadius;
    const lz = Math.sin(angleRef.current) * data.orbitRadius;
    // Apply tilt around Z axis cleanly
    const x = lx * Math.cos(data.inclination);
    const y = lx * Math.sin(data.inclination);
    const z = lz;
    if (meshRef.current) {
      meshRef.current.position.set(x, y, z);
      meshRef.current.rotation.y += simDelta * 0.12;
      meshRef.current.getWorldPosition(worldVec);
      const key = `moon:${data.id}`;
      if (bodyPositions.current[key]) {
        bodyPositions.current[key].copy(worldVec);
      } else {
        bodyPositions.current[key] = worldVec.clone();
      }
    }
  });

  return (
    <group position={parentPos}>
      <OrbitRing
        radius={data.orbitRadius}
        color={isSelected || hovered ? '#9de4f5' : '#8fa8c9'}
        opacity={isSelected ? 0.55 : hovered ? 0.42 : data.parentId === 'earth' ? 0.32 : 0.18}
        tiltZ={data.inclination}
      />
      <mesh
        ref={meshRef}
        geometry={isIrregular ? irregularGeo : undefined}
        scale={isIrregular ? [data.sceneRadius, data.sceneRadius, data.sceneRadius] : undefined}
        position={[
          Math.cos(data.initialAngle) * data.orbitRadius * Math.cos(data.inclination),
          Math.cos(data.initialAngle) * data.orbitRadius * Math.sin(data.inclination),
          Math.sin(data.initialAngle) * data.orbitRadius,
        ]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(data.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {!isIrregular && <sphereGeometry args={[data.sceneRadius, 32, 32]} />}
        <meshStandardMaterial
          map={
            data.useMoonTexture
              ? moonTex
              : isIrregular
              ? asteroidAlbedo
              : customTexSet?.map
          }
          bumpMap={
            isIrregular
              ? asteroidBump
              : customTexSet?.bumpMap
          }
          bumpScale={isIrregular ? 0.072 : data.id === 'callisto' || data.id === 'ganymede' ? 0.06 : 0.048}
          color={data.useMoonTexture || customTexSet ? '#ffffff' : data.color}
          roughness={data.id === 'europa' || data.id === 'enceladus' ? 0.52 : data.id === 'titan' ? 0.88 : 0.94}
          metalness={0.04}
        />
        {data.id === 'titan' && (
          <AtmosphereRim
            radius={data.sceneRadius * 1.075}
            color="#e8a84e"
            intensity={0.5}
            power={2.9}
          />
        )}
        {showLabels && (hovered || isSelected) && (
          <Html position={[0, data.sceneRadius + 0.32, 0]} center zIndexRange={[1, 10]}>
            <div className="label-3d">{data.name.toUpperCase()}</div>
          </Html>
        )}
      </mesh>
    </group>
  );
}

function SunBody({
  data,
  isSelected,
  onSelect,
  bodyPositions,
}: {
  data: CelestialBodyData;
  isSelected: boolean;
  onSelect: (id: string) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
}) {
  const [hovered, setHovered] = useState(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const outerCoronaRef = useRef<THREE.Sprite>(null);
  const sunTex = useTexture(data.texture);
  const innerGlowTex = useMemo(
    () => createGlowTexture('rgba(255, 240, 188, 0.96)', 'rgba(255, 164, 58, 0.48)'),
    []
  );
  const outerGlowTex = useMemo(
    () => createGlowTexture('rgba(255, 182, 92, 0.52)', 'rgba(232, 104, 34, 0.14)'),
    []
  );

  useEffect(() => {
    sunTex.colorSpace = THREE.SRGBColorSpace;
    bodyPositions.current.sun = new THREE.Vector3(0, 0, 0);
    return () => {
      innerGlowTex.dispose();
      outerGlowTex.dispose();
    };
  }, [sunTex, innerGlowTex, outerGlowTex, bodyPositions]);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((state, delta) => {
    if (meshRef.current) meshRef.current.rotation.y += delta * 0.03;
    if (outerCoronaRef.current) {
      const pulse = 36 + Math.sin(state.clock.getElapsedTime() * 0.85) * 1.4;
      outerCoronaRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group position={[0, 0, 0]}>
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(data.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[data.sceneRadius, 48, 48]} />
        <meshBasicMaterial map={sunTex} />
      </mesh>
      {/* Inner hot plasma corona */}
      <sprite scale={[20, 20, 1]}>
        <spriteMaterial
          map={innerGlowTex}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      {/* Outer warm layered corona breathing gently */}
      <sprite ref={outerCoronaRef} scale={[36, 36, 1]}>
        <spriteMaterial
          map={outerGlowTex}
          transparent
          opacity={0.62}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      <pointLight color="#fff6e8" intensity={6.6} distance={420} decay={0.18} />
      <Html position={[0, data.sceneRadius + 1.35, 0]} center zIndexRange={[1, 10]}>
        <div className={`planet-label-subtle ${hovered || isSelected ? 'active' : ''}`}>
          SUN
        </div>
      </Html>
    </group>
  );
}

function PlanetaryAsteroidMesh({
  data,
  planetRadius,
  hasRing,
  maxDistAu,
  showLabels,
  timeScale,
  isSelected,
  onSelect,
  bodyPositions,
  geometry,
  albedoMap,
  bumpMap,
}: {
  data: PlanetaryAsteroid;
  planetRadius: number;
  hasRing?: boolean;
  maxDistAu: number;
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  onSelect: (neo: PlanetaryAsteroid) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
  geometry: THREE.BufferGeometry;
  albedoMap: THREE.Texture;
  bumpMap: THREE.Texture;
}) {
  const [hovered, setHovered] = useState(false);
  const meshRef = useRef<THREE.Mesh>(null);
  const worldVec = useMemo(() => new THREE.Vector3(), []);

  // Deterministic orbit shell cleanly outside the planet's surface and rings.
  const hLon = useMemo(() => hashString(data.id + ':lon'), [data.id]);
  const hLat = useMemo(() => hashString(data.id + ':lat'), [data.id]);
  const hRot = useMemo(() => hashString(data.id + ':rot'), [data.id]);

  const innerClearance = hasRing ? planetRadius * 2.85 : Math.max(planetRadius * 2.4, 2.2);
  const shellSpan = hasRing ? 3.8 : Math.max(planetRadius * 2.1, 3.2);
  const normDist = Math.min(1, Math.max(0, data.dist_au / Math.max(0.15, maxDistAu)));
  const orbitR = innerClearance + Math.sqrt(normDist) * shellSpan;

  const angleRef = useRef(hLon * Math.PI * 2);
  const elevation = (hLat - 0.5) * 0.9;
  const speed = 0.08 + (1 - normDist) * 0.1;

  // Smaller H magnitude = brighter/larger asteroid
  const sizeNorm =
    data.h_mag === null ? 0.35 : Math.max(0.1, Math.min(1, (28 - data.h_mag) / 14));
  const baseRadius = 0.07 + sizeNorm * 0.14 + Math.min(0.06, planetRadius * 0.015);
  const scale = baseRadius * (isSelected ? 1.6 : hovered ? 1.35 : 1.0);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    const simDelta = delta * timeScale;
    angleRef.current += simDelta * speed;
    const cosEl = Math.cos(elevation);
    const x = Math.cos(angleRef.current) * cosEl * orbitR;
    const y = Math.sin(elevation) * orbitR;
    const z = Math.sin(angleRef.current) * cosEl * orbitR;

    if (meshRef.current) {
      meshRef.current.position.set(x, y, z);
      meshRef.current.rotation.y += simDelta * 0.25;
      meshRef.current.rotation.x += simDelta * 0.1;
      meshRef.current.getWorldPosition(worldVec);
      const key = `pneo:${data.id}`;
      if (bodyPositions.current[key]) {
        bodyPositions.current[key].copy(worldVec);
      } else {
        bodyPositions.current[key] = worldVec.clone();
      }
    }
  });

  const localX = Math.cos(hLon * Math.PI * 2) * Math.cos(elevation) * orbitR;
  const localY = Math.sin(elevation) * orbitR;
  const localZ = Math.sin(hLon * Math.PI * 2) * Math.cos(elevation) * orbitR;

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={geometry}
        position={[localX, localY, localZ]}
        rotation={[hRot * Math.PI, hRot * 2, hRot]}
        scale={[scale, scale, scale]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(data);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <meshStandardMaterial
          map={albedoMap}
          bumpMap={bumpMap}
          bumpScale={0.04}
          color={isSelected ? '#ffe29d' : hovered ? '#fff0c7' : '#d6b685'}
          emissive={isSelected ? '#b37422' : '#4a3519'}
          emissiveIntensity={isSelected ? 0.85 : hovered ? 0.55 : 0.28}
          roughness={0.86}
          metalness={0.1}
        />
        {isSelected && (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[2.1, 2.55, 28]} />
            <meshBasicMaterial
              color="#ffd685"
              side={THREE.DoubleSide}
              transparent
              opacity={0.92}
            />
          </mesh>
        )}
        {showLabels && (hovered || isSelected) && (
          <Html position={[0, 2.8, 0]} center zIndexRange={[1, 10]}>
            <div className="label-3d" style={{ borderColor: '#d6b685' }}>
              {data.designation}
            </div>
          </Html>
        )}
      </mesh>

      {isSelected && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.1, 2.55, 28]} />
          <meshBasicMaterial
            color="#ffd685"
            side={THREE.DoubleSide}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}
    </group>
  );
}

function PlanetBody({
  data,
  moons,
  planetAsteroids,
  showMoons,
  showAsteroids,
  showMagnetic,
  viewMode,
  showLabels,
  timeScale,
  isSelected,
  selectedMoonId,
  selectedPlanetaryAsteroidId,
  onSelect,
  onSelectMoon,
  onSelectPlanetaryAsteroid,
  bodyPositions,
  planetAnglesRef,
  saturnRingTex,
  moonTex,
  asteroidGeos,
  asteroidAlbedo,
  asteroidBump,
  jupiterAngleRef,
}: {
  data: CelestialBodyData;
  moons: MoonData[];
  planetAsteroids: PlanetaryAsteroid[];
  showMoons: boolean;
  showAsteroids: boolean;
  showMagnetic: boolean;
  viewMode: ViewReferenceMode;
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  selectedMoonId: string | null;
  selectedPlanetaryAsteroidId: string | null;
  onSelect: (id: string) => void;
  onSelectMoon: (id: string) => void;
  onSelectPlanetaryAsteroid: (neo: PlanetaryAsteroid) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
  planetAnglesRef: React.MutableRefObject<Record<string, number>>;
  saturnRingTex: THREE.Texture;
  moonTex: THREE.Texture;
  asteroidGeos: THREE.BufferGeometry[];
  asteroidAlbedo: THREE.Texture;
  asteroidBump: THREE.Texture;
  jupiterAngleRef?: React.MutableRefObject<number>;
}) {
  const [hovered, setHovered] = useState(false);
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const angleRef = useRef(data.initialAngle);
  const texture = useTexture(data.texture);

  const ringGeo = useMemo(
    () =>
      data.hasRing
        ? createRadialRingGeometry(data.sceneRadius * 1.32, data.sceneRadius * 2.45, 96)
        : null,
    [data.hasRing, data.sceneRadius]
  );

  const maxDistAu = useMemo(
    () =>
      planetAsteroids.reduce((max, item) => Math.max(max, item.dist_au), 0.2),
    [planetAsteroids]
  );

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    planetAnglesRef.current[data.id] = data.initialAngle;
    if (jupiterAngleRef && data.id === 'jupiter') {
      jupiterAngleRef.current = data.initialAngle;
    }
    if (!bodyPositions.current[data.id]) {
      bodyPositions.current[data.id] = new THREE.Vector3(
        Math.cos(data.initialAngle) * data.orbitRadius,
        0,
        Math.sin(data.initialAngle) * data.orbitRadius
      );
    }
    return () => {
      ringGeo?.dispose();
    };
  }, [texture, data.id, data.initialAngle, data.orbitRadius, bodyPositions, ringGeo, jupiterAngleRef]);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    const simDelta = delta * timeScale;
    angleRef.current += simDelta * data.speed;
    planetAnglesRef.current[data.id] = angleRef.current;
    if (jupiterAngleRef && data.id === 'jupiter') {
      jupiterAngleRef.current = angleRef.current;
    }
    const x = Math.cos(angleRef.current) * data.orbitRadius;
    const z = Math.sin(angleRef.current) * data.orbitRadius;
    if (groupRef.current) {
      groupRef.current.position.set(x, 0, z);
    }
    if (bodyPositions.current[data.id]) {
      bodyPositions.current[data.id].set(x, 0, z);
    } else {
      bodyPositions.current[data.id] = new THREE.Vector3(x, 0, z);
    }
    if (meshRef.current) {
      meshRef.current.rotation.y += simDelta * 0.14;
    }
  });

  return (
    <>
      <OrbitRing
        radius={data.orbitRadius}
        color={isSelected || hovered ? '#9de4f5' : '#85a9d4'}
        opacity={
          isSelected
            ? 0.62
            : hovered
            ? 0.48
            : viewMode === 'helix'
            ? 0.16
            : 0.34
        }
        gradient={!isSelected && !hovered}
      />
      <group
        ref={groupRef}
        position={[
          Math.cos(data.initialAngle) * data.orbitRadius,
          0,
          Math.sin(data.initialAngle) * data.orbitRadius,
        ]}
      >
        <group rotation={[0, 0, THREE.MathUtils.degToRad(data.axialTiltDeg)]}>
          <mesh
            ref={meshRef}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(data.id);
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              setHovered(true);
            }}
            onPointerOut={() => setHovered(false)}
          >
            <sphereGeometry args={[data.sceneRadius, 40, 40]} />
            <meshStandardMaterial
              map={texture}
              roughness={data.category.includes('Giant') ? 0.88 : 0.82}
              metalness={0.04}
            />
          </mesh>

          {data.hasRing && ringGeo && (
            <mesh geometry={ringGeo} rotation={[Math.PI / 2, 0, 0]}>
              <meshStandardMaterial
                map={saturnRingTex}
                transparent
                alphaTest={0.02}
                opacity={0.92}
                side={THREE.DoubleSide}
                roughness={0.85}
                depthWrite={false}
              />
            </mesh>
          )}

          {PLANET_ATMOS_GLOW[data.id] && (
            <AtmosphereRim
              radius={data.sceneRadius * 1.045}
              color={PLANET_ATMOS_GLOW[data.id].color}
              intensity={PLANET_ATMOS_GLOW[data.id].intensity}
              power={PLANET_ATMOS_GLOW[data.id].power}
            />
          )}

          {showMagnetic && data.hasMagnetosphere && (
            <MagneticField
              planetId={data.id}
              radius={data.sceneRadius}
              color={data.magneticColor}
              tiltDeg={data.magneticTiltDeg}
            />
          )}
        </group>

        {showMoons &&
          moons.map((m, mIdx) => (
            <MoonOrbit
              key={m.id}
              data={m}
              parentPos={[0, 0, 0]}
              showLabels={showLabels}
              timeScale={timeScale}
              isSelected={selectedMoonId === m.id}
              onSelect={onSelectMoon}
              bodyPositions={bodyPositions}
              moonTex={moonTex}
              asteroidAlbedo={asteroidAlbedo}
              asteroidBump={asteroidBump}
              irregularGeo={asteroidGeos[mIdx % asteroidGeos.length]}
            />
          ))}

        {/* Real NASA JPL SBDB close-approach asteroids for this planet */}
        {showAsteroids &&
          planetAsteroids.map((neo, idx) => (
          <PlanetaryAsteroidMesh
            key={neo.id}
            data={neo}
            planetRadius={data.sceneRadius}
            hasRing={data.hasRing}
            maxDistAu={maxDistAu}
            showLabels={showLabels}
            timeScale={timeScale}
            isSelected={selectedPlanetaryAsteroidId === neo.id}
            onSelect={onSelectPlanetaryAsteroid}
            bodyPositions={bodyPositions}
            geometry={asteroidGeos[idx % asteroidGeos.length]}
            albedoMap={asteroidAlbedo}
            bumpMap={asteroidBump}
          />
        ))}

        <Html position={[0, data.sceneRadius + 0.95, 0]} center zIndexRange={[1, 10]}>
          <div className={`planet-label-subtle ${hovered || isSelected ? 'active' : ''}`}>
            {data.name.toUpperCase()}
          </div>
        </Html>
      </group>
    </>
  );
}

function EarthSystem({
  showMoons,
  showAsteroids,
  showMagnetic,
  showLabels,
  timeScale,
  isSelected,
  selectedMoonId,
  onSelect,
  onSelectMoon,
  bodyPositions,
  moonTex,
  asteroidAlbedo,
  asteroidBump,
  irregularGeo,
}: {
  showMoons: boolean;
  showAsteroids: boolean;
  showMagnetic: boolean;
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  selectedMoonId: string | null;
  onSelect: (id: string) => void;
  onSelectMoon: (id: string) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
  moonTex: THREE.Texture;
  asteroidAlbedo: THREE.Texture;
  asteroidBump: THREE.Texture;
  irregularGeo: THREE.BufferGeometry;
}) {
  const [hovered, setHovered] = useState(false);
  const earthRef = useRef<THREE.Mesh>(null);
  const cloudsRef = useRef<THREE.Mesh>(null);

  const [earthDayTex, earthCloudsTex] = useTexture([
    '/textures/earth_day.jpg',
    '/textures/earth_clouds.jpg',
  ]);

  const earthMoon = useMemo(() => MAJOR_MOONS.find((m) => m.id === 'moon')!, []);

  const atmosUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#5ec8ff') },
      uIntensity: { value: 0.78 },
      uPower: { value: 3.1 },
    }),
    []
  );

  useEffect(() => {
    earthDayTex.colorSpace = THREE.SRGBColorSpace;
    earthDayTex.anisotropy = 4;
    bodyPositions.current.earth = new THREE.Vector3(...EARTH_POS);
  }, [earthDayTex, bodyPositions]);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    const simDelta = delta * timeScale;
    if (earthRef.current) earthRef.current.rotation.y += simDelta * 0.065;
    if (cloudsRef.current) cloudsRef.current.rotation.y += simDelta * 0.082;
  });

  return (
    <group>
      <group rotation={[0, 0, THREE.MathUtils.degToRad(23.4)]}>
        <mesh
          ref={earthRef}
          onClick={(e) => {
            e.stopPropagation();
            onSelect('earth');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <sphereGeometry args={[EARTH_RADIUS, 64, 64]} />
          <meshStandardMaterial
            map={earthDayTex}
            roughness={0.76}
            metalness={0.08}
            emissive="#071324"
            emissiveIntensity={0.22}
          />
        </mesh>

        <mesh ref={cloudsRef}>
          <sphereGeometry args={[EARTH_RADIUS * 1.014, 48, 48]} />
          <meshStandardMaterial
            map={earthCloudsTex}
            alphaMap={earthCloudsTex}
            transparent
            opacity={0.72}
            depthWrite={false}
            roughness={0.95}
          />
        </mesh>

        <mesh>
          <sphereGeometry args={[EARTH_RADIUS * 1.045, 48, 48]} />
          <shaderMaterial
            vertexShader={ATMOSPHERE_VERTEX}
            fragmentShader={ATMOSPHERE_FRAGMENT}
            uniforms={atmosUniforms}
            transparent
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {showMagnetic && (
          <MagneticField planetId="earth" radius={EARTH_RADIUS} color="#4cc3ff" tiltDeg={11} />
        )}
      </group>

      {showMoons && (
        <MoonOrbit
          data={earthMoon}
          parentPos={[0, 0, 0]}
          showLabels={showLabels}
          timeScale={timeScale}
          isSelected={selectedMoonId === 'moon'}
          onSelect={onSelectMoon}
          bodyPositions={bodyPositions}
          moonTex={moonTex}
          asteroidAlbedo={asteroidAlbedo}
          asteroidBump={asteroidBump}
          irregularGeo={irregularGeo}
        />
      )}

      {showAsteroids && (
        <>
          <OrbitRing radius={10.5} color="#4ea8c9" opacity={0.11} />
          <OrbitRing radius={15.25} color="#4ea8c9" opacity={0.07} />
        </>
      )}

      <Html position={[0, EARTH_RADIUS + 0.95, 0]} center zIndexRange={[1, 10]}>
        <div className={`planet-label-subtle ${hovered || isSelected ? 'active' : ''}`}>
          EARTH
        </div>
      </Html>
    </group>
  );
}

function AsteroidMesh({
  asteroid,
  showLabels,
  timeScale,
  isSelected,
  onSelect,
  hazardGlow,
  geometry,
  albedoMap,
  bumpMap,
}: {
  asteroid: Asteroid;
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  onSelect: (asteroid: Asteroid) => void;
  hazardGlow: THREE.CanvasTexture;
  geometry: THREE.BufferGeometry;
  albedoMap: THREE.Texture;
  bumpMap: THREE.Texture;
}) {
  const [hovered, setHovered] = useState(false);
  const meshRef = useRef<THREE.Mesh>(null);

  const localPos = useMemo(
    () => getAsteroidLocalPosition(asteroid.id, asteroid.miss_distance_km),
    [asteroid.id, asteroid.miss_distance_km]
  );
  const radius = useMemo(
    () => mapDiameterToScene(asteroid.estimated_diameter_avg_m),
    [asteroid.estimated_diameter_avg_m]
  );
  const initialRot = useMemo<[number, number, number]>(() => {
    const h = hashString(asteroid.id + ':rot');
    return [h * Math.PI, h * Math.PI * 2, h * 1.4];
  }, [asteroid.id]);

  const isHazard = asteroid.is_potentially_hazardous_asteroid;
  const tintColor = isHazard ? '#f47b64' : hovered || isSelected ? '#e8f7ff' : '#9edcf0';
  const emissive = isHazard ? '#9e3820' : '#184254';

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    if (meshRef.current) {
      meshRef.current.rotation.y += delta * timeScale * 0.22;
      meshRef.current.rotation.x += delta * timeScale * 0.08;
    }
  });

  const scale = radius * (isSelected ? 1.4 : hovered ? 1.25 : 1.0);

  return (
    <group position={localPos}>
      <mesh
        ref={meshRef}
        geometry={geometry}
        rotation={initialRot}
        scale={[scale, scale, scale]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect(asteroid);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <meshStandardMaterial
          map={albedoMap}
          bumpMap={bumpMap}
          bumpScale={0.04}
          color={tintColor}
          emissive={emissive}
          emissiveIntensity={isHazard ? 0.55 : hovered || isSelected ? 0.48 : 0.2}
          roughness={0.86}
          metalness={0.08}
        />
      </mesh>

      {isHazard && (
        <sprite scale={[radius * 6.5, radius * 6.5, 1]}>
          <spriteMaterial
            map={hazardGlow}
            transparent
            opacity={isSelected ? 0.8 : 0.4}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      )}

      {isSelected && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radius * 2.1, radius * 2.48, 36]} />
          <meshBasicMaterial
            color={isHazard ? '#ff9d7e' : '#9eeeff'}
            side={THREE.DoubleSide}
            transparent
            opacity={0.92}
          />
        </mesh>
      )}

      {/* Fixed screen-space badge (no distanceFactor!) so it never balloons when zoomed in */}
      {showLabels && (hovered || isSelected) && (
        <Html position={[0, radius * 2.2 + 0.35, 0]} center zIndexRange={[1, 10]}>
          <div className="label-3d">{asteroid.name}</div>
        </Html>
      )}
    </group>
  );
}

function getSandboxLocalPosition(missDistanceKm: number): [number, number, number] {
  const r = mapMissDistanceToScene(missDistanceKm);
  const angle = -0.68;
  const elevation = 0.2;
  return [
    r * Math.cos(elevation) * Math.cos(angle),
    r * Math.sin(elevation),
    r * Math.cos(elevation) * Math.sin(angle),
  ];
}

function SelectionTether({
  selectedAsteroid,
  selectedPlanetaryAsteroid,
  selectedBodyId,
  selectedMoonId,
  selectedCraftId,
  bodyPositions,
}: {
  selectedAsteroid: Asteroid | null;
  selectedPlanetaryAsteroid: PlanetaryAsteroid | null;
  selectedBodyId: string | null;
  selectedMoonId: string | null;
  selectedCraftId: string | null;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
}) {
  const lineRef = useRef<THREE.Line>(null);
  const labelGroupRef = useRef<THREE.Group>(null);
  const startVec = useMemo(() => new THREE.Vector3(), []);
  const endVec = useMemo(() => new THREE.Vector3(), []);

  const lineObj = useMemo(() => {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(0, 0.1, 0),
    ]);
    const mat = new THREE.LineDashedMaterial({
      color: '#9fdcf2',
      transparent: true,
      opacity: 0.48,
      dashSize: 0.65,
      gapSize: 0.45,
      depthWrite: false,
    });
    return new THREE.Line(geo, mat);
  }, []);

  useEffect(() => {
    return () => {
      lineObj.geometry.dispose();
      (lineObj.material as THREE.Material).dispose();
    };
  }, [lineObj]);

  // Resolve endpoints and readout label for whatever object is currently selected.
  const spec = useMemo<{
    fromKey: string;
    toKey?: string;
    toStatic?: THREE.Vector3;
    color: string;
    label: string;
  } | null>(() => {
    if (selectedAsteroid) {
      const local = getAsteroidLocalPosition(
        selectedAsteroid.id,
        selectedAsteroid.miss_distance_km
      );
      return {
        fromKey: 'earth',
        toStatic: new THREE.Vector3(
          EARTH_POS[0] + local[0],
          EARTH_POS[1] + local[1],
          EARTH_POS[2] + local[2]
        ),
        color: selectedAsteroid.is_potentially_hazardous_asteroid ? '#f26d5b' : '#7ad7f0',
        label: `${(selectedAsteroid.miss_distance_km / 1_000_000).toFixed(2)}M km`,
      };
    }
    if (selectedPlanetaryAsteroid) {
      return {
        fromKey: selectedPlanetaryAsteroid.planet_id,
        toKey: `pneo:${selectedPlanetaryAsteroid.id}`,
        color: '#f3b350',
        label: `${selectedPlanetaryAsteroid.dist_au.toFixed(3)} AU`,
      };
    }
    if (selectedMoonId) {
      const moon = MOON_BY_ID[selectedMoonId];
      if (!moon) return null;
      return {
        fromKey: moon.parentId,
        toKey: `moon:${moon.id}`,
        color: '#9ee4f5',
        label: moon.distanceFromParent,
      };
    }
    if (selectedCraftId) {
      const craft = SPACECRAFT_BY_ID[selectedCraftId];
      if (!craft) return null;
      const fromKey =
        craft.mode === 'interstellar' || craft.mode === 'voyager2-trail'
          ? 'sun'
          : craft.parentId ?? 'earth';
      return {
        fromKey,
        toKey: `craft:${craft.id}`,
        color: craft.color,
        label: craft.altitudeOrDist,
      };
    }
    if (selectedBodyId && selectedBodyId !== 'sun') {
      const body = BODY_BY_ID[selectedBodyId];
      if (!body) return null;
      return {
        fromKey: 'sun',
        toKey: body.id,
        color: '#8cc9e8',
        label: body.distanceAU,
      };
    }
    return null;
  }, [
    selectedAsteroid,
    selectedPlanetaryAsteroid,
    selectedBodyId,
    selectedMoonId,
    selectedCraftId,
  ]);

  useFrame(() => {
    if (!spec) return;
    const fromPos = bodyPositions.current[spec.fromKey];
    const toPos = spec.toStatic ?? (spec.toKey ? bodyPositions.current[spec.toKey] : undefined);
    if (!fromPos || !toPos) return;

    startVec.copy(fromPos);
    endVec.copy(toPos);

    const attr = lineObj.geometry.attributes.position as THREE.BufferAttribute;
    attr.setXYZ(0, startVec.x, startVec.y, startVec.z);
    attr.setXYZ(1, endVec.x, endVec.y, endVec.z);
    attr.needsUpdate = true;
    lineObj.computeLineDistances();

    const mat = lineObj.material as THREE.LineDashedMaterial;
    mat.color.set(spec.color);

    if (labelGroupRef.current) {
      labelGroupRef.current.position.set(
        (startVec.x + endVec.x) * 0.5,
        (startVec.y + endVec.y) * 0.5 + 0.35,
        (startVec.z + endVec.z) * 0.5
      );
    }
  });

  if (!spec) return null;

  return (
    <group>
      <primitive ref={lineRef} object={lineObj} />
      <group ref={labelGroupRef}>
        <Html center zIndexRange={[1, 10]}>
          <div className="label-3d label-tether" style={{ borderColor: spec.color }}>
            {spec.label}
          </div>
        </Html>
      </group>
    </group>
  );
}

function SandboxAsteroid({
  sandbox,
  hazardProb,
  deflected,
  showLabels,
  impactTrigger,
  onImpactPhaseChange,
  geometry,
  albedoMap,
  bumpMap,
}: {
  sandbox: SandboxParams;
  hazardProb: number;
  deflected: boolean;
  showLabels: boolean;
  impactTrigger: number;
  onImpactPhaseChange: (phase: 'idle' | 'approaching' | 'impacted') => void;
  geometry: THREE.BufferGeometry;
  albedoMap: THREE.Texture;
  bumpMap: THREE.Texture;
}) {
  const asteroidGroupRef = useRef<THREE.Group>(null);
  const rockRef = useRef<THREE.Mesh>(null);
  const flashRef = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const impactPhaseRef = useRef<'idle' | 'approaching' | 'shockwave'>('idle');
  const timerRef = useRef(0);
  const lastTriggerRef = useRef(0);

  const pos = useMemo(
    () => getSandboxLocalPosition(sandbox.missDistanceKm),
    [sandbox.missDistanceKm]
  );
  const r = mapMissDistanceToScene(sandbox.missDistanceKm);
  const radius = mapDiameterToScene(sandbox.diameterM) * 1.18;
  const isHazard = hazardProb >= 0.5;
  const accent = deflected ? '#38d39f' : isHazard ? '#f06558' : '#3ac696';
  const arcColor = deflected ? '#66f0c2' : isHazard ? '#f5a84c' : '#67d5f0';

  const impactPoint = useMemo(
    () => new THREE.Vector3(...pos).normalize().multiplyScalar(EARTH_RADIUS + 0.04),
    [pos]
  );

  // Align shockwave ring plane normal (+Z) directly outward from Earth's surface.
  const impactQuat = useMemo(() => {
    const normal = impactPoint.clone().normalize();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }, [impactPoint]);

  // Curved collision dive path from sandbox asteroid into Earth's surface.
  const diveCurve = useMemo(() => {
    const start = new THREE.Vector3(...pos);
    const radial = start.clone().normalize();
    const tangent = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 1, 0), radial)
      .normalize();
    const mid = start
      .clone()
      .lerp(impactPoint, 0.52)
      .addScaledVector(tangent, Math.min(2.6, r * 0.2));
    return new THREE.QuadraticBezierCurve3(start, mid, impactPoint);
  }, [pos, impactPoint, r]);

  const diveArcPoints = useMemo(() => diveCurve.getPoints(48), [diveCurve]);

  const trajectoryPoints = useMemo(() => {
    const p = new THREE.Vector3(...pos);
    const radialDir = p.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const tangent = new THREE.Vector3().crossVectors(up, radialDir).normalize();
    const speedFactor = 0.72 + (sandbox.velocityKmh / 150000) * 0.55;
    const pts: THREE.Vector3[] = [];
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1;
      const arcSpan = (12.5 + r * 0.6) * t;
      const deflectPush = deflected ? 1.8 : 0;
      const curvePull = (1.6 + r * 0.34 * speedFactor + deflectPush) * t * t;
      const point = p
        .clone()
        .addScaledVector(tangent, arcSpan)
        .addScaledVector(radialDir, curvePull);
      point.y += t * 0.55;
      pts.push(point);
    }
    return pts;
  }, [pos, r, sandbox.velocityKmh, deflected]);

  useEffect(() => {
    if (impactTrigger === 0) {
      impactPhaseRef.current = 'idle';
      timerRef.current = 0;
      lastTriggerRef.current = 0;
      if (asteroidGroupRef.current) {
        asteroidGroupRef.current.position.set(pos[0], pos[1], pos[2]);
        asteroidGroupRef.current.visible = true;
      }
      if (flashRef.current) flashRef.current.visible = false;
      if (ring1Ref.current) ring1Ref.current.visible = false;
      if (ring2Ref.current) ring2Ref.current.visible = false;
      return;
    }
    if (impactTrigger !== lastTriggerRef.current) {
      lastTriggerRef.current = impactTrigger;
      impactPhaseRef.current = 'approaching';
      timerRef.current = 0;
      onImpactPhaseChange('approaching');
      if (asteroidGroupRef.current) asteroidGroupRef.current.visible = true;
      if (flashRef.current) flashRef.current.visible = false;
      if (ring1Ref.current) ring1Ref.current.visible = false;
      if (ring2Ref.current) ring2Ref.current.visible = false;
    }
  }, [impactTrigger, pos, onImpactPhaseChange]);

  useFrame((_, delta) => {
    if (rockRef.current) {
      rockRef.current.rotation.y += delta * 0.42;
      rockRef.current.rotation.z += delta * 0.16;
    }

    if (impactPhaseRef.current === 'idle') {
      if (asteroidGroupRef.current) {
        asteroidGroupRef.current.position.set(pos[0], pos[1], pos[2]);
        asteroidGroupRef.current.visible = true;
      }
      return;
    }

    if (impactPhaseRef.current === 'approaching') {
      timerRef.current += delta;
      const duration = 1.45;
      const u = Math.min(1, timerRef.current / duration);
      // Slight gravitational acceleration easing
      const eased = u * u * (0.45 + 0.55 * u);
      if (asteroidGroupRef.current) {
        diveCurve.getPoint(eased, asteroidGroupRef.current.position);
      }
      if (u >= 1) {
        impactPhaseRef.current = 'shockwave';
        timerRef.current = 0;
        onImpactPhaseChange('impacted');
        if (asteroidGroupRef.current) asteroidGroupRef.current.visible = false;
      }
      return;
    }

    if (impactPhaseRef.current === 'shockwave') {
      timerRef.current += delta;
      const t = timerRef.current;

      if (flashRef.current) {
        const flashLife = 0.65;
        if (t < flashLife) {
          const p = t / flashLife;
          flashRef.current.visible = true;
          const s = 0.25 + p * (1.1 + Math.min(1.0, radius * 1.4));
          flashRef.current.scale.set(s, s, s);
          const mat = flashRef.current.material as THREE.MeshBasicMaterial;
          mat.opacity = (1 - p) * (1 - p) * 0.92;
        } else {
          flashRef.current.visible = false;
        }
      }

      if (ring1Ref.current) {
        const ringLife = 2.0;
        if (t < ringLife) {
          const p = t / ringLife;
          ring1Ref.current.visible = true;
          const s = 0.2 + p * 3.8;
          ring1Ref.current.scale.set(s, s, 1);
          const mat = ring1Ref.current.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.pow(1 - p, 1.4) * 0.95;
        } else {
          ring1Ref.current.visible = false;
        }
      }

      if (ring2Ref.current) {
        const delay = 0.18;
        const ringLife = 2.3;
        if (t > delay && t < delay + ringLife) {
          const p = (t - delay) / ringLife;
          ring2Ref.current.visible = true;
          const s = 0.18 + p * 4.9;
          ring2Ref.current.scale.set(s, s, 1);
          const mat = ring2Ref.current.material as THREE.MeshBasicMaterial;
          mat.opacity = Math.pow(1 - p, 1.5) * 0.72;
        } else {
          ring2Ref.current.visible = false;
        }
      }
    }
  });

  const showDiveArc = impactTrigger > 0;

  return (
    <group>
      <OrbitRing radius={r} color={arcColor} opacity={showDiveArc ? 0.12 : 0.26} />

      <Line
        points={showDiveArc ? diveArcPoints : trajectoryPoints}
        color={showDiveArc ? '#ff7c52' : arcColor}
        transparent
        opacity={showDiveArc ? 0.9 : 0.78}
        lineWidth={showDiveArc ? 2 : 1.75}
      />

      {!showDiveArc && (
        <Line
          points={[[0, 0, 0], pos]}
          color={arcColor}
          transparent
          opacity={0.48}
          dashed
          dashSize={0.35}
          gapSize={0.22}
        />
      )}

      {/* Expanding shockwave rings & thermal flash on Earth's surface */}
      <group position={impactPoint} quaternion={impactQuat}>
        <mesh ref={flashRef} visible={false}>
          <sphereGeometry args={[0.45, 24, 24]} />
          <meshBasicMaterial
            color="#ffe6a3"
            transparent
            opacity={0}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={ring1Ref} visible={false}>
          <ringGeometry args={[0.68, 0.86, 48]} />
          <meshBasicMaterial
            color="#ff9954"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={ring2Ref} visible={false}>
          <ringGeometry args={[0.74, 0.88, 48]} />
          <meshBasicMaterial
            color="#f05a4d"
            transparent
            opacity={0}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      <group ref={asteroidGroupRef} position={pos}>
        <mesh ref={rockRef} geometry={geometry} scale={[radius, radius, radius]}>
          <meshStandardMaterial
            map={albedoMap}
            bumpMap={bumpMap}
            bumpScale={0.055}
            color={showDiveArc ? '#ff6f4d' : accent}
            emissive={showDiveArc ? '#ff552b' : accent}
            emissiveIntensity={showDiveArc ? 0.85 : 0.42}
            roughness={0.78}
            metalness={0.14}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[radius * 1.85, radius * 2.15, 36]} />
          <meshBasicMaterial
            color={showDiveArc ? '#ffaa64' : arcColor}
            transparent
            opacity={0.9}
            side={THREE.DoubleSide}
          />
        </mesh>
        {showLabels && !showDiveArc && (
          <Html position={[0, radius * 2.2 + 0.36, 0]} center zIndexRange={[1, 10]}>
            <div className="label-3d" style={{ borderColor: arcColor }}>
              SIM &middot; {(sandbox.missDistanceKm / 1_000_000).toFixed(1)}M km
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

function CameraController({
  cameraMode,
  cameraTrigger,
  viewMode,
  launchTrigger,
  skipIntroTrigger,
  onLaunchTelemetry,
  selectedAsteroid,
  selectedPlanetaryAsteroid,
  selectedBodyId,
  selectedMoonId,
  selectedCraftId,
  selectedExoId,
  bodyPositions,
  sandboxMissDistanceKm,
}: {
  cameraMode: CameraTargetMode;
  cameraTrigger: number;
  viewMode: ViewReferenceMode;
  launchTrigger: number;
  skipIntroTrigger: number;
  onLaunchTelemetry: (progress: number, active: boolean) => void;
  selectedAsteroid: Asteroid | null;
  selectedPlanetaryAsteroid: PlanetaryAsteroid | null;
  selectedBodyId: string | null;
  selectedMoonId: string | null;
  selectedCraftId: string | null;
  selectedExoId: string | null;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
  sandboxMissDistanceKm: number;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const desiredPos = useRef(new THREE.Vector3(0, 62, 148));
  const desiredTarget = useRef(new THREE.Vector3(0, 0, 0));
  const isAnimating = useRef(false);
  const introActive = useRef(true);
  const introElapsed = useRef(0);
  const lastReportRef = useRef(-1);

  // Smooth first-person ascent curves: glowing Earth horizon -> LEO -> Lunar -> Solar System.
  const launchPosCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(EARTH_POS[0] - 2.38, 1.48, 0.92),
        new THREE.Vector3(EARTH_POS[0] - 4.4, 3.6, 6.2),
        new THREE.Vector3(28, 17, 46),
        new THREE.Vector3(0, 62, 148),
      ]),
    []
  );
  const launchTargetCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(EARTH_POS[0] - 11.5, 1.85, -4.2),
        new THREE.Vector3(EARTH_POS[0] - 2.0, 0.6, 0.0),
        new THREE.Vector3(12, 0.5, 0.0),
        new THREE.Vector3(0, 0, 0),
      ]),
    []
  );

  const prevTrackPos = useRef<THREE.Vector3 | null>(null);
  const trackingKey = useRef<string | null>(null);
  const firstRunRef = useRef(true);
  const lastLaunchTrigger = useRef(launchTrigger);
  const lastSkipTrigger = useRef(skipIntroTrigger);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const tempTarget = useMemo(() => new THREE.Vector3(), []);

  // Trigger or replay the 5-second Earth-to-Space launch ascent.
  useEffect(() => {
    if (firstRunRef.current || launchTrigger !== lastLaunchTrigger.current) {
      firstRunRef.current = false;
      lastLaunchTrigger.current = launchTrigger;
      // If the user already clicked Skip Intro before the scene finished mounting,
      // stay directly in the Solar System view instead of re-entering the intro.
      if (launchTrigger === 0 && skipIntroTrigger > 0) {
        introActive.current = false;
        desiredPos.current.set(0, 62, 148);
        desiredTarget.current.set(0, 0, 0);
        camera.position.copy(desiredPos.current);
        if (controlsRef.current) {
          controlsRef.current.target.copy(desiredTarget.current);
          controlsRef.current.update();
        }
        onLaunchTelemetry(1, false);
        return;
      }
      introActive.current = true;
      introElapsed.current = 0;
      isAnimating.current = false;
      trackingKey.current = null;
      prevTrackPos.current = null;
      lastReportRef.current = 0;
      launchPosCurve.getPoint(0, camera.position);
      if (controlsRef.current) {
        launchTargetCurve.getPoint(0, controlsRef.current.target);
        controlsRef.current.update();
      }
      onLaunchTelemetry(0, true);
    }
  }, [launchTrigger, skipIntroTrigger, camera, launchPosCurve, launchTargetCurve, onLaunchTelemetry]);

  // Allow skipping the intro cleanly straight into the Solar System view.
  useEffect(() => {
    if (skipIntroTrigger !== lastSkipTrigger.current) {
      lastSkipTrigger.current = skipIntroTrigger;
      introActive.current = false;
      isAnimating.current = false;
      trackingKey.current = null;
      prevTrackPos.current = null;
      desiredPos.current.set(0, 62, 148);
      desiredTarget.current.set(0, 0, 0);
      camera.position.copy(desiredPos.current);
      if (controlsRef.current) {
        controlsRef.current.target.copy(desiredTarget.current);
        controlsRef.current.update();
      }
      onLaunchTelemetry(1, false);
    }
  }, [skipIntroTrigger, camera, onLaunchTelemetry]);

  useEffect(() => {
    if (cameraTrigger === 0) return;

    if (introActive.current) {
      introActive.current = false;
      onLaunchTelemetry(1, false);
    }
    const [ex, ey, ez] = EARTH_POS;
    trackingKey.current = null;
    prevTrackPos.current = null;

    if (cameraMode === 'solar') {
      if (viewMode === 'helix') {
        desiredTarget.current.set(-8, -16, 8);
        desiredPos.current.set(30, 32, 186);
      } else {
        desiredTarget.current.set(0, 0, 0);
        desiredPos.current.set(0, 62, 148);
      }
      isAnimating.current = true;
    } else if (cameraMode === 'galaxy') {
      desiredTarget.current.copy(GALAXY_CENTER).add(new THREE.Vector3(60, 0, 80));
      desiredPos.current.copy(GALAXY_CENTER).add(new THREE.Vector3(240, 440, 560));
      isAnimating.current = true;
    } else if (cameraMode === 'exoplanet' && selectedExoId) {
      const exo = EXOPLANET_BY_ID[selectedExoId];
      if (exo) {
        desiredTarget.current.set(...exo.position);
        desiredPos.current.set(
          exo.position[0] + 14,
          exo.position[1] + 9,
          exo.position[2] + 22
        );
        isAnimating.current = true;
      }
    } else if (cameraMode === 'belt') {
      // Sweeping overview of the Main Asteroid Belt between Mars (51) and Jupiter (70)
      desiredTarget.current.set(42, 0, -40);
      desiredPos.current.set(76, 16, -2);
      isAnimating.current = true;
    } else if (cameraMode === 'earth') {
      desiredTarget.current.set(ex, ey, ez);
      desiredPos.current.set(ex + 14.5, 8.5, 20.5);
      isAnimating.current = true;
    } else if (cameraMode === 'asteroid' && selectedAsteroid) {
      // Pull camera ~3x further back so asteroid sits comfortably in frame with orbital context.
      const local = getAsteroidLocalPosition(
        selectedAsteroid.id,
        selectedAsteroid.miss_distance_km
      );
      const radius = mapDiameterToScene(selectedAsteroid.estimated_diameter_avg_m);
      const world = new THREE.Vector3(ex + local[0], ey + local[1], ez + local[2]);
      const radialDir = new THREE.Vector3(local[0], local[1], local[2]).normalize();
      const tangent = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), radialDir)
        .normalize();
      const focusDist = Math.max(11.5, radius * 28);
      desiredTarget.current.copy(world);
      desiredPos.current
        .copy(world)
        .addScaledVector(radialDir, focusDist * 0.72)
        .addScaledVector(tangent, focusDist * 0.56)
        .add(new THREE.Vector3(0, focusDist * 0.34, 0));
      isAnimating.current = true;
    } else if (cameraMode === 'sandbox') {
      const local = getSandboxLocalPosition(sandboxMissDistanceKm);
      const mid = new THREE.Vector3(ex + local[0] * 0.52, local[1] * 0.45, local[2] * 0.52);
      desiredTarget.current.copy(mid);
      desiredPos.current.set(ex + local[0] + 10.5, local[1] + 6.8, local[2] + 14.0);
      isAnimating.current = true;
    } else if (cameraMode === 'planet' && selectedBodyId) {
      const body = BODY_BY_ID[selectedBodyId];
      const livePos = bodyPositions.current[selectedBodyId];
      if (body && livePos) {
        const dist = body.isSun
          ? 20
          : body.hasRing
          ? body.sceneRadius * 5.2
          : body.sceneRadius * 4.4 + 2.4;
        const offset = new THREE.Vector3(dist * 0.72, dist * 0.38, dist * 0.72);
        desiredTarget.current.copy(livePos);
        desiredPos.current.copy(livePos).add(offset);
        isAnimating.current = true;
        if (!body.isSun && !body.isEarth) {
          trackingKey.current = selectedBodyId;
          prevTrackPos.current = livePos.clone();
        }
      }
    } else if (cameraMode === 'moon' && selectedMoonId) {
      const moon = MOON_BY_ID[selectedMoonId];
      const key = `moon:${selectedMoonId}`;
      const livePos = bodyPositions.current[key];
      if (moon && livePos) {
        const dist = Math.max(3.6, moon.sceneRadius * 11);
        desiredTarget.current.copy(livePos);
        desiredPos.current.copy(livePos).add(new THREE.Vector3(dist * 0.75, dist * 0.4, dist * 0.75));
        isAnimating.current = true;
        trackingKey.current = key;
        prevTrackPos.current = livePos.clone();
      }
    } else if (cameraMode === 'spacecraft' && selectedCraftId) {
      const craft = SPACECRAFT_BY_ID[selectedCraftId];
      const key = `craft:${selectedCraftId}`;
      const livePos = bodyPositions.current[key];
      if (craft && livePos) {
        const isDeep = craft.mode === 'interstellar' || craft.mode === 'voyager2-trail';
        const dist = isDeep ? 3.8 : craft.mode === 'l2' ? 2.6 : 1.9;
        desiredTarget.current.copy(livePos);
        desiredPos.current.copy(livePos).add(new THREE.Vector3(dist * 0.72, dist * 0.35, dist * 0.72));
        isAnimating.current = true;
        if (craft.mode === 'planet-orbit') {
          trackingKey.current = key;
          prevTrackPos.current = livePos.clone();
        }
      }
    } else if (cameraMode === 'planetary-asteroid' && selectedPlanetaryAsteroid) {
      const key = `pneo:${selectedPlanetaryAsteroid.id}`;
      const livePos = bodyPositions.current[key];
      if (livePos) {
        const dist = 7.2;
        desiredTarget.current.copy(livePos);
        desiredPos.current
          .copy(livePos)
          .add(new THREE.Vector3(dist * 0.72, dist * 0.38, dist * 0.65));
        isAnimating.current = true;
        trackingKey.current = key;
        prevTrackPos.current = livePos.clone();
      }
    }
  }, [
    cameraMode,
    cameraTrigger,
    selectedAsteroid,
    selectedPlanetaryAsteroid,
    selectedBodyId,
    selectedMoonId,
    selectedCraftId,
    selectedExoId,
    bodyPositions,
    sandboxMissDistanceKm,
  ]);

  useFrame((_, delta) => {
    if (!controlsRef.current) return;

    // Smooth ~5-second Earth-to-Space launch ascent sequence.
    if (introActive.current) {
      introElapsed.current += Math.min(delta, 0.05);
      const u = Math.min(1, introElapsed.current / 5.0);
      // Smooth easeInOutSine for natural launch acceleration into coasting orbit
      const eased = -(Math.cos(Math.PI * u) - 1) / 2;
      launchPosCurve.getPoint(eased, tempPos);
      launchTargetCurve.getPoint(eased, tempTarget);
      camera.position.copy(tempPos);
      controlsRef.current.target.copy(tempTarget);
      controlsRef.current.update();

      // Throttle React HUD telemetry updates to ~20 Hz
      if (Math.abs(u - lastReportRef.current) >= 0.04 || u >= 1) {
        lastReportRef.current = u;
        onLaunchTelemetry(u, u < 1);
      }
      if (u >= 1) {
        introActive.current = false;
      }
      return;
    }

    if (trackingKey.current && prevTrackPos.current) {
      const livePos = bodyPositions.current[trackingKey.current];
      if (livePos) {
        const moveDelta = livePos.clone().sub(prevTrackPos.current);
        camera.position.add(moveDelta);
        controlsRef.current.target.add(moveDelta);
        desiredPos.current.add(moveDelta);
        desiredTarget.current.add(moveDelta);
        prevTrackPos.current.copy(livePos);
      }
    }

    if (!isAnimating.current) return;
    // Clamp delta so frame hiccups (e.g. texture or GLB decode) never cause camera snaps.
    const dt = Math.min(delta, 0.05);
    const t = 1 - Math.exp(-dt * 4.2);
    camera.position.lerp(desiredPos.current, t);
    controlsRef.current.target.lerp(desiredTarget.current, t);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.08 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08
    ) {
      isAnimating.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      minDistance={1.6}
      maxDistance={1150}
      onStart={() => {
        if (introActive.current) {
          introActive.current = false;
          onLaunchTelemetry(1, false);
        }
        isAnimating.current = false;
      }}
    />
  );
}

function SolarSystemContent({
  asteroids,
  planetaryAsteroids,
  neoFilter,
  layers,
  viewMode,
  showAsteroids,
  showMagnetic,
  timeScale,
  selectedAsteroid,
  onSelectAsteroid,
  selectedPlanetaryAsteroid,
  onSelectPlanetaryAsteroid,
  selectedBodyId,
  onSelectBody,
  selectedMoonId,
  onSelectMoon,
  selectedCraftId,
  onSelectCraft,
  selectedExoId = null,
  onSelectExo,
  galaxyForced = false,
  dataSourceMode = 'nasa',
  userPlotPoints = [],
  selectedUserPointIdx = null,
  onSelectUserPoint,
  showSandbox = false,
  sandbox,
  sandboxHazardProb,
  deflected,
  impactTrigger,
  onImpactPhaseChange,
  cameraMode,
  cameraTrigger,
  launchTrigger,
  skipIntroTrigger,
  onLaunchTelemetry,
}: SpaceSceneProps) {
  const bodyPositions = useRef<Record<string, THREE.Vector3>>({});
  const planetAnglesRef = useRef<Record<string, number>>({});
  const jupiterAngleRef = useRef(BODY_BY_ID.jupiter.initialAngle);

  const [saturnRingTex, asteroidAlbedo, asteroidBump, moonTex] = useTexture([
    '/textures/saturn_ring.png',
    '/textures/asteroid.jpg',
    '/textures/asteroid_bump.jpg',
    '/textures/moon.jpg',
  ]);

  const hazardGlow = useMemo(
    () => createGlowTexture('rgba(255, 130, 92, 0.9)', 'rgba(240, 101, 88, 0.28)'),
    []
  );

  const asteroidGeos = useMemo(
    () => [0, 1, 2, 3, 4, 5].map((seed) => createIrregularAsteroidGeometry(seed + 1.37)),
    []
  );

  useEffect(() => {
    saturnRingTex.colorSpace = THREE.SRGBColorSpace;
    asteroidAlbedo.colorSpace = THREE.SRGBColorSpace;
    moonTex.colorSpace = THREE.SRGBColorSpace;
    return () => {
      hazardGlow.dispose();
      asteroidGeos.forEach((g) => g.dispose());
    };
  }, [saturnRingTex, asteroidAlbedo, moonTex, hazardGlow, asteroidGeos]);

  const visibleAsteroids = useMemo(
    () =>
      neoFilter === 'hazardous'
        ? asteroids.filter((a) => a.is_potentially_hazardous_asteroid)
        : asteroids,
    [asteroids, neoFilter]
  );

  const sunData = CELESTIAL_BODIES[0];
  const orbitingPlanets = useMemo(
    () => CELESTIAL_BODIES.filter((b) => !b.isSun && !b.isEarth),
    []
  );

  const showUserCloud = dataSourceMode === 'user' && userPlotPoints.length > 0;
  const showDefaultAsteroids = showAsteroids && !showUserCloud;

  return (
    <>
      <color attach="background" args={['#02040a']} />
      <MilkyWaySkybox />
      <MilkyWayGalaxy
        selectedExoId={selectedExoId}
        onSelectExo={(id) => onSelectExo?.(id)}
        galaxyForced={galaxyForced}
      />
      {/* Low ambient fill so planetary & crater night sides stay genuinely dark and cinematic */}
      <ambientLight intensity={0.075} color="#7d9ac4" />
      <hemisphereLight args={['#8fb2e3', '#05080f', 0.06]} />

      <Stars radius={700} depth={220} count={4800} factor={3.2} saturation={0.18} fade speed={0.2} />

      <SunBody
        data={sunData}
        isSelected={selectedBodyId === 'sun'}
        onSelect={onSelectBody}
        bodyPositions={bodyPositions}
      />

      <GalacticHelix
        visible={viewMode === 'helix'}
        timeScale={timeScale}
        planetAnglesRef={planetAnglesRef}
      />

      <AsteroidBelts
        visible={layers.belts}
        timeScale={timeScale}
        jupiterAngleRef={jupiterAngleRef}
      />

      <SpacecraftLayer
        visible={layers.satellites}
        showLabels={layers.labels}
        timeScale={timeScale}
        selectedId={selectedCraftId}
        onSelect={onSelectCraft}
        bodyPositions={bodyPositions}
      />

      {orbitingPlanets.map((planet) => (
        <PlanetBody
          key={planet.id}
          data={planet}
          moons={MAJOR_MOONS.filter((m) => m.parentId === planet.id)}
          planetAsteroids={planetaryAsteroids.filter((a) => a.planet_id === planet.id)}
          showMoons={layers.moons}
          showAsteroids={showDefaultAsteroids}
          showMagnetic={showMagnetic}
          viewMode={viewMode}
          showLabels={layers.labels}
          timeScale={timeScale}
          isSelected={selectedBodyId === planet.id}
          selectedMoonId={selectedMoonId}
          selectedPlanetaryAsteroidId={selectedPlanetaryAsteroid?.id ?? null}
          onSelect={onSelectBody}
          onSelectMoon={onSelectMoon}
          onSelectPlanetaryAsteroid={onSelectPlanetaryAsteroid}
          bodyPositions={bodyPositions}
          planetAnglesRef={planetAnglesRef}
          saturnRingTex={saturnRingTex}
          moonTex={moonTex}
          asteroidGeos={asteroidGeos}
          asteroidAlbedo={asteroidAlbedo}
          asteroidBump={asteroidBump}
          jupiterAngleRef={planet.id === 'jupiter' ? jupiterAngleRef : undefined}
        />
      ))}

      <OrbitRing
        radius={EARTH_POS[0]}
        color={selectedBodyId === 'earth' ? '#9eeeff' : '#7acde6'}
        opacity={
          selectedBodyId === 'earth'
            ? 0.6
            : viewMode === 'helix'
            ? 0.18
            : 0.38
        }
        gradient={selectedBodyId !== 'earth'}
      />

      <group position={EARTH_POS}>
        <EarthSystem
          showMoons={layers.moons}
          showAsteroids={showDefaultAsteroids}
          showMagnetic={showMagnetic}
          showLabels={layers.labels}
          timeScale={timeScale}
          isSelected={selectedBodyId === 'earth'}
          selectedMoonId={selectedMoonId}
          onSelect={onSelectBody}
          onSelectMoon={onSelectMoon}
          bodyPositions={bodyPositions}
          moonTex={moonTex}
          asteroidAlbedo={asteroidAlbedo}
          asteroidBump={asteroidBump}
          irregularGeo={asteroidGeos[0]}
        />
        {showDefaultAsteroids && (
          <>
            {showSandbox && (
              <SandboxAsteroid
                sandbox={sandbox}
                hazardProb={sandboxHazardProb}
                deflected={deflected}
                showLabels={layers.labels}
                impactTrigger={impactTrigger}
                onImpactPhaseChange={onImpactPhaseChange}
                geometry={asteroidGeos[2]}
                albedoMap={asteroidAlbedo}
                bumpMap={asteroidBump}
              />
            )}
            {visibleAsteroids.map((neo, idx) => (
              <AsteroidMesh
                key={`${neo.id}-${neo.close_approach_date}`}
                asteroid={neo}
                showLabels={layers.labels}
                timeScale={timeScale}
                isSelected={
                  selectedAsteroid?.id === neo.id &&
                  selectedAsteroid?.close_approach_date === neo.close_approach_date
                }
                onSelect={onSelectAsteroid}
                hazardGlow={hazardGlow}
                geometry={asteroidGeos[idx % asteroidGeos.length]}
                albedoMap={asteroidAlbedo}
                bumpMap={asteroidBump}
              />
            ))}
          </>
        )}
      </group>

      {showUserCloud && (
        <UserDataCloud
          points={userPlotPoints}
          selectedIndex={selectedUserPointIdx}
          onSelect={(idx) => onSelectUserPoint?.(idx)}
        />
      )}

      <SelectionTether
        selectedAsteroid={selectedAsteroid}
        selectedPlanetaryAsteroid={selectedPlanetaryAsteroid}
        selectedBodyId={selectedBodyId}
        selectedMoonId={selectedMoonId}
        selectedCraftId={selectedCraftId}
        bodyPositions={bodyPositions}
      />

      <CameraController
        cameraMode={cameraMode}
        cameraTrigger={cameraTrigger}
        viewMode={viewMode}
        launchTrigger={launchTrigger}
        skipIntroTrigger={skipIntroTrigger}
        onLaunchTelemetry={onLaunchTelemetry}
        selectedAsteroid={selectedAsteroid}
        selectedPlanetaryAsteroid={selectedPlanetaryAsteroid}
        selectedBodyId={selectedBodyId}
        selectedMoonId={selectedMoonId}
        selectedCraftId={selectedCraftId}
        selectedExoId={selectedExoId}
        bodyPositions={bodyPositions}
        sandboxMissDistanceKm={sandbox.missDistanceKm}
      />
    </>
  );
}

export function SpaceScene(props: SpaceSceneProps) {
  return (
    <Canvas
      camera={{
        position: [EARTH_POS[0] - 2.38, 1.48, 0.92],
        fov: 52,
        near: 0.1,
        far: 2600,
      }}
      dpr={[1, 1.75]}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        preserveDrawingBuffer: true,
      }}
      onPointerMissed={() => {
        if (props.onClearSelection) {
          props.onClearSelection();
        } else {
          props.onSelectAsteroid(null);
          props.onSelectPlanetaryAsteroid(null);
          props.onSelectBody(null);
          props.onSelectMoon(null);
          props.onSelectCraft(null);
        }
        props.onSelectUserPoint?.(null);
      }}
    >
      <Suspense fallback={null}>
        <SolarSystemContent {...props} />
      </Suspense>
    </Canvas>
  );
}
