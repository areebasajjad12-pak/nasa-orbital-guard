import { useEffect, useMemo, useState } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';

export interface UserPlotPoint {
  index: number;
  label: string;
  color: string;
  position: [number, number, number];
  isHighlight: boolean; // outlier (unsupervised) or hazardous class (supervised)
  summary: string;
  meta: Record<string, string>;
}

interface UserDataCloudProps {
  points: UserPlotPoint[];
  selectedIndex: number | null;
  onSelect: (index: number | null) => void;
}

export function UserDataCloud({ points, selectedIndex, onSelect }: UserDataCloudProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Cap rendered clickable meshes gracefully for smooth laptop GPU FPS
  const visiblePoints = useMemo(() => {
    if (points.length <= 450) return points;
    const mustShow = points.filter((p) => p.isHighlight || p.index === selectedIndex);
    const others = points.filter((p) => !p.isHighlight && p.index !== selectedIndex);
    const budget = Math.max(40, 450 - mustShow.length);
    const step = Math.ceil(others.length / budget);
    return [...mustShow, ...others.filter((_, i) => i % step === 0)];
  }, [points, selectedIndex]);

  const orbGeo = useMemo(() => new THREE.SphereGeometry(0.28, 12, 10), []);
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.46, 0.56, 24), []);
  const selRingGeo = useMemo(() => new THREE.RingGeometry(0.68, 0.8, 28), []);

  useEffect(() => {
    return () => {
      orbGeo.dispose();
      ringGeo.dispose();
      selRingGeo.dispose();
    };
  }, [orbGeo, ringGeo, selRingGeo]);

  return (
    <group name="user-data-cloud">
      {visiblePoints.map((pt) => {
        const isSelected = pt.index === selectedIndex;
        const isHovered = pt.index === hoveredIdx;
        const scale = isSelected ? 1.75 : isHovered ? 1.4 : pt.isHighlight ? 1.15 : 0.9;

        return (
          <group key={pt.index} position={pt.position}>
            <mesh
              geometry={orbGeo}
              scale={[scale, scale, scale]}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(pt.index);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHoveredIdx(pt.index);
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                setHoveredIdx((prev) => (prev === pt.index ? null : prev));
                document.body.style.cursor = 'auto';
              }}
            >
              <meshStandardMaterial
                color={pt.color}
                emissive={pt.color}
                emissiveIntensity={isSelected ? 1.65 : pt.isHighlight ? 0.95 : 0.45}
                roughness={0.32}
                metalness={0.12}
              />
            </mesh>

            {/* Subtle crisp outlier / hazardous halo ring */}
            {pt.isHighlight && (
              <mesh geometry={ringGeo} rotation={[-Math.PI / 2, 0, 0]}>
                <meshBasicMaterial
                  color="#f06558"
                  transparent
                  opacity={isSelected ? 0.95 : 0.62}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}

            {/* Active selection ring */}
            {isSelected && (
              <mesh geometry={selRingGeo} rotation={[Math.PI / 4, Math.PI / 6, 0]}>
                <meshBasicMaterial
                  color="#ffffff"
                  transparent
                  opacity={0.95}
                  side={THREE.DoubleSide}
                />
              </mesh>
            )}

            {(isHovered || isSelected) && (
              <Html position={[0, 1.1, 0]} center zIndexRange={[5, 20]}>
                <div
                  className="label-3d"
                  style={{
                    borderColor: pt.isHighlight ? '#f06558' : pt.color,
                    background: 'rgba(6, 11, 22, 0.88)',
                    padding: '2px 7px',
                    fontSize: '9px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {pt.label} &middot; {pt.summary}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}
