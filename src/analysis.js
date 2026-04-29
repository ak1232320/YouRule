// Аналитический слой: OLS-регрессия и k-means.
// Чистые функции: вход — массив респондентов, выход — структура с результатами.

import { mulberry32 } from './rng.js';

// ---------- Линейная алгебра, минимально достаточная ----------

function transpose(A) {
  return A[0].map((_, j) => A.map(row => row[j]));
}

function matmul(A, B) {
  const m = A.length, n = B[0].length, p = B.length;
  const C = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += A[i][k] * B[k][j];
      C[i][j] = s;
    }
  }
  return C;
}

// Gauss-Jordan для квадратной матрицы.
function invert(M) {
  const n = M.length;
  const A = M.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  ]);
  for (let i = 0; i < n; i++) {
    let pivot = A[i][i];
    if (Math.abs(pivot) < 1e-12) {
      let swap = -1;
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > 1e-12) { swap = k; break; }
      }
      if (swap === -1) throw new Error('Singular matrix in OLS');
      [A[i], A[swap]] = [A[swap], A[i]];
      pivot = A[i][i];
    }
    for (let j = 0; j < 2 * n; j++) A[i][j] /= pivot;
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = A[k][i];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) A[k][j] -= f * A[i][j];
    }
  }
  return A.map(row => row.slice(n));
}

// ---------- OLS ----------

// X: n×p, y: длины n. Возвращает β, SE, t, R², σ².
export function ols(X, y) {
  const n = y.length;
  const p = X[0].length;
  const Xt = transpose(X);
  const XtX = matmul(Xt, X);
  const XtXinv = invert(XtX);
  const Xty = matmul(Xt, y.map(v => [v]));
  const beta = matmul(XtXinv, Xty).map(r => r[0]);

  const yhat = X.map(row => row.reduce((s, x, i) => s + x * beta[i], 0));
  const resid = y.map((v, i) => v - yhat[i]);
  const rss = resid.reduce((s, r) => s + r * r, 0);
  const ym = y.reduce((s, v) => s + v, 0) / n;
  const tss = y.reduce((s, v) => s + (v - ym) ** 2, 0);
  const r2 = tss > 0 ? 1 - rss / tss : NaN;
  const sigma2 = rss / Math.max(1, n - p);
  const se = XtXinv.map((row, i) => Math.sqrt(Math.max(0, sigma2 * row[i])));
  const t = beta.map((b, i) => se[i] > 0 ? b / se[i] : NaN);

  return { beta, se, t, r2, n, p, sigma2 };
}

// Спецификация §6 Приложения 3:
// Trust = γ₀ + γ₁·Experience + γ₂·Activity + γ₃·(Experience × Activity) + ε
// Гипотеза H₁: γ₃ ≠ 0 — активные сильнее реагируют установкой на одинаковый опыт.
export function regressTrust(respondents) {
  const X = respondents.map(r => [1, r.experience, r.activity, r.experience * r.activity]);
  const y = respondents.map(r => r.trust);
  const fit = ols(X, y);
  return {
    ...fit,
    coefNames: ['γ₀ (intercept)', 'γ₁ (Experience)', 'γ₂ (Activity)', 'γ₃ (Exp × Act)']
  };
}

// ---------- k-means ----------

function distSq(a, b) {
  let s = 0;
  for (let j = 0; j < a.length; j++) {
    const d = a[j] - b[j];
    s += d * d;
  }
  return s;
}

// k-means++ инициализация — детерминированная при заданном rng.
function initPP(points, k, rng) {
  const n = points.length;
  const centers = [points[Math.floor(rng() * n)].slice()];
  for (let c = 1; c < k; c++) {
    const dists = points.map(p => {
      let m = Infinity;
      for (const ce of centers) {
        const d = distSq(p, ce);
        if (d < m) m = d;
      }
      return m;
    });
    const total = dists.reduce((s, x) => s + x, 0);
    if (total === 0) { centers.push(points[Math.floor(rng() * n)].slice()); continue; }
    let r = rng() * total;
    let idx = n - 1;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) { idx = i; break; }
    }
    centers.push(points[idx].slice());
  }
  return centers;
}

function lloyd(points, centers, maxIter) {
  const n = points.length, d = points[0].length, k = centers.length;
  const labels = new Array(n).fill(0);
  for (let it = 0; it < maxIter; it++) {
    // assign
    for (let i = 0; i < n; i++) {
      let best = 0, bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = distSq(points[i], centers[c]);
        if (dd < bestD) { bestD = dd; best = c; }
      }
      labels[i] = best;
    }
    // update
    const newCenters = Array.from({ length: k }, () => new Array(d).fill(0));
    const counts = new Array(k).fill(0);
    for (let i = 0; i < n; i++) {
      counts[labels[i]]++;
      for (let j = 0; j < d; j++) newCenters[labels[i]][j] += points[i][j];
    }
    let moved = 0;
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) newCenters[c][j] /= counts[c];
      } else {
        // мёртвый кластер — оставляем старый центр
        newCenters[c] = centers[c].slice();
      }
      for (let j = 0; j < d; j++) moved += Math.abs(newCenters[c][j] - centers[c][j]);
    }
    centers = newCenters;
    if (moved < 1e-6) break;
  }
  let inertia = 0;
  for (let i = 0; i < n; i++) inertia += distSq(points[i], centers[labels[i]]);
  return { labels, centers, inertia };
}

export function kmeans(points, k = 4, { maxIter = 50, restarts = 5, seed = 1 } = {}) {
  const rng = mulberry32(seed);
  let best = null;
  for (let r = 0; r < restarts; r++) {
    const init = initPP(points, k, rng);
    const res = lloyd(points, init, maxIter);
    if (!best || res.inertia < best.inertia) best = res;
  }
  return best;
}

// Удобная обёртка для нашего кейса: кластеризуем по z-нормированным
// (Experience, Trust, Activity), даём каждому кластеру семантический ярлык.
export function clusterRespondents(respondents, k = 4) {
  const exps = respondents.map(r => r.experience);
  const trs  = respondents.map(r => r.trust);
  const acts = respondents.map(r => r.activity);
  const zScale = (xs) => {
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const v = xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length;
    const sd = Math.sqrt(v) || 1;
    return [m, sd];
  };
  const [muE, sdE] = zScale(exps);
  const [muT, sdT] = zScale(trs);
  const [muA, sdA] = zScale(acts);
  const points = respondents.map(r => [
    (r.experience - muE) / sdE,
    (r.trust      - muT) / sdT,
    (r.activity   - muA) / sdA
  ]);
  const km = kmeans(points, k, { restarts: 5, seed: 17 });

  // Денормализуем центры обратно в исходные шкалы для интерпретации.
  const centersOriginal = km.centers.map(c => ({
    experience: c[0] * sdE + muE,
    experienceDisplay: Math.max(1, Math.min(5, 3 + c[0] * sdE + muE)),
    trust:      c[1] * sdT + muT,
    activity:   c[2] * sdA + muA
  }));

  const sizes = new Array(k).fill(0);
  for (const lbl of km.labels) sizes[lbl]++;

  return {
    labels: km.labels,
    centers: centersOriginal,
    sizes,
    inertia: km.inertia
  };
}
