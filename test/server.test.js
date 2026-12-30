import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { createApp } from '../server/server.js';

let dir; let app; let base;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'carga-'));
  app = createApp(dir);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.address().port}`;
});
after(() => { app.close(); app.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

async function call(method, path, body, who = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { ...(body && { 'content-type': 'application/json' }), ...(who.cookie && { cookie: who.cookie }), ...(who.id && { 'x-user': who.id }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const register = async (name) => {
  const r = await call('POST', '/api/register', { name, password: `clave-${name}` });
  return { ...r, id: r.body.user?.id };
};

test('cuentas separadas, conflictos entre dispositivos, tope de 5 y borrado', async () => {
  const ana = await register('Ana');
  const luis = await register('Luis');
  assert.equal(ana.status, 200);
  assert.equal((await call('GET', '/api/state')).status, 401);

  assert.equal((await call('PUT', '/api/state', { rev: 0, state: { de: 'ana' } }, ana)).status, 200);
  assert.deepEqual((await call('GET', '/api/state', undefined, luis)).body, { rev: 0, state: null });
  assert.deepEqual((await call('GET', '/api/state', undefined, ana)).body, { rev: 1, state: { de: 'ana' } });

  // Una pestaña vieja de Ana con la sesión de Luis no puede escribir en los datos de Luis.
  assert.equal((await call('PUT', '/api/state', { rev: 0, state: { de: 'ana' } }, { cookie: luis.cookie, id: ana.id })).status, 401);
  // Un segundo dispositivo con una versión vieja recibe un conflicto.
  assert.equal((await call('PUT', '/api/state', { rev: 0, state: {} }, ana)).status, 409);

  assert.equal((await call('POST', '/api/register', { name: 'ANA', password: 'otra-clave' })).status, 409);
  assert.equal((await call('POST', '/api/register', { name: 'Eva', password: '123' })).status, 400);
  for (const n of ['Tres', 'Cuatro', 'Cinco']) assert.equal((await register(n)).status, 200);
  assert.equal((await register('Seis')).status, 403);

  assert.equal((await call('DELETE', '/api/account', { password: 'no' }, luis)).status, 403);
  assert.equal((await call('DELETE', '/api/account', { password: 'clave-Luis' }, luis)).status, 200);
  assert.equal((await call('GET', '/api/state', undefined, luis)).status, 401);
  assert.equal((await register('Seis')).status, 200);

  await call('POST', '/api/logout', {}, ana);
  assert.equal((await call('GET', '/api/state', undefined, ana)).status, 401);
  assert.ok(!readFileSync(join(dir, 'cuentas.json'), 'utf8').includes('clave-Ana'));
});

test('entrega la app en modo servidor y no deja salir de la carpeta pública', async () => {
  assert.match(await (await fetch(`${base}/`)).text(), /<!doctype html>/i);
  assert.match(await (await fetch(`${base}/js/config.js`)).text(), /'server'/);
  for (const path of ['/..%2fpackage.json', '/..%5cpackage.json', '/%2e%2e/package.json', '/../package.json']) {
    const status = await new Promise((resolve) => request(base, { path }, (r) => { r.resume(); resolve(r.statusCode); }).end());
    assert.equal(status, 404, path);
  }
});

test('bloquea tras varios intentos fallidos', async () => {
  let last;
  for (let i = 0; i < 9; i++) last = await call('POST', '/api/login', { name: 'Ana', password: 'mal' });
  assert.equal(last.status, 429);
});
