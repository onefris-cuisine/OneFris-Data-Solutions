import type { DataRow } from '../types';
import { parseNumericStrict } from './dataProcessing';

export interface ForecastPoint {
  index: number;
  label: string;
  actual: number | null;
  fitted: number | null;
  forecast: number | null;
  lower95: number | null;
  upper95: number | null;
  split: 'train' | 'test' | 'future';
}

export interface TimeSeriesModelResult {
  method: string;
  horizon: number;
  trainSize: number;
  testSize: number;
  mae: number;
  rmse: number;
  mape: number | null;
  r2: number;
  residualStd: number;
  points: ForecastPoint[];
  equations: string;
  assumptions: string[];
  limitations: string[];
}

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function calcMetrics(actuals: number[], preds: number[]) {
  const n = Math.min(actuals.length, preds.length);
  if (n === 0) return { mae: NaN, rmse: NaN, mape: null as number | null, r2: NaN, residualStd: 0 };
  let absSum = 0;
  let sqSum = 0;
  let apeSum = 0;
  let apeCount = 0;
  const actMean = mean(actuals.slice(0, n));
  let sst = 0;

  for (let i = 0; i < n; i++) {
    const err = actuals[i] - preds[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    sst += Math.pow(actuals[i] - actMean, 2);
    if (Math.abs(actuals[i]) > 1e-9) {
      apeSum += Math.abs(err / actuals[i]);
      apeCount++;
    }
  }
  const mse = sqSum / n;
  const rmse = Math.sqrt(mse);
  const residualStd = n > 2 ? Math.sqrt(sqSum / (n - 2)) : rmse;
  const r2 = sst > 1e-9 ? 1 - sqSum / sst : 0;
  return {
    mae: absSum / n,
    rmse,
    mape: apeCount > 0 ? (apeSum / apeCount) * 100 : null,
    r2,
    residualStd,
  };
}

/**
 * Simple Linear Trend Forecasting with chronological Train/Test split (no future leakage).
 */
export function runLinearTrendForecast(
  series: { label: string; value: number }[],
  horizon: number,
  testRatio = 0.2
): TimeSeriesModelResult {
  const n = series.length;
  const testSize = Math.max(1, Math.min(Math.floor(n * testRatio), Math.max(1, n - 4)));
  const trainSize = n - testSize;
  const train = series.slice(0, trainSize);
  const test = series.slice(trainSize);

  const fitOLS = (pts: { value: number }[]) => {
    const m = pts.length;
    const xBar = (m - 1) / 2;
    const yBar = mean(pts.map((p) => p.value));
    let num = 0;
    let den = 0;
    for (let i = 0; i < m; i++) {
      num += (i - xBar) * (pts[i].value - yBar);
      den += (i - xBar) * (i - xBar);
    }
    const slope = den > 1e-12 ? num / den : 0;
    const intercept = yBar - slope * xBar;
    return { slope, intercept };
  };

  // Evaluate strictly on chronological holdout test set
  const trainModel = fitOLS(train);
  const testPreds = test.map((_, i) => trainModel.intercept + trainModel.slope * (trainSize + i));
  const metrics = calcMetrics(
    test.map((p) => p.value),
    testPreds
  );

  // Refit on full series for forward horizon
  const fullModel = fitOLS(series);
  const fullResids = series.map((p, i) => p.value - (fullModel.intercept + fullModel.slope * i));
  const sigma =
    n > 2 ? Math.sqrt(fullResids.reduce((a, r) => a + r * r, 0) / (n - 2)) : metrics.residualStd;
  const xBar = (n - 1) / 2;
  const sxx = series.reduce((a, _, i) => a + Math.pow(i - xBar, 2), 0) || 1;

  const points: ForecastPoint[] = [];
  for (let i = 0; i < n; i++) {
    const isTest = i >= trainSize;
    const pred = isTest
      ? trainModel.intercept + trainModel.slope * i
      : fullModel.intercept + fullModel.slope * i;
    points.push({
      index: i,
      label: series[i].label,
      actual: Number(series[i].value.toFixed(3)),
      fitted: Number(pred.toFixed(3)),
      forecast: null,
      lower95: null,
      upper95: null,
      split: isTest ? 'test' : 'train',
    });
  }

  for (let h = 1; h <= horizon; h++) {
    const t = n - 1 + h;
    const fc = fullModel.intercept + fullModel.slope * t;
    const se = sigma * Math.sqrt(1 + 1 / n + Math.pow(t - xBar, 2) / sxx);
    const margin = 1.96 * se;
    points.push({
      index: t,
      label: `F+${h}`,
      actual: null,
      fitted: null,
      forecast: Number(fc.toFixed(3)),
      lower95: Number((fc - margin).toFixed(3)),
      upper95: Number((fc + margin).toFixed(3)),
      split: 'future',
    });
  }

  return {
    method: 'Linear Trend (OLS)',
    horizon,
    trainSize,
    testSize,
    ...metrics,
    points,
    equations: `y_hat(t) = ${fullModel.intercept.toFixed(2)} + (${fullModel.slope.toFixed(3)}) * t`,
    assumptions: [
      'Observations are ordered chronologically with roughly uniform intervals.',
      'The underlying rate of change is approximately linear over time.',
      'No unmodelled structural breaks or sudden external shocks occurred.',
    ],
    limitations: [
      'Does not capture seasonality, cycles, or policy regime shifts.',
      'Prediction intervals widen with forecast horizon and assume roughly normal residuals.',
    ],
  };
}

/**
 * Simple Moving Average Forecasting (chronological train/test).
 */
export function runMovingAverageForecast(
  series: { label: string; value: number }[],
  horizon: number,
  windowSize = 3,
  testRatio = 0.2
): TimeSeriesModelResult {
  const n = series.length;
  const w = Math.max(2, Math.min(windowSize, Math.floor(n / 2)));
  const testSize = Math.max(1, Math.min(Math.floor(n * testRatio), Math.max(1, n - w - 1)));
  const trainSize = n - testSize;

  // One-step-ahead rolling forecast on test set (no future leakage)
  const testPreds: number[] = [];
  for (let i = trainSize; i < n; i++) {
    const slice = series.slice(Math.max(0, i - w), i).map((p) => p.value);
    testPreds.push(mean(slice));
  }
  const metrics = calcMetrics(
    series.slice(trainSize).map((p) => p.value),
    testPreds
  );

  const points: ForecastPoint[] = [];
  for (let i = 0; i < n; i++) {
    const slice = series.slice(Math.max(0, i - w), i).map((p) => p.value);
    const pred = i >= 1 ? mean(slice) : null;
    points.push({
      index: i,
      label: series[i].label,
      actual: Number(series[i].value.toFixed(3)),
      fitted: pred !== null ? Number(pred.toFixed(3)) : null,
      forecast: null,
      lower95: null,
      upper95: null,
      split: i >= trainSize ? 'test' : 'train',
    });
  }

  const buffer = series.map((p) => p.value);
  for (let h = 1; h <= horizon; h++) {
    const fc = mean(buffer.slice(-w));
    buffer.push(fc);
    const margin = 1.96 * metrics.residualStd * Math.sqrt(h);
    points.push({
      index: n - 1 + h,
      label: `F+${h}`,
      actual: null,
      fitted: null,
      forecast: Number(fc.toFixed(3)),
      lower95: Number((fc - margin).toFixed(3)),
      upper95: Number((fc + margin).toFixed(3)),
      split: 'future',
    });
  }

  return {
    method: `Moving Average (window=${w})`,
    horizon,
    trainSize,
    testSize,
    ...metrics,
    points,
    equations: `y_hat(t) = (1/${w}) * sum(y(t-1)...y(t-${w}))`,
    assumptions: [
      'Recent observations are equally informative about near-term levels.',
      'Series has no strong persistent trend or seasonality.',
    ],
    limitations: [
      'Lags behind persistent upward or downward trends.',
      'Multi-step forecasts flatten toward the recent historical mean.',
    ],
  };
}

/**
 * Holt's Linear Exponential Smoothing (captures both level and trend).
 */
export function runExponentialSmoothingForecast(
  series: { label: string; value: number }[],
  horizon: number,
  alpha = 0.4,
  beta = 0.2,
  testRatio = 0.2
): TimeSeriesModelResult {
  const n = series.length;
  const testSize = Math.max(1, Math.min(Math.floor(n * testRatio), Math.max(1, n - 4)));
  const trainSize = n - testSize;

  const fitHolt = (vals: number[]) => {
    let level = vals[0];
    let trend = vals.length > 1 ? vals[1] - vals[0] : 0;
    const fitted: number[] = [level];
    for (let t = 1; t < vals.length; t++) {
      const prevLevel = level;
      fitted.push(level + trend);
      level = alpha * vals[t] + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }
    return { level, trend, fitted };
  };

  const trainFit = fitHolt(series.slice(0, trainSize).map((p) => p.value));
  const testPreds = series
    .slice(trainSize)
    .map((_, i) => trainFit.level + (i + 1) * trainFit.trend);
  const metrics = calcMetrics(
    series.slice(trainSize).map((p) => p.value),
    testPreds
  );

  const fullFit = fitHolt(series.map((p) => p.value));

  const points: ForecastPoint[] = [];
  for (let i = 0; i < n; i++) {
    const isTest = i >= trainSize;
    points.push({
      index: i,
      label: series[i].label,
      actual: Number(series[i].value.toFixed(3)),
      fitted: Number((isTest ? testPreds[i - trainSize] : fullFit.fitted[i]).toFixed(3)),
      forecast: null,
      lower95: null,
      upper95: null,
      split: isTest ? 'test' : 'train',
    });
  }

  for (let h = 1; h <= horizon; h++) {
    const fc = fullFit.level + h * fullFit.trend;
    const margin = 1.96 * metrics.residualStd * Math.sqrt(1 + (h - 1) * alpha * alpha);
    points.push({
      index: n - 1 + h,
      label: `F+${h}`,
      actual: null,
      fitted: null,
      forecast: Number(fc.toFixed(3)),
      lower95: Number((fc - margin).toFixed(3)),
      upper95: Number((fc + margin).toFixed(3)),
      split: 'future',
    });
  }

  return {
    method: `Holt Exponential Smoothing (α=${alpha}, β=${beta})`,
    horizon,
    trainSize,
    testSize,
    ...metrics,
    points,
    equations: `L_t = α·y_t + (1-α)·(L_{t-1}+T_{t-1});  T_t = β·(L_t-L_{t-1}) + (1-β)·T_{t-1}`,
    assumptions: [
      'Recent values carry exponentially higher weight than older observations.',
      'Local trend evolves smoothly without abrupt regime changes.',
    ],
    limitations: [
      'Sensitive to smoothing weights α and β when series is very short.',
      'Does not automatically adjust for seasonal cycles.',
    ],
  };
}

// =====================================================================
// Linear Algebra Helper (Gaussian Elimination with partial pivoting)
// =====================================================================
export function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];

    const div = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

export interface RegressionResult {
  target: string;
  features: string[];
  coefficients: { feature: string; beta: number; stdError: number }[];
  intercept: number;
  trainSize: number;
  testSize: number;
  mae: number;
  rmse: number;
  r2: number;
  predictions: { index: number; actual: number; predicted: number; residual: number }[];
  assumptions: string[];
  limitations: string[];
}

export function runMultipleLinearRegression(
  rows: DataRow[],
  target: string,
  features: string[],
  testRatio = 0.25
): RegressionResult | null {
  const clean: { x: number[]; y: number }[] = [];
  for (const row of rows) {
    const y = parseNumericStrict(row[target] ?? null);
    if (y === null) continue;
    const x: number[] = [];
    let ok = true;
    for (const f of features) {
      const v = parseNumericStrict(row[f] ?? null);
      if (v === null) {
        ok = false;
        break;
      }
      x.push(v);
    }
    if (ok) clean.push({ x, y });
  }

  const p = features.length;
  if (clean.length < p + 4) return null;

  const testSize = Math.max(2, Math.floor(clean.length * testRatio));
  const trainSize = clean.length - testSize;
  const train = clean.slice(0, trainSize);
  const test = clean.slice(trainSize);

  const k = p + 1;
  const XtX: number[][] = Array.from({ length: k }, () => Array(k).fill(0));
  const Xty: number[] = Array(k).fill(0);

  for (const obs of train) {
    const rowVec = [1, ...obs.x];
    for (let i = 0; i < k; i++) {
      Xty[i] += rowVec[i] * obs.y;
      for (let j = 0; j < k; j++) {
        XtX[i][j] += rowVec[i] * rowVec[j];
      }
    }
  }

  // Tiny ridge stabilization (1e-8) prevents singular blow-up on collinear predictors
  for (let i = 1; i < k; i++) XtX[i][i] += 1e-8;

  const beta = solveLinearSystem(XtX, Xty);
  if (!beta) return null;

  const predict = (x: number[]) =>
    beta[0] + x.reduce((acc, v, i) => acc + v * beta[i + 1], 0);

  const trainResids = train.map((o) => o.y - predict(o.x));
  const df = Math.max(1, trainSize - k);
  const sigma2 = trainResids.reduce((a, r) => a + r * r, 0) / df;

  // Approximate diagonal of (X'X)^-1 for SE
  const invDiag = Array.from({ length: k }, (_, i) => {
    const e = Array(k).fill(0);
    e[i] = 1;
    const sol = solveLinearSystem(XtX, e);
    return sol ? Math.max(0, sol[i]) : 0;
  });

  const testPreds = test.map((o) => predict(o.x));
  const metrics = calcMetrics(
    test.map((o) => o.y),
    testPreds
  );

  return {
    target,
    features,
    intercept: beta[0],
    coefficients: features.map((feature, i) => ({
      feature,
      beta: beta[i + 1],
      stdError: Math.sqrt(sigma2 * invDiag[i + 1]),
    })),
    trainSize,
    testSize,
    mae: metrics.mae,
    rmse: metrics.rmse,
    r2: metrics.r2,
    predictions: test.map((o, idx) => ({
      index: idx + 1,
      actual: Number(o.y.toFixed(3)),
      predicted: Number(testPreds[idx].toFixed(3)),
      residual: Number((o.y - testPreds[idx]).toFixed(3)),
    })),
    assumptions: [
      'Linear relationship between predictors and target outcome.',
      'Observations are independent with approximately homoscedastic residuals.',
      'No severe multicollinearity among selected numeric predictors.',
    ],
    limitations: [
      'Regression captures statistical association, not causal impact.',
      'Extrapolating beyond the observed training range can produce unreliable values.',
    ],
  };
}

export interface ClusterResult {
  k: number;
  features: string[];
  centroids: number[][];
  counts: number[];
  assignments: { rowIdx: number; cluster: number; x: number; y: number }[];
  inertia: number;
}

/**
 * Deterministic K-Means clustering on standardized numeric variables.
 */
export function runKMeansClustering(
  rows: DataRow[],
  features: string[],
  k = 3
): ClusterResult | null {
  const valid: { rowIdx: number; vals: number[] }[] = [];
  rows.forEach((row, rowIdx) => {
    const vals: number[] = [];
    for (const f of features) {
      const n = parseNumericStrict(row[f] ?? null);
      if (n === null) return;
      vals.push(n);
    }
    valid.push({ rowIdx, vals });
  });

  const actualK = Math.max(2, Math.min(k, Math.min(8, valid.length - 1)));
  if (valid.length < actualK + 2 || features.length === 0) return null;

  // Standardize z-scores
  const means = features.map((_, j) => mean(valid.map((v) => v.vals[j])));
  const stds = features.map((_, j) => {
    const m = means[j];
    const variance = valid.reduce((a, v) => a + Math.pow(v.vals[j] - m, 2), 0) / valid.length;
    return Math.sqrt(variance) || 1;
  });

  const Z = valid.map((v) => v.vals.map((x, j) => (x - means[j]) / stds[j]));

  // Evenly-spaced deterministic initialization
  let centroids = Array.from({ length: actualK }, (_, c) => {
    const idx = Math.floor((c * Z.length) / actualK);
    return [...Z[idx]];
  });

  const labels = new Array<number>(Z.length).fill(0);

  for (let iter = 0; iter < 30; iter++) {
    let changed = false;
    for (let i = 0; i < Z.length; i++) {
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < actualK; c++) {
        const d = Z[i].reduce((a, v, j) => a + Math.pow(v - centroids[c][j], 2), 0);
        if (d < bestDist) {
          bestDist = d;
          bestC = c;
        }
      }
      if (labels[i] !== bestC) {
        labels[i] = bestC;
        changed = true;
      }
    }

    const sums = Array.from({ length: actualK }, () => Array(features.length).fill(0));
    const counts = Array(actualK).fill(0);
    for (let i = 0; i < Z.length; i++) {
      const c = labels[i];
      counts[c]++;
      for (let j = 0; j < features.length; j++) sums[c][j] += Z[i][j];
    }
    centroids = centroids.map((oldC, c) =>
      counts[c] > 0 ? sums[c].map((s) => s / counts[c]) : oldC
    );
    if (!changed) break;
  }

  let inertia = 0;
  const counts = Array(actualK).fill(0);
  const assignments = valid.map((v, i) => {
    const c = labels[i];
    counts[c]++;
    inertia += Z[i].reduce((a, val, j) => a + Math.pow(val - centroids[c][j], 2), 0);
    return {
      rowIdx: v.rowIdx,
      cluster: c + 1,
      x: v.vals[0],
      y: v.vals[1] ?? v.vals[0],
    };
  });

  // Back-transform centroids to original units for readable interpretation
  const rawCentroids = centroids.map((c) => c.map((z, j) => z * stds[j] + means[j]));

  return {
    k: actualK,
    features,
    centroids: rawCentroids,
    counts,
    assignments,
    inertia,
  };
}

export interface ClassificationResult {
  target: string;
  features: string[];
  classes: string[];
  trainSize: number;
  testSize: number;
  accuracy: number;
  method: string;
  splitRule: string;
  confusion: Record<string, Record<string, number>>;
}

/**
 * Interpretable Decision Tree Stump / 2-Level Gini Classifier or KNN Classifier.
 */
export function runClassificationModel(
  rows: DataRow[],
  target: string,
  features: string[],
  method: 'decision_tree' | 'knn',
  testRatio = 0.25
): ClassificationResult | null {
  const clean: { x: number[]; y: string }[] = [];
  for (const row of rows) {
    const rawY = row[target];
    if (rawY === null || rawY === undefined || String(rawY).trim() === '') continue;
    const x: number[] = [];
    let ok = true;
    for (const f of features) {
      const n = parseNumericStrict(row[f] ?? null);
      if (n === null) {
        ok = false;
        break;
      }
      x.push(n);
    }
    if (ok) clean.push({ x, y: String(rawY).trim() });
  }

  if (clean.length < 8 || features.length === 0) return null;
  const classes = Array.from(new Set(clean.map((c) => c.y))).sort();
  if (classes.length < 2) return null;

  const testSize = Math.max(2, Math.floor(clean.length * testRatio));
  const trainSize = clean.length - testSize;
  const train = clean.slice(0, trainSize);
  const test = clean.slice(trainSize);

  const majority = (items: { y: string }[]) => {
    const freq = new Map<string, number>();
    for (const it of items) freq.set(it.y, (freq.get(it.y) ?? 0) + 1);
    return Array.from(freq.entries()).sort((a, b) => b[1] - a[1])[0][0];
  };

  const gini = (items: { y: string }[]) => {
    if (items.length === 0) return 0;
    const freq = new Map<string, number>();
    for (const it of items) freq.set(it.y, (freq.get(it.y) ?? 0) + 1);
    let sumSq = 0;
    for (const c of freq.values()) {
      const p = c / items.length;
      sumSq += p * p;
    }
    return 1 - sumSq;
  };

  let splitRule = 'k=3 Euclidean Nearest Neighbors';
  let predictFn: (x: number[]) => string;

  if (method === 'decision_tree') {
    let bestFeature = 0;
    let bestThreshold = 0;
    let bestScore = Infinity;
    let leftClass = classes[0];
    let rightClass = classes[0];

    for (let f = 0; f < features.length; f++) {
      const vals = Array.from(new Set(train.map((t) => t.x[f]))).sort((a, b) => a - b);
      for (let i = 0; i < vals.length - 1; i++) {
        const thresh = (vals[i] + vals[i + 1]) / 2;
        const left = train.filter((t) => t.x[f] <= thresh);
        const right = train.filter((t) => t.x[f] > thresh);
        if (left.length === 0 || right.length === 0) continue;
        const score = (left.length * gini(left) + right.length * gini(right)) / train.length;
        if (score < bestScore) {
          bestScore = score;
          bestFeature = f;
          bestThreshold = thresh;
          leftClass = majority(left);
          rightClass = majority(right);
        }
      }
    }

    splitRule = `If ${features[bestFeature]} <= ${bestThreshold.toFixed(2)} → "${leftClass}", else → "${rightClass}"`;
    predictFn = (x) => (x[bestFeature] <= bestThreshold ? leftClass : rightClass);
  } else {
    const k = Math.min(3, Math.max(1, train.length - 1));
    const means = features.map((_, j) => mean(train.map((t) => t.x[j])));
    const stds = features.map((_, j) => {
      const variance = train.reduce((a, t) => a + Math.pow(t.x[j] - means[j], 2), 0) / train.length;
      return Math.sqrt(variance) || 1;
    });
    predictFn = (x) => {
      const ranked = train
        .map((t) => ({
          y: t.y,
          d: x.reduce((a, v, j) => a + Math.pow((v - t.x[j]) / stds[j], 2), 0),
        }))
        .sort((a, b) => a.d - b.d)
        .slice(0, k);
      return majority(ranked);
    };
  }

  const confusion: Record<string, Record<string, number>> = {};
  for (const actual of classes) {
    confusion[actual] = {};
    for (const pred of classes) confusion[actual][pred] = 0;
  }

  let correct = 0;
  for (const obs of test) {
    const pred = predictFn(obs.x);
    confusion[obs.y][pred] = (confusion[obs.y][pred] ?? 0) + 1;
    if (pred === obs.y) correct++;
  }

  return {
    target,
    features,
    classes,
    trainSize,
    testSize,
    accuracy: (correct / test.length) * 100,
    method: method === 'decision_tree' ? 'Decision Tree Classifier (Gini)' : 'K-Nearest Neighbors (k=3)',
    splitRule,
    confusion,
  };
}
