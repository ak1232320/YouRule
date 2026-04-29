// Wire-up: чтение значений с панели, генерация, метрики, графики, навигация, анализ.

import { generate } from './generator.js';
import { compute } from './metrics.js';
import {
  renderScatter2D, renderScatter3D, renderCausalBars,
  renderMetricsCard, renderRegression,
  renderClusterScatter, renderClusterTable, renderLlmOutput
} from './charts.js';
import { regressTrust, clusterRespondents } from './analysis.js';
import {
  getApiKey, setApiKey, getModel, setModel, summarizeAnalysis
} from './llm.js';

const $ = (id) => document.getElementById(id);

// Кеш последней симуляции и анализа — чтобы переход между вкладками не запускал
// заново ни генерацию, ни регрессию, ни LLM-вызов.
const state = {
  respondents: null,
  metrics: null,
  params: null,
  regression: null,
  cluster: null
};

// ---------- чтение контролов ----------

function readNumber(id, fallback) {
  const v = parseFloat($(id).value);
  return Number.isFinite(v) ? v : fallback;
}

function readActivityShares() {
  const a = readNumber('p-active', 25);
  const r = readNumber('p-regular', 50);
  const s = Math.max(0, 100 - a - r);
  $('p-sleep-display').textContent = `${s.toFixed(0)}%`;
  return { pActive: a / 100, pRegular: r / 100, pSleep: s / 100 };
}

function readPositiveShare() {
  const pos = readNumber('p-pos', 60);
  $('p-neg-display').textContent = `${(100 - pos).toFixed(0)}%`;
  return pos / 100;
}

function readGoodShare() {
  const good = readNumber('p-good', 65);
  $('p-bad-display').textContent = `${(100 - good).toFixed(0)}%`;
  return good / 100;
}

function readN()    { return Math.max(50, Math.min(5000, Math.round(readNumber('n-respondents', 1200)))); }
function readSeed() { return Math.round(readNumber('seed', 42)); }

function refreshLabels() {
  $('p-pos-display').textContent     = `${readNumber('p-pos', 60).toFixed(0)}%`;
  $('p-active-display').textContent  = `${readNumber('p-active', 25).toFixed(0)}%`;
  $('p-regular-display').textContent = `${readNumber('p-regular', 50).toFixed(0)}%`;
  $('p-good-display').textContent    = `${readNumber('p-good', 65).toFixed(0)}%`;
  readPositiveShare();
  readActivityShares();
  readGoodShare();
}

// ---------- симуляция ----------

function runSimulation() {
  const params = {
    N: readN(),
    pPos: readPositiveShare(),
    ...readActivityShares(),
    pGood: readGoodShare(),
    seed: readSeed()
  };
  if (params.pSleep < 0) {
    const total = params.pActive + params.pRegular;
    params.pActive = params.pActive / total;
    params.pRegular = params.pRegular / total;
    params.pSleep = 0;
  }

  $('status').textContent = `Генерируем ${params.N} респондентов…`;

  requestAnimationFrame(() => {
    const t0 = performance.now();
    const { respondents } = generate(params);
    const m = compute(respondents);
    const t1 = performance.now();

    state.respondents = respondents;
    state.metrics = m;
    state.params = params;
    state.regression = null;
    state.cluster = null;

    // Перерисовываем все «всегда-видимые» графики.
    renderScatter2D('plot-2d', respondents);
    renderScatter3D('plot-3d', respondents);
    renderCausalBars('plot-causal', m);
    renderMetricsCard('metrics-card', m);

    // Сбрасываем результаты анализа — данные сменились.
    clearAnalysis();

    $('status').textContent =
      `Готово. ${m.n} респондентов, |A|=${m.nA}, |S|=${m.nS}. Время: ${(t1 - t0).toFixed(0)} мс.`;

    // На случай, если пользователь сейчас на скрытой вкладке — Plotly нужен resize.
    onHashChange();
  });
}

// ---------- анализ ----------

function clearAnalysis() {
  state.regression = null;
  state.cluster = null;
  $('analysis-status').textContent = '—';
  $('reg-table').innerHTML = '';
  $('cluster-table').innerHTML = '';
  $('plot-regression').innerHTML = '';
  $('plot-cluster').innerHTML = '';
  $('analysis-empty').style.display = 'block';
  // Сбрасываем и LLM-вывод: он опирался на устаревшие данные.
  $('llm-output').innerHTML = '';
  $('llm-output').style.display = 'none';
  $('llm-status').textContent = '—';
  updateLlmButton();
}

function runAnalysis() {
  if (!state.respondents) {
    $('analysis-status').textContent = 'Сперва запустите симуляцию.';
    return;
  }
  $('analysis-status').textContent = 'Считаем регрессию и k-means…';
  $('analysis-empty').style.display = 'none';

  requestAnimationFrame(() => {
    const t0 = performance.now();
    const fit = regressTrust(state.respondents);
    const cluster = clusterRespondents(state.respondents, 4);
    const t1 = performance.now();

    state.regression = fit;
    state.cluster = cluster;

    renderRegression('plot-regression', 'reg-table', fit);
    renderClusterScatter('plot-cluster', state.respondents, cluster);
    renderClusterTable('cluster-table', cluster);

    $('analysis-status').textContent =
      `Готово. R²=${fit.r2.toFixed(3)}, kmeans inertia=${cluster.inertia.toFixed(1)}. ` +
      `Время: ${(t1 - t0).toFixed(0)} мс.`;

    updateLlmButton();
  });
}

// ---------- LLM: бизнес-перевод ----------

function updateLlmButton() {
  const ready = !!state.metrics && !!getApiKey();
  $('llm-btn').disabled = !ready;
  $('llm-btn').title = ready
    ? ''
    : (state.metrics ? 'Введите API-ключ в боковой панели' : 'Сперва запустите симуляцию');
}

async function runLlmSummary() {
  if (!state.metrics) {
    $('llm-status').textContent = 'Сперва запустите симуляцию.';
    return;
  }
  if (!getApiKey()) {
    $('llm-status').textContent = 'Не задан API-ключ OpenRouter.';
    return;
  }
  $('llm-btn').disabled = true;
  $('llm-status').textContent = 'Запрос в OpenRouter…';
  $('llm-output').style.display = 'block';
  $('llm-output').innerHTML = '<p class="muted">Ждём ответа модели…</p>';

  try {
    const t0 = performance.now();
    const result = await summarizeAnalysis({
      params: state.params,
      metrics: state.metrics,
      regression: state.regression,
      cluster: state.cluster
    });
    const t1 = performance.now();

    renderLlmOutput('llm-output', result.markdown);
    const tokens = result.usage
      ? ` — ${result.usage.prompt_tokens || 0} prompt + ${result.usage.completion_tokens || 0} completion токенов`
      : '';
    $('llm-status').textContent =
      `Готово (${result.model}, ${(t1 - t0).toFixed(0)} мс)${tokens}`;
  } catch (err) {
    $('llm-output').innerHTML =
      `<p class="error">Ошибка: ${(err.message || err).toString()
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
    $('llm-status').textContent = 'Ошибка вызова OpenRouter.';
  } finally {
    $('llm-btn').disabled = false;
  }
}

// ---------- Settings (API key, model) ----------

function loadSettingsToInputs() {
  const key = getApiKey();
  $('api-key').value = key;
  $('api-key-state').textContent = key ? '✓ ключ сохранён в localStorage этого браузера' : '— ключ не задан';
  $('api-model').value = getModel();
}

function saveSettings() {
  setApiKey($('api-key').value);
  setModel($('api-model').value);
  loadSettingsToInputs();
  updateLlmButton();
}

function clearSettings() {
  setApiKey('');
  $('api-key').value = '';
  loadSettingsToInputs();
  updateLlmButton();
}

// ---------- hash-routing ----------

function activeView() {
  const h = (window.location.hash || '#dashboard').replace('#', '');
  return ['dashboard', '3d', 'analysis'].includes(h) ? h : 'dashboard';
}

function onHashChange() {
  const view = activeView();
  document.querySelectorAll('.view').forEach(v => {
    v.classList.toggle('active', v.id === `view-${view}`);
  });
  document.querySelectorAll('.nav-link').forEach(a => {
    a.classList.toggle('active', a.getAttribute('href') === `#${view}`);
  });
  // Plotly нужно сказать «теперь у тебя есть размер».
  requestAnimationFrame(() => {
    document.querySelectorAll(`#view-${view} .plot`).forEach(el => {
      if (el && el.layout) Plotly.Plots.resize(el);
    });
  });
}

// ---------- init ----------

function init() {
  const sliders = ['p-pos', 'p-active', 'p-regular', 'p-good'];
  for (const id of sliders) $(id).addEventListener('input', refreshLabels);
  $('run-btn').addEventListener('click', runSimulation);
  $('analyze-btn').addEventListener('click', runAnalysis);
  $('llm-btn').addEventListener('click', runLlmSummary);
  $('save-key-btn').addEventListener('click', saveSettings);
  $('clear-key-btn').addEventListener('click', clearSettings);
  window.addEventListener('hashchange', onHashChange);

  loadSettingsToInputs();
  refreshLabels();
  onHashChange();
  runSimulation();
}

document.addEventListener('DOMContentLoaded', init);
