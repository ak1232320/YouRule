// Рендер графиков через Plotly. Plotly загружается через CDN в index.html
// и доступен как window.Plotly.

const COLOR_A = '#d34141';   // активная подвыборка (имели негативный опыт)
const COLOR_S = '#3f7bd9';   // спящая

// Палитра для кластеров (k-means).
const CLUSTER_COLORS = ['#3f7bd9', '#d34141', '#3aa055', '#c98a2a', '#7d52b3', '#2aa9bf'];

function jitter(values, amount = 0.08) {
  return values.map(v => v + (Math.random() - 0.5) * 2 * amount);
}

export function renderScatter2D(elId, respondents) {
  const A = respondents.filter(r => r.d1 === 1);
  const S = respondents.filter(r => r.d1 === 0);

  const trace = (rs, name, color) => ({
    x: jitter(rs.map(r => r.experienceDisplay)),
    y: jitter(rs.map(r => r.trust)),
    mode: 'markers',
    type: 'scatter',
    name,
    marker: { color, size: 6, opacity: 0.45, line: { width: 0 } },
    hovertemplate:
      'Опыт: %{x:.2f}<br>Доверие: %{y:.2f}<extra>' + name + '</extra>'
  });

  const layout = {
    margin: { l: 60, r: 20, t: 40, b: 60 },
    xaxis: {
      title: 'Опыт взаимодействия (плохой ← → хороший)',
      range: [0.5, 5.5],
      zeroline: false
    },
    yaxis: {
      title: 'Доверие (низкое → высокое)',
      range: [0.5, 5.5],
      zeroline: false
    },
    legend: { orientation: 'h', y: -0.2 },
    title: { text: 'Опыт × Доверие', font: { size: 14 } },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#fafafa'
  };

  const data = [];
  if (S.length > 0) data.push(trace(S, 'Спящая (без негативного опыта)', COLOR_S));
  if (A.length > 0) data.push(trace(A, 'Активная (был негативный опыт)', COLOR_A));

  Plotly.newPlot(elId, data, layout, { responsive: true, displaylogo: false });
}

export function renderScatter3D(elId, respondents) {
  const A = respondents.filter(r => r.d1 === 1);
  const S = respondents.filter(r => r.d1 === 0);

  const trace = (rs, name, color) => ({
    x: rs.map(r => r.experienceDisplay),
    y: rs.map(r => r.trust),
    z: rs.map(r => r.activity + (Math.random() - 0.5) * 0.4),
    mode: 'markers',
    type: 'scatter3d',
    name,
    marker: { color, size: 3, opacity: 0.55 },
    hovertemplate:
      'Опыт: %{x:.2f}<br>Доверие: %{y:.2f}<br>Активность: %{z:.1f}<extra>' + name + '</extra>'
  });

  const layout = {
    margin: { l: 0, r: 0, t: 40, b: 0 },
    scene: {
      xaxis: { title: 'Опыт', range: [0.5, 5.5] },
      yaxis: { title: 'Доверие', range: [0.5, 5.5] },
      zaxis: { title: 'Активность', range: [0, 12] }
    },
    legend: { orientation: 'h', y: 0 },
    title: { text: 'Опыт × Доверие × Активность', font: { size: 14 } },
    paper_bgcolor: 'rgba(0,0,0,0)'
  };

  const data = [];
  if (S.length > 0) data.push(trace(S, 'Спящая', COLOR_S));
  if (A.length > 0) data.push(trace(A, 'Активная', COLOR_A));

  Plotly.newPlot(elId, data, layout, { responsive: true, displaylogo: false });
}

export function renderCausalBars(elId, m) {
  // β0 — это intercept, его обычно отдельно не показывают; покажем три эффекта.
  const labels = ['β_Format (очно)', 'β_Heard (учли мнение)', 'β_Format×Heard'];
  const values = [m.betaFormat, m.betaHeard, m.betaInter];
  const colors = values.map(v => v >= 0 ? '#3f7bd9' : '#d34141');

  const data = [{
    x: values,
    y: labels,
    type: 'bar',
    orientation: 'h',
    marker: { color: colors },
    text: values.map(v => isFinite(v) ? v.toFixed(2) : 'нет данных'),
    textposition: 'outside',
    hovertemplate: '%{y}: %{x:.3f}<extra></extra>'
  }];

  const layout = {
    margin: { l: 160, r: 40, t: 40, b: 40 },
    xaxis: { title: 'Эффект на отношение к администрации (V1)', zeroline: true },
    yaxis: { automargin: true },
    title: { text: 'β-веса виньеточной регрессии (спящая подвыборка)', font: { size: 13 } },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#fafafa',
    height: 220
  };

  Plotly.newPlot(elId, data, layout, { responsive: true, displaylogo: false });
}

// Карточка метрик — обычный DOM, без Plotly.
export function renderMetricsCard(elId, m) {
  const fmt = (x, d = 2) => (x === null || x === undefined || isNaN(x))
    ? '—'
    : Number(x).toFixed(d);

  const items = [
    { label: 'N',          value: m.n,                   tip: 'Размер выборки' },
    { label: '|A| / |S|',  value: `${m.nA} / ${m.nS}`,   tip: 'Активная (D1=да) / спящая (D1=нет) подвыборки. §1' },
    { label: 'μ CSAT',     value: fmt(m.muCSAT),         tip: '§2.1: средняя удовлетворённость последним эпизодом, шкала 1–5' },
    { label: 'μ CES',      value: fmt(m.muCES),          tip: '§2.2: средняя лёгкость получения результата, шкала 1–5' },
    { label: 'μ EDS',      value: fmt(m.muEDS),          tip: '§2.3: расхождение реальности и ожиданий, [-4, +4]. >0 — скрытый актив, <0 — ловушка разочарования' },
    { label: 'μ Trust',    value: fmt(m.muTrust),        tip: '§3.3: композит F1.1–F1.3, ось Y графиков, [1, 5]' },
    { label: 'μ Activity', value: fmt(m.muActivity, 1),  tip: '§3.4: суммарная частота контакта по 4 каналам, [0, 12]' },
    { label: 'SRI',        value: fmt(m.sri),            tip: '§2.4: μ_D3(A) − μ_CSAT(S). >0 — администрация извлекает доверие из конфликта; <0 — каждая жалоба разрушает доверие' },
    { label: 'CFSens',     value: fmt(m.cfSens),         tip: '§4.1: μ_DC2(A). 1 — отношение ригидно, 5 — пластично к опыту. Главный каузальный индикатор' },
    { label: 'Δ_attr',     value: fmt(m.deltaAttr),      tip: '§4.3: self-serving bias. >0 — жители приписывают власти заслугу при успехе и снимают вину при провале' },
    { label: 'Exit Intent',value: fmt(m.exitIntent),     tip: '§5.2: F1.4. Поведенческий индикатор отчуждения, шкала 1–5' },
    { label: 'α-Кронбаха', value: fmt(m.alpha, 3),       tip: '§3.3: внутренняя согласованность F1.1–F1.3. Порог ≥ 0.7' },
    { label: 'r(CSAT,CES)',value: fmt(m.corrCsatCes, 3), tip: 'Контроль качества: ожидаемое окно [0.4, 0.85]' },
    { label: 'Спящие',     value: `${m.tierCounts.sleeping} (${(100 * m.tierCounts.sleeping / m.n).toFixed(0)}%)`, tip: 'Activity ∈ [0, 2]' },
    { label: 'Обычные',    value: `${m.tierCounts.regular} (${(100 * m.tierCounts.regular / m.n).toFixed(0)}%)`, tip: 'Activity ∈ [3, 6]' },
    { label: 'Активные',   value: `${m.tierCounts.active} (${(100 * m.tierCounts.active / m.n).toFixed(0)}%)`, tip: 'Activity ∈ [7, 12]' }
  ];

  const el = document.getElementById(elId);
  el.innerHTML = items.map(it =>
    `<div class="metric" title="${it.tip}">
       <div class="metric-label">${it.label}</div>
       <div class="metric-value">${it.value}</div>
     </div>`
  ).join('');
}

// ---------- Регрессия Trust на (Experience, Activity, Experience×Activity) ----------

export function renderRegression(plotElId, tableElId, fit) {
  // Бар-чарт коэффициентов с error bars (1·SE).
  // Intercept не показываем как бар — он не информативен в этой шкале.
  const labels = fit.coefNames.slice(1);
  const values = fit.beta.slice(1);
  const errs   = fit.se.slice(1);
  const colors = values.map(v => v >= 0 ? '#3f7bd9' : '#d34141');

  const data = [{
    x: values,
    y: labels,
    type: 'bar',
    orientation: 'h',
    marker: { color: colors },
    error_x: { type: 'data', array: errs, visible: true, color: '#444', thickness: 1.2 },
    text: values.map(v => v.toFixed(3)),
    textposition: 'outside',
    hovertemplate: '%{y}: %{x:.3f} ± %{error_x.array:.3f}<extra></extra>'
  }];
  const layout = {
    margin: { l: 180, r: 50, t: 30, b: 40 },
    xaxis: { title: 'Эффект на Trust (1–5)', zeroline: true },
    yaxis: { automargin: true },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#fafafa',
    height: 220
  };
  Plotly.newPlot(plotElId, data, layout, { responsive: true, displaylogo: false });

  // Таблица: γ, SE, t, p<0.05?
  const sig = (t) => Math.abs(t) > 1.96 ? '✓' : '·';
  const rows = fit.coefNames.map((name, i) => `
    <tr>
      <td>${name}</td>
      <td class="num">${fit.beta[i].toFixed(4)}</td>
      <td class="num">${fit.se[i].toFixed(4)}</td>
      <td class="num">${fit.t[i].toFixed(2)}</td>
      <td class="num">${sig(fit.t[i])}</td>
    </tr>`).join('');
  const tableEl = document.getElementById(tableElId);
  tableEl.innerHTML = `
    <table class="reg-table">
      <thead>
        <tr><th>Коэффициент</th><th>Оценка</th><th>SE</th><th>t</th><th>p&lt;0.05</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="reg-summary">
      n = ${fit.n}, p = ${fit.p}, R² = ${fit.r2.toFixed(3)}, σ̂ = ${Math.sqrt(fit.sigma2).toFixed(3)}.
      Главная гипотеза §6: γ₃ ≠ 0 — взаимодействие Experience × Activity значимо
      (активные граждане сильнее реагируют установкой на одинаковый опыт).
    </p>`;
}

// ---------- 2D scatter, окрашенный кластерами k-means ----------

export function renderClusterScatter(elId, respondents, cluster) {
  const k = cluster.centers.length;
  const groups = Array.from({ length: k }, () => ({ x: [], y: [] }));
  respondents.forEach((r, i) => {
    const c = cluster.labels[i];
    groups[c].x.push(r.experienceDisplay + (Math.random() - 0.5) * 0.16);
    groups[c].y.push(r.trust + (Math.random() - 0.5) * 0.16);
  });

  const traces = groups.map((g, i) => ({
    x: g.x, y: g.y,
    mode: 'markers',
    type: 'scatter',
    name: `Кластер ${i + 1} (n=${cluster.sizes[i]})`,
    marker: { color: CLUSTER_COLORS[i % CLUSTER_COLORS.length], size: 6, opacity: 0.5, line: { width: 0 } },
    hovertemplate: 'Опыт: %{x:.2f}<br>Доверие: %{y:.2f}<extra>Кластер ' + (i + 1) + '</extra>'
  }));

  // Центроиды поверх как крупные ромбы.
  traces.push({
    x: cluster.centers.map(c => c.experienceDisplay),
    y: cluster.centers.map(c => Math.max(1, Math.min(5, c.trust))),
    mode: 'markers+text',
    type: 'scatter',
    name: 'Центроиды',
    marker: {
      color: cluster.centers.map((_, i) => CLUSTER_COLORS[i % CLUSTER_COLORS.length]),
      size: 16, symbol: 'diamond', line: { color: '#000', width: 1.5 }
    },
    text: cluster.centers.map((_, i) => `${i + 1}`),
    textposition: 'middle center',
    textfont: { color: '#fff', size: 11 },
    hovertemplate: 'Центр кластера %{text}<br>Опыт: %{x:.2f}<br>Доверие: %{y:.2f}<extra></extra>',
    showlegend: false
  });

  const layout = {
    margin: { l: 60, r: 20, t: 30, b: 60 },
    xaxis: { title: 'Опыт взаимодействия', range: [0.5, 5.5], zeroline: false },
    yaxis: { title: 'Доверие',             range: [0.5, 5.5], zeroline: false },
    legend: { orientation: 'h', y: -0.2 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: '#fafafa'
  };
  Plotly.newPlot(elId, traces, layout, { responsive: true, displaylogo: false });
}

// Безопасный рендер markdown-вывода LLM. marked.js — глобал из CDN.
// Раздельная защита: сначала экранируем HTML-теги в сыром тексте,
// потом отдаём чистый markdown в marked. Так даже если модель попытается
// вставить <script>, оно превратится в текст, а не в исполняемый узел.
export function renderLlmOutput(elId, markdown) {
  const escaped = String(markdown)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const el = document.getElementById(elId);
  if (typeof window.marked !== 'undefined') {
    window.marked.setOptions({ breaks: true, gfm: true, mangle: false, headerIds: false });
    el.innerHTML = window.marked.parse(escaped);
  } else {
    // фолбэк — просто preformatted текст
    el.innerHTML = `<pre>${escaped}</pre>`;
  }
}

export function renderClusterTable(elId, cluster) {
  const k = cluster.centers.length;
  const total = cluster.sizes.reduce((s, x) => s + x, 0);
  const rows = cluster.centers.map((c, i) => {
    const tier = c.activity <= 2 ? 'спящие' : (c.activity <= 6 ? 'обычные' : 'активные');
    return `
      <tr>
        <td><span class="cluster-dot" style="background:${CLUSTER_COLORS[i % CLUSTER_COLORS.length]}"></span> ${i + 1}</td>
        <td class="num">${cluster.sizes[i]} (${(100 * cluster.sizes[i] / total).toFixed(0)}%)</td>
        <td class="num">${c.experienceDisplay.toFixed(2)}</td>
        <td class="num">${Math.max(1, Math.min(5, c.trust)).toFixed(2)}</td>
        <td class="num">${c.activity.toFixed(1)}</td>
        <td>${tier}</td>
      </tr>`;
  }).join('');
  document.getElementById(elId).innerHTML = `
    <table class="reg-table">
      <thead>
        <tr><th>Кластер</th><th>Размер</th><th>Опыт</th><th>Доверие</th><th>Активность</th><th>Сегмент</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="reg-summary">k-means на z-нормированных (Experience, Trust, Activity), k=4, k-means++ инициализация, 5 рестартов. Inertia = ${cluster.inertia.toFixed(1)}.</p>`;
}
