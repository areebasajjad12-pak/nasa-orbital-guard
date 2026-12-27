export interface Asteroid {
  id: string;
  name: string;
  close_approach_date: string;
  estimated_diameter_min_m: number;
  estimated_diameter_max_m: number;
  estimated_diameter_avg_m: number;
  relative_velocity_kmh: number;
  miss_distance_km: number;
  is_potentially_hazardous_asteroid: boolean;
  model_prediction: number;
  hazard_probability: number;
}

export interface PlanetaryAsteroid {
  id: string;
  body: string;
  planet_id: string;
  planet_name: string;
  designation: string;
  approach_date: string;
  dist_au: number;
  dist_km: number;
  v_rel_kms: number;
  h_mag: number | null;
}

export interface DecisionTree {
  feature: number[];
  threshold: number[];
  left: number[];
  right: number[];
  prob_hazard: number[];
}

export interface ModelMetrics {
  total_rows: number;
  train_rows: number;
  test_rows: number;
  hazardous_count: number;
  non_hazardous_count: number;
  accuracy: number;
  hazardous_recall: number;
  hazardous_precision: number;
  confusion_matrix: number[][];
  feature_importances: Record<string, number>;
  feature_cols: string[];
}

export interface ModelPayload {
  feature_cols: string[];
  n_estimators: number;
  metrics: ModelMetrics;
  trees: DecisionTree[];
}

export interface SandboxParams {
  diameterM: number;
  velocityKmh: number;
  missDistanceKm: number;
}

export type CameraTargetMode =
  | 'solar'
  | 'earth'
  | 'asteroid'
  | 'sandbox'
  | 'planet'
  | 'moon'
  | 'spacecraft'
  | 'planetary-asteroid'
  | 'belt'
  | 'galaxy'
  | 'exoplanet';

export interface DeflectionResult {
  prevMissKm: number;
  newMissKm: number;
  deltaMissKm: number;
  deltaVelocityKmh: number;
  prevProb: number;
  newProb: number;
  prevHazard: boolean;
  newHazard: boolean;
  flipped: boolean;
}

export type NeoFilterMode = 'all' | 'hazardous';

export type FocusMode = 'asteroids' | 'satellites' | 'magnetic' | 'overview';

export type ViewReferenceMode = 'ecliptic' | 'helix';

export interface LayerVisibility {
  belts: boolean;
  moons: boolean;
  satellites: boolean;
  labels: boolean;
}

export interface ImpactEstimate {
  massKg: number;
  energyJoules: number;
  energyMegatons: number;
  craterDiameterKm: number;
  likelyAirburst: boolean;
  severityLabel: string;
}
