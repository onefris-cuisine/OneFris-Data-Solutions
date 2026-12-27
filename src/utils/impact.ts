import type { DataRow } from '../types';
import { parseNumericStrict } from './dataProcessing';
import { solveLinearSystem } from './predictive';

function mean(arr: number[]): number {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

function variance(arr: number[]): number {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return arr.reduce((a, v) => a + Math.pow(v - m, 2), 0) / (arr.length - 1);
}

/** Standard normal CDF approximation (Abramowitz & Stegun 7.1.26) */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp((-z * z) / 2);
  const p =
    d *
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

export function twoSidedPValue(tStat: number): number {
  if (!Number.isFinite(tStat)) return 1;
  return 2 * (1 - normalCdf(Math.abs(tStat)));
}

function parseBinaryTreatment(val: unknown, treatedValue: string): 0 | 1 | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().toLowerCase();
  const target = treatedValue.trim().toLowerCase();
  if (s === '') return null;
  return s === target ? 1 : 0;
}

export interface EstimateSummary {
  method: string;
  estimate: number;
  stdError: number;
  tStat: number;
  pValue: number;
  ciLower: number;
  ciUpper: number;
  nTreated: number;
  nControl: number;
  assumptions: string[];
  warnings: string[];
  details: Record<string, number | string>;
}

/**
 * 1. Pre / Post Comparison (simple difference in means).
 */
export function runPrePostComparison(
  rows: DataRow[],
  outcomeVar: string,
  periodVar: string,
  postValue: string
): EstimateSummary | null {
  const pre: number[] = [];
  const post: number[] = [];
  for (const r of rows) {
    const y = parseNumericStrict(r[outcomeVar] ?? null);
    const p = parseBinaryTreatment(r[periodVar], postValue);
    if (y === null || p === null) continue;
    if (p === 1) post.push(y);
    else pre.push(y);
  }
  if (pre.length < 2 || post.length < 2) return null;
  const mPre = mean(pre);
  const mPost = mean(post);
  const diff = mPost - mPre;
  const se = Math.sqrt(variance(post) / post.length + variance(pre) / pre.length);
  const tStat = se > 1e-12 ? diff / se : 0;
  const pValue = twoSidedPValue(tStat);

  return {
    method: 'Pre / Post Mean Comparison',
    estimate: diff,
    stdError: se,
    tStat,
    pValue,
    ciLower: diff - 1.96 * se,
    ciUpper: diff + 1.96 * se,
    nTreated: post.length,
    nControl: pre.length,
    assumptions: [
      'No external secular trend or confounding event occurred between baseline and follow-up.',
    ],
    warnings: [
      'Simple pre/post comparisons CANNOT isolate causal programme impact on their own. Consider Difference-in-Differences with a valid comparison group.',
    ],
    details: {
      baselineMean: mPre,
      followupMean: mPost,
      pctChange: Math.abs(mPre) > 1e-9 ? ((mPost - mPre) / mPre) * 100 : 0,
    },
  };
}

/**
 * 2. Difference-in-Differences (2x2 DiD).
 */
export function runDifferenceInDifferences(
  rows: DataRow[],
  outcomeVar: string,
  treatmentVar: string,
  treatedValue: string,
  periodVar: string,
  postValue: string
): EstimateSummary | null {
  const g00: number[] = []; // control pre
  const g01: number[] = []; // control post
  const g10: number[] = []; // treated pre
  const g11: number[] = []; // treated post

  for (const r of rows) {
    const y = parseNumericStrict(r[outcomeVar] ?? null);
    const t = parseBinaryTreatment(r[treatmentVar], treatedValue);
    const p = parseBinaryTreatment(r[periodVar], postValue);
    if (y === null || t === null || p === null) continue;
    if (t === 0 && p === 0) g00.push(y);
    if (t === 0 && p === 1) g01.push(y);
    if (t === 1 && p === 0) g10.push(y);
    if (t === 1 && p === 1) g11.push(y);
  }

  if (g00.length < 2 || g01.length < 2 || g10.length < 2 || g11.length < 2) {
    return null;
  }

  const m00 = mean(g00);
  const m01 = mean(g01);
  const m10 = mean(g10);
  const m11 = mean(g11);

  const did = m11 - m10 - (m01 - m00);
  const se = Math.sqrt(
    variance(g00) / g00.length +
      variance(g01) / g01.length +
      variance(g10) / g10.length +
      variance(g11) / g11.length
  );
  const tStat = se > 1e-12 ? did / se : 0;
  const pValue = twoSidedPValue(tStat);

  return {
    method: 'Difference-in-Differences (2×2 DiD)',
    estimate: did,
    stdError: se,
    tStat,
    pValue,
    ciLower: did - 1.96 * se,
    ciUpper: did + 1.96 * se,
    nTreated: g10.length + g11.length,
    nControl: g00.length + g01.length,
    assumptions: [
      'Parallel trends: in the absence of treatment, treated and comparison groups would follow the same outcome trajectory.',
      'No spillover effects between treated and comparison units (SUTVA).',
      'No anticipation effects before the intervention starts.',
    ],
    warnings: [
      'Parallel trends cannot be verified from a single baseline and follow-up period alone; check pre-treatment waves if available.',
    ],
    details: {
      treatedPreMean: m10,
      treatedPostMean: m11,
      controlPreMean: m00,
      controlPostMean: m01,
      treatedChange: m11 - m10,
      controlChange: m01 - m00,
    },
  };
}

/** Logistic regression propensity score fitting via damped gradient descent / Newton */
function fitPropensityScores(X: number[][], T: number[]): number[] {
  const n = X.length;
  const p = X[0].length;
  // Standardize features
  const means = Array.from({ length: p }, (_, j) => mean(X.map((r) => r[j])));
  const stds = Array.from({ length: p }, (_, j) => {
    const m = means[j];
    return Math.sqrt(X.reduce((a, r) => a + Math.pow(r[j] - m, 2), 0) / n) || 1;
  });
  const Z = X.map((r) => [1, ...r.map((v, j) => (v - means[j]) / stds[j])]);
  const w = Array(p + 1).fill(0);

  const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-25, Math.min(25, z))));

  for (let iter = 0; iter < 120; iter++) {
    const grad = Array(p + 1).fill(0);
    for (let i = 0; i < n; i++) {
      const z = Z[i].reduce((a, v, j) => a + v * w[j], 0);
      const err = sigmoid(z) - T[i];
      for (let j = 0; j < p + 1; j++) grad[j] += err * Z[i][j];
    }
    const lr = 0.25 / n;
    for (let j = 0; j < p + 1; j++) {
      const penalty = j === 0 ? 0 : 0.01 * w[j];
      w[j] -= lr * (grad[j] + penalty);
    }
  }

  return Z.map((r) => {
    const pHat = sigmoid(r.reduce((a, v, j) => a + v * w[j], 0));
    return Math.max(0.03, Math.min(0.97, pHat));
  });
}

export interface BalanceRow {
  covariate: string;
  treatedMeanBefore: number;
  controlMeanBefore: number;
  smdBefore: number;
  smdAfter: number;
}

export interface PsmIpwResult {
  psm: EstimateSummary;
  ipw: EstimateSummary;
  balance: BalanceRow[];
}

/**
 * 3 & 4. Propensity Score Matching (ATT) + Inverse Probability Weighting (ATE) + Balance Table.
 */
export function runPsmAndIpw(
  rows: DataRow[],
  outcomeVar: string,
  treatmentVar: string,
  treatedValue: string,
  covariates: string[]
): PsmIpwResult | null {
  const obs: { y: number; t: 0 | 1; x: number[] }[] = [];
  for (const r of rows) {
    const y = parseNumericStrict(r[outcomeVar] ?? null);
    const t = parseBinaryTreatment(r[treatmentVar], treatedValue);
    if (y === null || t === null) continue;
    const x: number[] = [];
    let ok = true;
    for (const c of covariates) {
      const v = parseNumericStrict(r[c] ?? null);
      if (v === null) {
        ok = false;
        break;
      }
      x.push(v);
    }
    if (ok) obs.push({ y, t, x });
  }

  const treatedIdx = obs.map((o, i) => (o.t === 1 ? i : -1)).filter((i) => i >= 0);
  const controlIdx = obs.map((o, i) => (o.t === 0 ? i : -1)).filter((i) => i >= 0);
  if (treatedIdx.length < 3 || controlIdx.length < 3 || covariates.length === 0) return null;

  const scores = fitPropensityScores(
    obs.map((o) => o.x),
    obs.map((o) => o.t)
  );

  // Nearest-neighbor matching (1:1 with replacement on propensity score)
  const diffs: number[] = [];
  const matchedControlIdx: number[] = [];
  for (const ti of treatedIdx) {
    const psT = scores[ti];
    let bestCi = controlIdx[0];
    let bestGap = Infinity;
    for (const ci of controlIdx) {
      const gap = Math.abs(psT - scores[ci]);
      if (gap < bestGap) {
        bestGap = gap;
        bestCi = ci;
      }
    }
    matchedControlIdx.push(bestCi);
    diffs.push(obs[ti].y - obs[bestCi].y);
  }

  const att = mean(diffs);
  const attSe = Math.sqrt(variance(diffs) / diffs.length);
  const attT = attSe > 1e-12 ? att / attSe : 0;

  // IPW Hajek stabilized ATE estimator
  let w1y = 0,
    w1 = 0,
    w0y = 0,
    w0 = 0;
  for (let i = 0; i < obs.length; i++) {
    const ps = scores[i];
    if (obs[i].t === 1) {
      const weight = 1 / ps;
      w1y += weight * obs[i].y;
      w1 += weight;
    } else {
      const weight = 1 / (1 - ps);
      w0y += weight * obs[i].y;
      w0 += weight;
    }
  }
  const mu1 = w1y / (w1 || 1);
  const mu0 = w0y / (w0 || 1);
  const ate = mu1 - mu0;

  // Influence function SE for IPW
  const infVals = obs.map((o, i) => {
    const ps = scores[i];
    const term =
      o.t === 1
        ? (o.y - mu1) / ps
        : -(o.y - mu0) / (1 - ps);
    return term;
  });
  const ipwSe = Math.sqrt(variance(infVals) / obs.length);
  const ipwT = ipwSe > 1e-12 ? ate / ipwSe : 0;

  // Covariate Balance Table (Standardized Mean Difference before & after matching)
  const balance: BalanceRow[] = covariates.map((cov, j) => {
    const tBefore = treatedIdx.map((i) => obs[i].x[j]);
    const cBefore = controlIdx.map((i) => obs[i].x[j]);
    const cAfter = matchedControlIdx.map((i) => obs[i].x[j]);
    const mt = mean(tBefore);
    const mc = mean(cBefore);
    const mca = mean(cAfter);
    const pooledSd = Math.sqrt((variance(tBefore) + variance(cBefore)) / 2) || 1;
    return {
      covariate: cov,
      treatedMeanBefore: mt,
      controlMeanBefore: mc,
      smdBefore: Math.abs(mt - mc) / pooledSd,
      smdAfter: Math.abs(mt - mca) / pooledSd,
    };
  });

  const avgSmdAfter = mean(balance.map((b) => b.smdAfter));
  const warnings: string[] = [
    'Matching and weighting address observable confounders only; unobserved confounding may still bias estimates.',
  ];
  if (avgSmdAfter > 0.15) {
    warnings.push(
      `Post-matching mean SMD is ${avgSmdAfter.toFixed(2)} (> 0.15). Consider inspecting overlap or adding covariates.`
    );
  }

  return {
    psm: {
      method: 'Propensity Score Matching (1:1 Nearest Neighbor, ATT)',
      estimate: att,
      stdError: attSe,
      tStat: attT,
      pValue: twoSidedPValue(attT),
      ciLower: att - 1.96 * attSe,
      ciUpper: att + 1.96 * attSe,
      nTreated: treatedIdx.length,
      nControl: matchedControlIdx.length,
      assumptions: [
        'Conditional independence (unconfoundedness): treatment assignment is independent of potential outcomes given observed covariates.',
        'Common support (positivity): every unit has a positive probability of treatment and control.',
      ],
      warnings,
      details: {
        avgSmdBefore: mean(balance.map((b) => b.smdBefore)),
        avgSmdAfter,
      },
    },
    ipw: {
      method: 'Inverse Probability Weighting (Hajek, ATE)',
      estimate: ate,
      stdError: ipwSe,
      tStat: ipwT,
      pValue: twoSidedPValue(ipwT),
      ciLower: ate - 1.96 * ipwSe,
      ciUpper: ate + 1.96 * ipwSe,
      nTreated: treatedIdx.length,
      nControl: controlIdx.length,
      assumptions: [
        'Propensity scores are correctly specified and bounded away from 0 and 1.',
        'No unmeasured confounding exists between treatment and outcome.',
      ],
      warnings,
      details: {
        weightedTreatedMean: mu1,
        weightedControlMean: mu0,
      },
    },
    balance,
  };
}

/**
 * 5. Sharp Regression Discontinuity Design (local linear estimation around cutoff).
 */
export function runSharpRdd(
  rows: DataRow[],
  outcomeVar: string,
  runningVar: string,
  cutoff: number,
  bandwidth: number
): EstimateSummary | null {
  const obs: { x: number; y: number }[] = [];
  for (const r of rows) {
    const x = parseNumericStrict(r[runningVar] ?? null);
    const y = parseNumericStrict(r[outcomeVar] ?? null);
    if (x === null || y === null) continue;
    if (Math.abs(x - cutoff) <= bandwidth) obs.push({ x: x - cutoff, y });
  }

  const below = obs.filter((o) => o.x < 0);
  const above = obs.filter((o) => o.x >= 0);
  if (below.length < 4 || above.length < 4) return null;

  // OLS: y = b0 + tau*D + b1*x + b2*(D*x)
  const XtX = Array.from({ length: 4 }, () => Array(4).fill(0));
  const Xty = Array(4).fill(0);
  for (const o of obs) {
    const D = o.x >= 0 ? 1 : 0;
    const vec = [1, D, o.x, D * o.x];
    for (let i = 0; i < 4; i++) {
      Xty[i] += vec[i] * o.y;
      for (let j = 0; j < 4; j++) XtX[i][j] += vec[i] * vec[j];
    }
  }
  const beta = solveLinearSystem(XtX, Xty);
  if (!beta) return null;

  const resids = obs.map((o) => {
    const D = o.x >= 0 ? 1 : 0;
    return o.y - (beta[0] + beta[1] * D + beta[2] * o.x + beta[3] * D * o.x);
  });
  const sigma2 = resids.reduce((a, r) => a + r * r, 0) / Math.max(1, obs.length - 4);
  const e1 = [0, 1, 0, 0];
  const invCol = solveLinearSystem(XtX, e1);
  const tauSe = invCol ? Math.sqrt(Math.max(0, sigma2 * invCol[1])) : NaN;
  const tau = beta[1];
  const tStat = tauSe > 1e-12 ? tau / tauSe : 0;

  return {
    method: `Sharp RDD (bandwidth=${bandwidth})`,
    estimate: tau,
    stdError: tauSe,
    tStat,
    pValue: twoSidedPValue(tStat),
    ciLower: tau - 1.96 * tauSe,
    ciUpper: tau + 1.96 * tauSe,
    nTreated: above.length,
    nControl: below.length,
    assumptions: [
      'Continuity: potential outcomes evolve smoothly across the cutoff in the absence of treatment.',
      'No precise manipulation of the running variable around the threshold.',
    ],
    warnings: [
      'Estimate represents a Local Average Treatment Effect (LATE) strictly at the cutoff. Test alternative bandwidths for sensitivity.',
    ],
    details: {
      cutoff,
      bandwidth,
      interceptLeft: beta[0],
      interceptRight: beta[0] + beta[1],
    },
  };
}

/**
 * 6. Subgroup Heterogeneity Analysis (difference in means by subgroup).
 */
export function runHeterogeneityAnalysis(
  rows: DataRow[],
  outcomeVar: string,
  treatmentVar: string,
  treatedValue: string,
  subgroupVar: string
): { group: string; nTreated: number; nControl: number; diff: number; se: number; pValue: number }[] {
  const buckets = new Map<string, { t: number[]; c: number[] }>();
  for (const r of rows) {
    const y = parseNumericStrict(r[outcomeVar] ?? null);
    const t = parseBinaryTreatment(r[treatmentVar], treatedValue);
    const gRaw = r[subgroupVar];
    if (y === null || t === null || gRaw === null || gRaw === undefined) continue;
    const g = String(gRaw).trim();
    if (!buckets.has(g)) buckets.set(g, { t: [], c: [] });
    if (t === 1) buckets.get(g)!.t.push(y);
    else buckets.get(g)!.c.push(y);
  }

  return Array.from(buckets.entries())
    .filter(([, b]) => b.t.length >= 2 && b.c.length >= 2)
    .map(([group, b]) => {
      const diff = mean(b.t) - mean(b.c);
      const se = Math.sqrt(variance(b.t) / b.t.length + variance(b.c) / b.c.length);
      return {
        group,
        nTreated: b.t.length,
        nControl: b.c.length,
        diff,
        se,
        pValue: twoSidedPValue(se > 1e-12 ? diff / se : 0),
      };
    });
}
