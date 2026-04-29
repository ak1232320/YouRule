// Генератор синтетической выборки респондентов.
// Соответствует структуре анкеты survey_final_v3.docx и кодировкам Приложения 3.

import {
  mulberry32, randn, clip, likert, normalClipped,
  bernoulli, categorical, randInt
} from './rng.js';

const CHANNELS = ['МФЦ', 'Госуслуги', 'обращения', 'соц.каналы'];
const CHANNEL_WEIGHTS = [0.40, 0.30, 0.15, 0.15];

const FAILURE_TYPES = ['задержка', 'отказ', 'ошибка', 'грубость', 'недоступность'];

// Вероятность негативного опыта (D1=1) — табличная, обусловлена quality × activity_class.
const P_D1 = {
  bad:  { sleep: 0.45, regular: 0.70, active: 0.85 },
  good: { sleep: 0.08, regular: 0.20, active: 0.30 }
};

// Распределяет суммарную частоту total по 4 каналам в соответствии с весами.
function splitTotal(rng, total, weights) {
  const counts = new Array(weights.length).fill(0);
  for (let k = 0; k < total; k++) {
    counts[categorical(rng, weights)] += 1;
  }
  // Каждый канал в анкете имеет код 0..3 (Ни разу / 1–2 / 3–5 / >5).
  // Ограничиваем сверху 3, излишек перераспределяем.
  for (let i = 0; i < counts.length; i++) {
    while (counts[i] > 3) {
      counts[i] -= 1;
      // ищем канал с наименьшим заполнением
      let minIdx = 0;
      for (let j = 1; j < counts.length; j++) {
        if (counts[j] < counts[minIdx]) minIdx = j;
      }
      counts[minIdx] += 1;
    }
  }
  return counts;
}

function sampleActivityFreqs(rng, activityClass) {
  let total;
  if (activityClass === 'sleep') total = randInt(rng, 0, 2);
  else if (activityClass === 'regular') total = randInt(rng, 3, 6);
  else total = randInt(rng, 7, 12);
  return splitTotal(rng, total, CHANNEL_WEIGHTS);
}

// CSAT и CES получают общий «личный фон» eps, чтобы корреляция попадала
// в [0.4, 0.85] — порог из таблицы контроля качества Приложения 3.
function sampleExperienceScales(rng, quality) {
  const base = quality === 'good' ? 4.0 : 2.0;
  const eps = 0.5 * randn(rng);
  const csat = Math.round(clip(base + eps + 0.5 * randn(rng), 1, 5));
  const ces  = Math.round(clip(base + eps + 0.5 * randn(rng), 1, 5));
  return { csat, ces };
}

// EDS: 3 параметра j, C2 − C1; общее смещение зависит от quality.
function sampleEDS(rng, quality) {
  const params = ['время', 'процедура', 'отношение'];
  const c1 = {}, c2 = {};
  const deltaMu = quality === 'good' ? +0.8 : -0.8;
  for (const j of params) {
    c1[j] = Math.round(normalClipped(rng, 3.0, 0.8, 1, 5));
    const c2raw = c1[j] + (deltaMu + 0.6 * randn(rng));
    c2[j] = Math.round(clip(c2raw, 1, 5));
  }
  const eds = (
    (c2['время']     - c1['время']) +
    (c2['процедура'] - c1['процедура']) +
    (c2['отношение'] - c1['отношение'])
  ) / 3;
  return { c1, c2, eds };
}

function sampleD2(rng, quality) {
  // Тип сбоя — равномерно. Множественный выбор не имитируем (одна категория достаточно для демо).
  const type = FAILURE_TYPES[randInt(rng, 0, FAILURE_TYPES.length - 1)];
  // Итог обусловлен quality.
  const outcomeWeights = quality === 'good'
    ? [0.45, 0.30, 0.10, 0.10, 0.05]   // решена / частично / нерешена / без решения / без ответа
    : [0.10, 0.20, 0.30, 0.20, 0.20];
  const outcomeIdx = categorical(rng, outcomeWeights);
  const outcomes = ['решена', 'частично', 'нерешена', 'без_решения', 'без_ответа'];
  const outcome = outcomes[outcomeIdx];
  const isResolved = (outcome === 'решена' || outcome === 'частично') ? 1 : 0;
  return { type, outcome, isResolved };
}

function sampleVignette(rng, attitudePos) {
  const format = bernoulli(rng, 0.5);
  const heard  = bernoulli(rng, 0.5);
  // β-веса подобраны так, чтобы β_Heard > β_Format > β_Interaction > 0.
  const v1raw = 2.5
    + 0.4 * format
    + 0.7 * heard
    + 0.3 * attitudePos
    + 0.2 * format * heard
    + 0.6 * randn(rng);
  return { format, heard, v1: Math.round(clip(v1raw, 1, 5)) };
}

function sampleA3(rng) {
  // 0 — решилось сразу, 1 — несколько обращений, 2 — несколько ведомств.
  return categorical(rng, [0.55, 0.30, 0.15]);
}

function sampleB1(rng) {
  // Канал последнего обращения.
  return categorical(rng, CHANNEL_WEIGHTS);
}

// Главная функция: возвращает массив из N респондентов.
export function generate({
  N, pPos, pSleep, pRegular, pActive, pGood, seed
}) {
  const rng = mulberry32(seed);
  const respondents = [];

  // F1.1–F1.3 зависят от Experience через z-нормировку,
  // которая считается уже после генерации. Поэтому делаем это в два прохода:
  // сперва заполняем всё кроме F1, потом нормируем CSAT/CES/EDS и достраиваем F1.

  for (let i = 0; i < N; i++) {
    const attitudePos = bernoulli(rng, pPos);
    const activityIdx = categorical(rng, [pSleep, pRegular, pActive]);
    const activityClass = ['sleep', 'regular', 'active'][activityIdx];
    const quality = bernoulli(rng, pGood) ? 'good' : 'bad';

    const a2 = sampleActivityFreqs(rng, activityClass);
    const activity = a2.reduce((s, x) => s + x, 0);

    const { csat, ces } = sampleExperienceScales(rng, quality);
    const eds = sampleEDS(rng, quality);

    const a3 = sampleA3(rng);
    const b1 = sampleB1(rng);

    // D1 — был ли негативный опыт.
    const d1 = bernoulli(rng, P_D1[quality][activityClass]);

    let activeBlock = null;
    let sleepBlock = null;

    if (d1) {
      const d2 = sampleD2(rng, quality);
      const baseQ = quality === 'good' ? 4.0 : 2.0;
      const d3 = likert(rng, baseQ + 0.5 * d2.isResolved, 0.7);
      const dc1 = likert(rng, 3 + 0.6 * d2.isResolved, 0.9);
      const dc2 = likert(rng, 3 + 0.7 * attitudePos, 0.9);
      const dc3 = likert(rng, 2 + 1.5 * attitudePos, 0.7);
      activeBlock = { d2, d3, dc1, dc2, dc3 };
    } else {
      sleepBlock = sampleVignette(rng, attitudePos);
    }

    respondents.push({
      i,
      // латентные факторы — для разрезов и отладки
      attitudePos,
      activityClass,
      quality,
      // блок A
      a2_freqs: a2,
      activity,
      a3_friction: a3,
      // блок B
      b1_channel: b1,
      csat,
      ces,
      // блок C → EDS
      c1: eds.c1,
      c2: eds.c2,
      eds: eds.eds,
      // фильтр
      d1,
      // активный/спящий путь
      active: activeBlock,
      sleeping: sleepBlock,
      // F1 будет дописан вторым проходом
      f1_1: null, f1_2: null, f1_3: null, f1_4: null
    });
  }

  // Второй проход: z-нормировка CSAT/CES/EDS для оси Experience и достройка F1.
  const meanStd = (xs) => {
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    const v = xs.reduce((s, x) => s + (x - m) * (x - m), 0) / xs.length;
    return [m, Math.sqrt(v) || 1];
  };
  const [muCSAT, sdCSAT] = meanStd(respondents.map(r => r.csat));
  const [muCES,  sdCES ] = meanStd(respondents.map(r => r.ces));
  const [muEDS,  sdEDS ] = meanStd(respondents.map(r => r.eds));

  for (const r of respondents) {
    const zC = (r.csat - muCSAT) / sdCSAT;
    const zE = (r.ces  - muCES)  / sdCES;
    const zD = (r.eds  - muEDS)  / sdEDS;
    const expZ = (zC + zE + zD) / 3;
    r.experience = expZ;                                     // [-3, +3]
    r.experienceDisplay = clip(3 + expZ, 1, 5);              // 1–5 для презентации

    const baseF = 2.0 + 2.0 * r.attitudePos;
    r.f1_1 = likert(rng, baseF + 0.15 * expZ, 0.6);
    r.f1_2 = likert(rng, baseF + 0.15 * expZ, 0.6);
    r.f1_3 = likert(rng, baseF + 0.15 * expZ, 0.6);
    const isActive = r.activityClass === 'active' ? 1 : 0;
    r.f1_4 = likert(rng, 6 - baseF - 0.5 * isActive, 0.8);
    r.trust = (r.f1_1 + r.f1_2 + r.f1_3) / 3;                // ось Y, [1,5]
  }

  return { respondents, normParams: { muCSAT, sdCSAT, muCES, sdCES, muEDS, sdEDS } };
}
