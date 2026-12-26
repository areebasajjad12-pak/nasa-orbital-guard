import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface BeltClusterProps {
  count: number;
  seed: number;
  innerRadius: number;
  outerRadius: number;
  thickness: number;
  minScale: number;
  maxScale: number;
  palette: string[];
  arcStart?: number;
  arcSpan?: number;
  opacity?: number;
}

function InstancedBeltRing({
  count,
  seed,
  innerRadius,
  outerRadius,
  thickness,
  minScale,
  maxScale,
  palette,
  arcStart = 0,
  arcSpan = Math.PI * 2,
  opacity = 0.85,
}: BeltClusterProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.9,
        metalness: 0.08,
        transparent: opacity < 1,
        opacity,
      }),
    [opacity]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const rand = seededRand(seed);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (let i = 0; i < count; i++) {
      // Slight bell-like density concentration inside the ring/cluster
      const t = (rand() + rand()) * 0.5;
      const r = innerRadius + t * (outerRadius - innerRadius);
      const a = arcStart + (arcSpan < Math.PI * 2 ? (rand() + rand()) * 0.5 : rand()) * arcSpan;
      const y = (rand() - 0.5) * thickness * (arcSpan < Math.PI * 2 ? 1.15 : 1);

      dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      const s = minScale + rand() * (maxScale - minScale);
      dummy.scale.set(s * (0.75 + rand() * 0.5), s * (0.7 + rand() * 0.45), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      color.set(palette[Math.floor(rand() * palette.length)]);
      mesh.setColorAt(i, color);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [count, seed, innerRadius, outerRadius, thickness, minScale, maxScale, palette, arcStart, arcSpan]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return <instancedMesh ref={meshRef} args={[geometry, material, count]} frustumCulled={false} />;
}

export function AsteroidBelts({
  visible,
  timeScale,
  jupiterAngleRef,
}: {
  visible: boolean;
  timeScale: number;
  jupiterAngleRef: React.MutableRefObject<number>;
}) {
  const mainBeltRef = useRef<THREE.Group>(null);
  const trojansRef = useRef<THREE.Group>(null);
  const kuiperRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!visible) return;
    const simDelta = delta * timeScale;
    if (mainBeltRef.current) mainBeltRef.current.rotation.y += simDelta * 0.01;
    if (kuiperRef.current) kuiperRef.current.rotation.y += simDelta * 0.002;
    // Keep Jupiter's L4 (+60°) and L5 (-60°) Trojan clusters locked with Jupiter.
    if (trojansRef.current) trojansRef.current.rotation.y = -jupiterAngleRef.current;
  });

  if (!visible) return null;

  return (
    <group>
      {/* Main Asteroid Belt (between Mars at 51 and Jupiter at 70) */}
      <group ref={mainBeltRef}>
        <InstancedBeltRing
          count={1150}
          seed={1337}
          innerRadius={55.5}
          outerRadius={65.2}
          thickness={2.9}
          minScale={0.07}
          maxScale={0.22}
          palette={['#7f858f', '#8e887f', '#6b7078', '#9c9386']}
        />
      </group>

      {/* Jupiter Trojans: L4 leading (+60°) & L5 trailing (-60°) */}
      <group ref={trojansRef}>
        <InstancedBeltRing
          count={210}
          seed={4001}
          innerRadius={66.5}
          outerRadius={73.5}
          thickness={3.2}
          minScale={0.08}
          maxScale={0.24}
          arcStart={Math.PI / 3 - 0.28}
          arcSpan={0.56}
          palette={['#8d98a8', '#9e9180', '#7c8899']}
        />
        <InstancedBeltRing
          count={210}
          seed={5002}
          innerRadius={66.5}
          outerRadius={73.5}
          thickness={3.2}
          minScale={0.08}
          maxScale={0.24}
          arcStart={-Math.PI / 3 - 0.28}
          arcSpan={0.56}
          palette={['#8d98a8', '#9e9180', '#7c8899']}
        />
      </group>

      {/* Subtle Kuiper Belt hint beyond Neptune (128) */}
      <group ref={kuiperRef}>
        <InstancedBeltRing
          count={900}
          seed={9009}
          innerRadius={136}
          outerRadius={164}
          thickness={8.5}
          minScale={0.11}
          maxScale={0.28}
          palette={['#5d738d', '#6d829c', '#4c5f78', '#7c92ad']}
          opacity={0.52}
        />
      </group>
    </group>
  );
}
