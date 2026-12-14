// Sintez qilingan ovozlar (fayl kerak emas).
// Bo'lak ovozi — karton bo'lak stolga/qo'shnisiga tushgandagi quruq "chiq":
// filtrlangan shovqin impulsi + past "tanasi", har safar biroz farqli.
let ac: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function ctx() {
  if (!ac) ac = new AudioContext();
  if (ac.state === "suspended") ac.resume();
  return ac;
}

function noiseBuffer(a: AudioContext) {
  if (!noise) {
    const len = Math.floor(a.sampleRate * 0.25);
    noise = a.createBuffer(1, len, a.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

const vary = (v: number, k = 0.08) => v * (1 + (Math.random() * 2 - 1) * k);

/** Bitta quruq urilish: filtr chastotasi, so'nish vaqti va balandligi */
function tap(a: AudioContext, at: number, freq: number, decay: number, gain: number, q = 1.4) {
  const t = a.currentTime + at;
  const src = a.createBufferSource();
  src.buffer = noiseBuffer(a);
  src.playbackRate.value = vary(1, 0.1);
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = vary(freq);
  bp.Q.value = q;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t, Math.random() * 0.1);
  src.stop(t + decay + 0.02);
}

/** Past chastotali "tana" — stolga tegish hissi */
function thump(a: AudioContext, at: number, freq: number, decay: number, gain: number) {
  const t = a.currentTime + at;
  const o = a.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(vary(freq), t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.55, t + decay);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + decay + 0.02);
}

function chime(a: AudioContext, at: number, freq: number, gain: number) {
  const t = a.currentTime + at;
  for (const [mult, g0] of [[1, 1], [2.76, 0.25], [5.4, 0.08]] as const) {
    const o = a.createOscillator();
    o.type = "sine";
    o.frequency.value = freq * mult;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * g0, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 / mult);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 1.7);
  }
}

export const sounds = {
  /** ikki bo'lak bir-biriga ulandi — yengil karton "chiq" */
  join() {
    const a = ctx();
    tap(a, 0, 2600, 0.035, 0.5, 1.6);
    thump(a, 0, 190, 0.045, 0.12);
  },
  /** bo'lak doskadagi joyiga tushdi — xuddi shu "chiq", biroz aniqroq */
  lock() {
    const a = ctx();
    tap(a, 0, 2600, 0.035, 0.6, 1.6);
    thump(a, 0, 190, 0.045, 0.14);
  },
  /** jumboq tugadi — yumshoq qo'ng'iroqchalar */
  win() {
    const a = ctx();
    [784, 988, 1175, 1568].forEach((f, i) => chime(a, i * 0.11, f, 0.09));
  },
};
