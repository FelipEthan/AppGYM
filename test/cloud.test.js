import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeFirebase, fakeStorage } from './fake-firebase.js';
import { auth, UserData, merge, normalize, oldProfiles, markMoved } from '../docs/js/store.js';

let fb;
// Cada dispositivo tiene su propio almacenamiento; `on` indica cuál está en uso.
const on = (device) => { globalThis.localStorage = device; };
beforeEach(() => { fb = fakeFirebase(); globalThis.fetch = fb.fetch; });

const who = (n) => ({ name: n, email: `${n}@example.com`, password: 'clave-larga' });
const open = async (user) => {
  const log = { errors: [], pending: [] };
  const d = new UserData(user.id, { onChange() {}, onError: (e) => log.errors.push(e), onPending: (x) => log.pending.push(x) });
  await d.load();
  return Object.assign(d, { log });
};
const day = (d, ...done) => (s) => { s.sessions[d] = { routineId: null, routineName: null, done }; };

test('la cuenta creada en el computador funciona en el celular con los mismos datos', async () => {
  const pc = fakeStorage(); const phone = fakeStorage();
  on(pc);
  const a = await open(await auth.register(who('ana')));
  await a.update(day('2026-07-01', 'press-banca'));
  on(phone);
  assert.equal(await auth.me(), null);
  const user = await auth.login(who('ana'));
  assert.equal(user.name, 'ana');
  const b = await open(user);
  assert.deepEqual(b.state.sessions['2026-07-01'].done, ['press-banca']);
  await b.update(day('2026-07-02'));
  on(pc);
  await a.refresh();
  assert.deepEqual(Object.keys(a.state.sessions), ['2026-07-01', '2026-07-02']);
});

test('dos dispositivos que cambian a la vez conservan ambos cambios', async () => {
  on(fakeStorage());
  const user = await auth.register(who('ana'));
  const a = await open(user);
  const b = await open(user);
  await a.update(day('2026-07-01', 'prensa'));
  await b.update(day('2026-07-02', 'plancha'));
  assert.deepEqual(Object.keys(b.state.sessions).sort(), ['2026-07-01', '2026-07-02']);
  assert.equal(b.dirty, false);
});

test('sin conexión: guarda en el dispositivo, sobrevive al cierre y sincroniza al volver', async () => {
  const phone = fakeStorage(); const pc = fakeStorage();
  on(phone);
  const user = await auth.register(who('ana'));
  const first = await open(user);
  fb.online = false;
  await first.update(day('2026-07-03', 'prensa'));
  assert.deepEqual(first.log.pending, [true]);
  first.stop();
  assert.equal((await auth.me()).id, user.id);
  const again = await open(user);
  await again.busy;
  assert.ok(again.state.sessions['2026-07-03']);

  fb.online = true;
  on(pc);
  const other = await open(await auth.login(who('ana')));
  await other.update((s) => { s.goal = 6; });
  on(phone);
  await again.refresh();
  assert.equal(again.state.goal, 6);
  on(pc);
  await other.refresh();
  assert.ok(other.state.sessions['2026-07-03']);
  again.stop();
});

test('un cambio hecho mientras se guarda otro no se pierde', async () => {
  on(fakeStorage());
  const a = await open(await auth.register(who('ana')));
  let once = true;
  fb.before = async (_, method) => {
    if (method === 'PATCH' && once) { once = false; a.update(day('2026-07-05')); await new Promise((r) => setTimeout(r, 5)); }
  };
  await a.update(day('2026-07-04'));
  const saved = await auth.getState(a.userId);
  assert.deepEqual(Object.keys(saved.state.sessions), ['2026-07-04', '2026-07-05']);
});

test('máximo 5 cuentas; borrar una libera su cupo y cierra sus otros dispositivos', async () => {
  const devices = [];
  for (let i = 1; i <= 5; i++) { devices.push(fakeStorage()); on(devices[i - 1]); await auth.register(who(`p${i}`)); }
  on(fakeStorage());
  await assert.rejects(auth.register(who('p6')), /máximo/);
  assert.equal(fb.users.length, 5, 'no deja una cuenta sin cupo');
  await assert.rejects(auth.register(who('p1')), /Ya hay una cuenta/);
  await assert.rejects(auth.login({ ...who('p1'), password: 'otra' }), /incorrectos/);

  const user = await auth.login(who('p1'));
  await assert.rejects(auth.remove(user.id, 'mala'), /contraseña/);
  await auth.remove(user.id, 'clave-larga');
  on(fakeStorage());
  await auth.register(who('p6'));
  on(devices[0]);
  const old = await open(user).catch((e) => e);
  assert.equal(old.status, 401);
});

test('una pestaña no puede guardar en la cuenta de otra persona', async () => {
  const shared = fakeStorage(); on(shared);
  const a = await open(await auth.register(who('ana')));
  await auth.logout();
  const luis = await auth.register(who('luis'));
  await a.update(day('2026-07-01'));
  assert.equal(a.log.errors[0].status, 401);
  assert.equal((await auth.me()).id, luis.id);
  assert.equal((await auth.getState(luis.id)).state, null);
});

test('merge: borrados, días editados en ambos lados y rutinas', () => {
  const base = normalize({ sessions: { '2026-07-01': { done: ['a', 'b'] }, '2026-07-02': { done: [] } }, routines: [{ id: 'r', name: 'Vieja', exercises: [] }] });
  const mine = structuredClone(base); const theirs = structuredClone(base);
  mine.sessions['2026-07-01'].done = ['b', 'c'];
  theirs.sessions['2026-07-01'].done = ['a', 'b', 'd'];
  delete theirs.sessions['2026-07-02'];
  mine.routines[0].name = 'Nueva';
  theirs.routines.push({ id: 's', name: 'Otra', exercises: [] });
  const m = merge(base, mine, theirs);
  assert.deepEqual(m.sessions['2026-07-01'].done, ['b', 'd', 'c']);
  assert.ok(!('2026-07-02' in m.sessions));
  assert.deepEqual(m.routines.map((r) => r.name), ['Nueva', 'Otra']);
});

test('encuentra los datos de la versión anterior y no los borra al pasarlos', () => {
  const d = fakeStorage(); on(d);
  d.setItem('carga:users', JSON.stringify([{ id: 'x', name: 'Viejo' }, { id: 'y', name: 'Vacío' }]));
  d.setItem('carga:state:x', JSON.stringify({ rev: 3, state: { sessions: { '2026-07-01': { done: [] } } } }));
  assert.deepEqual(oldProfiles('u').map((p) => p.name), ['Viejo']);
  markMoved('x');
  assert.deepEqual(oldProfiles('u'), []);
  assert.ok(d.getItem('carga:state:x'));
});
