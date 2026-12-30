// Almacenamiento en archivos JSON: uno para cuentas y sesiones, y uno por usuario con sus datos.
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

export const MAX_USERS = 5;
const SESSION_MS = 60 * 24 * 60 * 60 * 1000; // 60 días

const sha = (s) => createHash('sha256').update(s).digest('hex');
const hashPassword = (password, salt) => scryptSync(password, salt, 64).toString('hex');

export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function openDb(dir) {
  mkdirSync(dir, { recursive: true });
  const accountsFile = join(dir, 'cuentas.json');
  const stateFile = (id) => join(dir, `usuario-${id}.json`);

  // Escribe en un temporal y renombra, para no dejar archivos a medias si se apaga el equipo.
  const write = (file, value) => {
    writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1));
    renameSync(`${file}.tmp`, file);
  };
  const read = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);

  const db = read(accountsFile, { users: [], sessions: {} });
  const save = () => write(accountsFile, db);
  const publicUser = (u) => ({ id: u.id, name: u.name, createdAt: u.createdAt });
  const byName = (name) => db.users.find((u) => u.name.toLowerCase() === String(name).trim().toLowerCase());
  const matches = (u, password) =>
    timingSafeEqual(Buffer.from(hashPassword(String(password), u.salt), 'hex'), Buffer.from(u.hash, 'hex'));

  const checkPassword = (password) => {
    if (typeof password !== 'string' || password.length < 6 || password.length > 200) {
      throw new AppError(400, 'La contraseña debe tener al menos 6 caracteres.');
    }
  };
  const setPassword = (u, password) => {
    checkPassword(password);
    u.salt = randomBytes(16).toString('hex');
    u.hash = hashPassword(password, u.salt);
  };
  const dropSessions = (userId) => {
    for (const [k, s] of Object.entries(db.sessions)) if (s.userId === userId) delete db.sessions[k];
  };

  return {
    list: () => db.users.map(publicUser),

    register(name, password) {
      name = String(name ?? '').trim();
      if (name.length < 2 || name.length > 30) throw new AppError(400, 'El nombre debe tener entre 2 y 30 caracteres.');
      checkPassword(password);
      if (byName(name)) throw new AppError(409, 'Ese nombre ya está en uso. Elige otro.');
      if (db.users.length >= MAX_USERS) throw new AppError(403, `Ya hay ${MAX_USERS} cuentas, que es el máximo.`);
      const u = { id: randomUUID(), name, createdAt: new Date().toISOString() };
      setPassword(u, password);
      db.users.push(u);
      save();
      return publicUser(u);
    },

    login(name, password) {
      const u = byName(name ?? '');
      if (!u || !matches(u, password ?? '')) throw new AppError(401, 'Usuario o contraseña incorrectos.');
      return publicUser(u);
    },

    openSession(userId) {
      const token = randomBytes(32).toString('base64url');
      const now = Date.now();
      for (const [k, s] of Object.entries(db.sessions)) if (s.expires < now) delete db.sessions[k];
      db.sessions[sha(token)] = { userId, expires: now + SESSION_MS };
      save();
      return { token, maxAge: SESSION_MS / 1000 };
    },

    userByToken(token) {
      const s = token && db.sessions[sha(token)];
      if (!s || s.expires < Date.now()) return null;
      const u = db.users.find((x) => x.id === s.userId);
      return u ? publicUser(u) : null;
    },

    closeSession(token) {
      if (token && db.sessions[sha(token)]) { delete db.sessions[sha(token)]; save(); }
    },

    getState: (userId) => read(stateFile(userId), { rev: 0, state: null }),

    // `rev` evita que dos dispositivos del mismo usuario se pisen los cambios.
    putState(userId, rev, state) {
      if (!state || typeof state !== 'object' || Array.isArray(state)) throw new AppError(400, 'Datos no válidos.');
      const current = this.getState(userId);
      if (current.rev !== rev) throw new AppError(409, 'Los datos cambiaron en otro dispositivo.');
      const next = { rev: rev + 1, state };
      write(stateFile(userId), next);
      return { rev: next.rev };
    },

    remove(userId, password) {
      const u = db.users.find((x) => x.id === userId);
      if (!u || !matches(u, password ?? '')) throw new AppError(403, 'La contraseña no es correcta.');
      this.forceRemove(u.name);
    },

    forceRemove(name) {
      const u = byName(name);
      if (!u) throw new AppError(404, 'No existe ese usuario.');
      db.users = db.users.filter((x) => x !== u);
      dropSessions(u.id);
      save();
      rmSync(stateFile(u.id), { force: true });
    },

    resetPassword(name, password) {
      const u = byName(name);
      if (!u) throw new AppError(404, 'No existe ese usuario.');
      setPassword(u, password);
      dropSessions(u.id);
      save();
    },
  };
}
