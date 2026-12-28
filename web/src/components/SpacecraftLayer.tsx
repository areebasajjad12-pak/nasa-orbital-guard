import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import { SPACECRAFT_LIST, type SpacecraftData } from '../data/catalog';
import { EARTH_POS } from '../lib/ml';
import { SpacecraftModel } from './SpacecraftModels';

interface SpacecraftLayerProps {
  visible: boolean;
  showLabels: boolean;
  timeScale: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
}

function CraftMarker({
  data,
  showLabels,
  timeScale,
  isSelected,
  onSelect,
  bodyPositions,
}: {
  data: SpacecraftData;
  showLabels: boolean;
  timeScale: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
  bodyPositions: React.MutableRefObject<Record<string, THREE.Vector3>>;
}) {
  const [hovered, setHovered] = useState(false);
  const orbitGroupRef = useRef<THREE.Group>(null);
  const craftGroupRef = useRef<THREE.Group>(null);
  const angleRef = useRef(data.initialAngle ?? 0);

  const staticWorldPos = useMemo<THREE.Vector3>(() => {
    if (data.mode === 'l2') {
      return new THREE.Vector3(EARTH_POS[0] + 10.6, 0.9, 1.4);
    }
    if (data.mode === 'interstellar') {
      return new THREE.Vector3(118, 28, -96);
    }
    if (data.mode === 'voyager2-trail') {
      return new THREE.Vector3(-124, -18, 92);
    }
    return new THREE.Vector3(...EARTH_POS);
  }, [data.mode]);

  const trailPoints = useMemo(() => {
    if (data.mode === 'interstellar') {
      return [
        new THREE.Vector3(36, 0, 0),
        new THREE.Vector3(68, 7, -26),
        new THREE.Vector3(96, 17, -60),
        staticWorldPos.clone(),
      ];
    }
    if (data.mode === 'voyager2-trail') {
      return [
        new THREE.Vector3(36, 0, 0),
        new THREE.Vector3(-12, -2, 62),
        new THREE.Vector3(-56, -7, 84),
        new THREE.Vector3(-92, -12, 89),
        staticWorldPos.clone(),
      ];
    }
    return null;
  }, [data.mode, staticWorldPos]);

  const orbitPoints = useMemo(() => {
    if (data.mode !== 'planet-orbit' || !data.orbitRadius) return null;
    const pts: THREE.Vector3[] = [];
    const seg = 64;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push(
        new THREE.Vector3(
          Math.cos(a) * data.orbitRadius,
          0,
          Math.sin(a) * data.orbitRadius
        )
      );
    }
    return pts;
  }, [data.mode, data.orbitRadius]);

  useEffect(() => {
    if (data.mode !== 'planet-orbit') {
      bodyPositions.current[`craft:${data.id}`] = staticWorldPos.clone();
    }
  }, [data.id, data.mode, staticWorldPos, bodyPositions]);

  useEffect(() => {
    if (hovered) document.body.style.cursor = 'pointer';
    return () => {
      if (hovered) document.body.style.cursor = 'default';
    };
  }, [hovered]);

  useFrame((_, delta) => {
    if (data.mode === 'planet-orbit' && data.parentId && data.orbitRadius && data.speed) {
      const parentPos = bodyPositions.current[data.parentId];
      if (!parentPos) return;

      if (orbitGroupRef.current) {
        orbitGroupRef.current.position.copy(parentPos);
      }

      angleRef.current += delta * timeScale * data.speed;
      const lx = Math.cos(angleRef.current) * data.orbitRadius;
      const lz = Math.sin(angleRef.current) * data.orbitRadius;
      const inc = data.inclination ?? 0;
      const ly = -lz * Math.sin(inc);
      const rlz = lz * Math.cos(inc);

      const wx = parentPos.x + lx;
      const wy = parentPos.y + ly;
      const wz = parentPos.z + rlz;

      if (craftGroupRef.current) {
        craftGroupRef.current.position.set(wx, wy, wz);
      }
      const key = `craft:${data.id}`;
      if (bodyPositions.current[key]) {
        bodyPositions.current[key].set(wx, wy, wz);
      } else {
        bodyPositions.current[key] = new THREE.Vector3(wx, wy, wz);
      }
    }
  });

  const isDeepSpace = data.mode === 'interstellar' || data.mode === 'voyager2-trail';
  const showBadge = showLabels && (hovered || isSelected || isDeepSpace || data.mode === 'l2' || data.parentId !== 'earth');

  return (
    <group>
      {/* Orbit track dynamically anchored to parent planet */}
      {data.mode === 'planet-orbit' && orbitPoints && (
        <group ref={orbitGroupRef} rotation={[data.inclination ?? 0, 0, 0]}>
          <Line
            points={orbitPoints}
            color={data.color}
            transparent
            opacity={isSelected || hovered ? 0.6 : 0.24}
            lineWidth={1}
          />
        </group>
      )}

      {/* Sun–Earth L2 tether for JWST */}
      {data.mode === 'l2' && (
        <Line
          points={[new THREE.Vector3(...EARTH_POS), staticWorldPos]}
          color={data.color}
          transparent
          opacity={0.3}
          dashed
          dashSize={0.45}
          gapSize={0.3}
        />
      )}

      {/* Deep-space historic trajectories for Voyager 1 & 2 */}
      {trailPoints && (
        <Line
          points={trailPoints}
          color={data.color}
          transparent
          opacity={isSelected || hovered ? 0.58 : 0.3}
          dashed
          dashSize={1.3}
          gapSize={0.85}
        />
      )}

      <group
        ref={craftGroupRef}
        position={isDeepSpace || data.mode === 'l2' ? staticWorldPos : [0, 0, 0]}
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
        {/* Comfortable invisible click target */}
        <mesh>
          <sphereGeometry args={[isDeepSpace ? 1.8 : 0.45, 8, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Recognizable composite 3D spacecraft miniature; lazy-loads NASA .glb on click */}
        <SpacecraftModel id={data.id} color={data.color} preferGlb={isSelected} />

        {(hovered || isSelected) && (
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry
              args={[isDeepSpace ? 0.72 : 0.26, isDeepSpace ? 0.92 : 0.35, 24]}
            />
            <meshBasicMaterial color={data.color} side={THREE.DoubleSide} transparent opacity={0.92} />
          </mesh>
        )}

        {showBadge && (
          <Html
            position={[0, isDeepSpace ? 1.15 : 0.42, 0]}
            center
            zIndexRange={[1, 10]}
          >
            <div
              className="label-3d label-craft"
              style={{
                borderColor: isSelected || hovered ? data.color : 'rgba(148,175,214,0.28)',
                color: isSelected || hovered ? '#f4f8ff' : data.color,
              }}
            >
              {data.name.toUpperCase()}
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

export function SpacecraftLayer({
  visible,
  showLabels,
  timeScale,
  selectedId,
  onSelect,
  bodyPositions,
}: SpacecraftLayerProps) {
  if (!visible) return null;

  return (
    <group>
      {SPACECRAFT_LIST.map((craft) => (
        <CraftMarker
          key={craft.id}
          data={craft}
          showLabels={showLabels}
          timeScale={timeScale}
          isSelected={selectedId === craft.id}
          onSelect={onSelect}
          bodyPositions={bodyPositions}
        />
      ))}
    </group>
  );
}
