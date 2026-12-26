import type { ImpactEstimate, ModelPayload } from '../types';

// Exact client-side evaluation of the exported scikit-learn RandomForestClassifier.
export function predictHazardProbability(
  model: ModelPayload | null,
  diameterM: number,
  velocityKmh: number,
  missDistanceKm: number
): number {
  if (!model || model.trees.length === 0) return 0;

  const features = [diameterM, velocityKmh, missDistanceKm];
  let sum = 0;

  for (let i = 0; i < model.trees.length; i++) {
    const tree = model.trees[i];
    let node = 0;
    while (tree.left[node] !== -1) {
      const fIdx = tree.feature[node];
      node = features[fIdx] <= tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    sum += tree.prob_hazard[node];
  }

  return sum / model.trees.length;
}

// Simplified educational impact physics assuming a rocky sphere (rho = 2600 kg/m^3)
// and a 45-degree entry angle on typical crystalline rock target (rho = 2500 kg/m^3).
export function estimateImpact(diameterM: number, velocityKmh: number): ImpactEstimate {
  const asteroidDensity = 2600; // kg/m^3 (S-type stony asteroid baseline)
  const targetDensity = 2500; // kg/m^3
  const gravity = 9.81; // m/s^2
  const impactAngleRad = Math.PI / 4; // 45 deg

  const radiusM = Math.max(0.5, diameterM / 2);
  const volumeM3 = (4 / 3) * Math.PI * radiusM * radiusM * radiusM;
  const massKg = volumeM3 * asteroidDensity;
  const velocityMs = velocityKmh / 3.6;

  const energyJoules = 0.5 * massKg * velocityMs * velocityMs;
  const energyMegatons = energyJoules / 4.184e15;

  // Transient crater scaling approximation (Collins et al. simplified)
  const craterDiameterM =
    1.161 *
    Math.pow(asteroidDensity / targetDensity, 1 / 3) *
    Math.pow(diameterM, 0.78) *
    Math.pow(velocityMs, 0.44) *
    Math.pow(gravity, -0.22) *
    Math.pow(Math.sin(impactAngleRad), 1 / 3);

  const craterDiameterKm = craterDiameterM / 1000;
  const likelyAirburst = diameterM < 30;

  let severityLabel = 'High-altitude airburst';
  if (energyMegatons >= 10000) {
    severityLabel = 'Global catastrophe';
  } else if (energyMegatons >= 1000) {
    severityLabel = 'Continental scale';
  } else if (energyMegatons >= 50) {
    severityLabel = 'Regional devastation';
  } else if (energyMegatons >= 1) {
    severityLabel = 'City-scale blast';
  } else if (energyMegatons >= 0.05) {
    severityLabel = 'Local shockwave';
  }

  return {
    massKg,
    energyJoules,
    energyMegatons,
    craterDiameterKm,
    likelyAirburst,
    severityLabel,
  };
}

// Scene spatial constants shared between SpaceScene and camera targeting.
export const EARTH_POS: [number, number, number] = [36, 0, 0];
export const EARTH_RADIUS = 2.6;
export const MOON_ORBIT_RADIUS = 6.1;

export function mapMissDistanceToScene(km: number): number {
  const clamped = Math.max(0, Math.min(1, km / 75_000_000));
  return 3.85 + Math.sqrt(clamped) * 11.4;
}

export function mapDiameterToScene(meters: number): number {
  const clamped = Math.max(0, Math.min(1, meters / 1200));
  return 0.075 + Math.pow(clamped, 0.52) * 0.44;
}

// Deterministic hash so each asteroid always keeps the same 3D orbit position.
export function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967295;
}

export function getAsteroidLocalPosition(
  id: string,
  missDistanceKm: number
): [number, number, number] {
  const h1 = hashString(id + ':lon');
  const h2 = hashString(id + ':lat');
  const azimuth = h1 * Math.PI * 2;
  // Bias asteroids slightly toward the ecliptic plane for realistic geometry.
  const elevation = (h2 - 0.5) * 1.15;
  const r = mapMissDistanceToScene(missDistanceKm);

  const cosEl = Math.cos(elevation);
  return [
    r * cosEl * Math.cos(azimuth),
    r * Math.sin(elevation),
    r * cosEl * Math.sin(azimuth),
  ];
}

export function formatMegatons(mt: number): string {
  if (mt >= 1000) return `${(mt / 1000).toFixed(2)} Gt`;
  if (mt >= 1) return `${mt.toFixed(1)} Mt`;
  if (mt >= 0.001) return `${(mt * 1000).toFixed(1)} kt`;
  return `${(mt * 1_000_000).toFixed(0)} t`;
}

// Concise, scientifically grounded real-world energy benchmark comparison.
export function getEnergyComparison(mt: number): string {
  if (mt < 0.005) {
    const ratio = mt / 0.015;
    return ratio >= 0.05
      ? `~${(ratio * 100).toFixed(0)}% of Hiroshima (15 kt)`
      : 'Minor high-altitude bolide flash';
  }
  if (mt < 0.25) {
    return `~${(mt / 0.015).toFixed(1)}× Hiroshima (15 kt)`;
  }
  if (mt < 4) {
    return `~${(mt / 0.45).toFixed(1)}× Chelyabinsk meteor (450 kt)`;
  }
  if (mt < 40) {
    return `~${(mt / 12).toFixed(1)}× Tunguska event (12 Mt)`;
  }
  if (mt < 180) {
    return `~${(mt / 50).toFixed(1)}× Tsar Bomba (50 Mt)`;
  }
  if (mt < 50000) {
    return `~${(mt / 200).toFixed(1)}× Krakatoa eruption (200 Mt)`;
  }
  if (mt < 10_000_000) {
    return `~${(mt / 100_000).toFixed(1)}× Yellowstone super-eruption scale`;
  }
  return `~${(mt / 100_000_000).toFixed(2)}× Chicxulub impact (~100M Mt)`;
}
