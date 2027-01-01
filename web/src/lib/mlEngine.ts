import type { ColumnProfile, MissingStrategy } from './datasetParser';
import { applyMissingStrategy, MAX_TRAINING_ROWS, sampleDownRows } from './datasetParser';

export type SupervisedTask = 'classification' | 'regression';

export interface EpochProgress {
  epoch: number;
  totalEpochs: number;
  loss: number;
  valLoss: number;
  metric?: number;
}

export interface FeatureEncoderSpec {
  name: string;
  kind: 'numeric' | 'categorical';
  mean?: number;
  std?: number;
  categories?: string[];
  startIdx: number;
  width: number;
}

export interface SupervisedResult {
  task: SupervisedTask;
  targetName: string;
  featureNames: string[];
  classLabels?: string[];
  encoders: FeatureEncoderSpec[];
  trainCount: number;
  testCount: number;
  droppedCount: number;
  filledCount: number;
  history: EpochProgress[];
  // Classification metrics
  accuracy?: number;
  confusionMatrix?: number[][];
  // Regression metrics
  rmse?: number;
  mae?: number;
  r2?: number;
  regressionPoints?: Array<{ actual: number; predicted: number }>;
  // Appended row outputs aligned to prepared original indices
  rowOutputs: Array<{
    originalIndex: number;
    predicted: string | number;
    confidence?: number;
  }>;
  predictSingle: (input: Record<string, string | number>) => {
    predicted: string | number;
    confidence?: number;
    probabilities?: Array<{ label: string; prob: number }>;
  };
  dispose: () => void;
}

export interface UnsupervisedRowResult {
  originalIndex: number;
  cluster: number;
  distance: number;
  anomalyScore: number;
  isAnomaly: boolean;
  coords: Record<string, number>;
}

export interface UnsupervisedResult {
  k: number;
  zThreshold: number;
  featureNames: string[];
  numericFeatures: string[];
  usedCount: number;
  droppedCount: number;
  filledCount: number;
  anomalyCount: number;
  clusterSummaries: Array<{
    cluster: number;
    count: number;
    anomalyCount: number;
    center: Record<string, number>;
  }>;
  rows: UnsupervisedRowResult[];
}

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildEncoders(
  rows: Record<string, unknown>[],
  featureNames: string[],
  profileMap: Map<string, ColumnProfile>
): { encoders: FeatureEncoderSpec[]; inputDim: number } {
  const encoders: FeatureEncoderSpec[] = [];
  let cursor = 0;

  for (const name of featureNames) {
    const p = profileMap.get(name);
    if (p?.kind === 'numeric') {
      let sum = 0;
      let count = 0;
      for (const r of rows) {
        const v = Number(r[name]);
        if (Number.isFinite(v)) {
          sum += v;
          count++;
        }
      }
      const mean = count > 0 ? sum / count : 0;
      let sq = 0;
      for (const r of rows) {
        const v = Number(r[name]);
        if (Number.isFinite(v)) {
          const d = v - mean;
          sq += d * d;
        }
      }
      const std = count > 1 ? Math.sqrt(sq / count) : 1;
      encoders.push({
        name,
        kind: 'numeric',
        mean,
        std: std > 1e-9 ? std : 1,
        startIdx: cursor,
        width: 1,
      });
      cursor += 1;
    } else {
      const freq = new Map<string, number>();
      for (const r of rows) {
        const s = String(r[name] ?? '').trim();
        if (s) freq.set(s, (freq.get(s) ?? 0) + 1);
      }
      const categories = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 12)
        .map(([k]) => k);
      const width = Math.max(1, categories.length);
      encoders.push({
        name,
        kind: 'categorical',
        categories,
        startIdx: cursor,
        width,
      });
      cursor += width;
    }
  }

  return { encoders, inputDim: cursor };
}

function encodeRow(
  row: Record<string, unknown>,
  encoders: FeatureEncoderSpec[],
  inputDim: number
): number[] {
  const vec = new Array<number>(inputDim).fill(0);
  for (const enc of encoders) {
    if (enc.kind === 'numeric') {
      const raw = Number(row[enc.name]);
      const val = Number.isFinite(raw) ? raw : enc.mean ?? 0;
      vec[enc.startIdx] = Math.max(-6, Math.min(6, (val - (enc.mean ?? 0)) / (enc.std ?? 1)));
    } else if (enc.categories) {
      const s = String(row[enc.name] ?? '').trim();
      const idx = enc.categories.indexOf(s);
      if (idx >= 0) vec[enc.startIdx + idx] = 1;
    }
  }
  return vec;
}

export function inferSupervisedTask(profile: ColumnProfile | undefined): SupervisedTask {
  if (!profile) return 'classification';
  if (profile.kind === 'numeric' && profile.uniqueCount > 8) {
    return 'regression';
  }
  return 'classification';
}

export async function trainSupervisedAgent(params: {
  rows: Record<string, unknown>[];
  profiles: ColumnProfile[];
  featureNames: string[];
  targetName: string;
  missingStrategy: MissingStrategy;
  trainSplitPct: number;
  epochs: number;
  onProgress?: (p: EpochProgress) => void;
  shouldCancel?: () => boolean;
}): Promise<SupervisedResult> {
  const {
    rows,
    profiles,
    featureNames,
    targetName,
    missingStrategy,
    trainSplitPct,
    epochs,
    onProgress,
    shouldCancel,
  } = params;

  if (featureNames.length === 0) {
    throw new Error('Select at least one Feature column (X).');
  }

  const profileMap = new Map(profiles.map((p) => [p.name, p]));
  const targetProfile = profileMap.get(targetName);
  const task = inferSupervisedTask(targetProfile);

  const requiredCols = [...featureNames, targetName];
  const prepared = applyMissingStrategy(rows, profiles, requiredCols, missingStrategy);
  if (prepared.rows.length < 10) {
    throw new Error(
      `Need at least 10 complete rows to train (found ${prepared.rows.length}). Try Mean-fill or choose fewer columns.`
    );
  }

  // Cap rows at MAX_TRAINING_ROWS for responsive laptop training
  let workPairs = prepared.rows.map((row, idx) => ({
    row,
    originalIndex: prepared.originalIndices[idx],
  }));
  if (workPairs.length > MAX_TRAINING_ROWS) {
    workPairs = sampleDownRows(workPairs, MAX_TRAINING_ROWS);
  }

  const workRows = workPairs.map((p) => p.row);
  const { encoders, inputDim } = buildEncoders(workRows, featureNames, profileMap);

  const encodedX = workRows.map((r) => encodeRow(r, encoders, inputDim));

  let classLabels: string[] | undefined;
  let yMean = 0;
  let yStd = 1;
  let encodedY: number[][] = [];
  let yRawLabels: string[] = [];
  let yRawNumbers: number[] = [];

  if (task === 'classification') {
    const labelSet = new Set<string>();
    for (const r of workRows) {
      labelSet.add(String(r[targetName]));
    }
    classLabels = Array.from(labelSet).sort();
    if (classLabels.length < 2) {
      throw new Error('Classification target must have at least 2 distinct values.');
    }
    if (classLabels.length > 15) {
      throw new Error(
        `Classification target has ${classLabels.length} unique values (max 15). Choose a lower-cardinality target or a numeric regression target.`
      );
    }
    const labelToIdx = new Map(classLabels.map((l, i) => [l, i]));
    yRawLabels = workRows.map((r) => String(r[targetName]));
    encodedY = yRawLabels.map((lbl) => {
      const idx = labelToIdx.get(lbl) ?? 0;
      const v = new Array<number>(classLabels!.length).fill(0);
      v[idx] = 1;
      return v;
    });
  } else {
    yRawNumbers = workRows.map((r) => Number(r[targetName]));
    const sum = yRawNumbers.reduce((a, b) => a + b, 0);
    yMean = sum / yRawNumbers.length;
    const varSum = yRawNumbers.reduce((a, b) => a + (b - yMean) ** 2, 0);
    yStd = Math.sqrt(varSum / yRawNumbers.length);
    if (!Number.isFinite(yStd) || yStd < 1e-9) yStd = 1;
    encodedY = yRawNumbers.map((v) => [(v - yMean) / yStd]);
  }

  // Deterministic shuffled train/test split
  const rand = seededRandom(42);
  const order = workRows.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = order[i];
    order[i] = order[j];
    order[j] = t;
  }

  const clampedSplit = Math.max(0.5, Math.min(0.95, trainSplitPct / 100));
  const splitIdx = Math.max(4, Math.min(order.length - 2, Math.floor(order.length * clampedSplit)));
  const trainIdx = order.slice(0, splitIdx);
  const testIdx = order.slice(splitIdx);

  // Lazy-load TensorFlow.js ONLY when training starts so the 3D cockpit bundle stays tiny.
  // Use the CPU backend so small tabular MLPs train instantly without contending with Three.js WebGL.
  const tf = await import('@tensorflow/tfjs');
  if (tf.getBackend() !== 'cpu') {
    await tf.setBackend('cpu');
  }
  await tf.ready();

  const xTrainArr = trainIdx.map((i) => encodedX[i]);
  const yTrainArr = trainIdx.map((i) => encodedY[i]);
  const xTestArr = testIdx.map((i) => encodedX[i]);
  const yTestArr = testIdx.map((i) => encodedY[i]);

  const xTrain = tf.tensor2d(xTrainArr);
  const yTrain = tf.tensor2d(yTrainArr);
  const xTest = tf.tensor2d(xTestArr);
  const yTest = tf.tensor2d(yTestArr);
  const xAll = tf.tensor2d(encodedX);

  const model = tf.sequential();
  model.add(
    tf.layers.dense({
      inputShape: [inputDim],
      units: 32,
      activation: 'relu',
    })
  );
  model.add(tf.layers.dropout({ rate: 0.15 }));
  model.add(tf.layers.dense({ units: 16, activation: 'relu' }));

  if (task === 'classification') {
    model.add(
      tf.layers.dense({
        units: classLabels!.length,
        activation: 'softmax',
      })
    );
    model.compile({
      optimizer: tf.train.adam(0.015),
      loss: 'categoricalCrossentropy',
      metrics: ['accuracy'],
    });
  } else {
    model.add(tf.layers.dense({ units: 1, activation: 'linear' }));
    model.compile({
      optimizer: tf.train.adam(0.015),
      loss: 'meanSquaredError',
    });
  }

  const batchSize = Math.max(8, Math.min(64, Math.floor(trainIdx.length / 6)));
  const history: EpochProgress[] = [];

  let testPreds: number[][];
  let allPreds: number[][];
  try {
    await model.fit(xTrain, yTrain, {
      epochs,
      batchSize,
      validationData: [xTest, yTest],
      shuffle: true,
      callbacks: {
        onEpochEnd: async (epoch, logs) => {
          const entry: EpochProgress = {
            epoch: epoch + 1,
            totalEpochs: epochs,
            loss: Number(logs?.loss ?? 0),
            valLoss: Number(logs?.val_loss ?? logs?.loss ?? 0),
            metric:
              task === 'classification'
                ? Number(logs?.val_acc ?? logs?.val_accuracy ?? logs?.acc ?? logs?.accuracy ?? 0)
                : undefined,
          };
          history.push(entry);
          onProgress?.(entry);
          if (shouldCancel?.()) {
            model.stopTraining = true;
          }
          // Yield to React paint loop without blocking on slow/backgrounded WebGL rAF ticks
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        },
      },
    });

    // Compute predictions on test set & all rows
    const testPredTensor = model.predict(xTest) as import('@tensorflow/tfjs').Tensor;
    const allPredTensor = model.predict(xAll) as import('@tensorflow/tfjs').Tensor;
    try {
      testPreds = (await testPredTensor.array()) as number[][];
      allPreds = (await allPredTensor.array()) as number[][];
    } finally {
      testPredTensor.dispose();
      allPredTensor.dispose();
    }
  } catch (err) {
    model.dispose();
    throw err;
  } finally {
    xTrain.dispose();
    yTrain.dispose();
    xTest.dispose();
    yTest.dispose();
    xAll.dispose();
  }

  let accuracy: number | undefined;
  let confusionMatrix: number[][] | undefined;
  let rmse: number | undefined;
  let mae: number | undefined;
  let r2: number | undefined;
  let regressionPoints: Array<{ actual: number; predicted: number }> | undefined;
  let rowOutputs: SupervisedResult['rowOutputs'] = [];

  if (task === 'classification') {
    const nClasses = classLabels!.length;
    confusionMatrix = Array.from({ length: nClasses }, () => new Array<number>(nClasses).fill(0));
    let correct = 0;

    for (let i = 0; i < testIdx.length; i++) {
      const actualLabel = yRawLabels[testIdx[i]];
      const actualIdx = classLabels!.indexOf(actualLabel);
      const probs = testPreds[i];
      let predIdx = 0;
      for (let c = 1; c < probs.length; c++) {
        if (probs[c] > probs[predIdx]) predIdx = c;
      }
      if (actualIdx >= 0 && predIdx >= 0) {
        confusionMatrix[actualIdx][predIdx] += 1;
      }
      if (actualIdx === predIdx) correct++;
    }
    accuracy = testIdx.length > 0 ? correct / testIdx.length : 0;

    rowOutputs = allPreds.map((probs, idx) => {
      let predIdx = 0;
      for (let c = 1; c < probs.length; c++) {
        if (probs[c] > probs[predIdx]) predIdx = c;
      }
      return {
        originalIndex: workPairs[idx].originalIndex,
        predicted: classLabels![predIdx],
        confidence: probs[predIdx] ?? 0,
      };
    });
  } else {
    let sqErr = 0;
    let absErr = 0;
    const testActuals = testIdx.map((i) => yRawNumbers[i]);
    const meanActual =
      testActuals.reduce((a, b) => a + b, 0) / Math.max(1, testActuals.length);
    let ssTot = 0;
    regressionPoints = [];

    for (let i = 0; i < testIdx.length; i++) {
      const actual = yRawNumbers[testIdx[i]];
      const pred = testPreds[i][0] * yStd + yMean;
      const err = pred - actual;
      sqErr += err * err;
      absErr += Math.abs(err);
      ssTot += (actual - meanActual) ** 2;
      if (regressionPoints.length < 250) {
        regressionPoints.push({ actual, predicted: pred });
      }
    }
    rmse = Math.sqrt(sqErr / Math.max(1, testIdx.length));
    mae = absErr / Math.max(1, testIdx.length);
    r2 = ssTot > 1e-12 ? 1 - sqErr / ssTot : 0;

    rowOutputs = allPreds.map((out, idx) => ({
      originalIndex: workPairs[idx].originalIndex,
      predicted: Number((out[0] * yStd + yMean).toFixed(4)),
    }));
  }

  let disposed = false;
  const predictSingle: SupervisedResult['predictSingle'] = (input) => {
    if (disposed) {
      return { predicted: task === 'classification' ? classLabels![0] : 0 };
    }
    const vec = encodeRow(input, encoders, inputDim);
    const xIn = tf.tensor2d([vec]);
    const yOut = model.predict(xIn) as import('@tensorflow/tfjs').Tensor;
    const data = yOut.dataSync();
    xIn.dispose();
    yOut.dispose();

    if (task === 'classification') {
      const probabilities = classLabels!
        .map((label, i) => ({ label, prob: Number(data[i] ?? 0) }))
        .sort((a, b) => b.prob - a.prob);
      return {
        predicted: probabilities[0].label,
        confidence: probabilities[0].prob,
        probabilities,
      };
    }
    return {
      predicted: Number((Number(data[0]) * yStd + yMean).toFixed(4)),
    };
  };

  return {
    task,
    targetName,
    featureNames,
    classLabels,
    encoders,
    trainCount: trainIdx.length,
    testCount: testIdx.length,
    droppedCount: prepared.droppedCount,
    filledCount: prepared.filledCount,
    history,
    accuracy,
    confusionMatrix,
    rmse,
    mae,
    r2,
    regressionPoints,
    rowOutputs,
    predictSingle,
    dispose: () => {
      if (!disposed) {
        disposed = true;
        model.dispose();
      }
    },
  };
}

function sqDist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

/** Pure TypeScript K-Means++ clustering + Z-score / centroid distance anomaly detection. */
export function runUnsupervisedAgent(params: {
  rows: Record<string, unknown>[];
  profiles: ColumnProfile[];
  featureNames: string[];
  k: number;
  zThreshold: number;
  missingStrategy: MissingStrategy;
}): UnsupervisedResult {
  const { rows, profiles, featureNames, k, zThreshold, missingStrategy } = params;
  if (featureNames.length === 0) {
    throw new Error('Select at least one Feature column (X).');
  }

  const profileMap = new Map(profiles.map((p) => [p.name, p]));
  const numericFeatures = featureNames.filter((name) => profileMap.get(name)?.kind === 'numeric');
  if (numericFeatures.length === 0) {
    throw new Error('Unsupervised clustering needs at least one Numeric feature column.');
  }

  const prepared = applyMissingStrategy(rows, profiles, featureNames, missingStrategy);
  if (prepared.rows.length < Math.max(4, k + 1)) {
    throw new Error(
      `Need at least ${Math.max(4, k + 1)} valid rows for K=${k} clustering (found ${prepared.rows.length}).`
    );
  }

  let workPairs = prepared.rows.map((row, idx) => ({
    row,
    originalIndex: prepared.originalIndices[idx],
  }));
  if (workPairs.length > MAX_TRAINING_ROWS) {
    workPairs = sampleDownRows(workPairs, MAX_TRAINING_ROWS);
  }

  const workRows = workPairs.map((p) => p.row);
  const { encoders, inputDim } = buildEncoders(workRows, featureNames, profileMap);
  const vectors = workRows.map((r) => encodeRow(r, encoders, inputDim));

  const n = vectors.length;
  const effK = Math.max(2, Math.min(k, n - 1));
  const rand = seededRandom(1337);

  // K-Means++ centroid initialization
  const centroids: number[][] = [];
  centroids.push(vectors[Math.floor(rand() * n)].slice());

  while (centroids.length < effK) {
    const dists = vectors.map((v) => {
      let minD = Infinity;
      for (const c of centroids) {
        const d = sqDist(v, c);
        if (d < minD) minD = d;
      }
      return minD;
    });
    const total = dists.reduce((a, b) => a + b, 0);
    if (total <= 1e-12) {
      centroids.push(vectors[Math.floor(rand() * n)].slice());
      continue;
    }
    let pick = rand() * total;
    let chosen = 0;
    for (let i = 0; i < n; i++) {
      pick -= dists[i];
      if (pick <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push(vectors[chosen].slice());
  }

  const assignments = new Array<number>(n).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestD = sqDist(vectors[i], centroids[0]);
      for (let c = 1; c < effK; c++) {
        const d = sqDist(vectors[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (assignments[i] !== best) {
        assignments[i] = best;
        changed = true;
      }
    }

    const sums = Array.from({ length: effK }, () => new Array<number>(inputDim).fill(0));
    const counts = new Array<number>(effK).fill(0);
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c] += 1;
      for (let d = 0; d < inputDim; d++) {
        sums[c][d] += vectors[i][d];
      }
    }
    for (let c = 0; c < effK; c++) {
      if (counts[c] === 0) continue;
      for (let d = 0; d < inputDim; d++) {
        centroids[c][d] = sums[c][d] / counts[c];
      }
    }
    if (!changed) break;
  }

  // Compute centroid distance & combined Z-score anomaly scores
  const distances = vectors.map((v, i) => Math.sqrt(sqDist(v, centroids[assignments[i]])));
  const distMean = distances.reduce((a, b) => a + b, 0) / n;
  const distStd = Math.sqrt(distances.reduce((a, b) => a + (b - distMean) ** 2, 0) / n) || 1;

  const numericEncoders = encoders.filter((e) => e.kind === 'numeric');

  const rowResults: UnsupervisedRowResult[] = workPairs.map((pair, i) => {
    const dist = distances[i];
    const distZ = (dist - distMean) / distStd;

    let maxFeatureZ = 0;
    const coords: Record<string, number> = {};
    for (const enc of numericEncoders) {
      const raw = Number(pair.row[enc.name]);
      coords[enc.name] = Number.isFinite(raw) ? raw : enc.mean ?? 0;
      const z = Math.abs(vectors[i][enc.startIdx]);
      if (z > maxFeatureZ) maxFeatureZ = z;
    }

    const anomalyScore = Math.max(maxFeatureZ, distZ + 0.5);
    const isAnomaly = anomalyScore >= zThreshold;

    return {
      originalIndex: pair.originalIndex,
      cluster: assignments[i],
      distance: Number(dist.toFixed(4)),
      anomalyScore: Number(anomalyScore.toFixed(2)),
      isAnomaly,
      coords,
    };
  });

  // Compute original-unit cluster centers
  const clusterSummaries = Array.from({ length: effK }, (_, c) => {
    const members = rowResults.filter((r) => r.cluster === c);
    const center: Record<string, number> = {};
    for (const col of numericFeatures) {
      center[col] =
        members.length > 0
          ? members.reduce((acc, m) => acc + (m.coords[col] ?? 0), 0) / members.length
          : 0;
    }
    return {
      cluster: c,
      count: members.length,
      anomalyCount: members.filter((m) => m.isAnomaly).length,
      center,
    };
  });

  return {
    k: effK,
    zThreshold,
    featureNames,
    numericFeatures,
    usedCount: n,
    droppedCount: prepared.droppedCount,
    filledCount: prepared.filledCount,
    anomalyCount: rowResults.filter((r) => r.isAnomaly).length,
    clusterSummaries,
    rows: rowResults,
  };
}
