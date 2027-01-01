import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  PanelLeftClose,
  PanelRightClose,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  applyMissingStrategy,
  downloadCsv,
  loadSampleAsteroidDataset,
  loadSampleExoplanetDataset,
  MAX_TRAINING_ROWS,
  parseUploadedFile,
  sampleDownRows,
  type MissingStrategy,
  type ParsedDataset,
} from '../lib/datasetParser';
import {
  inferSupervisedTask,
  runUnsupervisedAgent,
  trainSupervisedAgent,
  type EpochProgress,
  type SupervisedResult,
  type UnsupervisedResult,
} from '../lib/mlEngine';
import { ScatterPlot, type ScatterCentroid, type ScatterDatum } from './ScatterPlot';
import type { UserPlotPoint } from './UserDataCloud';

export type DataSourceMode = 'nasa' | 'user';

const CLUSTER_COLORS = [
  '#67d5f0',
  '#f3b350',
  '#3ac696',
  '#b48eff',
  '#ff7b8a',
  '#63a4ff',
  '#e7e26e',
  '#ff9f5a',
];

function LossChart({ history }: { history: EpochProgress[] }) {
  if (history.length < 2) {
    return (
      <div className="ml-chart-placeholder">
        Loss curve plots live as epochs complete.
      </div>
    );
  }
  const width = 360;
  const height = 112;
  const pad = { top: 12, right: 12, bottom: 22, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxLoss = Math.max(
    ...history.map((h) => Math.max(h.loss, h.valLoss)),
    0.05
  );
  const totalEpochs = Math.max(history[history.length - 1].epoch, history[0].totalEpochs, 2);

  const toX = (ep: number) => pad.left + ((ep - 1) / Math.max(1, totalEpochs - 1)) * plotW;
  const toY = (l: number) => pad.top + plotH - (l / maxLoss) * plotH;

  const trainPath = history
    .map((h, i) => `${i === 0 ? 'M' : 'L'}${toX(h.epoch).toFixed(1)},${toY(h.loss).toFixed(1)}`)
    .join(' ');
  const valPath = history
    .map((h, i) => `${i === 0 ? 'M' : 'L'}${toX(h.epoch).toFixed(1)},${toY(h.valLoss).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="ml-loss-svg"
      role="img"
      aria-label="Training loss curve"
    >
      {[0, 0.5, 1].map((t) => {
        const y = pad.top + t * plotH;
        return (
          <g key={t}>
            <line
              x1={pad.left}
              y1={y}
              x2={pad.left + plotW}
              y2={y}
              stroke="rgba(148,175,214,0.12)"
              strokeDasharray="3 3"
            />
            <text
              x={pad.left - 6}
              y={y + 3}
              textAnchor="end"
              fill="#7f91ad"
              fontSize="8.5"
              fontFamily="var(--mono)"
            >
              {(maxLoss * (1 - t)).toFixed(2)}
            </text>
          </g>
        );
      })}
      <path d={trainPath} fill="none" stroke="#67d5f0" strokeWidth="1.9" />
      <path d={valPath} fill="none" stroke="#f3b350" strokeWidth="1.7" strokeDasharray="4 3" />
      <text x={pad.left} y={height - 5} fill="#7f91ad" fontSize="8" fontFamily="var(--mono)">
        Ep 1
      </text>
      <text
        x={pad.left + plotW}
        y={height - 5}
        textAnchor="end"
        fill="#7f91ad"
        fontSize="8"
        fontFamily="var(--mono)"
      >
        Ep {totalEpochs}
      </text>
      <g transform={`translate(${pad.left + plotW - 102}, ${pad.top + 1})`}>
        <line x1={0} y1={4} x2={10} y2={4} stroke="#67d5f0" strokeWidth="2" />
        <text x={14} y={7} fill="#cbd5e4" fontSize="8" fontFamily="var(--mono)">
          Train
        </text>
        <line x1={48} y1={4} x2={58} y2={4} stroke="#f3b350" strokeWidth="2" strokeDasharray="3 2" />
        <text x={62} y={7} fill="#cbd5e4" fontSize="8" fontFamily="var(--mono)">
          Val
        </text>
      </g>
    </svg>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    const abs = Math.abs(value);
    if (abs >= 10000) return Math.round(value).toLocaleString();
    if (abs >= 10) return value.toFixed(2);
    if (abs >= 0.01 || abs === 0) return value.toFixed(3);
    return value.toExponential(2);
  }
  const s = String(value);
  return s.length > 22 ? `${s.slice(0, 20)}…` : s;
}

function isHazardLikeLabel(label: string): boolean {
  return /^(true|yes|1|hazard|hazardous|potentially hazardous|outlier|anomaly|high)$/i.test(
    label.trim()
  );
}

function lerpColorHex(t: number): string {
  const u = Math.max(0, Math.min(1, t));
  if (u < 0.5) {
    const f = u * 2;
    const r = Math.round(103 + (243 - 103) * f);
    const g = Math.round(213 + (179 - 213) * f);
    const b = Math.round(240 + (80 - 240) * f);
    return `rgb(${r},${g},${b})`;
  }
  const f = (u - 0.5) * 2;
  const r = Math.round(243 + (240 - 243) * f);
  const g = Math.round(179 + (101 - 179) * f);
  const b = Math.round(80 + (88 - 80) * f);
  return `rgb(${r},${g},${b})`;
}

/** Pick the second numeric axis with lowest |Pearson r| vs xCol so collinear pairs (min/max diameter) don't form a straight line. */
function pickSpreadYAxis(
  rows: Array<{ coords: Record<string, number> }>,
  numericFeatures: string[],
  xCol: string
): string {
  const candidates = numericFeatures.filter((c) => c !== xCol);
  if (candidates.length === 0) return xCol;
  if (candidates.length === 1 || rows.length < 3) return candidates[0];

  const xs = rows.map((r) => r.coords[xCol] ?? 0);
  const xMean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const xStd = Math.sqrt(xs.reduce((a, b) => a + (b - xMean) ** 2, 0));
  if (xStd < 1e-12) return candidates[0];

  let bestCol = candidates[0];
  let bestAbsR = Infinity;
  for (const col of candidates) {
    const ys = rows.map((r) => r.coords[col] ?? 0);
    const yMean = ys.reduce((a, b) => a + b, 0) / ys.length;
    const yStd = Math.sqrt(ys.reduce((a, b) => a + (b - yMean) ** 2, 0));
    if (yStd < 1e-12) continue;
    let cov = 0;
    for (let i = 0; i < xs.length; i++) {
      cov += (xs[i] - xMean) * (ys[i] - yMean);
    }
    const absR = Math.abs(cov / (xStd * yStd));
    if (absR < bestAbsR) {
      bestAbsR = absR;
      bestCol = col;
    }
  }
  return bestCol;
}

/**
 * Project tabular rows into a gentle 3D orbital belt/ring around the Solar System
 * using polar coordinates so even skewed or discrete columns never collapse onto a straight line.
 */
function build3DPosition(
  row: Record<string, unknown>,
  rowIdx: number,
  numericAxes: string[],
  ranges: Map<string, { min: number; max: number }>
): [number, number, number] {
  const unit = (col: string | undefined, fallback: number): number => {
    if (!col) return fallback;
    const raw = Number(row[col]);
    const r = ranges.get(col);
    if (!Number.isFinite(raw) || !r) return fallback;
    const span = r.max - r.min;
    if (span <= 1e-12) return fallback;
    return Math.max(0, Math.min(1, (raw - r.min) / span));
  };

  // Deterministic pseudo-random spread per row for organic ring depth
  const h1 = Math.sin(rowIdx * 12.9898 + 78.233) * 43758.5453;
  const jitterR = h1 - Math.floor(h1);
  const h2 = Math.sin(rowIdx * 39.3468 + 11.135) * 24634.6345;
  const jitterY = h2 - Math.floor(h2);

  // Softly compress skewed feature 1 with sqrt for a balanced orbital radius (20..62)
  const f1 = Math.sqrt(unit(numericAxes[0], jitterR));
  const radius = 20 + f1 * 34 + (jitterR - 0.5) * 9;

  // Full 360° golden-angle distribution gently modulated by feature 2
  const f2 = unit(numericAxes[1], (rowIdx % 37) / 37);
  const angle = rowIdx * 2.3999632 + f2 * Math.PI * 1.45;

  // Subtle vertical wave/inclination across the ecliptic plane (-6.5..+6.5)
  const f3 = unit(numericAxes[2], jitterY);
  const y = (f3 * 2 - 1) * 5.2 + Math.sin(angle * 2) * 1.6;

  return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
}

function computeAxisRanges(
  rows: Record<string, unknown>[],
  cols: string[]
): Map<string, { min: number; max: number }> {
  const ranges = new Map<string, { min: number; max: number }>();
  for (const col of cols) {
    let min = Infinity;
    let max = -Infinity;
    for (const r of rows) {
      const v = Number(r[col]);
      if (Number.isFinite(v)) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (Number.isFinite(min) && Number.isFinite(max)) {
      ranges.set(col, { min, max });
    }
  }
  return ranges;
}

export interface MLAgentLabProps {
  dataSourceMode: DataSourceMode;
  onDataSourceModeChange: (mode: DataSourceMode) => void;
  onPlotPointsChange: (points: UserPlotPoint[]) => void;
  selectedPointIdx: number | null;
  onSelectPointIdx: (idx: number | null) => void;
  onClose: () => void;
}

export default function MLAgentLab({
  dataSourceMode,
  onDataSourceModeChange,
  onPlotPointsChange,
  selectedPointIdx,
  onSelectPointIdx,
  onClose,
}: MLAgentLabProps) {
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [targetCol, setTargetCol] = useState<string>('');
  const [missingStrategy, setMissingStrategy] = useState<MissingStrategy>('drop');

  // Training controls
  const [trainSplitPct, setTrainSplitPct] = useState(80);
  const [epochs, setEpochs] = useState(25);
  const [kClusters, setKClusters] = useState(3);
  const [zThreshold, setZThreshold] = useState(2.5);

  // Runtime state
  const [isTraining, setIsTraining] = useState(false);
  const [progress, setProgress] = useState<EpochProgress[]>([]);
  const [supervisedResult, setSupervisedResult] = useState<SupervisedResult | null>(null);
  const [unsupervisedResult, setUnsupervisedResult] = useState<UnsupervisedResult | null>(null);

  // Scatter axes (guaranteed distinct when >= 2 numeric features exist)
  const [axisX, setAxisX] = useState<string>('');
  const [axisY, setAxisY] = useState<string>('');

  // Export preview toggle
  const [showExportPreview, setShowExportPreview] = useState(false);

  // Single-row live predictor
  const [singleInput, setSingleInput] = useState<Record<string, string>>({});
  const [singleOutput, setSingleOutput] = useState<{
    predicted: string | number;
    confidence?: number;
    probabilities?: Array<{ label: string; prob: number }>;
  } | null>(null);

  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeModelRef = useRef<SupervisedResult | null>(null);
  const trainRunIdRef = useRef(0);
  const [lastTrainedSig, setLastTrainedSig] = useState<string | null>(null);

  const disposePreviousModel = () => {
    if (activeModelRef.current) {
      activeModelRef.current.dispose();
      activeModelRef.current = null;
    }
  };

  // Dispose active TF.js model cleanly on unmount
  useEffect(() => {
    return () => {
      trainRunIdRef.current += 1;
      disposePreviousModel();
    };
  }, []);

  // Escape closes ML Lab cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const applyNewDataset = (parsed: ParsedDataset) => {
    trainRunIdRef.current += 1;
    disposePreviousModel();
    setSupervisedResult(null);
    setUnsupervisedResult(null);
    setLastTrainedSig(null);
    setProgress([]);
    setSingleOutput(null);
    setDataset(parsed);
    setSelectedFeatures(parsed.defaultFeatures);
    setTargetCol(parsed.defaultTarget ?? '');
    setError(null);
    setShowExportPreview(false);
    onSelectPointIdx(null);
    onDataSourceModeChange('user');
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLoadingData(true);
    setError(null);
    try {
      const parsed = await parseUploadedFile(file);
      applyNewDataset(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse dataset.');
    } finally {
      setLoadingData(false);
    }
  };

  const handleLoadSample = async (which: 'asteroid' | 'exoplanet') => {
    setLoadingData(true);
    setError(null);
    try {
      const parsed =
        which === 'asteroid'
          ? await loadSampleAsteroidDataset()
          : loadSampleExoplanetDataset();
      applyNewDataset(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sample dataset.');
    } finally {
      setLoadingData(false);
    }
  };

  const handleSampleDown = () => {
    if (!dataset) return;
    setDataset({
      ...dataset,
      rows: sampleDownRows(dataset.rows, MAX_TRAINING_ROWS),
      isSampled: true,
    });
  };

  const toggleFeature = (name: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const isSupervised = Boolean(targetCol);
  const targetProfile = dataset?.profiles.find((p) => p.name === targetCol);
  const inferredTask = isSupervised ? inferSupervisedTask(targetProfile) : null;

  const missingStats = useMemo(() => {
    if (!dataset) return null;
    const cols = targetCol ? [...selectedFeatures, targetCol] : selectedFeatures;
    if (cols.length === 0) return null;
    return applyMissingStrategy(dataset.rows, dataset.profiles, cols, missingStrategy);
  }, [dataset, selectedFeatures, targetCol, missingStrategy]);

  // Project live rows into 3D whenever dataset or trained/clustered outputs update
  const plotPoints = useMemo<UserPlotPoint[]>(() => {
    if (!dataset) return [];
    const labelCol =
      dataset.profiles.find((p) => p.kind === 'id_text')?.name ?? dataset.columns[0];
    const numericCols = dataset.profiles
      .filter((p) => p.kind === 'numeric' && selectedFeatures.includes(p.name))
      .map((p) => p.name);
    const axes = (
      numericCols.length > 0
        ? numericCols
        : dataset.profiles.filter((p) => p.kind === 'numeric').map((p) => p.name)
    ).slice(0, 3);
    const ranges = computeAxisRanges(dataset.rows, axes);

    if (unsupervisedResult) {
      return unsupervisedResult.rows.map((r) => {
        const row = dataset.rows[r.originalIndex] ?? {};
        const meta: Record<string, string> = {
          Cluster: `C${r.cluster}`,
          'Anomaly Z': r.anomalyScore.toFixed(2),
          Status: r.isAnomaly ? 'Outlier' : 'Nominal',
        };
        for (const col of axes) {
          meta[col] = formatCell(row[col]);
        }
        return {
          index: r.originalIndex,
          label: String(row[labelCol] ?? `Row ${r.originalIndex + 1}`),
          color: CLUSTER_COLORS[r.cluster % CLUSTER_COLORS.length],
          position: build3DPosition(row, r.originalIndex, axes, ranges),
          isHighlight: r.isAnomaly,
          summary: `C${r.cluster}${r.isAnomaly ? ' · Outlier' : ''}`,
          meta,
        };
      });
    }

    if (supervisedResult) {
      if (supervisedResult.task === 'classification' && supervisedResult.classLabels) {
        const labels = supervisedResult.classLabels;
        return supervisedResult.rowOutputs.map((out) => {
          const row = dataset.rows[out.originalIndex] ?? {};
          const predStr = String(out.predicted);
          const isHaz = isHazardLikeLabel(predStr);
          const classIdx = Math.max(0, labels.indexOf(predStr));
          const color = isHaz
            ? '#f06558'
            : labels.length === 2
            ? '#67d5f0'
            : CLUSTER_COLORS[classIdx % CLUSTER_COLORS.length];
          const meta: Record<string, string> = {
            Predicted: predStr,
            Confidence:
              out.confidence !== undefined ? `${(out.confidence * 100).toFixed(1)}%` : '—',
          };
          if (supervisedResult.targetName in row) {
            meta['Actual'] = formatCell(row[supervisedResult.targetName]);
          }
          for (const col of axes) meta[col] = formatCell(row[col]);
          return {
            index: out.originalIndex,
            label: String(row[labelCol] ?? `Row ${out.originalIndex + 1}`),
            color,
            position: build3DPosition(row, out.originalIndex, axes, ranges),
            isHighlight: isHaz,
            summary: `${predStr}${
              out.confidence !== undefined ? ` (${(out.confidence * 100).toFixed(0)}%)` : ''
            }`,
            meta,
          };
        });
      }

      // Regression color ramp
      const vals = supervisedResult.rowOutputs.map((o) => Number(o.predicted)).filter(Number.isFinite);
      const minV = vals.length ? Math.min(...vals) : 0;
      const maxV = vals.length ? Math.max(...vals) : 1;
      const span = maxV - minV || 1;
      const hiCut = minV + span * 0.9;
      return supervisedResult.rowOutputs.map((out) => {
        const row = dataset.rows[out.originalIndex] ?? {};
        const v = Number(out.predicted);
        const t = (v - minV) / span;
        const meta: Record<string, string> = {
          Predicted: formatCell(v),
          Actual: formatCell(row[supervisedResult.targetName]),
        };
        for (const col of axes) meta[col] = formatCell(row[col]);
        return {
          index: out.originalIndex,
          label: String(row[labelCol] ?? `Row ${out.originalIndex + 1}`),
          color: lerpColorHex(t),
          position: build3DPosition(row, out.originalIndex, axes, ranges),
          isHighlight: v >= hiCut,
          summary: `ŷ=${formatCell(v)}`,
          meta,
        };
      });
    }

    // Raw uploaded rows preview in 3D before training even completes
    return dataset.rows.slice(0, 350).map((row, idx) => {
      const meta: Record<string, string> = {};
      for (const col of axes) meta[col] = formatCell(row[col]);
      return {
        index: idx,
        label: String(row[labelCol] ?? `Row ${idx + 1}`),
        color: '#67d5f0',
        position: build3DPosition(row, idx, axes, ranges),
        isHighlight: false,
        summary: 'Raw Row',
        meta,
      };
    });
  }, [dataset, selectedFeatures, supervisedResult, unsupervisedResult]);

  useEffect(() => {
    onPlotPointsChange(plotPoints);
  }, [plotPoints, onPlotPointsChange]);

  // Pre-fill Single Row Test form
  useEffect(() => {
    if (!supervisedResult || !dataset) return;
    const defaults: Record<string, string> = {};
    for (const f of supervisedResult.featureNames) {
      const p = dataset.profiles.find((c) => c.name === f);
      if (p?.kind === 'numeric' && p.mean !== undefined) {
        defaults[f] = Math.abs(p.mean) >= 100 ? String(Math.round(p.mean)) : p.mean.toFixed(2);
      } else {
        defaults[f] = p?.mode ?? '';
      }
    }
    setSingleInput(defaults);
    setSingleOutput(null);
  }, [supervisedResult, dataset]);

  // Auto-open right results panel when a user clicks a 3D point
  useEffect(() => {
    if (selectedPointIdx !== null && rightCollapsed) {
      setRightCollapsed(false);
    }
  }, [selectedPointIdx, rightCollapsed]);

  const activeFeatures = useMemo(
    () => selectedFeatures.filter((f) => f !== targetCol),
    [selectedFeatures, targetCol]
  );

  const currentConfigSig = useMemo(
    () =>
      JSON.stringify({
        mode: isSupervised ? 'sup' : 'unsup',
        targetCol,
        features: activeFeatures.slice().sort(),
        missingStrategy,
        trainSplitPct: isSupervised ? trainSplitPct : null,
        epochs: isSupervised ? epochs : null,
        kClusters: !isSupervised ? kClusters : null,
        zThreshold: !isSupervised ? zThreshold : null,
      }),
    [
      isSupervised,
      targetCol,
      activeFeatures,
      missingStrategy,
      trainSplitPct,
      epochs,
      kClusters,
      zThreshold,
    ]
  );

  const handleTrain = async () => {
    if (!dataset) return;
    if (activeFeatures.length === 0) {
      setError('Select at least one Feature column (X) distinct from Target (y).');
      return;
    }

    const runId = ++trainRunIdRef.current;
    const runSig = currentConfigSig;
    setError(null);
    cancelRef.current = false;
    setRightCollapsed(false);
    onDataSourceModeChange('user');
    onSelectPointIdx(null);

    // Always dispose any previous TF.js model synchronously before starting a new run
    disposePreviousModel();
    setSupervisedResult(null);
    setSingleOutput(null);
    setProgress([]);

    if (isSupervised) {
      setUnsupervisedResult(null);
      setIsTraining(true);
      try {
        const res = await trainSupervisedAgent({
          rows: dataset.rows,
          profiles: dataset.profiles,
          featureNames: activeFeatures,
          targetName: targetCol,
          missingStrategy,
          trainSplitPct,
          epochs,
          onProgress: (p) => {
            if (runId === trainRunIdRef.current) {
              setProgress((prev) => [...prev, p]);
            }
          },
          shouldCancel: () => cancelRef.current || runId !== trainRunIdRef.current,
        });
        // If superseded or unmounted mid-flight, dispose immediately to avoid leaking tensors
        if (runId !== trainRunIdRef.current) {
          res.dispose();
          return;
        }
        activeModelRef.current = res;
        setSupervisedResult(res);
        setLastTrainedSig(runSig);
      } catch (err) {
        if (runId === trainRunIdRef.current) {
          setError(err instanceof Error ? err.message : 'Training failed.');
        }
      } finally {
        if (runId === trainRunIdRef.current) {
          setIsTraining(false);
        }
      }
    } else {
      setIsTraining(true);
      try {
        const res = runUnsupervisedAgent({
          rows: dataset.rows,
          profiles: dataset.profiles,
          featureNames: activeFeatures,
          k: kClusters,
          zThreshold,
          missingStrategy,
        });
        setUnsupervisedResult(res);
        setLastTrainedSig(runSig);
        // Pick X = first numeric feature, Y = least-correlated distinct numeric feature
        const firstNum = res.numericFeatures[0] ?? '';
        const secondNum = pickSpreadYAxis(res.rows, res.numericFeatures, firstNum);
        setAxisX(firstNum);
        setAxisY(secondNum);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Clustering failed.');
      } finally {
        setIsTraining(false);
      }
    }
  };

  const handlePredictSingle = () => {
    const model = activeModelRef.current ?? supervisedResult;
    if (!model) return;
    try {
      const payload: Record<string, string | number> = {};
      for (const enc of model.encoders) {
        const raw = singleInput[enc.name] ?? '';
        payload[enc.name] = enc.kind === 'numeric' ? Number(raw) : raw;
      }
      setSingleOutput(model.predictSingle(payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Single-row prediction failed.');
    }
  };

  const exportPayload = useMemo(() => {
    if (!dataset) return null;
    if (supervisedResult) {
      const map = new Map(supervisedResult.rowOutputs.map((r) => [r.originalIndex, r]));
      const appended =
        supervisedResult.task === 'classification'
          ? ['predicted_target', 'confidence_pct']
          : ['predicted_target'];
      const rows: Record<string, unknown>[] = dataset.rows.map((row, idx) => {
        const out = map.get(idx);
        const next: Record<string, unknown> = {
          ...row,
          predicted_target: out ? out.predicted : '',
        };
        if (supervisedResult.task === 'classification') {
          next.confidence_pct =
            out && out.confidence !== undefined ? `${(out.confidence * 100).toFixed(1)}%` : '';
        }
        return next;
      });
      return {
        columns: [...dataset.columns, ...appended],
        appended,
        rows,
        filename: `${dataset.name.replace(/[^a-z0-9-_]/gi, '_')}_predictions.csv`,
      };
    }
    if (unsupervisedResult) {
      const map = new Map(unsupervisedResult.rows.map((r) => [r.originalIndex, r]));
      const appended = ['cluster_id', 'anomaly_score', 'is_anomaly'];
      const rows: Record<string, unknown>[] = dataset.rows.map((row, idx) => {
        const out = map.get(idx);
        return {
          ...row,
          cluster_id: out ? out.cluster : '',
          anomaly_score: out ? out.anomalyScore : '',
          is_anomaly: out ? (out.isAnomaly ? 'TRUE' : 'FALSE') : '',
        };
      });
      return {
        columns: [...dataset.columns, ...appended],
        appended,
        rows,
        filename: `${dataset.name.replace(/[^a-z0-9-_]/gi, '_')}_clusters.csv`,
      };
    }
    return null;
  }, [dataset, supervisedResult, unsupervisedResult]);

  // Distinct X/Y axis safety guard so scatter plot never collapses onto a diagonal line
  const effectiveAxisX = useMemo(() => {
    if (!unsupervisedResult) return '';
    return axisX && unsupervisedResult.numericFeatures.includes(axisX)
      ? axisX
      : unsupervisedResult.numericFeatures[0] ?? '';
  }, [unsupervisedResult, axisX]);

  const effectiveAxisY = useMemo(() => {
    if (!unsupervisedResult) return '';
    if (
      axisY &&
      axisY !== effectiveAxisX &&
      unsupervisedResult.numericFeatures.includes(axisY)
    ) {
      return axisY;
    }
    return (
      unsupervisedResult.numericFeatures.find((c) => c !== effectiveAxisX) ?? effectiveAxisX
    );
  }, [unsupervisedResult, axisY, effectiveAxisX]);

  const scatterBundle = useMemo<{
    data: ScatterDatum[];
    centroids: ScatterCentroid[];
  }>(() => {
    if (!unsupervisedResult || !dataset || !effectiveAxisX || !effectiveAxisY) {
      return { data: [], centroids: [] };
    }
    const labelCol =
      dataset.profiles.find((p) => p.kind === 'id_text')?.name ?? dataset.columns[0];
    const data: ScatterDatum[] = unsupervisedResult.rows.map((r) => {
      const row = dataset.rows[r.originalIndex];
      return {
        id: r.originalIndex,
        x: r.coords[effectiveAxisX] ?? 0,
        y: r.coords[effectiveAxisY] ?? 0,
        color: CLUSTER_COLORS[r.cluster % CLUSTER_COLORS.length],
        label: String(row?.[labelCol] ?? `Row ${r.originalIndex + 1}`),
        isAnomaly: r.isAnomaly,
        meta: `C${r.cluster} · z=${r.anomalyScore.toFixed(2)}${r.isAnomaly ? ' (Outlier)' : ''}`,
      };
    });
    const centroids: ScatterCentroid[] = unsupervisedResult.clusterSummaries.map((cs) => ({
      x: cs.center[effectiveAxisX] ?? 0,
      y: cs.center[effectiveAxisY] ?? 0,
      color: CLUSTER_COLORS[cs.cluster % CLUSTER_COLORS.length],
      label: `Centroid ${cs.cluster}`,
    }));
    return { data, centroids };
  }, [unsupervisedResult, dataset, effectiveAxisX, effectiveAxisY]);

  const regressionScatter = useMemo<ScatterDatum[]>(() => {
    if (!supervisedResult?.regressionPoints) return [];
    return supervisedResult.regressionPoints.map((pt, i) => ({
      id: i,
      x: pt.actual,
      y: pt.predicted,
      color: '#67d5f0',
      label: `Test #${i + 1}`,
    }));
  }, [supervisedResult]);

  const selectedPoint = useMemo(
    () =>
      selectedPointIdx !== null
        ? plotPoints.find((p) => p.index === selectedPointIdx) ?? null
        : null,
    [plotPoints, selectedPointIdx]
  );

  const lastEpoch = progress[progress.length - 1];
  const hasModel = Boolean(supervisedResult || unsupervisedResult);
  const configDirty = hasModel && lastTrainedSig !== null && lastTrainedSig !== currentConfigSig;

  const handleReset = () => {
    trainRunIdRef.current += 1;
    disposePreviousModel();
    setSupervisedResult(null);
    setUnsupervisedResult(null);
    setLastTrainedSig(null);
    setProgress([]);
    setSingleOutput(null);
    setDataset(null);
    setSelectedFeatures([]);
    setTargetCol('');
    setError(null);
    setShowExportPreview(false);
    onSelectPointIdx(null);
    onPlotPointsChange([]);
    onDataSourceModeChange('nasa');
  };

  return (
    <div className="ml-split-overlay">
      {/* ==================== LEFT DRAWER: Data, Profiler & Training ==================== */}
      {leftCollapsed ? (
        <button
          className="glass-panel ml-edge-pill ml-edge-left"
          onClick={() => setLeftCollapsed(false)}
          title="Expand Data & Trainer panel"
        >
          <ChevronRight size={14} />
          <span>Data &amp; Train</span>
        </button>
      ) : (
        <aside className="glass-panel ml-drawer ml-drawer-left">
          <div className="ml-drawer-head">
            <div className="ml-brand">
              <Brain size={15} color="#67d5f0" />
              <div>
                <div className="ml-title">ML Agent Lab</div>
                <div className="ml-subtitle">Live 3D Dataset Studio</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                className="icon-btn"
                title="Collapse panel"
                onClick={() => setLeftCollapsed(true)}
              >
                <PanelLeftClose size={14} />
              </button>
              <button className="icon-btn" aria-label="Close ML Agent Lab" onClick={onClose}>
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="ml-drawer-body">
            {/* Two-way 3D data source switch */}
            <div className="ml-source-toggle" role="group" aria-label="3D Data Source">
              <button
                className={dataSourceMode === 'nasa' ? 'active' : ''}
                onClick={() => onDataSourceModeChange('nasa')}
              >
                NASA Default Data
              </button>
              <button
                className={dataSourceMode === 'user' ? 'active' : ''}
                disabled={plotPoints.length === 0}
                onClick={() => onDataSourceModeChange('user')}
              >
                Your Uploaded Data
                {plotPoints.length > 0 && (
                  <span className="ml-dot-count">{plotPoints.length}</span>
                )}
              </button>
            </div>

            {error && (
              <div className="ml-error-banner compact">
                <AlertTriangle size={12} />
                <span>{error}</span>
              </div>
            )}

            {/* Drag-and-drop uploader */}
            <div
              className={`ml-dropzone compact ${isDragging ? 'dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.json,text/csv,text/tab-separated-values,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  void handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {loadingData ? (
                <Loader2 size={15} className="ml-spin" color="#67d5f0" />
              ) : (
                <Upload size={15} color="#67d5f0" />
              )}
              <div style={{ minWidth: 0 }}>
                <div className="ml-drop-title" style={{ fontSize: '0.76rem' }}>
                  Drop <code>.csv</code> / <code>.tsv</code> / <code>.json</code>
                </div>
                <div className="ml-drop-sub" style={{ fontSize: '0.65rem' }}>
                  Strips <code>#</code> comments &amp; plots live in 3D
                </div>
              </div>
            </div>

            {/* 1-click NASA samples */}
            <div className="ml-sample-row">
              <button
                className="ml-sample-btn compact"
                disabled={loadingData}
                onClick={() => void handleLoadSample('asteroid')}
              >
                <Sparkles size={11} />
                <span>Sample Asteroid</span>
              </button>
              <button
                className="ml-sample-btn compact"
                disabled={loadingData}
                onClick={() => void handleLoadSample('exoplanet')}
              >
                <Sparkles size={11} />
                <span>Sample Exoplanet</span>
              </button>
            </div>

            {dataset ? (
              <>
                <div className="ml-pills">
                  <span className="ml-pill accent" title={dataset.name}>
                    {dataset.name.length > 22 ? `${dataset.name.slice(0, 20)}…` : dataset.name}
                  </span>
                  <span className="ml-pill">{dataset.rows.length.toLocaleString()} rows</span>
                  {dataset.commentLinesCount > 0 && (
                    <span className="ml-pill">#{dataset.commentLinesCount} hdrs</span>
                  )}
                  {dataset.rows.length > MAX_TRAINING_ROWS && (
                    <button className="ml-warn-btn compact" onClick={handleSampleDown}>
                      Cap 5k
                    </button>
                  )}
                </div>

                {/* Target & Missing strategy */}
                <div className="ml-card-box compact">
                  <label className="ml-stack-field">
                    <span className="ml-small-label">TARGET COLUMN (y)</span>
                    <select
                      className="ml-select"
                      style={{ width: '100%' }}
                      value={targetCol}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTargetCol(val);
                        if (val) {
                          setSelectedFeatures((prev) => prev.filter((c) => c !== val));
                        }
                      }}
                    >
                      <option value="">None (Unsupervised K-Means)</option>
                      {dataset.profiles
                        .filter((p) => p.kind !== 'id_text')
                        .map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name} ({p.kind})
                          </option>
                        ))}
                    </select>
                  </label>

                  <div className="ml-row-between" style={{ marginTop: 8 }}>
                    <span className={`ml-mode-badge ${isSupervised ? 'sup' : 'unsup'}`}>
                      {isSupervised ? inferredTask : 'K-Means++'}
                    </span>
                    <div className="ml-seg">
                      <button
                        className={missingStrategy === 'drop' ? 'active' : ''}
                        onClick={() => setMissingStrategy('drop')}
                      >
                        Drop
                      </button>
                      <button
                        className={missingStrategy === 'mean-fill' ? 'active' : ''}
                        onClick={() => setMissingStrategy('mean-fill')}
                      >
                        Mean-fill
                      </button>
                    </div>
                  </div>
                  {missingStats && (
                    <div className="ml-muted-sm" style={{ marginTop: 5 }}>
                      {missingStats.rows.length.toLocaleString()} usable
                      {missingStats.droppedCount > 0 ? ` · ${missingStats.droppedCount} dropped` : ''}
                      {missingStats.filledCount > 0 ? ` · ${missingStats.filledCount} filled` : ''}
                    </div>
                  )}
                </div>

                {/* Compact Column Profiler */}
                <div className="ml-table-wrap ml-profiler-compact">
                  <table className="ml-table compact">
                    <thead>
                      <tr>
                        <th style={{ width: 26 }}>X</th>
                        <th>Column</th>
                        <th>Type</th>
                        <th>Miss</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataset.profiles.map((p) => {
                        const isTarget = p.name === targetCol;
                        const checked = selectedFeatures.includes(p.name) && !isTarget;
                        return (
                          <tr key={p.name} className={isTarget ? 'ml-row-target' : ''}>
                            <td>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isTarget || p.kind === 'id_text'}
                                onChange={() => toggleFeature(p.name)}
                              />
                            </td>
                            <td className="ml-mono ml-col-name" title={p.name}>
                              {p.name}
                              {isTarget && <span className="ml-tag-y">y</span>}
                            </td>
                            <td>
                              <span className={`ml-type-pill kind-${p.kind}`}>
                                {p.kind === 'numeric' ? 'Num' : p.kind === 'categorical' ? 'Cat' : 'ID'}
                              </span>
                            </td>
                            <td className="ml-mono">{p.missingCount}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Training sliders */}
                <div className="ml-card-box compact">
                  {isSupervised ? (
                    <>
                      <div className="slider-group compact">
                        <div className="slider-head">
                          <span className="slider-name">Train / Test Split</span>
                          <span className="slider-readout">
                            {trainSplitPct}/{100 - trainSplitPct}%
                          </span>
                        </div>
                        <input
                          type="range"
                          className="hud-slider"
                          min={60}
                          max={90}
                          step={5}
                          value={trainSplitPct}
                          onChange={(e) => setTrainSplitPct(Number(e.target.value))}
                        />
                      </div>
                      <div className="slider-group compact" style={{ marginBottom: 0 }}>
                        <div className="slider-head">
                          <span className="slider-name">Epochs</span>
                          <span className="slider-readout">{epochs}</span>
                        </div>
                        <input
                          type="range"
                          className="hud-slider"
                          min={5}
                          max={80}
                          step={5}
                          value={epochs}
                          onChange={(e) => setEpochs(Number(e.target.value))}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="slider-group compact">
                        <div className="slider-head">
                          <span className="slider-name">K Clusters</span>
                          <span className="slider-readout">{kClusters}</span>
                        </div>
                        <input
                          type="range"
                          className="hud-slider"
                          min={2}
                          max={8}
                          step={1}
                          value={kClusters}
                          onChange={(e) => setKClusters(Number(e.target.value))}
                        />
                      </div>
                      <div className="slider-group compact" style={{ marginBottom: 0 }}>
                        <div className="slider-head">
                          <span className="slider-name">Outlier Threshold (σ)</span>
                          <span className="slider-readout">{zThreshold.toFixed(1)}σ</span>
                        </div>
                        <input
                          type="range"
                          className="hud-slider"
                          min={1.8}
                          max={4.0}
                          step={0.1}
                          value={zThreshold}
                          onChange={(e) => setZThreshold(Number(e.target.value))}
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Train action */}
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`ml-primary-btn ${configDirty ? 'dirty' : ''}`}
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={isTraining || activeFeatures.length === 0}
                    onClick={() => void handleTrain()}
                  >
                    {isTraining ? (
                      <>
                        <Loader2 size={13} className="ml-spin" />
                        <span>{isSupervised ? 'Training…' : 'Clustering…'}</span>
                      </>
                    ) : (
                      <>
                        <Play size={13} />
                        <span>
                          {isSupervised
                            ? hasModel || configDirty
                              ? 'Retrain Agent'
                              : 'Train Agent'
                            : hasModel || configDirty
                            ? 'Re-run Clustering'
                            : 'Run Clustering'}
                        </span>
                      </>
                    )}
                  </button>
                  {isTraining && isSupervised && (
                    <button
                      className="ml-stop-btn"
                      onClick={() => {
                        cancelRef.current = true;
                      }}
                    >
                      <Square size={11} />
                    </button>
                  )}
                </div>
                {configDirty && !isTraining && (
                  <div className="ml-dirty-hint">
                    Settings changed — click to {isSupervised ? 'retrain' : 're-run'}
                  </div>
                )}

                {isSupervised && (isTraining || progress.length > 0) && (
                  <div className="ml-card-box compact">
                    <div className="slider-head">
                      <span className="ml-small-label">PROGRESS</span>
                      <span className="ml-mono" style={{ fontSize: '0.68rem', color: '#67d5f0' }}>
                        {lastEpoch ? `${lastEpoch.epoch}/${lastEpoch.totalEpochs}` : 'Loading TF.js…'}
                      </span>
                    </div>
                    <div className="ml-progress-track">
                      <div
                        className="ml-progress-fill"
                        style={{
                          width: `${
                            lastEpoch ? (lastEpoch.epoch / lastEpoch.totalEpochs) * 100 : 8
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="ml-empty-hint compact">
                Upload a CSV/TSV/JSON or pick a NASA sample to profile columns and plot live in the
                3D Solar System.
              </div>
            )}
          </div>
        </aside>
      )}

      {/* ==================== CENTER: Open, interactive 3D Solar System ==================== */}
      <div className="ml-center-spacer" />

      {/* ==================== RIGHT DRAWER: Results, Charts & Export ==================== */}
      {rightCollapsed ? (
        <button
          className="glass-panel ml-edge-pill ml-edge-right"
          onClick={() => setRightCollapsed(false)}
          title="Expand Results & Export panel"
        >
          <span>Results</span>
          <ChevronLeft size={14} />
        </button>
      ) : (
        <aside className="glass-panel ml-drawer ml-drawer-right">
          <div className="ml-drawer-head">
            <div>
              <div className="ml-title" style={{ fontSize: '0.84rem' }}>
                Results &amp; Report
              </div>
              <div className="ml-subtitle">
                {dataSourceMode === 'user' && plotPoints.length > 0
                  ? `${plotPoints.length} rows live in 3D · Click dots to inspect`
                  : 'Train or cluster to inspect outputs'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {dataset && (
                <button className="icon-btn" title="Reset Lab & Data" onClick={handleReset}>
                  <RotateCcw size={13} />
                </button>
              )}
              <button
                className="icon-btn"
                title="Collapse results panel"
                onClick={() => setRightCollapsed(true)}
              >
                <PanelRightClose size={14} />
              </button>
            </div>
          </div>

          <div className="ml-drawer-body">
            {/* Two-way linked 3D selected point inspector */}
            {selectedPoint && (
              <div
                className={`ml-card-box compact ml-selected-pt ${
                  selectedPoint.isHighlight ? 'highlight' : ''
                }`}
              >
                <div className="ml-row-between">
                  <span className="ml-small-label" style={{ color: selectedPoint.color }}>
                    SELECTED IN 3D
                  </span>
                  <button
                    className="icon-btn"
                    style={{ width: 20, height: 20 }}
                    onClick={() => onSelectPointIdx(null)}
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="ml-sel-title">{selectedPoint.label}</div>
                <div className="ml-sel-sub">{selectedPoint.summary}</div>
                <div className="ml-sel-grid">
                  {Object.entries(selectedPoint.meta).map(([k, v]) => (
                    <div key={k}>
                      <div className="ml-sel-k">{k}</div>
                      <div className="ml-sel-v">{v}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isSupervised && supervisedResult ? (
              <>
                <div className="ml-kpi-row compact">
                  {supervisedResult.task === 'classification' ? (
                    <>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">ACCURACY</span>
                        <span className="ml-kpi-val" style={{ color: '#3ac696' }}>
                          {((supervisedResult.accuracy ?? 0) * 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">SPLIT</span>
                        <span className="ml-kpi-val">
                          {supervisedResult.trainCount}/{supervisedResult.testCount}
                        </span>
                      </div>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">CLASSES</span>
                        <span className="ml-kpi-val">
                          {supervisedResult.classLabels?.length ?? 0}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">RMSE</span>
                        <span className="ml-kpi-val" style={{ color: '#67d5f0' }}>
                          {formatCell(supervisedResult.rmse)}
                        </span>
                      </div>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">MAE</span>
                        <span className="ml-kpi-val">{formatCell(supervisedResult.mae)}</span>
                      </div>
                      <div className="ml-kpi compact">
                        <span className="ml-small-label">R²</span>
                        <span className="ml-kpi-val" style={{ color: '#3ac696' }}>
                          {(supervisedResult.r2 ?? 0).toFixed(2)}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                <div className="ml-card-box compact">
                  <div className="ml-small-label" style={{ marginBottom: 4 }}>
                    LOSS CURVE
                  </div>
                  <LossChart history={progress} />
                </div>

                {supervisedResult.task === 'classification' &&
                  supervisedResult.confusionMatrix &&
                  supervisedResult.classLabels && (
                    <div className="ml-card-box compact">
                      <div className="ml-small-label" style={{ marginBottom: 6 }}>
                        CONFUSION MATRIX
                      </div>
                      <div className="ml-table-wrap">
                        <table className="ml-matrix compact">
                          <thead>
                            <tr>
                              <th />
                              {supervisedResult.classLabels.map((lbl) => (
                                <th key={lbl}>{lbl}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {supervisedResult.confusionMatrix.map((row, ri) => {
                              const maxVal = Math.max(
                                ...supervisedResult.confusionMatrix!.flat(),
                                1
                              );
                              return (
                                <tr key={ri}>
                                  <th className="ml-matrix-rowhead">
                                    {supervisedResult.classLabels![ri]}
                                  </th>
                                  {row.map((val, ci) => {
                                    const isDiag = ri === ci;
                                    const alpha = 0.08 + (val / maxVal) * 0.55;
                                    return (
                                      <td
                                        key={ci}
                                        style={{
                                          background: isDiag
                                            ? `rgba(58,198,150,${alpha})`
                                            : val > 0
                                            ? `rgba(240,101,88,${alpha * 0.9})`
                                            : 'rgba(255,255,255,0.02)',
                                        }}
                                      >
                                        {val}
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                {supervisedResult.task === 'regression' && regressionScatter.length > 0 && (
                  <div className="ml-card-box compact">
                    <div className="ml-small-label" style={{ marginBottom: 4 }}>
                      ACTUAL VS PREDICTED
                    </div>
                    <ScatterPlot
                      data={regressionScatter}
                      xLabel="Actual"
                      yLabel="Predicted"
                      showDiagonal
                      height={200}
                    />
                  </div>
                )}

                {/* Single-row live predictor */}
                <div className="ml-card-box compact">
                  <div className="ml-small-label">TEST SINGLE ROW</div>
                  <div className="ml-single-fields">
                    {supervisedResult.encoders.map((enc) => (
                      <label key={enc.name} className="ml-field">
                        <span>{enc.name}</span>
                        {enc.kind === 'numeric' ? (
                          <input
                            type="number"
                            step="any"
                            value={singleInput[enc.name] ?? ''}
                            onChange={(e) =>
                              setSingleInput((prev) => ({
                                ...prev,
                                [enc.name]: e.target.value,
                              }))
                            }
                          />
                        ) : (
                          <select
                            value={singleInput[enc.name] ?? ''}
                            onChange={(e) =>
                              setSingleInput((prev) => ({
                                ...prev,
                                [enc.name]: e.target.value,
                              }))
                            }
                          >
                            {(enc.categories ?? []).map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        )}
                      </label>
                    ))}
                  </div>
                  <button
                    className="ml-sample-btn compact"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                    onClick={handlePredictSingle}
                  >
                    Predict Row
                  </button>
                  {singleOutput && (
                    <div className="ml-single-result compact">
                      <div>
                        <span className="ml-small-label">PREDICTED</span>
                        <div className="ml-pred-val">{String(singleOutput.predicted)}</div>
                      </div>
                      {singleOutput.confidence !== undefined && (
                        <div style={{ textAlign: 'right' }}>
                          <span className="ml-small-label">CONF</span>
                          <div className="ml-pred-val" style={{ color: '#67d5f0' }}>
                            {(singleOutput.confidence * 100).toFixed(1)}%
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : !isSupervised && unsupervisedResult ? (
              <>
                <div className="ml-kpi-row compact">
                  <div className="ml-kpi compact">
                    <span className="ml-small-label">CLUSTERS</span>
                    <span className="ml-kpi-val" style={{ color: '#67d5f0' }}>
                      {unsupervisedResult.k}
                    </span>
                  </div>
                  <div className="ml-kpi compact">
                    <span className="ml-small-label">ROWS</span>
                    <span className="ml-kpi-val">
                      {unsupervisedResult.usedCount.toLocaleString()}
                    </span>
                  </div>
                  <div className="ml-kpi compact">
                    <span className="ml-small-label">OUTLIERS</span>
                    <span className="ml-kpi-val" style={{ color: '#f06558' }}>
                      {unsupervisedResult.anomalyCount}
                    </span>
                  </div>
                </div>

                <div className="ml-card-box compact">
                  <div className="ml-scatter-toolbar stacked">
                    <span className="ml-small-label">2D CLUSTER SCATTER</span>
                    <div className="ml-axis-selects">
                      <label>
                        X
                        <select
                          className="ml-select compact"
                          value={effectiveAxisX}
                          onChange={(e) => {
                            const nextX = e.target.value;
                            setAxisX(nextX);
                            if (
                              nextX === effectiveAxisY &&
                              unsupervisedResult.numericFeatures.length > 1
                            ) {
                              setAxisY(
                                unsupervisedResult.numericFeatures.find((c) => c !== nextX) ?? nextX
                              );
                            }
                          }}
                        >
                          {unsupervisedResult.numericFeatures.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Y
                        <select
                          className="ml-select compact"
                          value={effectiveAxisY}
                          onChange={(e) => setAxisY(e.target.value)}
                        >
                          {unsupervisedResult.numericFeatures.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                  <ScatterPlot
                    data={scatterBundle.data}
                    centroids={scatterBundle.centroids}
                    xLabel={effectiveAxisX}
                    yLabel={effectiveAxisY}
                    height={225}
                    selectedId={selectedPointIdx}
                    onSelectPoint={(id) => onSelectPointIdx(id)}
                  />
                </div>

                <div className="ml-cluster-pills">
                  {unsupervisedResult.clusterSummaries.map((cs) => (
                    <div key={cs.cluster} className="ml-cluster-chip">
                      <span
                        className="ml-swatch"
                        style={{
                          background: CLUSTER_COLORS[cs.cluster % CLUSTER_COLORS.length],
                        }}
                      />
                      <span>C{cs.cluster}</span>
                      <span className="ml-muted-sm">{cs.count}</span>
                      {cs.anomalyCount > 0 && (
                        <span style={{ color: '#ffb1a8', fontSize: '0.62rem' }}>
                          ({cs.anomalyCount}!)
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="ml-empty-hint compact">
                {progress.length > 0 ? (
                  <div style={{ width: '100%' }}>
                    <div className="ml-small-label" style={{ marginBottom: 4 }}>
                      LIVE LOSS CURVE
                    </div>
                    <LossChart history={progress} />
                  </div>
                ) : (
                  <>
                    Pick a dataset on the left and press{' '}
                    <strong>{isSupervised ? 'Train Agent' : 'Run Clustering'}</strong>. Your rows
                    will render live in the 3D Solar System right between these panels.
                  </>
                )}
              </div>
            )}

            {/* Export section */}
            {hasModel && exportPayload && (
              <div className="ml-card-box compact">
                <button
                  className="ml-primary-btn"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() =>
                    downloadCsv(
                      exportPayload.rows,
                      exportPayload.columns,
                      exportPayload.filename
                    )
                  }
                >
                  <Download size={13} />
                  <span>Download Results CSV</span>
                </button>
                <div className="ml-row-between" style={{ marginTop: 6 }}>
                  <span className="ml-muted-sm">
                    +{exportPayload.appended.join(', ')}
                  </span>
                  <button
                    className="ml-link-btn"
                    onClick={() => setShowExportPreview((p) => !p)}
                  >
                    {showExportPreview ? 'Hide preview' : 'Preview rows'}
                  </button>
                </div>
                {showExportPreview && (
                  <div className="ml-table-wrap" style={{ marginTop: 7, maxHeight: 145 }}>
                    <table className="ml-table compact">
                      <thead>
                        <tr>
                          {exportPayload.columns
                            .slice(0, 3)
                            .concat(exportPayload.appended)
                            .filter((c, i, arr) => arr.indexOf(c) === i)
                            .map((col) => (
                              <th
                                key={col}
                                className={
                                  exportPayload.appended.includes(col) ? 'ml-col-new' : ''
                                }
                              >
                                {col}
                              </th>
                            ))}
                        </tr>
                      </thead>
                      <tbody>
                        {exportPayload.rows.slice(0, 12).map((r, i) => {
                          const cols = exportPayload.columns
                            .slice(0, 3)
                            .concat(exportPayload.appended)
                            .filter((c, idx, arr) => arr.indexOf(c) === idx);
                          return (
                            <tr key={i}>
                              {cols.map((col) => (
                                <td
                                  key={col}
                                  className={`ml-mono ${
                                    exportPayload.appended.includes(col) ? 'ml-cell-new' : ''
                                  }`}
                                >
                                  {formatCell(r[col])}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
