import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, badgeStats, reviewBadges } from '../docs/js/badges.js';
import { merge, normalize } from '../docs/js/store.js';
import { addDays } from '../docs/js/logic.js';
import { CATALOG, MUSCLES } from '../docs/js/data.js';

const START = '2026-01-05'; // lunes
const make = (offsets, extra = () => ({}), goal = 3) => normalize({ goal, sessions: Object.fromEntries(offsets.map((n) => [addDays(START, n), { done: [], ...extra(n) }])) });
const won = (s, today = '2026-12-31') => reviewBadges(s, today).won.map((b) => b.id);
const weeks = (n, days = [0, 2, 4]) => Array.from({ length: n }, (_, w) => days.map((d) => w * 7 + d)).flat();

test('ids únicos y sin insignias al empezar', () => {
  assert.equal(new Set(BADGES.map((b) => b.id)).size, BADGES.length);
  assert.deepEqual(won(make([])), []);
  assert.deepEqual(won(make([0])), ['primer-dia']);
});

test('meses: 4 semanas con la meta cumplida cada uno, aunque no sean seguidas', () => {
  assert.ok(!won(make(weeks(3))).includes('mes-1'));
  assert.ok(won(make(weeks(4))).includes('mes-1'));
  assert.ok(won(make([...weeks(3), ...weeks(1).map((d) => d + 70)])).includes('mes-1'));
  const year = won(make(weeks(52)));
  for (const n of [1, 2, 3, 6, 9, 12]) assert.ok(year.includes(`mes-${n}`));
  assert.ok(!year.includes('mes-24'));
});

test('racha de 30 días: admite 3 días de descanso, no 4', () => {
  assert.equal(badgeStats(make([0, 4, 8, 12, 16, 20, 24, 28, 29])).run, 30);
  assert.equal(badgeStats(make([0, 5, 10])).run, 1);
  assert.ok(won(make(weeks(5))).includes('racha-30'));
});

test('cuerpo equilibrado exige los músculos principales en la misma semana', () => {
  const one = (minor) => Object.keys(MUSCLES).filter((m) => minor || !MUSCLES[m].minor).map((m) => CATALOG.find((e) => e.primary === m).id);
  const full = won(make([0], () => ({ done: one(false) })));
  assert.ok(full.includes('equilibrado') && !full.includes('completo'));
  assert.ok(won(make([0], () => ({ done: one(true) }))).includes('completo'));
  const list = one(false);
  assert.ok(!won(make([0, 7], (n) => ({ done: n ? list.slice(6) : list.slice(0, 6) }))).includes('equilibrado'));
});

test('madrugador y nocturno usan la hora guardada', () => {
  assert.ok(won(make([0, 1, 2, 3, 4], () => ({ at: '07:59' }))).includes('madrugador'));
  assert.ok(!won(make([0, 1, 2, 3, 4], () => ({ at: '08:00' }))).includes('madrugador'));
  assert.ok(won(make([0, 1, 2, 3, 4], () => ({ at: '20:00' }))).includes('nocturno'));
  assert.ok(!won(make([0, 1, 2, 3, 4])).includes('madrugador'));
});

test('lo desbloqueado no se pierde, salvo si se corrige el mismo día', () => {
  const s = make([]);
  s.badges = { 'primer-dia': '2026-01-05' };
  assert.deepEqual(reviewBadges(s, '2026-01-05').undone, ['primer-dia']);
  assert.deepEqual(reviewBadges(s, '2026-01-06').undone, []);
});

test('las insignias y la hora sobreviven a la sincronización', () => {
  const base = make([0]);
  const a = structuredClone(base); const b = structuredClone(base);
  a.badges.x = '2026-01-05'; b.badges.y = '2026-01-06';
  a.sessions[START].at = '07:00'; b.sessions[START].done = ['prensa'];
  const m = merge(base, a, b);
  assert.deepEqual(m.badges, { x: '2026-01-05', y: '2026-01-06' });
  assert.deepEqual(m.sessions[START], { routineId: null, routineName: null, done: ['prensa'], at: '07:00' });
  assert.deepEqual(normalize(m), m);
});
