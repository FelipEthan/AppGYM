// Cuentas (Firebase Authentication) y datos (Firestore) por sus API REST, sin descargar el SDK.
// Estos datos identifican el proyecto y son públicos: lo que protege la información son las reglas de firestore.rules.
import { StoreError, MAX_USERS, readKey, writeKey, dropKey } from './local.js';

const PROJECT = 'sthenos-8f085';
const API_KEY = 'AIzaSyDTD-Vz-s7x9PoyTmSimEzGoMp8jd4dr4o';
const DOCS = `projects/${PROJECT}/databases/(default)/documents`;
const FIRESTORE = `https://firestore.googleapis.com/v1/${DOCS}`;
const ACCOUNTS = 'https://identitytoolkit.googleapis.com/v1/accounts:';
const TOKEN = 'https://securetoken.googleapis.com/v1/token';
const ENDED = 'Tu sesión terminó. Vuelve a entrar.';

const ERRORS = {
  EMAIL_EXISTS: [409, 'Ya hay una cuenta con ese correo. Entra con ella.'],
  INVALID_LOGIN_CREDENTIALS: [403, 'Correo o contraseña incorrectos.'],
  EMAIL_NOT_FOUND: [403, 'Correo o contraseña incorrectos.'],
  INVALID_PASSWORD: [403, 'Correo o contraseña incorrectos.'],
  INVALID_EMAIL: [400, 'Ese correo no es válido.'],
  WEAK_PASSWORD: [400, 'La contraseña debe tener al menos 6 caracteres.'],
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: [400, 'Esa contraseña es muy débil. Prueba con una más larga.'],
  TOO_MANY_ATTEMPTS_TRY_LATER: [429, 'Demasiados intentos. Espera unos minutos.'],
  ADMIN_ONLY_OPERATION: [403, 'Ya no se permiten cuentas nuevas.'],
  OPERATION_NOT_ALLOWED: [403, 'Ya no se permiten cuentas nuevas.'],
  USER_DISABLED: [401, 'Esta cuenta está desactivada.'],
  TOKEN_EXPIRED: [401, ENDED], USER_NOT_FOUND: [401, ENDED], INVALID_REFRESH_TOKEN: [401, ENDED],
  INVALID_ID_TOKEN: [401, ENDED], UNAUTHENTICATED: [401, ENDED],
  FAILED_PRECONDITION: [409, 'Los datos cambiaron en otro dispositivo.'],
  ALREADY_EXISTS: [409, 'Los datos cambiaron en otro dispositivo.'],
  NOT_FOUND: [404, 'No se encontraron tus datos.'],
  PERMISSION_DENIED: [403, 'La base de datos rechazó el acceso. Revisa las reglas de Firestore.'],
  RESOURCE_EXHAUSTED: [429, 'Se alcanzó el límite diario gratuito de Firebase. Vuelve a funcionar mañana.'],
};

async function request(url, { method = 'POST', body, form, token } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { ...((body || form) && { 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: form ? new URLSearchParams(form).toString() : body && JSON.stringify(body),
    });
  } catch { throw new StoreError(0, 'Sin conexión a internet.'); }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  // Authentication pone el código en message («WEAK_PASSWORD : ...») y Firestore en status.
  const [status, message] = ERRORS[data.error?.message?.split(' ')[0]] ?? ERRORS[data.error?.status] ?? [res.status, 'La nube no respondió bien. Intenta de nuevo.'];
  throw new StoreError(status, message);
}
const account = (action, body) => request(`${ACCOUNTS}${action}?key=${API_KEY}`, { body });

/* ---------- Sesión ---------- */
const session = () => readKey('session', null);
let live = null; // { id, token, until }: el token dura una hora y solo vive en memoria

function remember(id, token, seconds) {
  live = { id, token, until: Date.now() + (Number(seconds) - 60) * 1000 };
  return token;
}
// Cierra la sesión de esa persona sin tocar la de otra que haya entrado en otra pestaña.
function end(userId) {
  if (session()?.id === userId) dropKey('session');
  live = null;
  return new StoreError(401, ENDED);
}
async function tokenFor(userId) {
  const s = session();
  if (!s || s.id !== userId) throw new StoreError(401, ENDED);
  if (live?.id === userId && live.until > Date.now()) return live.token;
  let r;
  try { r = await request(`${TOKEN}?key=${API_KEY}`, { form: { grant_type: 'refresh_token', refresh_token: s.refresh } }); } catch (e) {
    throw e.status === 401 ? end(userId) : e;
  }
  const now = session();
  if (now?.id === userId) writeKey('session', { ...now, refresh: r.refresh_token });
  return remember(userId, r.id_token, r.expires_in);
}
const publicUser = ({ id, name, createdAt }) => ({ id, name, createdAt });
function open(r, name, createdAt) {
  writeKey('session', { id: r.localId, email: r.email, refresh: r.refreshToken, name, createdAt });
  remember(r.localId, r.idToken, r.expiresIn);
  return publicUser(session());
}

/* ---------- Datos ---------- */
const slot = (n) => `${DOCS}/cupos/${n}`;
const doc = (id) => `${DOCS}/usuarios/${id}`;
const commit = (writes, token) => request(`${FIRESTORE}:commit`, { body: { writes }, token });

// Reserva uno de los cupos y crea los datos vacíos en una sola operación.
async function claim(id, token) {
  for (let attempt = 0; ; attempt++) {
    const { documents = [] } = await request(`${FIRESTORE}/cupos`, { method: 'GET', token });
    const taken = new Set(documents.map((d) => d.name.split('/').pop()));
    const free = Array.from({ length: MAX_USERS }, (_, i) => String(i + 1)).find((n) => !taken.has(n));
    if (!free) throw new StoreError(403, `Ya hay ${MAX_USERS} cuentas, que es el máximo.`);
    try {
      return await commit([
        { update: { name: slot(free), fields: { uid: { stringValue: id } } }, currentDocument: { exists: false } },
        { update: { name: doc(id), fields: { cupo: { stringValue: free }, data: { stringValue: 'null' } } }, currentDocument: { exists: false } },
      ], token);
    } catch (e) {
      // Otra persona pudo tomar el mismo cupo en ese instante.
      if (![403, 409].includes(e.status) || attempt === 2) throw e;
    }
  }
}
const getDoc = async (id, token) => {
  try { return await request(`${FIRESTORE}/usuarios/${id}`, { method: 'GET', token }); } catch (e) { if (e.status === 404) return null; throw e; }
};

export const cloud = {
  kind: 'cloud',
  cached: true, // guarda una copia en el dispositivo para abrir y marcar sin conexión

  async me() { const s = session(); return s ? publicUser(s) : null; },

  async register({ name, email, password }) {
    name = name.trim();
    if (name.length < 2) throw new StoreError(400, 'El nombre debe tener al menos 2 caracteres.');
    const r = await account('signUp', { email: email.trim(), password, displayName: name, returnSecureToken: true });
    try { await claim(r.localId, r.idToken); } catch (e) {
      await account('delete', { idToken: r.idToken }).catch(() => {});
      throw e;
    }
    return open(r, name, new Date().toISOString());
  },

  async login({ email, password }) {
    const r = await account('signInWithPassword', { email: email.trim(), password, returnSecureToken: true });
    const [{ users }, data] = await Promise.all([account('lookup', { idToken: r.idToken }), getDoc(r.localId, r.idToken)]);
    if (!data) await claim(r.localId, r.idToken); // el registro se cortó a medias
    return open(r, users[0].displayName || r.email.split('@')[0], new Date(Number(users[0].createdAt)).toISOString());
  },

  async logout() { dropKey('session'); live = null; },

  resetPassword: (email) => account('sendOobCode', { requestType: 'PASSWORD_RESET', email: email.trim() })
    .catch((e) => { if (e.status !== 403) throw e; }), // no revela si el correo tiene cuenta

  async getState(userId) {
    const d = await getDoc(userId, await tokenFor(userId));
    if (!d) throw end(userId);
    return { rev: d.updateTime, state: JSON.parse(d.fields.data.stringValue) };
  },

  // La versión es la hora de la última escritura: si otro dispositivo guardó después, Firestore rechaza el cambio.
  async putState(userId, rev, state) {
    const query = new URLSearchParams({ 'updateMask.fieldPaths': 'data', 'currentDocument.updateTime': rev });
    const d = await request(`${FIRESTORE}/usuarios/${userId}?${query}`, {
      method: 'PATCH', token: await tokenFor(userId), body: { fields: { data: { stringValue: JSON.stringify(state) } } },
    });
    return { rev: d.updateTime };
  },

  async remove(userId, password) {
    const s = session();
    if (s?.id !== userId) throw new StoreError(401, ENDED);
    let r;
    try { r = await account('signInWithPassword', { email: s.email, password, returnSecureToken: true }); } catch (e) {
      throw e.status === 403 ? new StoreError(403, 'La contraseña no es correcta.') : e;
    }
    const d = await getDoc(userId, r.idToken);
    if (d) await commit([{ delete: slot(d.fields.cupo.stringValue) }, { delete: doc(userId) }], r.idToken);
    await account('delete', { idToken: r.idToken });
    await this.logout();
  },
};
