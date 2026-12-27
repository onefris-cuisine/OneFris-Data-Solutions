import type {
  AggregationType,
  CrossTabResult,
  DataRow,
  Dataset,
  DescriptiveStatsResult,
  FrequencyRow,
} from '../types';
import { isMissingValue, parseNumericStrict } from './dataProcessing';

export function getNumericValues(rows: DataRow[], column: string): number[] {
  const nums: number[] = [];
  for (const row of rows) {
    const n = parseNumericStrict(row[column] ?? null);
    if (n !== null) nums.push(n);
  }
  return nums;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * p;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function calculateDescriptiveStats(
  rows: DataRow[],
  column: string
): DescriptiveStatsResult | null {
  const totalCount = rows.length;
  const nums = getNumericValues(rows, column);
  const validCount = nums.length;
  const missingCount = totalCount - validCount;

  if (validCount === 0) return null;

  const sorted = [...nums].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / validCount;
  const median = quantile(sorted, 0.5);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const range = max - min;
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;

  // Sample variance (n - 1) when n > 1, else 0
  const variance =
    validCount > 1
      ? sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (validCount - 1)
      : 0;
  const stdDev = Math.sqrt(variance);

  // Mode
  const freq = new Map<number, number>();
  let maxFreq = 0;
  for (const n of sorted) {
    const count = (freq.get(n) ?? 0) + 1;
    freq.set(n, count);
    if (count > maxFreq) maxFreq = count;
  }
  let modeLabel = 'No repeated mode';
  if (maxFreq > 1) {
    const modes = Array.from(freq.entries())
      .filter(([, c]) => c === maxFreq)
      .map(([v]) => v);
    modeLabel =
      modes.length <= 3
        ? modes.map((v) => String(v)).join(', ')
        : `${modes[0]} (+${modes.length - 1} tied)`;
  }

  return {
    column,
    count: totalCount,
    validCount,
    missingCount,
    missingPct: totalCount > 0 ? (missingCount / totalCount) * 100 : 0,
    mean,
    median,
    mode: modeLabel,
    min,
    max,
    range,
    variance,
    stdDev,
    q1,
    q3,
    iqr,
    sum,
  };
}

export function calculateFrequencyDistribution(
  rows: DataRow[],
  column: string,
  includeMissing = true
): FrequencyRow[] {
  const counts = new Map<string, number>();
  let total = 0;

  for (const row of rows) {
    const raw = row[column];
    if (isMissingValue(raw)) {
      if (!includeMissing) continue;
      counts.set('(Missing)', (counts.get('(Missing)') ?? 0) + 1);
    } else {
      const key = String(raw).trim();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    total++;
  }

  const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  let cumulative = 0;

  return entries.map(([value, count]) => {
    const pct = total > 0 ? (count / total) * 100 : 0;
    cumulative += pct;
    return {
      value,
      count,
      percentage: pct,
      cumulativePct: Math.min(cumulative, 100),
    };
  });
}

export function calculateCrossTabulation(
  rows: DataRow[],
  rowVar: string,
  colVar: string
): CrossTabResult {
  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const matrix: Record<string, Record<string, number>> = {};
  const rowTotals: Record<string, number> = {};
  const colTotals: Record<string, number> = {};
  let grandTotal = 0;

  for (const row of rows) {
    const rKey = isMissingValue(row[rowVar]) ? '(Missing)' : String(row[rowVar]).trim();
    const cKey = isMissingValue(row[colVar]) ? '(Missing)' : String(row[colVar]).trim();
    rowSet.add(rKey);
    colSet.add(cKey);
    if (!matrix[rKey]) matrix[rKey] = {};
    matrix[rKey][cKey] = (matrix[rKey][cKey] ?? 0) + 1;
    rowTotals[rKey] = (rowTotals[rKey] ?? 0) + 1;
    colTotals[cKey] = (colTotals[cKey] ?? 0) + 1;
    grandTotal++;
  }

  const rowValues = Array.from(rowSet).sort();
  const colValues = Array.from(colSet).sort();

  return {
    rowVar,
    colVar,
    rowValues,
    colValues,
    matrix,
    rowTotals,
    colTotals,
    grandTotal,
  };
}

export function aggregateValues(values: number[], method: AggregationType): number {
  if (method === 'count') return values.length;
  if (values.length === 0) return 0;
  switch (method) {
    case 'sum':
      return values.reduce((a, b) => a + b, 0);
    case 'mean':
      return values.reduce((a, b) => a + b, 0) / values.length;
    case 'min':
      return Math.min(...values);
    case 'max':
      return Math.max(...values);
  }
}

export function buildHistogramBins(
  values: number[],
  binCount = 8
): { bin: string; count: number; start: number; end: number }[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    return [{ bin: `${min.toFixed(1)}`, count: values.length, start: min, end: max }];
  }
  const actualBins = Math.max(3, Math.min(binCount, Math.ceil(Math.sqrt(values.length)) + 2));
  const width = (max - min) / actualBins;
  const bins = Array.from({ length: actualBins }, (_, i) => {
    const start = min + i * width;
    const end = i === actualBins - 1 ? max : start + width;
    return {
      bin: `${Math.round(start)}–${Math.round(end)}`,
      count: 0,
      start,
      end,
    };
  });

  for (const v of values) {
    const idx = Math.min(Math.floor((v - min) / width), actualBins - 1);
    bins[idx].count++;
  }
  return bins;
}

export interface BoxPlotGroupStats {
  group: string;
  count: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
  mean: number;
}

export function calculateBoxPlotGroups(
  rows: DataRow[],
  valueColumn: string,
  groupColumn?: string
): BoxPlotGroupStats[] {
  const buckets = new Map<string, number[]>();
  for (const row of rows) {
    const n = parseNumericStrict(row[valueColumn] ?? null);
    if (n === null) continue;
    const key = groupColumn
      ? isMissingValue(row[groupColumn])
        ? '(Missing)'
        : String(row[groupColumn]).trim()
      : valueColumn;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(n);
  }

  return Array.from(buckets.entries())
    .map(([group, vals]) => {
      const sorted = [...vals].sort((a, b) => a - b);
      const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      return {
        group,
        count: sorted.length,
        min: sorted[0],
        q1: quantile(sorted, 0.25),
        median: quantile(sorted, 0.5),
        q3: quantile(sorted, 0.75),
        max: sorted[sorted.length - 1],
        mean,
      };
    })
    .sort((a, b) => a.group.localeCompare(b.group));
}

/**
 * Generates a structured, factual JSON summary of actual computed dataset metrics
 * suitable for the grounded AI Data Analyst endpoint.
 */
export function buildDatasetAiContext(dataset: Dataset) {
  const numericSummaries = dataset.columns
    .filter((c) => c.type === 'number')
    .slice(0, 12)
    .map((c) => {
      const stats = calculateDescriptiveStats(dataset.rows, c.name);
      if (!stats) return null;
      return {
        column: c.name,
        validCount: stats.validCount,
        missingCount: stats.missingCount,
        mean: Number(stats.mean.toFixed(3)),
        median: Number(stats.median.toFixed(3)),
        min: Number(stats.min.toFixed(3)),
        max: Number(stats.max.toFixed(3)),
        stdDev: Number(stats.stdDev.toFixed(3)),
        q1: Number(stats.q1.toFixed(3)),
        q3: Number(stats.q3.toFixed(3)),
        sum: Number(stats.sum.toFixed(3)),
      };
    })
    .filter(Boolean);

  const categoricalSummaries = dataset.columns
    .filter((c) => c.type === 'string' || c.type === 'boolean')
    .slice(0, 8)
    .map((c) => ({
      column: c.name,
      uniqueCount: c.uniqueCount,
      missingCount: c.missingCount,
      topValues: calculateFrequencyDistribution(dataset.rows, c.name, true)
        .slice(0, 8)
        .map((f) => ({
          value: f.value,
          count: f.count,
          percentage: Number(f.percentage.toFixed(1)),
        })),
    }));

  // Compute group-by averages for the first categorical column with 2-10 distinct values
  const primaryGroupCol = dataset.columns.find(
    (c) => (c.type === 'string' || c.type === 'boolean') && c.uniqueCount >= 2 && c.uniqueCount <= 10
  );
  const numericCols = dataset.columns.filter((c) => c.type === 'number').slice(0, 5);

  const groupComparisons =
    primaryGroupCol && numericCols.length > 0
      ? (() => {
          const groups = new Map<string, DataRow[]>();
          for (const row of dataset.rows) {
            const gKey = isMissingValue(row[primaryGroupCol.name])
              ? '(Missing)'
              : String(row[primaryGroupCol.name]).trim();
            if (!groups.has(gKey)) groups.set(gKey, []);
            groups.get(gKey)!.push(row);
          }
          return {
            groupedBy: primaryGroupCol.name,
            groups: Array.from(groups.entries()).map(([group, gRows]) => {
              const metrics: Record<string, number | null> = {};
              for (const nc of numericCols) {
                const nums = getNumericValues(gRows, nc.name);
                metrics[`mean_${nc.name}`] =
                  nums.length > 0
                    ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2))
                    : null;
              }
              return { group, rowCount: gRows.length, metrics };
            }),
          };
        })()
      : null;

  return {
    datasetName: dataset.name,
    fileName: dataset.fileName,
    totalRows: dataset.rows.length,
    totalColumns: dataset.columns.length,
    isModified: dataset.isModified,
    missingCellsTotal: dataset.missingTotal,
    duplicateRowsCount: dataset.duplicateCount,
    columns: dataset.columns.map((c) => ({
      name: c.name,
      type: c.type,
      missingCount: c.missingCount,
      uniqueCount: c.uniqueCount,
    })),
    numericStatistics: numericSummaries,
    categoricalDistributions: categoricalSummaries,
    groupComparisons,
    sampleRows: dataset.rows.slice(0, 8),
  };
}
