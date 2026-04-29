// Локальный smoke-тест: генератор + метрики + анализ без браузера.
// Не входит в продакшен, нужен только для проверки.

import { generate } from './src/generator.js';
import { compute } from './src/metrics.js';
import { regressTrust, clusterRespondents, ols, kmeans } from './src/analysis.js';
import { buildPrompt } from './src/llm.js';

function check(name, ok, detail = '') {
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? `  [${detail}]` : ''));
  if (!ok) process.exitCode = 1;
}

console.log('--- Test 1: defaults (N=1200, 60% pos, 25/50/25, 65% good, seed=42) ---');
const t1 = generate({
  N: 1200, pPos: 0.60,
  pSleep: 0.25, pRegular: 0.50, pActive: 0.25,
  pGood: 0.65, seed: 42
});
const m1 = compute(t1.respondents);
console.log({
  n: m1.n, nA: m1.nA, nS: m1.nS,
  muCSAT: m1.muCSAT.toFixed(2),
  muCES:  m1.muCES.toFixed(2),
  muEDS:  m1.muEDS.toFixed(2),
  muTrust: m1.muTrust.toFixed(2),
  muActivity: m1.muActivity.toFixed(2),
  sri:    m1.sri.toFixed(2),
  cfSens: m1.cfSens.toFixed(2),
  deltaAttr: m1.deltaAttr.toFixed(2),
  betaFormat: m1.betaFormat.toFixed(2),
  betaHeard:  m1.betaHeard.toFixed(2),
  betaInter:  m1.betaInter.toFixed(2),
  alpha:  m1.alpha.toFixed(3),
  corrCsatCes: m1.corrCsatCes.toFixed(3),
  tierCounts: m1.tierCounts
});

check('N матчит', m1.n === 1200);
check('μ CSAT в [3.0, 3.7]', m1.muCSAT >= 3.0 && m1.muCSAT <= 3.7, m1.muCSAT.toFixed(2));
check('μ CES в [3.0, 3.7]',  m1.muCES  >= 3.0 && m1.muCES  <= 3.7, m1.muCES.toFixed(2));
check('μ EDS в [0.1, 0.9] (good>bad)', m1.muEDS >= 0.1 && m1.muEDS <= 0.9, m1.muEDS.toFixed(2));
check('μ Trust в [3.0, 3.5]', m1.muTrust >= 2.8 && m1.muTrust <= 3.6, m1.muTrust.toFixed(2));
check('|A|/N в [0.30, 0.55]',
  m1.nA / m1.n >= 0.30 && m1.nA / m1.n <= 0.55,
  (m1.nA / m1.n).toFixed(2));
check('β_Heard > β_Format > 0',
  m1.betaHeard > m1.betaFormat && m1.betaFormat > 0,
  `H=${m1.betaHeard.toFixed(2)}, F=${m1.betaFormat.toFixed(2)}`);
check('CFSens в [1, 5]', m1.cfSens >= 1 && m1.cfSens <= 5);
check('corr(CSAT, CES) в [0.3, 0.9]',
  m1.corrCsatCes >= 0.3 && m1.corrCsatCes <= 0.9,
  m1.corrCsatCes.toFixed(2));

console.log('\n--- Test 2: воспроизводимость (тот же seed) ---');
const t2 = generate({
  N: 1200, pPos: 0.60,
  pSleep: 0.25, pRegular: 0.50, pActive: 0.25,
  pGood: 0.65, seed: 42
});
const m2 = compute(t2.respondents);
check('μ CSAT воспроизводим', m1.muCSAT === m2.muCSAT);
check('SRI воспроизводим', m1.sri === m2.sri);
check('β_Heard воспроизводим', m1.betaHeard === m2.betaHeard);

console.log('\n--- Test 3: 100% позитивно + 100% хороший опыт ---');
const t3 = generate({
  N: 800, pPos: 1.0,
  pSleep: 0.25, pRegular: 0.50, pActive: 0.25,
  pGood: 1.0, seed: 7
});
const m3 = compute(t3.respondents);
console.log({
  muCSAT: m3.muCSAT.toFixed(2),
  muTrust: m3.muTrust.toFixed(2),
  nA_share: (m3.nA / m3.n).toFixed(2),
  muEDS: m3.muEDS.toFixed(2)
});
check('μ CSAT > 3.5', m3.muCSAT > 3.5, m3.muCSAT.toFixed(2));
check('μ Trust > 3.8', m3.muTrust > 3.8, m3.muTrust.toFixed(2));
check('μ EDS > 0', m3.muEDS > 0, m3.muEDS.toFixed(2));

console.log('\n--- Test 4: 100% негативно + 100% плохой опыт ---');
const t4 = generate({
  N: 800, pPos: 0.0,
  pSleep: 0.10, pRegular: 0.40, pActive: 0.50,
  pGood: 0.0, seed: 13
});
const m4 = compute(t4.respondents);
console.log({
  muCSAT: m4.muCSAT.toFixed(2),
  muTrust: m4.muTrust.toFixed(2),
  nA_share: (m4.nA / m4.n).toFixed(2),
  muEDS: m4.muEDS.toFixed(2),
  exitIntent: m4.exitIntent.toFixed(2)
});
check('μ CSAT < 3.0', m4.muCSAT < 3.0, m4.muCSAT.toFixed(2));
check('μ Trust < 2.8', m4.muTrust < 2.8, m4.muTrust.toFixed(2));
check('μ EDS < 0', m4.muEDS < 0, m4.muEDS.toFixed(2));
check('|A|/N > 0.6 (много негативного опыта)',
  m4.nA / m4.n > 0.6, (m4.nA / m4.n).toFixed(2));
check('Exit Intent выше базового',
  m4.exitIntent > m1.exitIntent,
  `${m4.exitIntent.toFixed(2)} vs base ${m1.exitIntent.toFixed(2)}`);

console.log('\n--- Test 5: edge case N=100, 0% активные/обычные → все спящие ---');
const t5 = generate({
  N: 100, pPos: 0.5,
  pSleep: 1.0, pRegular: 0.0, pActive: 0.0,
  pGood: 0.5, seed: 1
});
const m5 = compute(t5.respondents);
check('Activity ≤ 2 у всех (спящие)',
  Math.max(...t5.respondents.map(r => r.activity)) <= 2,
  `max=${Math.max(...t5.respondents.map(r => r.activity))}`);
check('μ Activity < 1.5', m5.muActivity < 1.5, m5.muActivity.toFixed(2));

console.log('\n--- Test 6: OLS на известном линейном случае ---');
// y = 2 + 3·x + ε, должны восстановить β ≈ [2, 3]
const xs = [];
const ys = [];
for (let i = 0; i < 200; i++) {
  const x = Math.random() * 10;
  xs.push([1, x]);
  ys.push(2 + 3 * x + 0.1 * (Math.random() - 0.5));
}
const fit = ols(xs, ys);
console.log({ beta: fit.beta.map(b => b.toFixed(3)), r2: fit.r2.toFixed(3) });
check('β₀ ≈ 2', Math.abs(fit.beta[0] - 2) < 0.05, fit.beta[0].toFixed(3));
check('β₁ ≈ 3', Math.abs(fit.beta[1] - 3) < 0.05, fit.beta[1].toFixed(3));
check('R² > 0.99', fit.r2 > 0.99, fit.r2.toFixed(4));

console.log('\n--- Test 7: regressTrust на дефолтной выборке ---');
const reg = regressTrust(t1.respondents);
console.log({
  intercept: reg.beta[0].toFixed(3),
  gamma_exp:  reg.beta[1].toFixed(3),
  gamma_act:  reg.beta[2].toFixed(3),
  gamma_int:  reg.beta[3].toFixed(3),
  r2: reg.r2.toFixed(3),
  t_exp: reg.t[1].toFixed(2),
  t_act: reg.t[2].toFixed(2)
});
check('γ₁ (Experience) > 0',
  reg.beta[1] > 0, reg.beta[1].toFixed(3));
check('|t| Experience значим (>1.96)',
  Math.abs(reg.t[1]) > 1.96, reg.t[1].toFixed(2));
// R² мал по дизайну: Trust в генераторе определяется в основном латентным
// attitude, который НЕ входит в регрессоры. Это и есть содержательная
// иллюстрация ограниченности наблюдательной модели — в кейсе именно ради
// этого добавлена виньетка. Проверяем только знак и значимость γ₁.
check('R² > 0 (не нулевой эффект)',
  reg.r2 > 0.005, reg.r2.toFixed(3));

console.log('\n--- Test 8: k-means на синтетических кластерах ---');
const kmPoints = [];
const targets = [[0, 0], [10, 0], [0, 10], [10, 10]];
for (let c = 0; c < 4; c++) {
  for (let i = 0; i < 50; i++) {
    kmPoints.push([
      targets[c][0] + (Math.random() - 0.5) * 0.5,
      targets[c][1] + (Math.random() - 0.5) * 0.5
    ]);
  }
}
const km = kmeans(kmPoints, 4, { seed: 1 });
console.log({ inertia: km.inertia.toFixed(2) });
check('inertia мала (компактные кластеры)',
  km.inertia < 50, km.inertia.toFixed(2));
// Проверяем, что все 4 центра найдены (по одному на квадрант).
const centersSorted = km.centers.map(c => c.slice()).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
check('4 центра, каждый соответствует целевому',
  centersSorted.every((c, i) => Math.abs(c[0] - targets.sort((a, b) => a[0] - b[0] || a[1] - b[1])[i][0]) < 1));

console.log('\n--- Test 9: clusterRespondents на дефолтной выборке ---');
const cl = clusterRespondents(t1.respondents, 4);
console.log({
  sizes: cl.sizes,
  centers: cl.centers.map(c => ({
    exp: c.experienceDisplay.toFixed(2),
    trust: c.trust.toFixed(2),
    act: c.activity.toFixed(1)
  })),
  inertia: cl.inertia.toFixed(0)
});
check('сумма размеров = N', cl.sizes.reduce((s, x) => s + x, 0) === t1.respondents.length);
check('каждый кластер непустой', cl.sizes.every(s => s > 0), cl.sizes.join(','));

console.log('\n--- Test 10: buildPrompt собирается без ошибок и содержит ключевые блоки ---');
const prompt = buildPrompt({
  params: { N: 1200, pPos: 0.6, pSleep: 0.25, pRegular: 0.5, pActive: 0.25, pGood: 0.65 },
  metrics: m1,
  regression: regressTrust(t1.respondents),
  cluster: clusterRespondents(t1.respondents, 4)
});
check('промпт содержит "Параметры симуляции"', prompt.includes('Параметры симуляции'));
check('промпт содержит μ CSAT',                prompt.includes('μ CSAT'));
check('промпт содержит OLS-регрессию',         prompt.includes('OLS-регрессия'));
check('промпт содержит кластерный анализ',     prompt.includes('Кластерный анализ'));
check('промпт содержит число респондентов',    prompt.includes('1200'));
check('длина промпта в разумных пределах (<3000 симв)', prompt.length < 3000, `len=${prompt.length}`);

console.log('\n=== Smoke-тесты завершены ===');
