// Servidor sin dependencias: entrega la app de /docs y una API con sesiones por usuario.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { openDb, AppError } from './db.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(root, 'docs');
const MAX_BODY = 2 * 1024 * 1024;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};

async function readJson(req) {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new AppError(415, 'Se esperaba JSON.');
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new AppError(413, 'Demasiados datos.');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {}; } catch { throw new AppError(400, 'JSON no válido.'); }
}

export function createApp(dataDir) {
  const db = openDb(dataDir);
  const failures = new Map(); // ip -> { count, until }

  const tokenOf = (req) => /(?:^|;\s*)carga_sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1];
  const secure = (req) => (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');
  const cookie = (req, token, maxAge) =>
    `carga_sid=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure(req)}`;

  function send(res, status, body, headers = {}) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  }

  function guard(ip) {
    const f = failures.get(ip);
    if (f && f.until < Date.now()) failures.delete(ip);
    else if (f && f.count >= 8) throw new AppError(429, 'Demasiados intentos. Espera 5 minutos.');
  }
  function fail(ip) {
    failures.set(ip, { count: (failures.get(ip)?.count ?? 0) + 1, until: Date.now() + 5 * 60 * 1000 });
  }

  async function api(req, res, path) {
    const route = `${req.method} ${path}`;
    const ip = req.socket.remoteAddress;

    if (route === 'POST /api/register' || route === 'POST /api/login') {
      const { name, password } = await readJson(req);
      guard(ip);
      let user;
      if (path === '/api/register') user = db.register(name, password);
      else {
        try { user = db.login(name, password); } catch (e) { fail(ip); throw e; }
        failures.delete(ip);
      }
      const s = db.openSession(user.id);
      return send(res, 200, { user }, { 'set-cookie': cookie(req, s.token, s.maxAge) });
    }
    if (route === 'POST /api/logout') {
      db.closeSession(tokenOf(req));
      return send(res, 200, {}, { 'set-cookie': cookie(req, '', 0) });
    }

    const user = db.userByToken(tokenOf(req));
    if (route === 'GET /api/me') return send(res, 200, { user });
    // La pestaña dice de quién son los datos que muestra: si en otra pestaña entró otra persona, no se mezclan.
    if (!user || req.headers['x-user'] !== user.id) throw new AppError(401, 'Tu sesión terminó. Vuelve a entrar.');

    if (route === 'GET /api/state') return send(res, 200, db.getState(user.id));
    if (route === 'PUT /api/state') {
      const { rev, state } = await readJson(req);
      return send(res, 200, db.putState(user.id, rev, state));
    }
    if (route === 'DELETE /api/account') {
      const { password } = await readJson(req);
      guard(ip);
      try { db.remove(user.id, password); } catch (e) { fail(ip); throw e; }
      return send(res, 200, {}, { 'set-cookie': cookie(req, '', 0) });
    }
    throw new AppError(404, 'No encontrado.');
  }

  async function file(res, path) {
    // La copia estática trabaja en modo "dispositivo"; servida desde aquí usa la API.
    if (path === '/js/config.js') {
      res.writeHead(200, { 'content-type': TYPES['.js'], 'cache-control': 'no-cache' });
      return res.end("export const MODE = 'server';\n");
    }
    const target = normalize(join(PUBLIC, path === '/' ? 'index.html' : path));
    if (!target.startsWith(PUBLIC + sep)) throw new AppError(404, 'No encontrado.');
    let body;
    try { body = await readFile(target); } catch { throw new AppError(404, 'No encontrado.'); }
    res.writeHead(200, {
      'content-type': TYPES[extname(target)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    res.end(body);
  }

  return createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (path.startsWith('/api/')) await api(req, res, path);
      else if (req.method === 'GET' || req.method === 'HEAD') await file(res, path);
      else throw new AppError(405, 'Método no permitido.');
    } catch (e) {
      const known = e instanceof AppError || e instanceof URIError;
      if (!known) console.error(e);
      if (!res.headersSent) send(res, e.status ?? (known ? 400 : 500), { error: known ? e.message : 'Error interno del servidor.' });
      else res.end();
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lan = process.argv.includes('--lan') || Boolean(process.env.HOSTED);
  const port = Number(process.env.PORT) || 3000;
  const app = createApp(process.env.DATA_DIR || join(root, 'data'));
  app.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `El puerto ${port} está ocupado. Cierra el otro programa o usa la variable PORT.` : e);
    process.exit(1);
  });
  app.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Sthenos está lista:\n  En este equipo:  http://localhost:${port}`);
    if (lan) {
      for (const n of Object.values(networkInterfaces()).flat()) {
        if (n.family === 'IPv4' && !n.internal) console.log(`  En tu red wifi:  http://${n.address}:${port}`);
      }
    } else console.log('  Para abrirla desde el celular en la misma wifi: npm run lan');
  });
}
