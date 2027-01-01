import Papa from 'papaparse';
import { SAMPLE_EXOPLANET_ROWS } from '../data/sampleExoplanets';

export type ColumnKind = 'numeric' | 'categorical' | 'id_text';
export type MissingStrategy = 'drop' | 'mean-fill';

export const MAX_TRAINING_ROWS = 5000;

export interface ColumnProfile {
  name: string;
  kind: ColumnKind;
  missingCount: number;
  nonNullCount: number;
  uniqueCount: number;
  min?: number;
  max?: number;
  mean?: number;
  std?: number;
  mode?: string;
  sampleValues: string[];
  topCategories?: Array<{ value: string; count: number }>;
}

export interface ParsedDataset {
  name: string;
  sourceKind: 'csv' | 'tsv' | 'json' | 'sample';
  commentLinesCount: number;
  delimiter: string;
  columns: string[];
  rows: Record<string, unknown>[];
  profiles: ColumnProfile[];
  totalOriginalRows: number;
  isSampled: boolean;
  defaultFeatures: string[];
  defaultTarget: string | null;
}

const MISSING_TOKENS = new Set(['', 'null', 'na', 'n/a', 'nan', 'none', 'undefined', '-']);

export function isMissingValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number') return !Number.isFinite(value);
  if (typeof value === 'boolean') return false;
  const s = String(value).trim().toLowerCase();
  return MISSING_TOKENS.has(s);
}

function tryParseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || MISSING_TOKENS.has(trimmed.toLowerCase())) return null;
  // Strip thousands commas only for standard numbers like 1,234.5
  const cleaned = trimmed.replace(/,/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function normalizeCell(value: unknown): string | number | boolean | null {
  if (isMissingValue(value)) return null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'object') return JSON.stringify(value);
  const s = String(value).trim();
  const num = tryParseNumber(s);
  if (num !== null) return num;
  if (s.toLowerCase() === 'true') return true;
  if (s.toLowerCase() === 'false') return false;
  return s;
}

function stripCommentHeaders(rawText: string): { cleanText: string; commentLinesCount: number } {
  const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/);
  let commentLinesCount = 0;
  const kept: string[] = [];
  let seenDataLine = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!seenDataLine && (trimmed === '' || trimmed.startsWith('#'))) {
      if (trimmed.startsWith('#')) commentLinesCount++;
      continue;
    }
    if (trimmed.startsWith('#') && seenDataLine) {
      commentLinesCount++;
      continue;
    }
    if (trimmed !== '') seenDataLine = true;
    kept.push(line);
  }
  return { cleanText: kept.join('\n'), commentLinesCount };
}

function extractJsonRows(parsed: unknown): Record<string, unknown>[] {
  if (Array.isArray(parsed)) {
    return parsed.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) as Record<
      string,
      unknown
    >[];
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    // Prefer common NASA/API array wrappers
    for (const key of ['data', 'rows', 'results', 'items', 'records', 'near_earth_objects']) {
      if (Array.isArray(obj[key])) {
        const arr = obj[key] as unknown[];
        if (arr.length > 0 && typeof arr[0] === 'object' && !Array.isArray(arr[0])) {
          return arr as Record<string, unknown>[];
        }
      }
    }
    // Fall back to first object-array property
    for (const value of Object.values(obj)) {
      if (
        Array.isArray(value) &&
        value.length > 0 &&
        value[0] &&
        typeof value[0] === 'object' &&
        !Array.isArray(value[0])
      ) {
        return value as Record<string, unknown>[];
      }
    }
    return [obj];
  }
  return [];
}

function isLikelyIdName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower === 'id' ||
    lower.endsWith('_id') ||
    lower === 'name' ||
    lower === 'pl_name' ||
    lower === 'designation' ||
    lower === 'uuid' ||
    lower === 'object_id' ||
    lower === 'row_id' ||
    lower.includes('date') ||
    lower.includes('timestamp') ||
    lower.includes('url')
  );
}

export function profileColumns(
  columns: string[],
  rows: Record<string, unknown>[]
): ColumnProfile[] {
  const totalRows = rows.length;
  return columns.map((name) => {
    let missingCount = 0;
    let numericCount = 0;
    let booleanCount = 0;
    const nums: number[] = [];
    const freq = new Map<string, number>();
    const samples: string[] = [];

    for (const row of rows) {
      const raw = row[name];
      if (isMissingValue(raw)) {
        missingCount++;
        continue;
      }
      if (typeof raw === 'boolean') {
        booleanCount++;
        const k = String(raw);
        freq.set(k, (freq.get(k) ?? 0) + 1);
        if (samples.length < 3 && !samples.includes(k)) samples.push(k);
        continue;
      }
      const num = tryParseNumber(raw);
      if (num !== null) {
        numericCount++;
        nums.push(num);
      }
      const k = String(raw).trim();
      freq.set(k, (freq.get(k) ?? 0) + 1);
      if (samples.length < 3 && !samples.includes(k)) samples.push(k);
    }

    const nonNullCount = totalRows - missingCount;
    const uniqueCount = freq.size;

    let kind: ColumnKind = 'id_text';
    if (nonNullCount === 0) {
      kind = 'id_text';
    } else if (booleanCount / nonNullCount >= 0.85) {
      kind = 'categorical';
    } else if (numericCount / nonNullCount >= 0.85) {
      if (isLikelyIdName(name) && uniqueCount > Math.max(20, nonNullCount * 0.8)) {
        kind = 'id_text';
      } else {
        kind = 'numeric';
      }
    } else {
      const lowCardinality =
        uniqueCount <= 20 || (nonNullCount >= 20 && uniqueCount / nonNullCount <= 0.25);
      if (lowCardinality && !isLikelyIdName(name)) {
        kind = 'categorical';
      } else {
        kind = 'id_text';
      }
    }

    const topCategories = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({ value, count }));

    const profile: ColumnProfile = {
      name,
      kind,
      missingCount,
      nonNullCount,
      uniqueCount,
      mode: topCategories[0]?.value,
      sampleValues: samples,
      topCategories: kind === 'categorical' ? topCategories : undefined,
    };

    if (kind === 'numeric' && nums.length > 0) {
      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      for (const v of nums) {
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
      }
      const mean = sum / nums.length;
      let sq = 0;
      for (const v of nums) {
        const d = v - mean;
        sq += d * d;
      }
      const std = nums.length > 1 ? Math.sqrt(sq / nums.length) : 0;
      profile.min = min;
      profile.max = max;
      profile.mean = mean;
      profile.std = std;
    }

    return profile;
  });
}

function chooseDefaultSelections(profiles: ColumnProfile[]): {
  defaultFeatures: string[];
  defaultTarget: string | null;
} {
  const numericCols = profiles.filter((p) => p.kind === 'numeric').map((p) => p.name);
  const viableCatProfiles = profiles.filter(
    (p) => p.kind === 'categorical' && p.uniqueCount >= 2 && p.uniqueCount <= 15
  );
  const idealCatProfiles = viableCatProfiles.filter((p) => p.uniqueCount <= 10);

  // Look for well-known NASA target column names first (requiring >= 2 distinct non-null values)
  const preferredTargets = [
    'is_potentially_hazardous_asteroid',
    'koi_disposition',
    'koi_pdisposition',
    'habitable_zone',
    'hazardous',
    'disposition',
    'planet_type',
    'class',
    'label',
    'target',
    'status',
  ];
  let defaultTarget: string | null = null;
  for (const cand of preferredTargets) {
    const match = profiles.find(
      (p) => p.name.toLowerCase() === cand && p.kind !== 'id_text' && p.uniqueCount >= 2
    );
    if (match) {
      defaultTarget = match.name;
      break;
    }
  }

  // Otherwise pick a viable categorical column (2–10 unique values preferred) with lowest missing count
  if (!defaultTarget) {
    const pool = idealCatProfiles.length > 0 ? idealCatProfiles : viableCatProfiles;
    if (pool.length > 0) {
      const targetHintRe = /(disposition|class|label|hazard|type|status|category|flag)/i;
      const ranked = pool.slice().sort((a, b) => {
        const aHint = targetHintRe.test(a.name) ? 0 : 1;
        const bHint = targetHintRe.test(b.name) ? 0 : 1;
        if (aHint !== bHint) return aHint - bHint;
        if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount;
        return a.uniqueCount - b.uniqueCount;
      });
      defaultTarget = ranked[0].name;
    }
  }

  // Exclude obvious derived/model-prediction leakage columns from default X
  const leakageRe = /^(model_prediction|hazard_probability|pred_|predicted_)/i;
  let defaultFeatures = numericCols.filter((c) => c !== defaultTarget && !leakageRe.test(c));
  if (defaultFeatures.length === 0) {
    defaultFeatures = viableCatProfiles
      .map((p) => p.name)
      .filter((c) => c !== defaultTarget);
  }
  return {
    defaultFeatures: defaultFeatures.slice(0, 8),
    defaultTarget,
  };
}

export function buildParsedDataset(
  name: string,
  sourceKind: ParsedDataset['sourceKind'],
  rawRows: Record<string, unknown>[],
  options: { commentLinesCount?: number; delimiter?: string } = {}
): ParsedDataset {
  if (rawRows.length === 0) {
    throw new Error('No data rows found in file.');
  }

  const columnSet = new Set<string>();
  for (const row of rawRows.slice(0, 200)) {
    for (const k of Object.keys(row)) {
      const cleaned = k.trim();
      if (cleaned) columnSet.add(cleaned);
    }
  }
  const columns = Array.from(columnSet);
  if (columns.length === 0) {
    throw new Error('Could not detect any columns.');
  }

  const rows: Record<string, unknown>[] = rawRows.map((raw) => {
    const next: Record<string, unknown> = {};
    for (const col of columns) {
      next[col] = normalizeCell(raw[col] ?? raw[` ${col}`]);
    }
    return next;
  });

  const profiles = profileColumns(columns, rows);
  const { defaultFeatures, defaultTarget } = chooseDefaultSelections(profiles);

  return {
    name,
    sourceKind,
    commentLinesCount: options.commentLinesCount ?? 0,
    delimiter: options.delimiter ?? ',',
    columns,
    rows,
    profiles,
    totalOriginalRows: rows.length,
    isSampled: false,
    defaultFeatures,
    defaultTarget,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedDataset> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const rawText = await file.text();

  if (ext === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('Invalid JSON syntax. Please check the file contents.');
    }
    const rows = extractJsonRows(parsed);
    return buildParsedDataset(file.name, 'json', rows, { delimiter: 'JSON' });
  }

  const { cleanText, commentLinesCount } = stripCommentHeaders(rawText);
  if (!cleanText.trim()) {
    throw new Error('File appears empty after removing # comment headers.');
  }

  const forcedDelimiter = ext === 'tsv' ? '\t' : undefined;
  const result = Papa.parse<Record<string, unknown>>(cleanText, {
    header: true,
    skipEmptyLines: 'greedy',
    delimiter: forcedDelimiter ?? '',
    dynamicTyping: false,
    transformHeader: (h) => h.trim(),
  });

  if (result.data.length === 0) {
    throw new Error('No parsable rows detected. Check delimiter or header row.');
  }

  const delimiter = result.meta.delimiter || forcedDelimiter || ',';
  const sourceKind: ParsedDataset['sourceKind'] = ext === 'tsv' || delimiter === '\t' ? 'tsv' : 'csv';
  return buildParsedDataset(file.name, sourceKind, result.data, {
    commentLinesCount,
    delimiter: delimiter === '\t' ? 'TAB' : delimiter,
  });
}

export async function loadSampleAsteroidDataset(): Promise<ParsedDataset> {
  const res = await fetch('/asteroids.json');
  if (!res.ok) throw new Error(`Could not load /asteroids.json (HTTP ${res.status})`);
  const data = (await res.json()) as Record<string, unknown>[];
  return buildParsedDataset('NASA NeoWs Asteroids (sample)', 'sample', data, {
    delimiter: 'JSON',
  });
}

export function loadSampleExoplanetDataset(): ParsedDataset {
  return buildParsedDataset(
    'NASA Exoplanet Archive (curated sample)',
    'sample',
    SAMPLE_EXOPLANET_ROWS as unknown as Record<string, unknown>[],
    { delimiter: 'JSON' }
  );
}

/** Deterministic-shuffle downsample capped at `maxRows` for smooth laptop performance. */
export function sampleDownRows<T>(rows: T[], maxRows: number = MAX_TRAINING_ROWS): T[] {
  if (rows.length <= maxRows) return rows;
  const copy = rows.slice();
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, maxRows);
}

export interface PreparedRows {
  rows: Record<string, unknown>[];
  originalIndices: number[];
  droppedCount: number;
  filledCount: number;
}

export function applyMissingStrategy(
  rows: Record<string, unknown>[],
  profiles: ColumnProfile[],
  requiredCols: string[],
  strategy: MissingStrategy
): PreparedRows {
  const profileMap = new Map(profiles.map((p) => [p.name, p]));
  const outRows: Record<string, unknown>[] = [];
  const originalIndices: number[] = [];
  let droppedCount = 0;
  let filledCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let hasMissing = false;
    for (const col of requiredCols) {
      if (isMissingValue(row[col])) {
        hasMissing = true;
        break;
      }
    }

    if (hasMissing && strategy === 'drop') {
      droppedCount++;
      continue;
    }

    if (!hasMissing) {
      outRows.push(row);
      originalIndices.push(i);
      continue;
    }

    const cloned: Record<string, unknown> = { ...row };
    let unfillable = false;
    for (const col of requiredCols) {
      if (!isMissingValue(cloned[col])) continue;
      const p = profileMap.get(col);
      if (p?.kind === 'numeric' && p.mean !== undefined && Number.isFinite(p.mean)) {
        cloned[col] = p.mean;
        filledCount++;
      } else if (p?.mode !== undefined) {
        cloned[col] = p.mode;
        filledCount++;
      } else {
        unfillable = true;
        break;
      }
    }
    if (unfillable) {
      droppedCount++;
      continue;
    }
    outRows.push(cloned);
    originalIndices.push(i);
  }

  return { rows: outRows, originalIndices, droppedCount, filledCount };
}

export function downloadCsv(
  rows: Record<string, unknown>[],
  columns: string[],
  filename: string
): void {
  const csv = Papa.unparse(rows, { columns });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
