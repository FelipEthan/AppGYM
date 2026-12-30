// Guardado de los datos de cada persona. Hay dos motores con la misma interfaz: la nube y el servidor propio.
import { MODE } from './config.js';
import { StoreError, readKey, writeKey, dropKey } from './local.js';
import { cloud } from './cloud.js';

export { MAX_USERS } from './local.js';

/* ---------- Servidor propio ---------- */
async function call(method, path, body, userId) {
  let res;
  try {
    res = await fetch(`api/${path}`, {
      method, credentials: 'same-origin',
      headers: { ...(body && { 'content-type': 'application/json' }), ...(userId && { 'x-user': userId }) },
      body: body && JSON.stringify(body),
    });
  } catch { throw new StoreError(0, 'Sin conexión con el servidor. Revisa que esté encendido.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new StoreError(res.status, data.error ?? 'El servidor no respondió bien.');
  return data;
}

const server = {
  kind: 'server',
  me: async () => (await call('GET', 'me')).user,
  register: async ({ name, password }) => (await call('POST', 'register', { name, password })).user,
  login: async ({ name, password }) => (await call('POST', 'login', { name, password })).user,
  logout: () => call('POST', 'logout', {}),
  getState: (userId) => call('GET', 'state', undefined, userId),
  putState: (userId, rev, state) => call('PUT', 'state', { rev, state }, userId),
  remove: (userId, password) => call('DELETE', 'account', { password }, userId),
};

export const auth = MODE === 'server' ? server : cloud;

/* ---------- Estado del usuario ---------- */
export const emptyState = () => ({ v: 1, goal: 4, sessions: {}, routines: [], custom: [], badges: {} });
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const strings = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []);

// Deja solo datos con la forma esperada: sirve para versiones viejas y para copias importadas.
export function normalize(raw) {
  const s = emptyState();
  if (!isObj(raw)) return s;
  if (Number.isInteger(raw.goal) && raw.goal >= 1 && raw.goal <= 7) s.goal = raw.goal;
  for (const [date, v] of Object.entries(isObj(raw.sessions) ? raw.sessions : {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && isObj(v)) {
      s.sessions[date] = {
        routineId: typeof v.routineId === 'string' ? v.routineId : null,
        routineName: typeof v.routineName === 'string' ? v.routineName : null,
        done: strings(v.done),
        ...(/^\d{2}:\d{2}$/.test(v.at) && { at: v.at }), // hora en que se marcó, solo si fue el mismo día
      };
    }
  }
  for (const r of Array.isArray(raw.routines) ? raw.routines : []) {
    if (isObj(r) && typeof r.id === 'string' && typeof r.name === 'string') s.routines.push({ id: r.id, name: r.name, exercises: strings(r.exercises) });
  }
  for (const c of Array.isArray(raw.custom) ? raw.custom : []) {
    if (isObj(c) && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.primary === 'string') {
      s.custom.push({ id: c.id, name: c.name, primary: c.primary, secondary: strings(c.secondary), archived: Boolean(c.archived) });
    }
  }
  for (const [id, date] of Object.entries(isObj(raw.badges) ? raw.badges : {})) {
    if (/^[a-z0-9-]+$/.test(id) && /^\d{4}-\d{2}-\d{2}$/.test(date)) s.badges[id] = date;
  }
  return s;
}


/* ---------- Unir cambios ---------- */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byId = (list) => Object.fromEntries(list.map((x) => [x.id, x]));

// Une lo cambiado aquí (mine) con lo cambiado en otro dispositivo (theirs), partiendo de la última versión común (base).
// Cada día, rutina y ejercicio se compara por separado; si ambos cambiaron lo mismo, gana lo de aquí.
export function merge(base, mine, theirs) {
  const pick = (b, m, t) => (same(m, b) ? t : m);
  const mergeMap = (b, m, t, both = (_, x) => x) => {
    const out = {};
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
      const changedTwice = m[k] && t[k] && !same(m[k], b[k]) && !same(t[k], b[k]);
      const v = changedTwice ? both(b[k], m[k], t[k]) : pick(b[k], m[k], t[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  };
  const mergeDay = (b, m, t) => {
    const before = b?.done ?? [];
    const kept = (id) => !before.includes(id) || (m.done.includes(id) && t.done.includes(id));
    const routine = b && m.routineId === b.routineId ? t : m.routineId ? m : t;
    const at = [m.at, t.at].filter(Boolean).sort()[0];
    return { routineId: routine.routineId, routineName: routine.routineName, done: [...new Set([...t.done, ...m.done])].filter(kept), ...(at && { at }) };
  };
  const mergeList = (k) => Object.values(mergeMap(byId(base[k]), byId(mine[k]), byId(theirs[k])));
  return {
    v: 1,
    goal: pick(base.goal, mine.goal, theirs.goal),
    sessions: mergeMap(base.sessions, mine.sessions, theirs.sessions, mergeDay),
    routines: mergeList('routines'),
    custom: mergeList('custom'),
    badges: mergeMap(base.badges, mine.badges, theirs.badges),
  };
}

/* ---------- Datos de la versión anterior ---------- */
// Antes las cuentas vivían solo en el navegador. Se pueden pasar a la nube; nunca se borran de aquí.
export function oldProfiles(userId) {
  if (auth.kind !== 'cloud') return [];
  const done = [...readKey('moved', []), ...readKey(`skip:${userId}`, [])];
  return readKey('users', []).filter((u) => !done.includes(u.id))
    .map((u) => ({ id: u.id, name: u.name, state: normalize(readKey(`state:${u.id}`, {}).state) }))
    .filter((p) => Object.keys(p.state.sessions).length || p.state.routines.length || p.state.custom.length);
}
export const markMoved = (id) => writeKey('moved', [...readKey('moved', []), id]);
export const skipProfiles = (userId, ids) => writeKey(`skip:${userId}`, [...readKey(`skip:${userId}`, []), ...ids]);

/* ---------- Sincronización ---------- */
const RETRY_MS = 5000;

export class UserData {
  constructor(userId, { onChange, onError, onPending }) {
    Object.assign(this, { userId, onChange, onError, onPending });
    this.cacheKey = `cache:${userId}`;
    this.dirty = false; // hay cambios en pantalla que aún no están guardados
    this.busy = null;
    this.alive = true;
  }

  async load() {
    const c = auth.cached && readKey(this.cacheKey, null);
    if (!c) return this.#pull();
    // Abre al instante con la copia del dispositivo y se pone al día por detrás.
    Object.assign(this, { rev: c.rev, dirty: c.dirty, base: normalize(c.base), state: normalize(c.state) });
    this.refresh();
  }

  // Muestra el cambio al instante y lo guarda después.
  update(change) {
    change(this.state);
    this.dirty = true;
    this.#cache();
    this.onChange();
    return this.flush();
  }

  flush() { return this.#run(false); }
  refresh() { return this.#run(true); }

  // Una operación a la vez, para que una lectura vieja no pise un guardado reciente.
  #run(pullFirst) {
    clearTimeout(this.timer);
    this.busy ??= this.#sync(pullFirst).finally(() => { this.busy = null; });
    return this.busy;
  }

  async #sync(pullFirst) {
    try {
      if (pullFirst) { await this.#pull(); if (this.alive) this.onChange(); }
      while (this.alive && this.dirty) await this.#push();
      if (this.alive) this.onPending(false);
    } catch (e) {
      if (!this.alive) return;
      if (e.status === 401) return this.onError(e);
      if (!this.dirty) return; // solo falló la lectura: se sigue con lo que hay en pantalla
      this.onPending(true, e);
      this.timer = setTimeout(() => this.flush(), RETRY_MS);
    }
  }

  async #push() {
    const sent = structuredClone(this.state);
    this.dirty = false;
    try {
      const { rev } = await auth.putState(this.userId, this.rev, sent);
      Object.assign(this, { rev, base: sent });
      this.#cache();
    } catch (e) {
      this.dirty = true;
      if (e.status !== 409) throw e;
      await this.#pull();
      if (this.alive) this.onChange();
    }
  }

  async #pull() {
    const { rev, state } = await auth.getState(this.userId);
    const remote = normalize(state);
    this.state = this.dirty ? merge(this.base, this.state, remote) : structuredClone(remote);
    Object.assign(this, { rev, base: remote });
    this.#cache();
  }

  #cache() {
    if (!auth.cached || !this.alive) return;
    try { writeKey(this.cacheKey, { rev: this.rev, dirty: this.dirty, base: this.base, state: this.state }); } catch { /* sin espacio: sigue en memoria */ }
  }

  stop({ forget = false } = {}) {
    this.alive = false;
    clearTimeout(this.timer);
    if (forget && auth.cached) dropKey(this.cacheKey);
  }
}
