// Cuentas y guardado. Hay dos motores con la misma interfaz: servidor (API) y dispositivo (localStorage).
import { MODE } from './config.js';

export const MAX_USERS = 5;
export class StoreError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- Servidor ---------- */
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
  me: async () => (await call('GET', 'me')).user,
  register: async (name, password) => (await call('POST', 'register', { name, password })).user,
  login: async (name, password) => (await call('POST', 'login', { name, password })).user,
  logout: () => call('POST', 'logout', {}),
  getState: (userId) => call('GET', 'state', undefined, userId),
  putState: (userId, rev, state) => call('PUT', 'state', { rev, state }, userId),
  remove: (userId, password) => call('DELETE', 'account', { password }, userId),
};

/* ---------- Dispositivo ---------- */
// Prefijo del nombre anterior de la app. No cambiarlo: las cuentas ya guardadas dejarían de verse.
const K = 'carga:';
const getJson = (key, fallback) => JSON.parse(localStorage.getItem(K + key) ?? 'null') ?? fallback;
const setJson = (key, value) => {
  try { localStorage.setItem(K + key, JSON.stringify(value)); } catch { throw new StoreError(507, 'No queda espacio en este navegador.'); }
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function derive(password, salt) {
  if (!globalThis.crypto?.subtle) throw new StoreError(400, 'Abre la app con https o desde localhost para poder entrar.');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 210000 }, key, 256));
}
const strip = ({ id, name, createdAt }) => ({ id, name, createdAt });
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const activeId = () => getJson('active', null);

const device = {
  async me() {
    const u = getJson('users', []).find((x) => x.id === activeId());
    return u ? strip(u) : null;
  },
  async register(name, password) {
    name = name.trim();
    if (name.length < 2 || name.length > 30) throw new StoreError(400, 'El nombre debe tener entre 2 y 30 caracteres.');
    if (password.length < 6) throw new StoreError(400, 'La contraseña debe tener al menos 6 caracteres.');
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await derive(password, salt);
    const users = getJson('users', []);
    if (users.some((u) => sameName(u.name, name))) throw new StoreError(409, 'Ese nombre ya está en uso. Elige otro.');
    if (users.length >= MAX_USERS) throw new StoreError(403, `Ya hay ${MAX_USERS} cuentas, que es el máximo.`);
    const u = { id: hex(crypto.getRandomValues(new Uint8Array(12))), name, createdAt: new Date().toISOString(), salt, hash };
    setJson('users', [...users, u]);
    setJson('active', u.id);
    return strip(u);
  },
  async login(name, password) {
    const u = getJson('users', []).find((x) => sameName(x.name, name));
    if (!u || (await derive(password, u.salt)) !== u.hash) throw new StoreError(401, 'Usuario o contraseña incorrectos.');
    setJson('active', u.id);
    return strip(u);
  },
  async logout() { localStorage.removeItem(`${K}active`); },
  async getState(userId) {
    if (activeId() !== userId) throw new StoreError(401, 'Tu sesión terminó. Vuelve a entrar.');
    return getJson(`state:${userId}`, { rev: 0, state: null });
  },
  async putState(userId, rev, state) {
    const current = await this.getState(userId);
    if (current.rev !== rev) throw new StoreError(409, 'Los datos cambiaron en otra pestaña.');
    setJson(`state:${userId}`, { rev: rev + 1, state });
    return { rev: rev + 1 };
  },
  async remove(id, password) {
    const users = getJson('users', []);
    const u = users.find((x) => x.id === id);
    if (!u || (await derive(password, u.salt)) !== u.hash) throw new StoreError(403, 'La contraseña no es correcta.');
    setJson('users', users.filter((x) => x.id !== id));
    localStorage.removeItem(`${K}state:${id}`);
    localStorage.removeItem(`${K}active`);
  },
};

export const isDevice = MODE !== 'server';
export const auth = isDevice ? device : server;

/* ---------- Estado del usuario ---------- */
const emptyState = () => ({ v: 1, goal: 4, sessions: {}, routines: [], custom: [] });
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
  return s;
}

const RETRY_MS = 5000;

export class UserData {
  constructor(userId, { onChange, onError, onPending }) {
    Object.assign(this, { userId, onChange, onError, onPending });
    this.pending = []; // cambios visibles en pantalla que aún no se han guardado
    this.busy = null;
    this.alive = true;
  }

  async load() {
    const { rev, state } = await auth.getState(this.userId);
    this.rev = rev;
    this.state = normalize(state);
    for (const change of this.pending) change(this.state);
  }

  // Muestra el cambio al instante y lo guarda después. Cada cambio debe poder aplicarse
  // de nuevo sobre una versión más reciente de los datos (por ejemplo, de otro dispositivo).
  update(change) {
    change(this.state);
    this.pending.push(change);
    this.onChange();
    return this.flush();
  }

  flush() {
    clearTimeout(this.timer);
    this.busy ??= this.#save().finally(() => { this.busy = null; });
    return this.busy;
  }

  async #save() {
    while (this.alive && this.pending.length) {
      const count = this.pending.length;
      try {
        ({ rev: this.rev } = await auth.putState(this.userId, this.rev, this.state));
        this.pending.splice(0, count);
      } catch (e) {
        if (!this.alive) return;
        try {
          if (e.status !== 409) throw e;
          await this.load();
          this.onChange();
        } catch (err) {
          if (err.status === 401) this.onError(err);
          else {
            this.onPending(true, err);
            this.timer = setTimeout(() => this.flush(), RETRY_MS);
          }
          return;
        }
      }
    }
    if (this.alive) this.onPending(false);
  }

  stop() { this.alive = false; clearTimeout(this.timer); }
}
