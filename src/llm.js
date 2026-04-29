// Интеграция с OpenRouter для перевода аналитических результатов на бизнес-язык.
//
// БЕЗОПАСНОСТЬ КЛЮЧА. Сайт развёрнут как статика на GitHub Pages — бэкенда нет,
// поэтому любой ключ, попавший в bundle, будет виден в DevTools каждому посетителю.
// Единственно безопасный путь: пользователь вводит свой ключ в браузере, он
// сохраняется ТОЛЬКО в localStorage (на устройстве пользователя) и идёт напрямую
// в openrouter.ai. Ключ не должен присутствовать ни в одном файле репозитория.

const KEY_STORAGE = 'yourule.openrouter.apiKey';
const MODEL_STORAGE = 'yourule.openrouter.model';
const DEFAULT_MODEL = 'anthropic/claude-haiku-4.5';

export function getApiKey() {
  return localStorage.getItem(KEY_STORAGE) || '';
}

export function setApiKey(key) {
  if (key && key.trim()) localStorage.setItem(KEY_STORAGE, key.trim());
  else localStorage.removeItem(KEY_STORAGE);
}

export function getModel() {
  return localStorage.getItem(MODEL_STORAGE) || DEFAULT_MODEL;
}

export function setModel(model) {
  if (model && model.trim()) localStorage.setItem(MODEL_STORAGE, model.trim());
  else localStorage.removeItem(MODEL_STORAGE);
}

// ---------- сборка структурированного ввода для LLM ----------

const fmt = (x, d = 2) =>
  (x === null || x === undefined || (typeof x === 'number' && isNaN(x)))
    ? '—'
    : Number(x).toFixed(d);

function paramsBlock(p) {
  return [
    `- N респондентов: ${p.N}`,
    `- Доля позитивно настроенных к власти: ${(p.pPos * 100).toFixed(0)}% (негативно: ${(100 - p.pPos * 100).toFixed(0)}%)`,
    `- Активность: спящие ${(p.pSleep * 100).toFixed(0)}%, обычные ${(p.pRegular * 100).toFixed(0)}%, активные ${(p.pActive * 100).toFixed(0)}%`,
    `- Доля «хорошего опыта»: ${(p.pGood * 100).toFixed(0)}% (плохой опыт: ${(100 - p.pGood * 100).toFixed(0)}%)`
  ].join('\n');
}

function metricsBlock(m) {
  const total = m.n;
  return [
    `- Размер выборки: ${m.n} (активная подвыборка |A| = ${m.nA}, спящая |S| = ${m.nS})`,
    `- μ CSAT (удовлетворённость эпизодом, 1–5): ${fmt(m.muCSAT)}`,
    `- μ CES (лёгкость получения результата, 1–5): ${fmt(m.muCES)}`,
    `- μ EDS (расхождение реальности и ожиданий, [-4, +4]): ${fmt(m.muEDS)}`,
    `- μ Trust (композит F1.1–F1.3, 1–5): ${fmt(m.muTrust)}`,
    `- μ Activity (суммарная частота контакта по каналам, 0–12): ${fmt(m.muActivity, 1)}`,
    `- SRI (μ_D3(A) − μ_CSAT(S)): ${fmt(m.sri)}`,
    `- CFSens (контрфактическая чувствительность, μ_DC2(A), 1–5): ${fmt(m.cfSens)}`,
    `- Δ_attr (асимметрия атрибуции / self-serving bias): ${fmt(m.deltaAttr)}`,
    `- Exit Intent (намерение уехать, 1–5): ${fmt(m.exitIntent)}`,
    `- α-Кронбаха для F1.1–F1.3: ${fmt(m.alpha, 3)}`,
    `- Сегменты активности: спящие ${m.tierCounts.sleeping} (${(100*m.tierCounts.sleeping/total).toFixed(0)}%), обычные ${m.tierCounts.regular} (${(100*m.tierCounts.regular/total).toFixed(0)}%), активные ${m.tierCounts.active} (${(100*m.tierCounts.active/total).toFixed(0)}%)`,
    `- β-веса виньеточной регрессии (V1 ~ Format + Heard + Format×Heard, на спящей подвыборке):`,
    `    β_Format = ${fmt(m.betaFormat, 3)} (эффект очного формата слушания vs онлайн)`,
    `    β_Heard  = ${fmt(m.betaHeard,  3)} (эффект учёта мнения жителя vs игнорирование)`,
    `    β_Format×Heard = ${fmt(m.betaInter, 3)} (взаимодействие)`
  ].join('\n');
}

function regressionBlock(reg) {
  if (!reg) return '_регрессия не запущена_';
  const sig = (t) => Math.abs(t) > 1.96 ? '✓ значим (p<0.05)' : '· незначим';
  const lines = reg.coefNames.map((name, i) =>
    `- ${name}: оценка = ${fmt(reg.beta[i], 4)}, SE = ${fmt(reg.se[i], 4)}, t = ${fmt(reg.t[i], 2)} (${sig(reg.t[i])})`
  );
  lines.push(`- R² = ${fmt(reg.r2, 3)}, σ̂ = ${fmt(Math.sqrt(reg.sigma2), 3)}, n = ${reg.n}`);
  lines.push('Спецификация: Trust = γ₀ + γ₁·Experience + γ₂·Activity + γ₃·(Experience × Activity).');
  lines.push('Главная гипотеза §6 Приложения 3: γ₃ ≠ 0 — активные граждане сильнее реагируют установкой на одинаковый опыт.');
  return lines.join('\n');
}

function clusterBlock(cl) {
  if (!cl) return '_кластеризация не запущена_';
  const total = cl.sizes.reduce((s, x) => s + x, 0);
  const lines = cl.centers.map((c, i) => {
    const tier = c.activity <= 2 ? 'спящие' : (c.activity <= 6 ? 'обычные' : 'активные');
    return `- Кластер ${i + 1} (n = ${cl.sizes[i]}, ${(100 * cl.sizes[i] / total).toFixed(0)}%): Опыт = ${fmt(c.experienceDisplay)}, Доверие = ${fmt(Math.max(1, Math.min(5, c.trust)))}, Активность = ${fmt(c.activity, 1)} (сегмент: ${tier})`;
  });
  lines.unshift('k-means на z-нормированных (Experience, Trust, Activity), k = 4. Центры в исходных шкалах:');
  return lines.join('\n');
}

export function buildPrompt({ params, metrics, regression, cluster }) {
  return [
    'Параметры симуляции:',
    paramsBlock(params),
    '',
    'Расчётные метрики:',
    metricsBlock(metrics),
    '',
    'OLS-регрессия Trust (наблюдательная):',
    regressionBlock(regression),
    '',
    'Кластерный анализ:',
    clusterBlock(cluster)
  ].join('\n');
}

const SYSTEM_PROMPT = `Ты — старший политический аналитик, который объясняет результаты социологического исследования администрации г.о. Самара на бизнес-языке для нетехнических стейкхолдеров (мэр, его замы, руководители департаментов).

Контекст исследования. Опрос жителей о конкретных эпизодах взаимодействия с городскими службами (МФЦ, Госуслуги, обращения, публичные слушания). Используются маркетинговые метрики клиентского опыта: CSAT (удовлетворённость эпизодом), CES (усилие гражданина), EDS (расхождение реальности и ожиданий), SRI (парадокс восстановления сервиса), CFSens (контрфактическая чувствительность). Цель — измерить, как опыт взаимодействия конвертируется в доверие к институтам и электоральные установки.

Твоя задача:
1. Дать executive summary в 1–2 предложениях.
2. Выделить 3–5 ключевых находок с переводом каждой в бизнес-смысл (НЕ «γ₃ = 0.002, p > 0.05», а «инвестиции в качество услуг сдвигают доверие одинаково и у активных, и у пассивных жителей»).
3. Перечислить 2–3 риска и 2–3 возможности для администрации.
4. Дать 2–3 конкретные рекомендации с приоритизацией.

Формат ответа:
- Только Markdown, без HTML-тегов.
- Только русский язык.
- Никаких таблиц с псевдоним-кодами вроде «F1.1». Если упоминаешь метрику — сразу её бизнес-смысл.
- Цифры округляй до 1–2 знаков; не цитируй сырые значения, если они не несут смысла для решения.
- Не пиши «согласно данным» — данные уже даны, говори по существу.`;

// ---------- HTTP-вызов OpenRouter ----------

class LlmError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function callOpenRouter(messages, model, key) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
      // OpenRouter рекомендует эти заголовки для атрибуции трафика;
      // на безопасность ключа они не влияют.
      'HTTP-Referer': window.location.origin || 'https://github.io',
      'X-Title': 'YouRule demo (Samara)'
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: 1500
    })
  });

  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.error?.message || JSON.stringify(body);
    } catch {
      detail = await res.text();
    }
    throw new LlmError(`OpenRouter ${res.status}: ${detail}`, res.status);
  }

  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) throw new LlmError('Пустой ответ от OpenRouter', 0);
  return { content, raw: json };
}

export async function summarizeAnalysis(payload) {
  const key = getApiKey();
  if (!key) throw new LlmError('Не задан API-ключ OpenRouter. Введите его в боковой панели.', 0);
  const model = getModel();
  const userPrompt = buildPrompt(payload);
  const { content, raw } = await callOpenRouter(
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user',   content: userPrompt }
    ],
    model, key
  );
  return {
    markdown: content,
    model: raw?.model || model,
    usage: raw?.usage || null
  };
}
