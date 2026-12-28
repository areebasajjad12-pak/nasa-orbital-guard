import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getSpacecraftTextures } from '../lib/spacecraftTextures';

interface GlbModelConfig {
  url: string;
  targetSize: number;
  rotation?: [number, number, number];
}

// Official public-domain NASA 3D Resources models stored locally in web/public/models/.
// Every loaded model is automatically centered and normalized to targetSize via Box3.
const GLB_MODEL_REGISTRY: Record<string, GlbModelConfig> = {
  iss: { url: '/models/iss.glb', targetSize: 1.05, rotation: [0.1, 0.4, 0.08] },
  hubble: { url: '/models/hubble.glb', targetSize: 0.72, rotation: [0.15, 0.6, 0.12] },
  jwst: { url: '/models/jwst.glb', targetSize: 0.92, rotation: [0.12, 0.65, 0.08] },
  juno: { url: '/models/juno.glb', targetSize: 1.15, rotation: [0.22, 0.3, 0.08] },
  cassini: { url: '/models/cassini.glb', targetSize: 0.85, rotation: [0.15, 0.4, -0.1] },
  mro: { url: '/models/mro.glb', targetSize: 0.68, rotation: [0.18, 0.5, 0.08] },
  voyager1: { url: '/models/voyager.glb', targetSize: 1.35, rotation: [0.2, -0.4, 0.12] },
  voyager2: { url: '/models/voyager.glb', targetSize: 1.35, rotation: [0.2, 0.5, -0.1] },
};

class ModelErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function GlbSpacecraft({ config }: { config: GlbModelConfig }) {
  const { scene } = useGLTF(config.url);

  const { cloned, scale, offset } = useMemo(() => {
    const copy = scene.clone(true);
    copy.updateMatrixWorld(true);

    // Ensure dark/metallic spacecraft stay crisp against deep-space shadows
    copy.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });

    const box = new THREE.Box3().setFromObject(copy);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
    const s = config.targetSize / maxDim;
    return {
      cloned: copy,
      scale: s,
      offset: new THREE.Vector3(-center.x * s, -center.y * s, -center.z * s),
    };
  }, [scene, config.targetSize]);

  return (
    <group rotation={config.rotation ?? [0, 0, 0]}>
      <primitive object={cloned} scale={scale} position={[offset.x, offset.y, offset.z]} />
    </group>
  );
}

function ParabolicDish({
  radius,
  depth,
  bumpMap,
}: {
  radius: number;
  depth: number;
  bumpMap: THREE.Texture;
}) {
  const geo = useMemo(() => {
    const pts: THREE.Vector2[] = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const r = t * radius;
      const y = t * t * depth;
      pts.push(new THREE.Vector2(r, y));
    }
    return new THREE.LatheGeometry(pts, 28);
  }, [radius, depth]);

  useEffect(() => {
    return () => {
      geo.dispose();
    };
  }, [geo]);

  return (
    <mesh geometry={geo}>
      <meshStandardMaterial
        color="#f0f4f8"
        bumpMap={bumpMap}
        bumpScale={0.012}
        roughness={0.34}
        metalness={0.18}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

function PrimitiveSpacecraft({ id, color }: { id: string; color: string }) {
  const tex = useMemo(() => getSpacecraftTextures(), []);

  if (id === 'iss') {
    return (
      <group rotation={[0.14, 0.52, 0.1]} scale={1.18}>
        <mesh>
          <boxGeometry args={[0.8, 0.028, 0.032]} />
          <meshStandardMaterial color="#d8e0ea" metalness={0.86} roughness={0.28} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 0.36, 16]} />
          <meshStandardMaterial color="#f0f4f8" metalness={0.62} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0, 0.085]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.028, 0.028, 0.24, 14]} />
          <meshStandardMaterial color="#e0e7ef" metalness={0.62} roughness={0.35} />
        </mesh>
        {[-0.32, -0.22, 0.22, 0.32].map((xPos) => (
          <group key={xPos} position={[xPos, 0, 0]}>
            {[0.17, -0.17].map((zOff) => (
              <mesh key={zOff} position={[0, 0, zOff]}>
                <boxGeometry args={[0.058, 0.008, 0.26]} />
                <meshStandardMaterial
                  map={tex.solarGoldMap}
                  bumpMap={tex.solarBumpMap}
                  bumpScale={0.015}
                  emissive="#4a2e10"
                  emissiveIntensity={0.35}
                  metalness={0.82}
                  roughness={0.22}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    );
  }

  if (id === 'hubble') {
    return (
      <group rotation={[0.24, 0.58, 0.18]} scale={1.18}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.07, 0.07, 0.36, 22]} />
          <meshStandardMaterial color="#e3eaf2" metalness={0.9} roughness={0.22} />
        </mesh>
        <mesh position={[-0.18, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.09, 0.09, 0.11, 20]} />
          <meshStandardMaterial
            map={tex.goldFoilMap}
            bumpMap={tex.goldFoilBumpMap}
            bumpScale={0.022}
            metalness={0.92}
            roughness={0.28}
          />
        </mesh>
        <mesh position={[0.21, 0.072, 0]} rotation={[0, 0, -0.58]}>
          <boxGeometry args={[0.11, 0.01, 0.13]} />
          <meshStandardMaterial color="#f2f6fa" metalness={0.6} roughness={0.32} />
        </mesh>
        {[0.23, -0.23].map((zOff) => (
          <mesh key={zOff} position={[0, 0, zOff]}>
            <boxGeometry args={[0.115, 0.009, 0.3]} />
            <meshStandardMaterial
              map={tex.solarBlueMap}
              bumpMap={tex.solarBumpMap}
              bumpScale={0.015}
              emissive="#102b4f"
              emissiveIntensity={0.42}
              metalness={0.78}
              roughness={0.2}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (id === 'jwst') {
    return (
      <group rotation={[0.18, 0.65, 0.08]} scale={1.22}>
        {[0, 0.018, 0.036, 0.052].map((yOff, i) => (
          <mesh
            key={i}
            position={[0, -0.045 + yOff, 0]}
            scale={[1.48 - i * 0.045, 1, 0.88 - i * 0.028]}
          >
            <cylinderGeometry args={[0.29, 0.29, 0.006, 4]} />
            <meshStandardMaterial
              color={i === 0 ? '#a982a9' : '#d9dfe8'}
              emissive={i === 0 ? '#321c34' : '#1d2633'}
              emissiveIntensity={0.3}
              metalness={0.92}
              roughness={0.2}
            />
          </mesh>
        ))}
        <mesh position={[0, 0.145, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.14, 0.14, 0.022, 6]} />
          <meshStandardMaterial
            map={tex.goldFoilMap}
            bumpMap={tex.solarBumpMap}
            bumpScale={0.01}
            color="#f7ca59"
            emissive="#9a640f"
            emissiveIntensity={0.45}
            metalness={0.96}
            roughness={0.14}
          />
        </mesh>
        <mesh position={[0, 0.145, 0.185]}>
          <sphereGeometry args={[0.022, 12, 12]} />
          <meshStandardMaterial color="#f0f4f8" metalness={0.85} roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.145, 0.085]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.006, 0.006, 0.21, 6]} />
          <meshStandardMaterial color="#586475" metalness={0.8} roughness={0.3} />
        </mesh>
      </group>
    );
  }

  if (id === 'juno') {
    return (
      <group rotation={[0.3, 0.22, 0.1]} scale={1.18}>
        <mesh>
          <cylinderGeometry args={[0.085, 0.085, 0.085, 6]} />
          <meshStandardMaterial
            map={tex.goldFoilMap}
            bumpMap={tex.goldFoilBumpMap}
            bumpScale={0.02}
            metalness={0.9}
            roughness={0.26}
          />
        </mesh>
        <group position={[0, 0.045, 0]}>
          <ParabolicDish radius={0.075} depth={0.03} bumpMap={tex.dishBumpMap} />
        </group>
        {[0, 1, 2].map((idx) => (
          <group key={idx} rotation={[0, (idx * Math.PI * 2) / 3, 0]}>
            <mesh position={[0.29, 0, 0]}>
              <boxGeometry args={[0.44, 0.009, 0.105]} />
              <meshStandardMaterial
                map={tex.solarBlueMap}
                bumpMap={tex.solarBumpMap}
                bumpScale={0.015}
                emissive="#122b4d"
                emissiveIntensity={0.42}
                metalness={0.78}
                roughness={0.22}
              />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (id === 'cassini') {
    return (
      <group rotation={[0.2, 0.42, -0.14]} scale={1.22}>
        <mesh>
          <cylinderGeometry args={[0.072, 0.084, 0.21, 14]} />
          <meshStandardMaterial
            map={tex.goldFoilMap}
            bumpMap={tex.goldFoilBumpMap}
            bumpScale={0.025}
            metalness={0.92}
            roughness={0.24}
          />
        </mesh>
        <group position={[0, 0.105, 0]}>
          <ParabolicDish radius={0.155} depth={0.062} bumpMap={tex.dishBumpMap} />
          <mesh position={[0, 0.09, 0]}>
            <cylinderGeometry args={[0.006, 0.006, 0.1, 6]} />
            <meshStandardMaterial color="#cfd7e2" metalness={0.8} />
          </mesh>
        </group>
        <mesh position={[0.098, -0.02, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.07, 0.082, 0.036, 18]} />
          <meshStandardMaterial color="#d8c6a0" metalness={0.55} roughness={0.38} />
        </mesh>
        <mesh position={[-0.22, -0.06, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.007, 0.007, 0.34, 6]} />
          <meshStandardMaterial color="#8390a3" metalness={0.78} />
        </mesh>
      </group>
    );
  }

  if (id === 'voyager1' || id === 'voyager2') {
    return (
      <group rotation={[0.24, -0.4, 0.16]} scale={2.25}>
        <group position={[0, 0.02, 0]}>
          <ParabolicDish radius={0.2} depth={0.078} bumpMap={tex.dishBumpMap} />
          <mesh position={[0, 0.1, 0]}>
            <sphereGeometry args={[0.014, 10, 10]} />
            <meshStandardMaterial color="#dce4ef" metalness={0.8} />
          </mesh>
        </group>
        <mesh position={[0, -0.03, 0]}>
          <cylinderGeometry args={[0.095, 0.095, 0.068, 10]} />
          <meshStandardMaterial color="#353d4a" metalness={0.78} roughness={0.34} />
        </mesh>
        <mesh position={[0.18, -0.06, 0]} rotation={[0, 0, 1.35]}>
          <cylinderGeometry args={[0.016, 0.022, 0.28, 10]} />
          <meshStandardMaterial color="#252930" metalness={0.68} roughness={0.4} />
        </mesh>
        <mesh position={[-0.24, -0.02, 0.08]} rotation={[0, 0.3, Math.PI / 2]}>
          <cylinderGeometry args={[0.005, 0.005, 0.44, 6]} />
          <meshStandardMaterial color="#a6b2c4" metalness={0.8} />
        </mesh>
      </group>
    );
  }

  if (id === 'europaclipper' || id === 'bepicolombo' || id === 'mro' || id === 'maven') {
    const wingLen = id === 'europaclipper' ? 0.54 : id === 'bepicolombo' ? 0.38 : 0.28;
    return (
      <group rotation={[0.2, 0.45, 0.15]} scale={1.15}>
        <mesh>
          <boxGeometry args={[0.11, 0.13, 0.11]} />
          <meshStandardMaterial
            map={tex.goldFoilMap}
            bumpMap={tex.goldFoilBumpMap}
            bumpScale={0.022}
            metalness={0.92}
            roughness={0.26}
          />
        </mesh>
        <group position={[0, 0.072, 0]}>
          <ParabolicDish radius={0.082} depth={0.032} bumpMap={tex.dishBumpMap} />
        </group>
        {[1, -1].map((side) => (
          <mesh key={side} position={[side * (wingLen * 0.5 + 0.058), 0, 0]}>
            <boxGeometry args={[wingLen, 0.009, 0.098]} />
            <meshStandardMaterial
              map={id === 'europaclipper' || id === 'mro' ? tex.solarBlueMap : tex.solarGoldMap}
              bumpMap={tex.solarBumpMap}
              bumpScale={0.015}
              emissive="#122b4f"
              emissiveIntensity={0.35}
              metalness={0.78}
              roughness={0.22}
            />
          </mesh>
        ))}
      </group>
    );
  }

  return (
    <mesh>
      <octahedronGeometry args={[0.15, 0]} />
      <meshStandardMaterial color={color} metalness={0.8} roughness={0.28} />
    </mesh>
  );
}

export function SpacecraftModel({
  id,
  color,
  preferGlb = false,
}: {
  id: string;
  color: string;
  preferGlb?: boolean;
}) {
  const glb = GLB_MODEL_REGISTRY[id];
  const fallback = <PrimitiveSpacecraft id={id} color={color} />;

  // Lazy-load heavy official NASA .glb models only when the spacecraft is selected
  // or inspected closely, keeping initial load and integrated laptop GPUs fast.
  if (glb && preferGlb) {
    return (
      <ModelErrorBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          <GlbSpacecraft config={glb} />
        </Suspense>
      </ModelErrorBoundary>
    );
  }
  return fallback;
}
