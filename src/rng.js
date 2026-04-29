// Сидируемый ГСЧ и сэмплеры. Чистые функции, никаких глобалов.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Box-Muller: одно стандартное нормальное за вызов.
export function randn(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export function clip(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

// N(mu, sigma), затем clip.
export function normalClipped(rng, mu, sigma, lo, hi) {
  return clip(mu + sigma * randn(rng), lo, hi);
}

// N(mu, sigma), clip, округлить до целого. Используется для шкал Ликерта 1–5.
export function likert(rng, mu, sigma, lo = 1, hi = 5) {
  return Math.round(clip(mu + sigma * randn(rng), lo, hi));
}

export function bernoulli(rng, p) {
  return rng() < p ? 1 : 0;
}

// weights — массив неотрицательных чисел; возвращает индекс.
export function categorical(rng, weights) {
  const total = weights.reduce((s, w) => s + w, 0);
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

// Целое из [lo, hi] включительно.
export function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
