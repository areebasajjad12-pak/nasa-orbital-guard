import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Database,
  Download,
  Loader2,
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

type LabTab = 'data' | 'train' | 'export';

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
        Loss curve will plot live as epochs complete.
      </div>
    );
  }
  const width = 420;
  const height = 140;
  const pad = { top: 14, right: 14, bottom: 26, left: 42 };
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
    <svg viewBox={`0 0 ${width} ${height}`} className="ml-loss-svg" role="img" aria-label="Training loss curve">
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
      <path d={trainPath} fill="none" stroke="#67d5f0" strokeWidth="2" />
      <path d={valPath} fill="none" stroke="#f3b350" strokeWidth="1.8" strokeDasharray="4 3" />
      <text x={pad.left} y={height - 6} fill="#7f91ad" fontSize="8.5" fontFamily="var(--mono)">
        Epoch 1
      </text>
      <text
        x={pad.left + plotW}
        y={height - 6}
        textAnchor="end"
        fill="#7f91ad"
        fontSize="8.5"
        fontFamily="var(--mono)"
      >
        Epoch {totalEpochs}
      </text>
      <g transform={`translate(${pad.left + plotW - 118}, ${pad.top + 2})`}>
        <line x1={0} y1={4} x2={12} y2={4} stroke="#67d5f0" strokeWidth="2" />
        <text x={16} y={7} fill="#cbd5e4" fontSize="8.5" fontFamily="var(--mono)">
          Train
        </text>
        <line x1={56} y1={4} x2={68} y2={4} stroke="#f3b350" strokeWidth="2" strokeDasharray="3 2" />
        <text x={72} y={7} fill="#cbd5e4" fontSize="8.5" fontFamily="var(--mono)">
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
  return s.length > 26 ? `${s.slice(0, 24)}…` : s;
}

export interface MLAgentLabProps {
  onClose: () => void;
}

export default function MLAgentLab({ onClose }: MLAgentLabProps) {
  const [tab, setTab] = useState<LabTab>('data');
  const [dataset, setDataset] = useState<ParsedDataset | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [targetCol, setTargetCol] = useState<string>(''); // '' means Unsupervised mode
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

  // Scatter axes (unsupervised)
  const [axisX, setAxisX] = useState<string>('');
  const [axisY, setAxisY] = useState<string>('');

  // Single-row live predictor
  const [singleInput, setSingleInput] = useState<Record<string, string>>({});
  const [singleOutput, setSingleOutput] = useState<{
    predicted: string | number;
    confidence?: number;
    probabilities?: Array<{ label: string; prob: number }>;
  } | null>(null);

  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Cleanup TF.js model tensors when closing or replacing result
  useEffect(() => {
    return () => {
      supervisedResult?.dispose();
    };
  }, [supervisedResult]);

  // Escape closes modal if not inside an input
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
    supervisedResult?.dispose();
    setSupervisedResult(null);
    setUnsupervisedResult(null);
    setProgress([]);
    setSingleOutput(null);
    setDataset(parsed);
    setSelectedFeatures(parsed.defaultFeatures);
    setTargetCol(parsed.defaultTarget ?? '');
    setError(null);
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
    const sampled = sampleDownRows(dataset.rows, MAX_TRAINING_ROWS);
    setDataset({
      ...dataset,
      rows: sampled,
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

  // Pre-fill Single Row Test form with column means / modes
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

  const handleTrain = async () => {
    if (!dataset) return;
    setError(null);
    cancelRef.current = false;

    if (isSupervised) {
      supervisedResult?.dispose();
      setSupervisedResult(null);
      setUnsupervisedResult(null);
      setProgress([]);
      setIsTraining(true);
      try {
        const res = await trainSupervisedAgent({
          rows: dataset.rows,
          profiles: dataset.profiles,
          featureNames: selectedFeatures.filter((f) => f !== targetCol),
          targetName: targetCol,
          missingStrategy,
          trainSplitPct,
          epochs,
          onProgress: (p) => setProgress((prev) => [...prev, p]),
          shouldCancel: () => cancelRef.current,
        });
        setSupervisedResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Training failed.');
      } finally {
        setIsTraining(false);
      }
    } else {
      supervisedResult?.dispose();
      setSupervisedResult(null);
      setProgress([]);
      setIsTraining(true);
      try {
        const res = runUnsupervisedAgent({
          rows: dataset.rows,
          profiles: dataset.profiles,
          featureNames: selectedFeatures,
          k: kClusters,
          zThreshold,
          missingStrategy,
        });
        setUnsupervisedResult(res);
        setAxisX(res.numericFeatures[0] ?? '');
        setAxisY(res.numericFeatures[1] ?? res.numericFeatures[0] ?? '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Clustering failed.');
      } finally {
        setIsTraining(false);
      }
    }
  };

  const handlePredictSingle = () => {
    if (!supervisedResult || !dataset) return;
    const payload: Record<string, string | number> = {};
    for (const enc of supervisedResult.encoders) {
      const raw = singleInput[enc.name] ?? '';
      payload[enc.name] = enc.kind === 'numeric' ? Number(raw) : raw;
    }
    setSingleOutput(supervisedResult.predictSingle(payload));
  };

  // Enriched rows for Export tab & Download CSV
  const exportPayload = useMemo(() => {
    if (!dataset) return null;
    if (supervisedResult) {
      const map = new Map(supervisedResult.rowOutputs.map((r) => [r.originalIndex, r]));
      const appended =
        supervisedResult.task === 'classification'
          ? ['predicted_target', 'confidence_pct']
          : ['predicted_target'];
      const rows = dataset.rows.map((row, idx) => {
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

  // Unsupervised scatter data
  const scatterBundle = useMemo<{
    data: ScatterDatum[];
    centroids: ScatterCentroid[];
  }>(() => {
    if (!unsupervisedResult || !dataset || !axisX || !axisY) {
      return { data: [], centroids: [] };
    }
    const labelCol = dataset.profiles.find((p) => p.kind === 'id_text')?.name ?? dataset.columns[0];
    const data: ScatterDatum[] = unsupervisedResult.rows.map((r) => {
      const row = dataset.rows[r.originalIndex];
      return {
        id: r.originalIndex,
        x: r.coords[axisX] ?? 0,
        y: r.coords[axisY] ?? 0,
        color: CLUSTER_COLORS[r.cluster % CLUSTER_COLORS.length],
        label: String(row?.[labelCol] ?? `Row ${r.originalIndex + 1}`),
        isAnomaly: r.isAnomaly,
        meta: `C${r.cluster} · z=${r.anomalyScore.toFixed(2)}${r.isAnomaly ? ' (Outlier)' : ''}`,
      };
    });
    const centroids: ScatterCentroid[] = unsupervisedResult.clusterSummaries.map((cs) => ({
      x: cs.center[axisX] ?? 0,
      y: cs.center[axisY] ?? 0,
      color: CLUSTER_COLORS[cs.cluster % CLUSTER_COLORS.length],
      label: `Centroid ${cs.cluster}`,
    }));
    return { data, centroids };
  }, [unsupervisedResult, dataset, axisX, axisY]);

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

  const lastEpoch = progress[progress.length - 1];
  const hasModel = Boolean(supervisedResult || unsupervisedResult);

  const handleReset = () => {
    supervisedResult?.dispose();
    setSupervisedResult(null);
    setUnsupervisedResult(null);
    setProgress([]);
    setSingleOutput(null);
    setDataset(null);
    setSelectedFeatures([]);
    setTargetCol('');
    setError(null);
    setTab('data');
  };

  return (
    <div className="modal-backdrop ml-backdrop" onClick={onClose}>
      <div className="glass-panel ml-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="ml-header">
          <div className="ml-brand">
            <Brain size={16} color="#67d5f0" />
            <div>
              <div className="ml-title">ML Agent Lab</div>
              <div className="ml-subtitle">
                In-browser NASA dataset profiler, neural trainer &amp; clustering studio
              </div>
            </div>
          </div>

          <div className="ml-stepper" role="tablist" aria-label="ML Lab steps">
            <button
              role="tab"
              aria-selected={tab === 'data'}
              className={`ml-step-btn ${tab === 'data' ? 'active' : ''}`}
              onClick={() => setTab('data')}
            >
              <Database size={12} />
              <span>1. Data</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === 'train'}
              disabled={!dataset}
              className={`ml-step-btn ${tab === 'train' ? 'active' : ''}`}
              onClick={() => setTab('train')}
            >
              <Activity size={12} />
              <span>2. Train</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === 'export'}
              disabled={!hasModel}
              className={`ml-step-btn ${tab === 'export' ? 'active' : ''}`}
              onClick={() => setTab('export')}
            >
              <Download size={12} />
              <span>3. Export</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {dataset && (
              <button className="icon-btn" title="Reset Lab" onClick={handleReset}>
                <RotateCcw size={14} />
              </button>
            )}
            <button className="icon-btn" aria-label="Close ML Agent Lab" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        {error && (
          <div className="ml-error-banner">
            <AlertTriangle size={13} />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="ml-body">
          {tab === 'data' && (
            <div className="ml-data-view">
              {/* Drop zone + 1-click samples */}
              <div className="ml-upload-row">
                <div
                  className={`ml-dropzone ${isDragging ? 'dragging' : ''}`}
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
                    <Loader2 size={18} className="ml-spin" color="#67d5f0" />
                  ) : (
                    <Upload size={18} color="#67d5f0" />
                  )}
                  <div>
                    <div className="ml-drop-title">
                      Drop NASA <code>.csv</code>, <code>.tsv</code>, or <code>.json</code> here
                    </div>
                    <div className="ml-drop-sub">
                      Auto-strips <code>#</code> comment headers &amp; detects delimiters
                    </div>
                  </div>
                </div>

                <div className="ml-samples">
                  <div className="ml-small-label">QUICK SAMPLES</div>
                  <button
                    className="ml-sample-btn"
                    disabled={loadingData}
                    onClick={() => void handleLoadSample('asteroid')}
                  >
                    <Sparkles size={12} />
                    <span>Sample NASA Asteroid</span>
                  </button>
                  <button
                    className="ml-sample-btn"
                    disabled={loadingData}
                    onClick={() => void handleLoadSample('exoplanet')}
                  >
                    <Sparkles size={12} />
                    <span>Sample Exoplanet</span>
                  </button>
                </div>
              </div>

              {dataset ? (
                <>
                  {/* Dataset summary bar */}
                  <div className="ml-meta-bar">
                    <span className="ml-meta-name">{dataset.name}</span>
                    <div className="ml-pills">
                      <span className="ml-pill">
                        {dataset.rows.length.toLocaleString()} rows
                      </span>
                      <span className="ml-pill">{dataset.columns.length} cols</span>
                      <span className="ml-pill">{dataset.delimiter}</span>
                      {dataset.commentLinesCount > 0 && (
                        <span className="ml-pill accent">
                          {dataset.commentLinesCount} # headers skipped
                        </span>
                      )}
                      {dataset.isSampled && (
                        <span className="ml-pill warn">
                          Sampled from {dataset.totalOriginalRows.toLocaleString()}
                        </span>
                      )}
                    </div>

                    {dataset.rows.length > MAX_TRAINING_ROWS && (
                      <button className="ml-warn-btn" onClick={handleSampleDown}>
                        Cap to {MAX_TRAINING_ROWS.toLocaleString()} rows
                      </button>
                    )}
                  </div>

                  {/* Missing value + Target selector controls */}
                  <div className="ml-config-strip">
                    <div className="ml-control-inline">
                      <span className="ml-small-label">TARGET (y)</span>
                      <select
                        className="ml-select"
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
                      <span className={`ml-mode-badge ${isSupervised ? 'sup' : 'unsup'}`}>
                        {isSupervised ? `Supervised · ${inferredTask}` : 'Unsupervised · K-Means'}
                      </span>
                    </div>

                    <div className="ml-control-inline">
                      <span className="ml-small-label">MISSING</span>
                      <div className="ml-seg">
                        <button
                          className={missingStrategy === 'drop' ? 'active' : ''}
                          onClick={() => setMissingStrategy('drop')}
                        >
                          Drop rows
                        </button>
                        <button
                          className={missingStrategy === 'mean-fill' ? 'active' : ''}
                          onClick={() => setMissingStrategy('mean-fill')}
                        >
                          Mean-fill
                        </button>
                      </div>
                      {missingStats && (
                        <span className="ml-muted-sm">
                          {missingStats.rows.length.toLocaleString()} usable
                          {missingStats.droppedCount > 0
                            ? ` · ${missingStats.droppedCount} dropped`
                            : ''}
                          {missingStats.filledCount > 0
                            ? ` · ${missingStats.filledCount} filled`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Column profiler */}
                  <div className="ml-table-wrap">
                    <table className="ml-table">
                      <thead>
                        <tr>
                          <th style={{ width: 34 }}>X</th>
                          <th>Column</th>
                          <th>Type</th>
                          <th>Missing</th>
                          <th>Unique</th>
                          <th>Stats / Range</th>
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
                              <td className="ml-mono">
                                {p.name}{' '}
                                {isTarget && <span className="ml-tag-y">TARGET</span>}
                              </td>
                              <td>
                                <span className={`ml-type-pill kind-${p.kind}`}>
                                  {p.kind === 'numeric'
                                    ? 'Numeric'
                                    : p.kind === 'categorical'
                                    ? 'Categorical'
                                    : 'ID / Text'}
                                </span>
                              </td>
                              <td className="ml-mono">
                                {p.missingCount > 0 ? (
                                  <span style={{ color: '#f3b350' }}>{p.missingCount}</span>
                                ) : (
                                  '0'
                                )}
                              </td>
                              <td className="ml-mono">{p.uniqueCount}</td>
                              <td className="ml-muted-sm">
                                {p.kind === 'numeric' && p.min !== undefined && p.max !== undefined
                                  ? `${formatCell(p.min)} → ${formatCell(p.max)} (μ ${formatCell(p.mean)})`
                                  : p.sampleValues.slice(0, 3).join(', ') || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Preview rows */}
                  <div className="ml-preview-head">
                    <span className="ml-small-label">PREVIEW (FIRST 6 ROWS)</span>
                    <button
                      className="ml-primary-btn"
                      disabled={selectedFeatures.length === 0}
                      onClick={() => setTab('train')}
                    >
                      Continue to Trainer &rarr;
                    </button>
                  </div>
                  <div className="ml-table-wrap ml-preview-table">
                    <table className="ml-table compact">
                      <thead>
                        <tr>
                          {dataset.columns.slice(0, 10).map((col) => (
                            <th key={col}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {dataset.rows.slice(0, 6).map((r, i) => (
                          <tr key={i}>
                            {dataset.columns.slice(0, 10).map((col) => (
                              <td key={col} className="ml-mono">
                                {formatCell(r[col])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="ml-empty-hint">
                  Load one of the built-in NASA datasets above or drop any CSV / TSV / JSON file to
                  automatically profile columns and train an in-browser agent.
                </div>
              )}
            </div>
          )}

          {tab === 'train' && dataset && (
            <div className="ml-train-grid">
              {/* Left control column */}
              <div className="ml-train-controls">
                <div className="ml-card-box">
                  <div className="ml-small-label">MODE</div>
                  <div className="ml-mode-summary">
                    {isSupervised
                      ? `Supervised ${inferredTask === 'classification' ? 'Classification' : 'Regression'}`
                      : 'Unsupervised K-Means + Outlier Detection'}
                  </div>
                  <div className="ml-muted-sm" style={{ marginTop: 4 }}>
                    {selectedFeatures.filter((f) => f !== targetCol).length} feature(s) selected
                    {isSupervised ? ` · Target: ${targetCol}` : ' · No target column'}
                  </div>
                </div>

                {isSupervised ? (
                  <div className="ml-card-box">
                    <div className="slider-group">
                      <div className="slider-head">
                        <span className="slider-name">Train / Test Split</span>
                        <span className="slider-readout">
                          {trainSplitPct}% / {100 - trainSplitPct}%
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
                    <div className="slider-group" style={{ marginBottom: 4 }}>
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
                    <div className="ml-muted-sm">
                      Lazy-loads TensorFlow.js neural net (32→16 MLP with dropout) when you press
                      Train.
                    </div>
                  </div>
                ) : (
                  <div className="ml-card-box">
                    <div className="slider-group">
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
                    <div className="slider-group" style={{ marginBottom: 4 }}>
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
                    <div className="ml-muted-sm">
                      Pure TypeScript K-Means++ clustering with combined feature Z-score &amp;
                      centroid distance anomaly flags.
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="ml-primary-btn"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={isTraining || selectedFeatures.length === 0}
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
                        <span>{isSupervised ? 'Train Agent' : 'Run Clustering'}</span>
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
                      <Square size={12} />
                      Stop
                    </button>
                  )}
                </div>

                {/* Live training progress */}
                {isSupervised && (isTraining || progress.length > 0) && (
                  <div className="ml-card-box">
                    <div className="slider-head">
                      <span className="ml-small-label">TRAINING PROGRESS</span>
                      <span className="ml-mono" style={{ fontSize: '0.72rem', color: '#67d5f0' }}>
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
                    {lastEpoch && (
                      <div className="ml-muted-sm" style={{ marginTop: 6 }}>
                        Loss: <code>{lastEpoch.loss.toFixed(4)}</code> &middot; Val:{' '}
                        <code>{lastEpoch.valLoss.toFixed(4)}</code>
                        {lastEpoch.metric !== undefined
                          ? ` · Val Acc: ${(lastEpoch.metric * 100).toFixed(1)}%`
                          : ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Test single row (Supervised) */}
                {supervisedResult && (
                  <div className="ml-card-box ml-single-box">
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
                      className="ml-sample-btn"
                      style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}
                      onClick={handlePredictSingle}
                    >
                      Predict Row
                    </button>
                    {singleOutput && (
                      <div className="ml-single-result">
                        <div>
                          <span className="ml-small-label">PREDICTED</span>
                          <div className="ml-pred-val">{String(singleOutput.predicted)}</div>
                        </div>
                        {singleOutput.confidence !== undefined && (
                          <div style={{ textAlign: 'right' }}>
                            <span className="ml-small-label">CONFIDENCE</span>
                            <div className="ml-pred-val" style={{ color: '#67d5f0' }}>
                              {(singleOutput.confidence * 100).toFixed(1)}%
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right visualization / results column */}
              <div className="ml-train-results">
                {isSupervised ? (
                  <>
                    {supervisedResult ? (
                      <div className="ml-kpi-row">
                        {supervisedResult.task === 'classification' ? (
                          <>
                            <div className="ml-kpi">
                              <span className="ml-small-label">TEST ACCURACY</span>
                              <span className="ml-kpi-val" style={{ color: '#3ac696' }}>
                                {((supervisedResult.accuracy ?? 0) * 100).toFixed(1)}%
                              </span>
                            </div>
                            <div className="ml-kpi">
                              <span className="ml-small-label">TRAIN / TEST</span>
                              <span className="ml-kpi-val">
                                {supervisedResult.trainCount} / {supervisedResult.testCount}
                              </span>
                            </div>
                            <div className="ml-kpi">
                              <span className="ml-small-label">CLASSES</span>
                              <span className="ml-kpi-val">
                                {supervisedResult.classLabels?.length ?? 0}
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="ml-kpi">
                              <span className="ml-small-label">TEST RMSE</span>
                              <span className="ml-kpi-val" style={{ color: '#67d5f0' }}>
                                {formatCell(supervisedResult.rmse)}
                              </span>
                            </div>
                            <div className="ml-kpi">
                              <span className="ml-small-label">TEST MAE</span>
                              <span className="ml-kpi-val">
                                {formatCell(supervisedResult.mae)}
                              </span>
                            </div>
                            <div className="ml-kpi">
                              <span className="ml-small-label">R² SCORE</span>
                              <span className="ml-kpi-val" style={{ color: '#3ac696' }}>
                                {(supervisedResult.r2 ?? 0).toFixed(3)}
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    ) : null}

                    <div className="ml-card-box">
                      <div className="ml-small-label" style={{ marginBottom: 6 }}>
                        LIVE LOSS CURVE
                      </div>
                      <LossChart history={progress} />
                    </div>

                    {supervisedResult?.task === 'classification' &&
                      supervisedResult.confusionMatrix &&
                      supervisedResult.classLabels && (
                        <div className="ml-card-box">
                          <div className="ml-small-label" style={{ marginBottom: 8 }}>
                            CONFUSION MATRIX (ROWS = ACTUAL, COLS = PREDICTED)
                          </div>
                          <div className="ml-table-wrap">
                            <table className="ml-matrix">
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

                    {supervisedResult?.task === 'regression' && regressionScatter.length > 0 && (
                      <div className="ml-card-box">
                        <div className="ml-small-label" style={{ marginBottom: 6 }}>
                          ACTUAL VS PREDICTED (TEST SET)
                        </div>
                        <ScatterPlot
                          data={regressionScatter}
                          xLabel={`Actual (${supervisedResult.targetName})`}
                          yLabel={`Predicted (${supervisedResult.targetName})`}
                          showDiagonal
                          height={240}
                        />
                      </div>
                    )}
                  </>
                ) : unsupervisedResult ? (
                  <>
                    <div className="ml-kpi-row">
                      <div className="ml-kpi">
                        <span className="ml-small-label">CLUSTERS (K)</span>
                        <span className="ml-kpi-val" style={{ color: '#67d5f0' }}>
                          {unsupervisedResult.k}
                        </span>
                      </div>
                      <div className="ml-kpi">
                        <span className="ml-small-label">ROWS CLUSTERED</span>
                        <span className="ml-kpi-val">
                          {unsupervisedResult.usedCount.toLocaleString()}
                        </span>
                      </div>
                      <div className="ml-kpi">
                        <span className="ml-small-label">OUTLIERS (&ge;{unsupervisedResult.zThreshold.toFixed(1)}σ)</span>
                        <span className="ml-kpi-val" style={{ color: '#f06558' }}>
                          {unsupervisedResult.anomalyCount}
                        </span>
                      </div>
                    </div>

                    <div className="ml-card-box">
                      <div className="ml-scatter-toolbar">
                        <span className="ml-small-label">2D CLUSTER SCATTER</span>
                        <div className="ml-axis-selects">
                          <label>
                            X:
                            <select
                              className="ml-select compact"
                              value={axisX}
                              onChange={(e) => setAxisX(e.target.value)}
                            >
                              {unsupervisedResult.numericFeatures.map((f) => (
                                <option key={f} value={f}>
                                  {f}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Y:
                            <select
                              className="ml-select compact"
                              value={axisY}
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
                        xLabel={axisX}
                        yLabel={axisY}
                        height={295}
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
                          <span className="ml-muted-sm">{cs.count} rows</span>
                          {cs.anomalyCount > 0 && (
                            <span style={{ color: '#ffb1a8', fontSize: '0.64rem' }}>
                              {cs.anomalyCount} outliers
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="ml-empty-hint" style={{ height: '100%' }}>
                    Press <strong>Run Clustering</strong> to group rows with K-Means++ and highlight
                    statistical outliers on an interactive 2D scatter plot.
                  </div>
                )}

                {hasModel && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button className="ml-primary-btn" onClick={() => setTab('export')}>
                      Proceed to Export CSV &rarr;
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'export' && exportPayload && (
            <div className="ml-export-view">
              <div className="ml-card-box ml-export-banner">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <CheckCircle2 size={20} color="#3ac696" />
                  <div>
                    <div className="ml-mode-summary">Ready to export enriched dataset</div>
                    <div className="ml-muted-sm">
                      Appended columns:{' '}
                      {exportPayload.appended.map((c) => (
                        <code key={c} className="ml-col-chip">
                          {c}
                        </code>
                      ))}{' '}
                      &middot; {exportPayload.rows.length.toLocaleString()} total rows
                    </div>
                  </div>
                </div>
                <button
                  className="ml-primary-btn"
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
              </div>

              <div className="ml-small-label">PREVIEW WITH APPENDED LABELS (FIRST 18 ROWS)</div>
              <div className="ml-table-wrap" style={{ flex: 1 }}>
                <table className="ml-table compact">
                  <thead>
                    <tr>
                      {exportPayload.columns
                        .slice(0, 6)
                        .concat(exportPayload.appended)
                        .filter((c, i, arr) => arr.indexOf(c) === i)
                        .map((col) => (
                          <th
                            key={col}
                            className={exportPayload.appended.includes(col) ? 'ml-col-new' : ''}
                          >
                            {col}
                          </th>
                        ))}
                    </tr>
                  </thead>
                  <tbody>
                    {exportPayload.rows.slice(0, 18).map((r, i) => {
                      const cols = exportPayload.columns
                        .slice(0, 6)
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
