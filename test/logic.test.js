import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../docs/js/logic.js';
import { CATALOG, MUSCLES, TEMPLATES } from '../docs/js/data.js';
import { normalize } from '../docs/js/store.js';

const NOW = '2026-07-15'; // miércoles; la semana empieza el lunes 13
const make = (days, extra = {}) => normalize({
  goal: 3, ...extra,
  sessions: Object.fromEntries(Object.entries(days).map(([d, done]) => [d, { done }])),
});

test('el catálogo solo usa músculos y ejercicios que existen', () => {
  const ids = new Set(CATALOG.map((e) => e.id));
  assert.equal(ids.size, CATALOG.length);
  for (const e of CATALOG) for (const m of [e.primary, ...e.secondary]) assert.ok(MUSCLES[m], `${e.id}: ${m}`);
  for (const m of Object.keys(MUSCLES)) assert.ok(CATALOG.some((e) => e.primary === m), m);
  for (const t of TEMPLATES) for (const r of t.routines) for (const id of r.exercises) assert.ok(ids.has(id), id);
});

test('fechas: semanas desde el lunes, cambio de año y bisiesto', () => {
  assert.equal(L.weekStart('2026-07-19'), '2026-07-13');
  assert.equal(L.weekStart('2027-01-01'), '2026-12-28');
  assert.equal(L.addMonths('2026-12', 1), '2027-01');
  assert.equal(L.monthDays('2028-02').length, 29);
  assert.equal(L.today(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('estado muscular pasa de fatigado a listo y, en otra semana, a pendiente', () => {
  const s = make({ [NOW]: ['press-banca'] });
  const at = (n) => L.muscleStatus(s, L.addDays(NOW, n));
  assert.equal(at(0).pecho.status, 'recent');
  assert.equal(at(1).pecho.status, 'recent');
  assert.equal(at(2).pecho.status, 'ready');
  assert.equal(at(4).pecho.status, 'ready');
  assert.equal(at(5).pecho.status, 'pending');
  assert.equal(at(0).isquios.status, 'pending');
});

test('un secundario es ligero; dos en el mismo día cuentan como trabajado', () => {
  const one = L.muscleStatus(make({ [NOW]: ['press-banca'] }), NOW).triceps;
  assert.deepEqual([one.week, one.weekLight, one.status], [false, true, 'recent']);
  const two = L.muscleStatus(make({ [NOW]: ['press-banca', 'press-inclinado'] }), NOW).triceps;
  assert.deepEqual([two.week, two.status], [true, 'recent']);
});

test('faltantes solo mira la semana en curso', () => {
  const s = make({ '2026-07-12': ['sentadilla'], '2026-07-13': ['press-banca'] });
  const missing = L.missingThisWeek(s, NOW);
  assert.ok(missing.includes('cuadriceps'));
  assert.ok(!missing.includes('pecho'));
});

test('racha semanal: la semana en curso no corta y suma al cumplir', () => {
  const days = ['2026-06-29', '2026-06-30', '2026-07-01', '2026-07-06', '2026-07-07', '2026-07-08', '2026-07-13'];
  const s = make(Object.fromEntries(days.map((d) => [d, []])));
  assert.deepEqual(L.weekStreaks(s, NOW), { current: 2, best: 2 });
  s.sessions['2026-07-14'] = s.sessions[NOW] = { done: [] };
  assert.deepEqual(L.weekStreaks(s, NOW), { current: 3, best: 3 });
  assert.equal(L.weekStreaks(s, '2026-07-29').current, 0);
  assert.equal(L.bestDayStreak(s), 3);
});

test('cumplimiento mensual no castiga los días antes de empezar', () => {
  const s = make({ '2026-07-13': [], '2026-07-14': [], '2026-07-15': [] });
  assert.deepEqual(L.monthCompliance(s, '2026-07', NOW, '2026-07-09'), { done: 3, expected: 3, percent: 100 });
  assert.equal(L.monthCompliance(s, '2026-06', NOW, '2026-07-09'), null);
});

test('la sugerencia evita lo que está en recuperación y ofrece una rutina que lo cubre', () => {
  const routines = TEMPLATES[0].routines.map((r, i) => ({ id: `r${i}`, ...r }));
  const s = make({ '2026-07-10': routines[2].exercises, '2026-07-14': routines[0].exercises }, { routines });
  const a = L.suggest(s, NOW);
  assert.equal(a.zone, 'jalon');
  assert.equal(a.routine.id, 'r1');
  s.sessions[NOW] = { done: routines[1].exercises };
  assert.equal(L.suggest(s, L.addDays(NOW, 1)).zone, 'pierna');
  s.sessions[NOW].done = routines.flatMap((r) => r.exercises);
  assert.equal(L.suggest(s, L.addDays(NOW, 1)).rest, true);
});

test('equilibrio: alerta lo descuidado solo con datos suficientes', () => {
  const s = make({ '2026-07-10': ['press-banca'], '2026-07-12': ['press-banca'], '2026-07-14': ['jalon-pecho'] });
  assert.deepEqual(L.muscleBalance(s, NOW).neglected, []);
  s.sessions[NOW] = { done: ['press-banca'] };
  const b = L.muscleBalance(s, NOW);
  assert.equal(b.counts.pecho, 3);
  assert.ok(b.neglected.includes('isquios') && !b.neglected.includes('pecho'));
});

test('normalize descarta datos con forma inesperada', () => {
  const s = normalize({ goal: 99, sessions: { hoy: {}, '2026-01-01': { done: ['a', 3] } }, routines: [null, { id: 'x' }], custom: 'no' });
  assert.deepEqual(s, { v: 1, goal: 4, sessions: { '2026-01-01': { routineId: null, routineName: null, done: ['a'] } }, routines: [], custom: [], badges: {} });
});
