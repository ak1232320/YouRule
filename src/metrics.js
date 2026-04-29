// Расчёт метрик. Все формулы — из docs/metrics_appendix.docx (Приложение 3).
// Каждая функция помечена ссылкой на раздел.

function mean(xs) {
  if (xs.length === 0) return NaN;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function variance(xs) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return xs.reduce((s, x) => s + (x - m) * (x - m), 0) / (xs.length - 1);
}

function corr(xs, ys) {
  const n = xs.length;
  if (n < 2) return NaN;
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    dx += (xs[i] - mx) ** 2;
    dy += (ys[i] - my) ** 2;
  }
  return num / (Math.sqrt(dx) * Math.sqrt(dy) || 1);
}

export function compute(respondents) {
  const A = respondents.filter(r => r.d1 === 1);   // активная подвыборка
  const S = respondents.filter(r => r.d1 === 0);   // спящая подвыборка

  // §2.1, §2.2 — μ_CSAT, μ_CES (полная выборка)
  const muCSAT = mean(respondents.map(r => r.csat));
  const muCES  = mean(respondents.map(r => r.ces));
  // §2.3 — μ_EDS, диапазон [-4, +4]
  const muEDS  = mean(respondents.map(r => r.eds));

  // §3.3 — Trust composite (полная выборка), [1, 5]
  const muTrust = mean(respondents.map(r => r.trust));

  // §3.4 — Activity index, [0, 12]
  const muActivity = mean(respondents.map(r => r.activity));

  // §2.4 — SRI = μ_D3(A) − μ_CSAT(S)
  const sri = (A.length > 0 && S.length > 0)
    ? mean(A.map(r => r.active.d3)) - mean(S.map(r => r.csat))
    : NaN;

  // §4.1 — CFSens = μ_DC2(A)
  const cfSens = A.length > 0 ? mean(A.map(r => r.active.dc2)) : NaN;

  // §4.3 — Δ_attr = μ_DC1(A_resolved) − μ_DC1(A_unresolved)
  const Aresolved   = A.filter(r => r.active.d2.isResolved === 1);
  const Aunresolved = A.filter(r => r.active.d2.isResolved === 0);
  const deltaAttr = (Aresolved.length > 0 && Aunresolved.length > 0)
    ? mean(Aresolved.map(r => r.active.dc1)) - mean(Aunresolved.map(r => r.active.dc1))
    : NaN;

  // §4.2 — β-веса виньетки. Closed-form OLS на сбалансированной 2×2.
  // Регрессия на S: V1 = β0 + β1·Format + β2·Heard + β3·(Format×Heard).
  const cell = (f, h) => S.filter(r => r.sleeping.format === f && r.sleeping.heard === h)
                          .map(r => r.sleeping.v1);
  const m00 = mean(cell(0, 0));
  const m10 = mean(cell(1, 0));
  const m01 = mean(cell(0, 1));
  const m11 = mean(cell(1, 1));
  const beta0 = m00;
  const betaFormat = m10 - m00;
  const betaHeard  = m01 - m00;
  const betaInter  = m11 - m00 - betaFormat - betaHeard;

  // α-Кронбаха для F1.1, F1.2, F1.3 — порог ≥ 0.7 (контроль качества).
  const f1cols = [respondents.map(r => r.f1_1), respondents.map(r => r.f1_2), respondents.map(r => r.f1_3)];
  const k = f1cols.length;
  const sumVar = f1cols.reduce((s, col) => s + variance(col), 0);
  const totVar = variance(respondents.map(r => r.f1_1 + r.f1_2 + r.f1_3));
  const alpha = totVar > 0 ? (k / (k - 1)) * (1 - sumVar / totVar) : NaN;

  // Корреляция CSAT × CES — диагностика, ожидаемое окно [0.4, 0.85].
  const corrCsatCes = corr(respondents.map(r => r.csat), respondents.map(r => r.ces));

  // Сегменты активности по порогам §3.4.
  const tier = (a) => a <= 2 ? 'sleeping' : (a <= 6 ? 'regular' : 'active');
  const tiers = respondents.map(r => tier(r.activity));
  const tierCounts = {
    sleeping: tiers.filter(t => t === 'sleeping').length,
    regular:  tiers.filter(t => t === 'regular').length,
    active:   tiers.filter(t => t === 'active').length
  };

  // Exit Intent — отдельная переменная (§5.2).
  const exitIntent = mean(respondents.map(r => r.f1_4));

  return {
    n: respondents.length,
    nA: A.length,
    nS: S.length,
    muCSAT, muCES, muEDS, muTrust, muActivity,
    sri, cfSens, deltaAttr,
    beta0, betaFormat, betaHeard, betaInter,
    alpha, corrCsatCes,
    tierCounts,
    exitIntent
  };
}
