import type {
  AutomatedInsight,
  DataRow,
  Dataset,
  EarlyWarningAlert,
  MeIndicator,
  MePerformanceStatus,
  MeThresholds,
  StrategicRecommendation,
  SyncRunLog,
} from '../types';
import { isMissingValue, parseNumericStrict } from './dataProcessing';
import { calculateDescriptiveStats, getNumericValues } from './statistics';
import { generateId } from './formatters';

// =========================================================================
// Statistical helpers (Student-t / Pearson p-values & F-test approximations)
// =========================================================================

function logGamma(z: number): number {
  const coeffs = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.001208650973866179, -0.000005395239384953,
  ];
  let x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < coeffs.length; j++) {
    y += 1;
    ser += coeffs[j] / y;
  }
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betaCf(a: number, b: number, x: number): number {
  const MAXIT = 120;
  const EPS = 3e-7;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betaCf(a, b, x)) / a;
  }
  return 1 - (bt * betaCf(b, a, 1 - x)) / b;
}

export function studentTTwoTailedPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  if (tAbs === 0) return 1;
  const x = df / (df + tAbs * tAbs);
  return Math.max(0, Math.min(1, regularizedBeta(x, df / 2, 0.5)));
}

export function fTestPValue(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return Math.max(0, Math.min(1, regularizedBeta(x, df2 / 2, df1 / 2)));
}

export function computePearsonCorrelation(
  rows: DataRow[],
  colA: string,
  colB: string
): { r: number; n: number; tStat: number; pValue: number } | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const row of rows) {
    const a = parseNumericStrict(row[colA] ?? null);
    const b = parseNumericStrict(row[colB] ?? null);
    if (a !== null && b !== null) {
      xs.push(a);
      ys.push(b);
    }
  }
  const n = xs.length;
  if (n < 5) return null;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const den = Math.sqrt(denX * denY);
  if (den < 1e-12) return null;
  const r = Math.max(-1, Math.min(1, num / den));
  const df = n - 2;
  const tStat = Math.abs(r) >= 0.999999 ? Infinity : (r * Math.sqrt(df)) / Math.sqrt(1 - r * r);
  const pValue = Number.isFinite(tStat) ? studentTTwoTailedPValue(Math.abs(tStat), df) : 0;
  return { r, n, tStat, pValue };
}

export function computeOneWayAnova(
  rows: DataRow[],
  groupCol: string,
  valueCol: string
): {
  groups: Array<{ name: string; n: number; mean: number }>;
  fStat: number;
  df1: number;
  df2: number;
  pValue: number;
} | null {
  const map = new Map<string, number[]>();
  for (const r of rows) {
    const gRaw = r[groupCol];
    const v = parseNumericStrict(r[valueCol] ?? null);
    if (isMissingValue(gRaw) || v === null) continue;
    const g = String(gRaw).trim();
    if (!map.has(g)) map.set(g, []);
    map.get(g)!.push(v);
  }
  const validGroups = Array.from(map.entries()).filter(([, vals]) => vals.length >= 2);
  if (validGroups.length < 2 || validGroups.length > 25) return null;

  const allVals = validGroups.flatMap(([, v]) => v);
  const nTotal = allVals.length;
  const k = validGroups.length;
  if (nTotal <= k + 1) return null;

  const grandMean = allVals.reduce((a, b) => a + b, 0) / nTotal;
  let ssBetween = 0;
  let ssWithin = 0;
  const summaries: Array<{ name: string; n: number; mean: number }> = [];

  for (const [name, vals] of validGroups) {
    const m = vals.reduce((a, b) => a + b, 0) / vals.length;
    ssBetween += vals.length * (m - grandMean) ** 2;
    for (const x of vals) ssWithin += (x - m) ** 2;
    summaries.push({ name, n: vals.length, mean: m });
  }

  const df1 = k - 1;
  const df2 = nTotal - k;
  const msBetween = ssBetween / df1;
  const msWithin = ssWithin / df2;
  if (msWithin <= 1e-12) return null;
  const fStat = msBetween / msWithin;
  const pValue = fTestPValue(fStat, df1, df2);
  summaries.sort((a, b) => b.mean - a.mean);
  return { groups: summaries, fStat, df1, df2, pValue };
}

// =========================================================================
// 1. Automated Data Discovery & Insights Engine
// =========================================================================

export function discoverDatasetInsights(dataset: Dataset): AutomatedInsight[] {
  const insights: AutomatedInsight[] = [];
  const rows = dataset.rows;
  const cols = dataset.columns;
  const now = new Date().toISOString();

  if (rows.length === 0 || cols.length === 0) return insights;

  const totalCells = rows.length * cols.length;
  const overallMissingPct = (dataset.missingTotal / Math.max(1, totalCells)) * 100;

  // Missingness analysis
  const highMissingCols = cols
    .map((c) => ({ name: c.name, missing: c.missingCount, pct: (c.missingCount / rows.length) * 100 }))
    .filter((c) => c.pct >= 5)
    .sort((a, b) => b.pct - a.pct);

  if (highMissingCols.length > 0) {
    const top = highMissingCols[0];
    insights.push({
      id: generateId('ins'),
      datasetId: dataset.id,
      datasetName: dataset.name,
      category: 'missing_data',
      severity: top.pct >= 20 ? 'high' : 'medium',
      statisticallySignificant: false,
      finding: `${highMissingCols.length} variable(s) exceed 5% missing data (highest: "${top.name}" at ${top.pct.toFixed(1)}%).`,
      evidence: `${top.missing} of ${rows.length} rows are missing in "${top.name}". Overall dataset missingness is ${overallMissingPct.toFixed(1)}% (${dataset.missingTotal}/${totalCells} cells).`,
      variables: highMissingCols.slice(0, 5).map((c) => c.name),
      method: 'Exact missing-cell proportion audit across all dataset observations.',
      interpretation: 'Substantial missingness can bias subgroup averages, correlations, and M&E target estimates if non-random.',
      limitations: 'Does not automatically distinguish missing-at-random from systematic non-response.',
      followUp: 'Inspect missingness patterns in Data Cleaning and cross-check by district or enumerator.',
      pinnedToDashboard: false,
      pinnedToReport: false,
      createdAt: now,
    });
  }

  // Duplicates
  if (dataset.duplicateCount > 0) {
    insights.push({
      id: generateId('ins'),
      datasetId: dataset.id,
      datasetName: dataset.name,
      category: 'data_quality',
      severity: dataset.duplicateCount >= 5 ? 'high' : 'medium',
      statisticallySignificant: false,
      finding: `${dataset.duplicateCount} exact duplicate record(s) detected in "${dataset.name}".`,
      evidence: `${dataset.duplicateCount} of ${rows.length} rows (${((dataset.duplicateCount / rows.length) * 100).toFixed(1)}%) share identical values across all columns.`,
      variables: cols.slice(0, 6).map((c) => c.name),
      method: 'Exact full-row signature comparison.',
      interpretation: 'Duplicate records can inflate counts, sums, and beneficiary totals.',
      limitations: 'Near-duplicates with minor spelling differences are not flagged by exact row matching.',
      followUp: 'Verify unique IDs and deduplicate in Data Cleaning before finalizing reports.',
      pinnedToDashboard: false,
      pinnedToReport: false,
      createdAt: now,
    });
  }

  // Constant columns & unexpected negative numbers
  const numCols = cols.filter((c) => c.type === 'number');
  for (const col of cols) {
    if (col.uniqueCount <= 1 && col.missingCount < rows.length) {
      insights.push({
        id: generateId('ins'),
        datasetId: dataset.id,
        datasetName: dataset.name,
        category: 'data_quality',
        severity: 'info',
        statisticallySignificant: false,
        finding: `Column "${col.name}" has zero variation (single unique non-missing value).`,
        evidence: `Only ${col.uniqueCount} unique value observed across ${rows.length - col.missingCount} populated rows.`,
        variables: [col.name],
        method: 'Cardinality check across non-missing observations.',
        interpretation: 'Constant variables add no discriminatory information to statistical models or charts.',
        limitations: 'Expected for single-country or single-period snapshots.',
        followUp: 'Confirm whether this reflects intended filtering or an incomplete extract.',
        pinnedToDashboard: false,
        pinnedToReport: false,
        createdAt: now,
      });
    }
  }

  for (const nc of numCols.slice(0, 8)) {
    const vals = getNumericValues(rows, nc.name);
    if (vals.length === 0) continue;
    if (/revenue|budget|expend|cost|population|beneficiar|count|household|coverage|income/i.test(nc.name)) {
      const negCount = vals.filter((v) => v < 0).length;
      if (negCount > 0) {
        insights.push({
          id: generateId('ins'),
          datasetId: dataset.id,
          datasetName: dataset.name,
          category: 'anomaly',
          severity: 'high',
          statisticallySignificant: false,
          finding: `${negCount} negative value(s) detected in "${nc.name}".`,
          evidence: `Minimum observed value is ${Math.min(...vals).toLocaleString()} across ${vals.length} numeric rows.`,
          variables: [nc.name],
          method: 'Domain sign validation rule for typically non-negative measures.',
          interpretation: 'Negative entries may represent accounting reversals/adjustments or data entry errors.',
          limitations: 'Automated check relies on column naming conventions.',
          followUp: 'Audit negative rows in Data Workspace to confirm whether they are valid adjustments.',
          pinnedToDashboard: false,
          pinnedToReport: false,
          createdAt: now,
        });
      }
    }

    // IQR outliers
    const st = calculateDescriptiveStats(rows, nc.name);
    if (st && st.validCount >= 8 && st.iqr > 0) {
      const lo = st.q1 - 1.5 * st.iqr;
      const hi = st.q3 + 1.5 * st.iqr;
      const outliers = vals.filter((v) => v < lo || v > hi);
      if (outliers.length > 0) {
        const pct = (outliers.length / vals.length) * 100;
        const sample = outliers.slice(0, 4).map((v) => Number(v.toFixed(2))).join(', ');
        insights.push({
          id: generateId('ins'),
          datasetId: dataset.id,
          datasetName: dataset.name,
          category: 'outlier',
          severity: pct >= 5 ? 'medium' : 'info',
          statisticallySignificant: false,
          finding: `${outliers.length} potential outlier(s) identified in "${nc.name}" (${pct.toFixed(1)}% of valid values).`,
          evidence: `IQR fences: [${lo.toFixed(2)}, ${hi.toFixed(2)}]; median=${st.median.toFixed(2)}, mean=${st.mean.toFixed(2)}. Example extreme values: ${sample}.`,
          variables: [nc.name],
          method: 'Tukey 1.5 × IQR fence method.',
          interpretation: 'Outliers can skew means and regression slopes substantially compared to medians.',
          limitations: 'Extreme values may be genuine rare events rather than errors, especially in skewed distributions (e.g., income).',
          followUp: 'Inspect extreme observations in Data Workspace and compare mean vs median.',
          pinnedToDashboard: false,
          pinnedToReport: false,
          createdAt: now,
        });
      }
    }
  }

  // Pairwise Pearson correlations with exact two-tailed t-test p-value
  const corrCandidates: AutomatedInsight[] = [];
  for (let i = 0; i < Math.min(numCols.length, 7); i++) {
    for (let j = i + 1; j < Math.min(numCols.length, 7); j++) {
      const a = numCols[i].name;
      const b = numCols[j].name;
      const res = computePearsonCorrelation(rows, a, b);
      if (!res || Math.abs(res.r) < 0.35) continue;
      const sig = res.n >= 8 && res.pValue < 0.05;
      const dir = res.r > 0 ? 'positive' : 'negative';
      corrCandidates.push({
        id: generateId('ins'),
        datasetId: dataset.id,
        datasetName: dataset.name,
        category: 'correlation',
        severity: sig && Math.abs(res.r) >= 0.65 ? 'medium' : 'info',
        statisticallySignificant: sig,
        pValue: res.pValue,
        finding: `${sig ? 'Statistically significant' : 'Observed'} ${dir} association between "${a}" and "${b}" (r = ${res.r.toFixed(3)}).`,
        evidence: `n = ${res.n} paired observations; Pearson r = ${res.r.toFixed(3)}, two-tailed p = ${res.pValue < 0.001 ? '< 0.001' : res.pValue.toFixed(4)} (df = ${res.n - 2}).`,
        variables: [a, b],
        method: 'Pearson product-moment correlation with two-tailed Student-t significance test.',
        interpretation: `Higher values of "${a}" tend to co-occur with ${res.r > 0 ? 'higher' : 'lower'} values of "${b}". This indicates statistical association, NOT causation.`,
        limitations: 'Linear correlation can miss non-linear patterns and is sensitive to outliers and confounding variables.',
        followUp: 'Visualize a scatter plot in Visualization Studio or run regression controlling for confounders.',
        pinnedToDashboard: false,
        pinnedToReport: false,
        createdAt: now,
      });
    }
  }
  corrCandidates.sort((a, b) => (a.pValue ?? 1) - (b.pValue ?? 1));
  insights.push(...corrCandidates.slice(0, 4));

  // Geographic & demographic group differences (one-way ANOVA)
  const catCols = cols.filter((c) => c.type === 'string' && c.uniqueCount >= 2 && c.uniqueCount <= 20);
  const geoOrDemo = catCols.filter((c) =>
    /district|ward|region|ta|area|zone|county|province|gender|sex|age|dept|department|sector|group|education/i.test(c.name)
  );
  const targetGroups = geoOrDemo.length > 0 ? geoOrDemo : catCols.slice(0, 2);

  for (const gc of targetGroups.slice(0, 3)) {
    for (const nc of numCols.slice(0, 3)) {
      const anova = computeOneWayAnova(rows, gc.name, nc.name);
      if (!anova) continue;
      const sig = anova.pValue < 0.05;
      const top = anova.groups[0];
      const bot = anova.groups[anova.groups.length - 1];
      const isGeo = /district|ward|region|ta|area|zone|county|province/i.test(gc.name);
      if (sig || Math.abs(top.mean - bot.mean) > 0) {
        insights.push({
          id: generateId('ins'),
          datasetId: dataset.id,
          datasetName: dataset.name,
          category: isGeo ? 'geographic' : 'demographic',
          severity: sig ? 'medium' : 'info',
          statisticallySignificant: sig,
          pValue: anova.pValue,
          finding: `${sig ? 'Significant' : 'No statistically significant'} mean difference in "${nc.name}" across "${gc.name}" groups.`,
          evidence: `Highest: ${top.name} (mean=${top.mean.toFixed(2)}, n=${top.n}); Lowest: ${bot.name} (mean=${bot.mean.toFixed(2)}, n=${bot.n}). One-way ANOVA F(${anova.df1}, ${anova.df2}) = ${anova.fStat.toFixed(2)}, p = ${anova.pValue < 0.001 ? '< 0.001' : anova.pValue.toFixed(4)}.`,
          variables: [gc.name, nc.name],
          method: 'One-way ANOVA comparing group means across categorical levels.',
          interpretation: sig
            ? `Observed gap of ${(top.mean - bot.mean).toFixed(2)} between "${top.name}" and "${bot.name}" is unlikely due to random sampling chance alone (α = 0.05).`
            : 'Observed differences between group means are not statistically significant at α = 0.05.',
          limitations: 'Assumes approximate normality and similar group variances; small subgroups reduce power.',
          followUp: isGeo
            ? 'Map this indicator in GIS & Mapping to examine spatial clustering.'
            : 'Inspect subgroup distributions via Box Plots in Visualization Studio.',
          pinnedToDashboard: false,
          pinnedToReport: false,
          createdAt: now,
        });
        if (insights.length >= 16) break;
      }
    }
    if (insights.length >= 16) break;
  }

  // Chronological trend detection if date column present
  const dateCol = cols.find((c) => c.type === 'date' || /year|month|quarter|period|date/i.test(c.name));
  if (dateCol && numCols.length > 0 && rows.length >= 6) {
    const nc = numCols[0];
    const paired = rows
      .map((r) => {
        const dRaw = r[dateCol.name];
        const v = parseNumericStrict(r[nc.name] ?? null);
        if (isMissingValue(dRaw) || v === null) return null;
        return { key: String(dRaw).trim(), v };
      })
      .filter((x): x is { key: string; v: number } => Boolean(x));

    const byPeriod = new Map<string, number[]>();
    for (const p of paired) {
      if (!byPeriod.has(p.key)) byPeriod.set(p.key, []);
      byPeriod.get(p.key)!.push(p.v);
    }
    const ordered = Array.from(byPeriod.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, vals], idx) => ({
        idx,
        period,
        mean: vals.reduce((s, x) => s + x, 0) / vals.length,
      }));

    if (ordered.length >= 4) {
      const m = ordered.length;
      const xBar = (m - 1) / 2;
      const yBar = ordered.reduce((s, p) => s + p.mean, 0) / m;
      let num = 0;
      let den = 0;
      for (const p of ordered) {
        num += (p.idx - xBar) * (p.mean - yBar);
        den += (p.idx - xBar) ** 2;
      }
      const slope = den > 0 ? num / den : 0;
      const ssRes = ordered.reduce((s, p) => s + (p.mean - (yBar + slope * (p.idx - xBar))) ** 2, 0);
      const seSlope = m > 2 && den > 0 ? Math.sqrt(ssRes / ((m - 2) * den)) : Infinity;
      const tAbs = seSlope > 0 && Number.isFinite(seSlope) ? Math.abs(slope / seSlope) : 0;
      const pVal = studentTTwoTailedPValue(tAbs, m - 2);
      const first = ordered[0];
      const last = ordered[ordered.length - 1];
      const pctDelta = Math.abs(first.mean) > 1e-9 ? ((last.mean - first.mean) / Math.abs(first.mean)) * 100 : null;
      const sig = m >= 5 && pVal < 0.05;

      insights.push({
        id: generateId('ins'),
        datasetId: dataset.id,
        datasetName: dataset.name,
        category: 'trend',
        severity: sig ? 'medium' : 'info',
        statisticallySignificant: sig,
        pValue: pVal,
        finding: `${sig ? 'Statistically significant' : 'Apparent'} ${slope >= 0 ? 'upward' : 'downward'} trend in "${nc.name}" across ${m} "${dateCol.name}" periods.`,
        evidence: `Period mean moved from ${first.mean.toFixed(2)} (${first.period}) to ${last.mean.toFixed(2)} (${last.period})${pctDelta !== null ? ` (${pctDelta >= 0 ? '+' : ''}${pctDelta.toFixed(1)}%)` : ''}. Linear slope = ${slope.toFixed(3)}/period, p = ${pVal < 0.001 ? '< 0.001' : pVal.toFixed(4)}.`,
        variables: [dateCol.name, nc.name],
        method: 'Chronological OLS linear trend test on period means.',
        interpretation: sig
          ? `Consistent ${slope >= 0 ? 'increase' : 'decline'} over time supported at α = 0.05.`
          : 'Observed period-to-period change does not reach statistical significance at α = 0.05.',
        limitations: 'Linear test does not capture seasonality or structural breaks.',
        followUp: 'Evaluate forecasting scenarios inside Predictive Analytics.',
        pinnedToDashboard: false,
        pinnedToReport: false,
        createdAt: now,
      });
    }
  }

  return insights;
}

// =========================================================================
// 2. M&E Performance Intelligence Calculator (Safe edge-case handling)
// =========================================================================

export const DEFAULT_ME_THRESHOLDS: MeThresholds = {
  exceededMin: 105,
  achievedMin: 100,
  onTrackMin: 80,
  atRiskMin: 60,
};

export interface MeCalculatedMetrics {
  achievementRate: number | null;
  progressFromBaseline: number | null;
  variance: number | null;
  remainingGap: number | null;
  status: MePerformanceStatus;
  statusLabel: string;
  formulaNote: string;
}

export function calculateMeMetrics(
  ind: Pick<MeIndicator, 'baseline' | 'target' | 'actual' | 'direction'>,
  thresholds: MeThresholds = DEFAULT_ME_THRESHOLDS
): MeCalculatedMetrics {
  const { baseline, target, actual, direction } = ind;

  if (actual === null || target === null || baseline === null) {
    return {
      achievementRate: null,
      progressFromBaseline: actual !== null && baseline !== null ? actual - baseline : null,
      variance: actual !== null && target !== null ? actual - target : null,
      remainingGap: actual !== null && target !== null ? Math.max(0, direction === 'increase' ? target - actual : actual - target) : null,
      status: 'insufficient_data',
      statusLabel: 'Insufficient data',
      formulaNote: 'Baseline, target, and actual values are all required to compute achievement rate.',
    };
  }

  const denominator = direction === 'increase' ? target - baseline : baseline - target;
  const progressFromBaseline = direction === 'increase' ? actual - baseline : baseline - actual;
  const variance = direction === 'increase' ? actual - target : target - actual;
  const remainingGap = Math.max(0, direction === 'increase' ? target - actual : actual - target);

  if (Math.abs(denominator) < 1e-12) {
    return {
      achievementRate: null,
      progressFromBaseline,
      variance,
      remainingGap,
      status: 'insufficient_data',
      statusLabel: 'Undefined (target = baseline)',
      formulaNote: 'Zero denominator: target equals baseline, so percentage achievement is undefined.',
    };
  }

  const rate = (progressFromBaseline / denominator) * 100;
  if (!Number.isFinite(rate)) {
    return {
      achievementRate: null,
      progressFromBaseline,
      variance,
      remainingGap,
      status: 'insufficient_data',
      statusLabel: 'Insufficient data',
      formulaNote: 'Achievement calculation produced a non-finite result.',
    };
  }

  let status: MePerformanceStatus = 'behind_target';
  let statusLabel = 'Behind target';
  if (rate >= thresholds.exceededMin) {
    status = 'target_exceeded';
    statusLabel = 'Target exceeded';
  } else if (rate >= thresholds.achievedMin) {
    status = 'target_achieved';
    statusLabel = 'Target achieved';
  } else if (rate >= thresholds.onTrackMin) {
    status = 'on_track';
    statusLabel = 'On track';
  } else if (rate >= thresholds.atRiskMin) {
    status = 'at_risk';
    statusLabel = 'At risk';
  }

  return {
    achievementRate: rate,
    progressFromBaseline,
    variance,
    remainingGap,
    status,
    statusLabel,
    formulaNote:
      direction === 'increase'
        ? '((Actual − Baseline) / (Target − Baseline)) × 100'
        : '((Baseline − Actual) / (Baseline − Target)) × 100',
  };
}

// =========================================================================
// 3. Early Warning & Risk Detection Scanner
// =========================================================================

export function scanEarlyWarningRisks(params: {
  datasets: Dataset[];
  indicators: MeIndicator[];
  thresholds: MeThresholds;
  syncRunLogs: SyncRunLog[];
}): EarlyWarningAlert[] {
  const alerts: EarlyWarningAlert[] = [];
  const today = new Date().toISOString();

  // M&E indicator misses
  for (const ind of params.indicators) {
    const m = calculateMeMetrics(ind, params.thresholds);
    if (m.status === 'behind_target' || m.status === 'at_risk') {
      const rateStr = m.achievementRate !== null ? `${m.achievementRate.toFixed(1)}%` : 'N/A';
      alerts.push({
        id: `risk_ind_${ind.id}`,
        title: `Indicator "${ind.name}" ${m.status === 'behind_target' ? 'behind target' : 'at risk'}`,
        category: /coverage|access|service/i.test(ind.name) ? 'service_coverage' : 'indicator_miss',
        severity: m.status === 'behind_target' ? 'high' : 'medium',
        evidenceState: ind.reportingStatus === 'verified' ? 'verified_problem' : 'detected_anomaly',
        dateIdentified: today,
        supportingEvidence: `Actual=${ind.actual} ${ind.unit}, Target=${ind.target}, Baseline=${ind.baseline} (${rateStr} achievement, gap=${m.remainingGap?.toFixed(2) ?? '—'}).`,
        affectedEntity: `${ind.department || 'Unassigned'} · ${ind.geographicArea || 'All areas'}`,
        recommendedInvestigation: 'Verify latest field submissions and check whether implementation bottlenecks affected this period.',
        suggestedAction: 'Convene department review and revise quarterly work plan actions if target shortfall is confirmed.',
        status: 'open',
        assignedTo: ind.department || 'M&E Officer',
        comments: [],
      });
    }
    if (ind.reportingStatus === 'draft' && ind.actual === null) {
      alerts.push({
        id: `risk_delay_${ind.id}`,
        title: `Delayed reporting for "${ind.name}"`,
        category: 'delayed_reporting',
        severity: 'low',
        evidenceState: 'detected_anomaly',
        dateIdentified: today,
        supportingEvidence: `No actual achievement reported yet for period ${ind.reportingPeriod}.`,
        affectedEntity: ind.department || 'Unassigned',
        recommendedInvestigation: 'Confirm whether source data collection is pending or submission was missed.',
        suggestedAction: 'Follow up with responsible focal point for verification evidence.',
        status: 'open',
        assignedTo: ind.department || 'M&E Officer',
        comments: [],
      });
    }
  }

  // Dataset quality, budget & revenue alerts
  for (const ds of params.datasets) {
    const totalCells = Math.max(1, ds.rows.length * ds.columns.length);
    const missPct = (ds.missingTotal / totalCells) * 100;
    if (missPct >= 10 || ds.duplicateCount >= 3) {
      alerts.push({
        id: `risk_dq_${ds.id}`,
        title: `Data quality deterioration in "${ds.name}"`,
        category: 'data_quality',
        severity: missPct >= 20 ? 'high' : 'medium',
        evidenceState: 'detected_anomaly',
        dateIdentified: today,
        supportingEvidence: `${missPct.toFixed(1)}% missing cells (${ds.missingTotal}/${totalCells}); ${ds.duplicateCount} exact duplicate rows.`,
        affectedEntity: ds.name,
        recommendedInvestigation: 'Check missing values by column and inspect whether duplicates arose from repeated syncs.',
        suggestedAction: 'Clean and validate records in Data Cleaning prior to executive reporting.',
        status: 'open',
        assignedTo: 'Data Quality Lead',
        comments: [],
      });
    }

    const budgetCol = ds.columns.find((c) => c.type === 'number' && /budget|alloc|planned/i.test(c.name));
    const spentCol = ds.columns.find((c) => c.type === 'number' && /actual|spent|expend/i.test(c.name));
    if (budgetCol && spentCol) {
      const bSum = getNumericValues(ds.rows, budgetCol.name).reduce((a, b) => a + b, 0);
      const sSum = getNumericValues(ds.rows, spentCol.name).reduce((a, b) => a + b, 0);
      if (bSum > 0) {
        const util = (sSum / bSum) * 100;
        if (util > 105 || util < 60) {
          alerts.push({
            id: `risk_bud_${ds.id}`,
            title: util > 105 ? `Budget overrun warning in "${ds.name}"` : `Low budget absorption in "${ds.name}"`,
            category: 'budget_utilization',
            severity: util > 110 ? 'critical' : 'high',
            evidenceState: 'detected_anomaly',
            dateIdentified: today,
            supportingEvidence: `${spentCol.name}=${sSum.toLocaleString()} vs ${budgetCol.name}=${bSum.toLocaleString()} (${util.toFixed(1)}% utilization).`,
            affectedEntity: ds.name,
            recommendedInvestigation: 'Review line-item expenditure schedules and pending commitments.',
            suggestedAction: 'Escalate confirmed variances to Finance & Management Committee.',
            status: 'open',
            assignedTo: 'Finance Team',
            comments: [],
          });
        }
      }
    }

    const revCol = ds.columns.find((c) => c.type === 'number' && /revenue|collection|sales|tax/i.test(c.name));
    if (revCol) {
      const vals = getNumericValues(ds.rows, revCol.name);
      if (vals.length >= 6) {
        const half = Math.floor(vals.length / 2);
        const firstAvg = vals.slice(0, half).reduce((a, b) => a + b, 0) / half;
        const secondAvg = vals.slice(half).reduce((a, b) => a + b, 0) / (vals.length - half);
        if (firstAvg > 0 && secondAvg < firstAvg * 0.85) {
          const dropPct = ((firstAvg - secondAvg) / firstAvg) * 100;
          alerts.push({
            id: `risk_rev_${ds.id}`,
            title: `Revenue decline anomaly in "${ds.name}"`,
            category: 'revenue_decline',
            severity: dropPct >= 25 ? 'critical' : 'high',
            evidenceState: 'detected_anomaly',
            dateIdentified: today,
            supportingEvidence: `Later half mean (${secondAvg.toFixed(2)}) is ${dropPct.toFixed(1)}% lower than earlier half mean (${firstAvg.toFixed(2)}) for "${revCol.name}".`,
            affectedEntity: ds.name,
            recommendedInvestigation: 'Confirm whether rows are ordered chronologically and verify collection timing/seasonality.',
            suggestedAction: 'Audit revenue collection channels and update forecast assumptions.',
            status: 'open',
            assignedTo: 'Finance & Revenue',
            comments: [],
          });
        }
      }
    }
  }

  // Failed data syncs
  const failedSyncs = params.syncRunLogs.filter((l) => l.status === 'failed').slice(0, 3);
  if (failedSyncs.length >= 2) {
    alerts.push({
      id: 'risk_sync_failures',
      title: `Repeated synchronization failures (${failedSyncs.length})`,
      category: 'delayed_reporting',
      severity: 'medium',
      evidenceState: 'detected_anomaly',
      dateIdentified: today,
      supportingEvidence: failedSyncs.map((f) => `${f.provider}/${f.targetName}: ${f.message}`).join(' | '),
      affectedEntity: 'Connected Data Ecosystem',
      recommendedInvestigation: 'Review token expiry, network access, and Integration Health monitor.',
      suggestedAction: 'Re-authenticate affected connectors to prevent stale reporting.',
      status: 'open',
      assignedTo: 'Data Engineering',
      comments: [],
    });
  }

  return alerts;
}

// =========================================================================
// 4. Deterministic Local Strategic Recommendations Builder
// =========================================================================

export function buildLocalRecommendations(
  datasets: Dataset[],
  indicators: MeIndicator[],
  thresholds: MeThresholds
): StrategicRecommendation[] {
  const recs: StrategicRecommendation[] = [];
  const now = new Date().toISOString();

  for (const ind of indicators) {
    const m = calculateMeMetrics(ind, thresholds);
    if (m.status === 'behind_target' || m.status === 'at_risk') {
      recs.push({
        id: generateId('rec'),
        sourceType: 'local_rule',
        problemOrOpportunity: `Close performance gap on "${ind.name}" (${m.statusLabel}).`,
        evidence: `Actual ${ind.actual} ${ind.unit} vs Target ${ind.target} ${ind.unit} (Achievement: ${m.achievementRate?.toFixed(1) ?? 'N/A'}%, remaining gap: ${m.remainingGap?.toFixed(2) ?? '—'}).`,
        sourceRef: `M&E Indicator ${ind.code || ind.id} (${ind.reportingPeriod})`,
        intervention: `Conduct targeted operational review in ${ind.geographicArea || 'priority areas'} and allocate corrective follow-up actions to ${ind.department || 'the responsible unit'}.`,
        expectedOutcome: `Lift performance toward ${ind.target} ${ind.unit} by next reporting cycle.`,
        timeframe: ind.frequency === 'monthly' ? '30 days' : '1 quarter',
        responsibleDepartment: ind.department || 'Programme Management',
        resourcesRequired: 'Departmental supervision budget and verified field progress data.',
        suggestedIndicator: ind.name,
        risksAndAssumptions: 'Assumes reported baseline and target reflect current operational capacity.',
        confidenceLevel: ind.reportingStatus === 'verified' ? 'high' : 'medium',
        evidenceStrength: ind.reportingStatus === 'verified' ? 'Verified indicator record' : 'Unverified draft/submitted indicator',
        decision: 'pending',
        decisionReason: '',
        createdAt: now,
      });
    }
  }

  for (const ds of datasets.slice(0, 3)) {
    const insights = discoverDatasetInsights(ds);
    const highDisparity = insights.find((i) => (i.category === 'geographic' || i.category === 'demographic') && i.statisticallySignificant);
    if (highDisparity) {
      recs.push({
        id: generateId('rec'),
        sourceType: 'local_rule',
        problemOrOpportunity: `Address statistically significant disparity detected in "${ds.name}".`,
        evidence: highDisparity.evidence,
        sourceRef: `Dataset: ${ds.name} (${highDisparity.variables.join(', ')})`,
        intervention: `Prioritize field diagnostics and equitable resource allocation toward lower-performing ${highDisparity.variables[0]} groups.`,
        expectedOutcome: 'Narrow subgroup variance while maintaining performance in leading areas.',
        timeframe: '1–2 quarters',
        responsibleDepartment: 'Planning & M&E',
        resourcesRequired: 'Disaggregated operational review and targeted programme resources.',
        suggestedIndicator: `Subgroup variance of ${highDisparity.variables[1]}`,
        risksAndAssumptions: 'ANOVA identifies group differences but does not establish underlying causes.',
        confidenceLevel: 'medium',
        evidenceStrength: `Statistical test p = ${(highDisparity.pValue ?? 0) < 0.001 ? '< 0.001' : (highDisparity.pValue ?? 0).toFixed(4)}`,
        decision: 'pending',
        decisionReason: '',
        createdAt: now,
      });
    }
  }

  return recs;
}

// =========================================================================
// 5. Real Local Computation Bundle for Conversational AI Data Analyst
// =========================================================================

export function buildAnalystComputationTables(
  dataset: Dataset,
  question: string
): {
  tables: Array<{ title: string; headers: string[]; rows: Array<Array<string | number>> }>;
  variablesUsed: string[];
  recommendedChart: {
    chartType: 'bar' | 'line' | 'scatter' | 'pie';
    xAxis: string;
    yAxis: string;
    aggregation: 'mean' | 'sum' | 'count';
    title: string;
  } | null;
} {
  const tables: Array<{ title: string; headers: string[]; rows: Array<Array<string | number>> }> = [];
  const variablesUsed = new Set<string>();
  let recommendedChart: {
    chartType: 'bar' | 'line' | 'scatter' | 'pie';
    xAxis: string;
    yAxis: string;
    aggregation: 'mean' | 'sum' | 'count';
    title: string;
  } | null = null;

  const q = question.toLowerCase();
  const numCols = dataset.columns.filter((c) => c.type === 'number');
  const catCols = dataset.columns.filter((c) => c.type === 'string' && c.uniqueCount >= 2 && c.uniqueCount <= 30);

  // Match group comparison requests
  const matchedCat =
    catCols.find((c) => q.includes(c.name.toLowerCase())) ||
    catCols.find((c) => /district|ward|region|area|dept|group|gender/.test(q) && /district|ward|region|area|dept|group|gender/i.test(c.name)) ||
    catCols[0];

  const matchedNum =
    numCols.find((c) => q.includes(c.name.toLowerCase())) ||
    numCols[0];

  if (matchedCat && matchedNum) {
    variablesUsed.add(matchedCat.name);
    variablesUsed.add(matchedNum.name);
    const groups = new Map<string, number[]>();
    for (const r of dataset.rows) {
      const g = r[matchedCat.name];
      const v = parseNumericStrict(r[matchedNum.name] ?? null);
      if (isMissingValue(g) || v === null) continue;
      const key = String(g).trim();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(v);
    }
    const summaryRows = Array.from(groups.entries())
      .map(([g, vals]) => {
        const sum = vals.reduce((a, b) => a + b, 0);
        const mean = sum / vals.length;
        return { g, n: vals.length, mean, sum };
      })
      .sort((a, b) => b.mean - a.mean)
      .slice(0, 12);

    if (summaryRows.length > 0) {
      tables.push({
        title: `${matchedNum.name} by ${matchedCat.name}`,
        headers: [matchedCat.name, 'Observations (n)', 'Mean', 'Sum'],
        rows: summaryRows.map((s) => [s.g, s.n, Number(s.mean.toFixed(2)), Number(s.sum.toFixed(2))]),
      });
      recommendedChart = {
        chartType: 'bar',
        xAxis: matchedCat.name,
        yAxis: matchedNum.name,
        aggregation: 'mean',
        title: `Mean ${matchedNum.name} by ${matchedCat.name}`,
      };
    }
  }

  // Add correlation table if user asks about factors/associations/causes/relationships
  if (/factor|associat|correlat|relationship|explain|poverty|driver|impact/.test(q) && numCols.length >= 2) {
    const corrRows: Array<Array<string | number>> = [];
    for (let i = 0; i < Math.min(numCols.length, 6); i++) {
      for (let j = i + 1; j < Math.min(numCols.length, 6); j++) {
        const res = computePearsonCorrelation(dataset.rows, numCols[i].name, numCols[j].name);
        if (res) {
          variablesUsed.add(numCols[i].name);
          variablesUsed.add(numCols[j].name);
          corrRows.push([
            `${numCols[i].name} × ${numCols[j].name}`,
            Number(res.r.toFixed(3)),
            res.pValue < 0.001 ? '< 0.001' : Number(res.pValue.toFixed(4)),
            res.n,
            res.n >= 8 && res.pValue < 0.05 ? 'Yes (α=0.05)' : 'No',
          ]);
        }
      }
    }
    if (corrRows.length > 0) {
      tables.push({
        title: 'Pairwise Pearson Correlations',
        headers: ['Variable Pair', 'r', 'p-value', 'n', 'Significant?'],
        rows: corrRows.slice(0, 10),
      });
    }
  }

  // Add outlier table if requested
  if (/unusual|outlier|anomal|extreme/.test(q) && numCols.length > 0) {
    const outlierRows: Array<Array<string | number>> = [];
    for (const nc of numCols.slice(0, 6)) {
      const st = calculateDescriptiveStats(dataset.rows, nc.name);
      const vals = getNumericValues(dataset.rows, nc.name);
      if (st && st.iqr > 0 && vals.length >= 6) {
        const lo = st.q1 - 1.5 * st.iqr;
        const hi = st.q3 + 1.5 * st.iqr;
        const count = vals.filter((v) => v < lo || v > hi).length;
        variablesUsed.add(nc.name);
        outlierRows.push([nc.name, count, Number(lo.toFixed(2)), Number(hi.toFixed(2)), vals.length]);
      }
    }
    if (outlierRows.length > 0) {
      tables.push({
        title: 'IQR Outlier Scan',
        headers: ['Variable', 'Outliers', 'Lower Fence', 'Upper Fence', 'Valid n'],
        rows: outlierRows,
      });
    }
  }

  return { tables, variablesUsed: Array.from(variablesUsed), recommendedChart };
}
