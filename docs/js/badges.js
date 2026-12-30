// Insignias: cómo se gana cada una y cómo se dibuja. Una vez desbloqueada se guarda y ya no se pierde.
import * as L from './logic.js';
import { MUSCLES, MUSCLE_IDS } from './data.js';

const MAIN = MUSCLE_IDS.filter((m) => !MUSCLES[m].minor);
const WEEKS_PER_MONTH = 4;
export const MAX_REST = 3; // días libres seguidos que admite la racha de 30 días

const ICONS = {
  check: 'M5 12.5l4.5 4.5L19 7.5',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  body: 'M12 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM5 9.500h14M12 9.500v6M12 15.500l-3.5 6M12 15.500l3.5 6',
  star: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.200L12 17l-5.6 3 1.2-6.200L3 9.500l6.3-.8Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2.500M12 19.500V22M2 12h2.500M19.5 12H22M5 5l1.7 1.700M17.3 17.300L19 19M5 19l1.7-1.700M17.3 6.700L19 5',
  moon: 'M20 14.500A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.500Z',
};

const months = [[1, 'Primer mes'], [2, '2 meses'], [3, '3 meses'], [6, 'Medio año'], [9, '9 meses'], [12, 'Un año'], [24, 'Dos años']]
  .map(([n, name]) => ({
    id: `mes-${n}`, name, color: 'cyan', big: n < 12 ? n : n / 12, unit: n === 1 ? 'MES' : n < 12 ? 'MESES' : n === 12 ? 'AÑO' : 'AÑOS',
    text: `Cumple tu meta en ${n * WEEKS_PER_MONTH} semanas, seguidas o no`, stat: 'weeks', target: n * WEEKS_PER_MONTH,
  }));
const visits = [10, 50, 100, 250].map((n) => ({
  id: `dias-${n}`, name: `${n} asistencias`, color: 'green', big: n, unit: 'DÍAS', text: `Ve al gimnasio ${n} días en total`, stat: 'days', target: n,
}));

export const BADGES = [
  { id: 'primer-dia', name: 'Primer día', color: 'green', icon: 'check', text: 'Marca tu primera asistencia', stat: 'days', target: 1 },
  { id: 'primera-meta', name: 'Primera meta', color: 'cyan', icon: 'target', text: 'Cumple tu meta semanal una vez', stat: 'weeks', target: 1 },
  ...months,
  { id: 'racha-30', name: 'Racha de 30 días', color: 'crimson', big: 30, unit: 'RACHA', text: `30 días sin descansar más de ${MAX_REST} seguidos`, stat: 'run', target: 30 },
  { id: 'racha-90', name: 'Racha de 90 días', color: 'crimson', big: 90, unit: 'RACHA', text: `90 días sin descansar más de ${MAX_REST} seguidos`, stat: 'run', target: 90 },
  { id: 'equilibrado', name: 'Cuerpo equilibrado', color: 'purple', icon: 'body', text: `Trabaja los ${MAIN.length} músculos principales en una misma semana`, stat: 'main', target: MAIN.length },
  { id: 'completo', name: 'Cuerpo completo', color: 'purple', icon: 'star', text: `Trabaja los ${MUSCLE_IDS.length} músculos en una misma semana, también las zonas pequeñas`, stat: 'all', target: MUSCLE_IDS.length },
  { id: 'madrugador', name: 'Madrugador', color: 'gold', icon: 'sun', text: 'Marca 5 asistencias antes de las 8:00 a. m.', stat: 'early', target: 5 },
  { id: 'nocturno', name: 'Nocturno', color: 'gold', icon: 'moon', text: 'Marca 5 asistencias después de las 8:00 p. m.', stat: 'late', target: 5 },
  ...visits,
];

export function badgeStats(state) {
  const days = L.attended(state);
  const index = L.exerciseIndex(state);
  const perWeek = {};
  for (const d of days) {
    const w = (perWeek[L.weekStart(d)] ??= { days: 0, muscles: new Set() });
    w.days++;
    for (const [m, n] of Object.entries(L.dayLoad(state, d, index))) if (n >= 1) w.muscles.add(m);
  }
  const weeks = Object.values(perWeek);
  let run = 0; let start = null; let prev = null;
  for (const d of days) {
    if (!prev || L.diffDays(d, prev) - 1 > MAX_REST) start = d;
    run = Math.max(run, L.diffDays(d, start) + 1);
    prev = d;
  }
  const hours = days.map((d) => state.sessions[d].at).filter(Boolean);
  return {
    days: days.length,
    weeks: weeks.filter((w) => w.days >= state.goal).length,
    run,
    main: Math.max(0, ...weeks.map((w) => MAIN.filter((m) => w.muscles.has(m)).length)),
    all: Math.max(0, ...weeks.map((w) => w.muscles.size)),
    early: hours.filter((h) => h >= '04:00' && h < '08:00').length,
    late: hours.filter((h) => h >= '20:00').length,
  };
}

// Qué insignias nuevas se ganaron, y cuáles de hoy dejan de valer porque se corrigió lo marcado.
export function reviewBadges(state, today) {
  const stats = badgeStats(state);
  const earned = (b) => stats[b.stat] >= b.target;
  return {
    won: BADGES.filter((b) => earned(b) && !state.badges[b.id]),
    undone: BADGES.filter((b) => state.badges[b.id] === today && !earned(b)).map((b) => b.id),
  };
}

// La insignia es un disco de barra visto de frente.
export const medal = (b, on = true) => `<svg class="medal ${on ? `m-${b.color}` : 'off'}" viewBox="0 0 100 100" aria-hidden="true">
  <circle class="rim" cx="50" cy="50" r="47"/><circle class="face" cx="50" cy="50" r="38"/><circle class="ring" cx="50" cy="50" r="42.5"/>
  ${b.icon ? `<path class="sign" transform="translate(26 26) scale(2)" d="${ICONS[b.icon]}"/>`
    : `<text class="big" x="50" y="${b.big > 99 ? 56 : 58}" style="font-size:${b.big > 99 ? 27 : 34}px">${b.big}</text><text class="unit" x="50" y="73">${b.unit}</text>`}</svg>`;
