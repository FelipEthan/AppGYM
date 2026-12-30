// Cálculos puros: fechas, asistencia y estado muscular. Las fechas son textos AAAA-MM-DD en hora local.
import { MUSCLES, MUSCLE_IDS, CATALOG, ZONES } from './data.js';

export const FORGOTTEN_DAYS = 7;

/* ---------- Fechas ---------- */
const utc = (d) => { const [y, m, day] = d.split('-').map(Number); return Date.UTC(y, m - 1, day); };
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const addDays = (d, n) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utc(a) - utc(b)) / 864e5);
export const weekday = (d) => (new Date(utc(d)).getUTCDay() + 6) % 7; // 0 = lunes
export const weekStart = (d) => addDays(d, -weekday(d));
export const weekDays = (d) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(d), i));
export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const monthDays = (ym) => {
  const n = diffDays(`${addMonths(ym, 1)}-01`, `${ym}-01`);
  return Array.from({ length: n }, (_, i) => addDays(`${ym}-01`, i));
};

/* ---------- Ejercicios ---------- */
export const allExercises = (state) => [...CATALOG, ...state.custom];
export const exerciseIndex = (state) => new Map(allExercises(state).map((e) => [e.id, e]));

/* ---------- Asistencia ---------- */
export const attended = (state) => Object.keys(state.sessions).sort();
export const weekCount = (state, d) => weekDays(d).filter((x) => state.sessions[x]).length;

// Semanas seguidas cumpliendo la meta. La semana en curso suma si ya cumplió, y no corta la racha si aún no.
export function weekStreaks(state, now) {
  const met = new Set();
  const counts = {};
  for (const d of attended(state)) {
    const w = weekStart(d);
    counts[w] = (counts[w] ?? 0) + 1;
    if (counts[w] >= state.goal) met.add(w);
  }
  let best = 0;
  for (const w of met) {
    if (met.has(addDays(w, -7))) continue;
    let n = 1;
    while (met.has(addDays(w, 7 * n))) n++;
    best = Math.max(best, n);
  }
  let w = weekStart(now);
  if (!met.has(w)) w = addDays(w, -7);
  let current = 0;
  while (met.has(w)) { current++; w = addDays(w, -7); }
  return { current, best };
}

export function bestDayStreak(state) {
  let best = 0; let run = 0; let prev = null;
  for (const d of attended(state)) {
    run = prev && diffDays(d, prev) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

// Días asistidos frente a los esperados según la meta. Solo cuenta desde que la persona empezó y hasta hoy.
export function monthCompliance(state, ym, now, since) {
  const first = [since, attended(state)[0]].filter(Boolean).sort()[0] ?? now;
  const days = monthDays(ym).filter((d) => d <= now && d >= first);
  if (!days.length) return null;
  const done = days.filter((d) => state.sessions[d]).length;
  const expected = Math.max(1, Math.round((days.length * state.goal) / 7));
  return { done, expected, percent: Math.min(100, Math.round((done / expected) * 100)) };
}

export function weekdayCounts(state) {
  const counts = Array(7).fill(0);
  for (const d of attended(state)) counts[weekday(d)]++;
  return counts;
}

/* ---------- Músculos ---------- */
// Un ejercicio vale 1 para su músculo principal y 0,5 para los secundarios.
// Un músculo queda "trabajado" ese día al llegar a 1; por debajo es un estímulo ligero.
export function dayLoad(state, date, index = exerciseIndex(state)) {
  const load = {};
  for (const id of state.sessions[date]?.done ?? []) {
    const e = index.get(id);
    if (!e) continue;
    load[e.primary] = (load[e.primary] ?? 0) + 1;
    for (const m of e.secondary) if (m !== e.primary) load[m] = (load[m] ?? 0) + 0.5;
  }
  return load;
}

// Estado de cada músculo en la fecha `now`:
// recent (recién trabajado), recovering (en recuperación), ready (listo), forgotten (olvidado).
export function muscleStatus(state, now) {
  const index = exerciseIndex(state);
  const start = weekStart(now);
  const out = Object.fromEntries(MUSCLE_IDS.map((m) => [m, { last: null, light: null, week: false, weekLight: false }]));
  for (const date of attended(state)) {
    if (date > now) continue;
    for (const [m, n] of Object.entries(dayLoad(state, date, index))) {
      const s = out[m];
      if (!s) continue;
      if (n >= 1) { s.last = date; if (date >= start) s.week = true; }
      else { s.light = date; if (date >= start) s.weekLight = true; }
    }
  }
  for (const m of MUSCLE_IDS) {
    const s = out[m];
    const { rest } = MUSCLES[m];
    s.days = s.last ? diffDays(now, s.last) : null;
    const lightDays = s.light ? diffDays(now, s.light) : null;
    // Un estímulo ligero solo pide descanso el mismo día.
    s.restLeft = Math.max(0, s.days === null ? 0 : rest - s.days, lightDays === 0 ? 1 : 0);
    if (s.days !== null && s.days < rest) s.status = s.days === 0 || rest - s.days >= 2 ? 'recent' : 'recovering';
    else if (lightDays === 0) s.status = 'recovering';
    else if (s.days === null || s.days >= FORGOTTEN_DAYS) s.status = 'forgotten';
    else s.status = 'ready';
  }
  return out;
}

export const missingThisWeek = (state, now, status = muscleStatus(state, now)) => MUSCLE_IDS.filter((m) => !status[m].week);

// Recomienda la zona con más descanso acumulado entre los músculos ya recuperados, y la rutina que mejor la cubre.
export function suggest(state, now) {
  const status = muscleStatus(state, now);
  const priority = (m) => {
    const s = status[m];
    if (s.restLeft > 0) return -4;
    return (Math.min(s.days ?? 14, 14) + (s.week ? 0 : 3)) * (MUSCLES[m].minor ? 0.4 : 1);
  };
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : -Infinity);
  const zones = Object.keys(ZONES).filter((z) => z !== 'centro').map((zone) => {
    const main = MUSCLE_IDS.filter((m) => MUSCLES[m].zone === zone && !MUSCLES[m].minor);
    return { zone, ready: main.filter((m) => status[m].restLeft === 0), score: mean(main.map(priority)) };
  }).filter((z) => z.ready.length >= 2).sort((a, b) => b.score - a.score);
  if (!zones.length) return { rest: true, muscles: [], routine: null };

  const { zone, ready } = zones[0];
  const index = exerciseIndex(state);
  const routine = state.routines.map((r) => {
    const worked = [...new Set(r.exercises.map((id) => index.get(id)?.primary).filter(Boolean))];
    return { r, hits: worked.filter((m) => ready.includes(m)).length, score: mean(worked.map(priority)) };
  }).filter((x) => x.hits > 0 && x.score > 0).sort((a, b) => b.score - a.score || b.hits - a.hits)[0]?.r ?? null;
  return { rest: false, zone, muscles: ready, routine };
}

// Días en que se trabajó cada músculo en los últimos `days` días.
export function muscleBalance(state, now, days = 30) {
  const index = exerciseIndex(state);
  const from = addDays(now, 1 - days);
  const counts = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0]));
  let sessions = 0;
  for (const d of attended(state)) {
    if (d < from || d > now || !state.sessions[d].done.length) continue;
    sessions++;
    for (const [m, n] of Object.entries(dayLoad(state, d, index))) if (n >= 1 && m in counts) counts[m]++;
  }
  // Alerta: músculos principales por debajo de la mitad del promedio. Con menos de 4 sesiones no dice nada útil.
  const main = MUSCLE_IDS.filter((m) => !MUSCLES[m].minor);
  const average = main.reduce((a, m) => a + counts[m], 0) / main.length;
  const neglected = sessions >= 4 ? main.filter((m) => counts[m] < average / 2) : [];
  return { counts, sessions, neglected };
}
