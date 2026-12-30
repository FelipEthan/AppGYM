// Imitación mínima de Firebase para las pruebas. Las reglas reales están en firestore.rules y se prueban aparte.
export function fakeFirebase() {
  const users = []; const docs = new Map(); let clock = 0;
  const fb = { users, docs, online: true, before: null };
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const fail = (status, message, code = message) => reply(status, { error: { message, status: code } });
  const tokens = (u) => ({ localId: u.id, email: u.email, idToken: `id-${u.id}`, refreshToken: `re-${u.id}`, expiresIn: '3600' });
  const stamp = () => `2026-01-01T00:00:00.${String(++clock).padStart(6, '0')}Z`;

  fb.fetch = async (url, { method, body, headers }) => {
    if (!fb.online) throw new TypeError('sin red');
    await fb.before?.(url, method);
    const u = new URL(url);
    if (u.host.startsWith('securetoken')) {
      const id = new URLSearchParams(body).get('refresh_token').slice(3);
      return users.some((x) => x.id === id) ? reply(200, { id_token: `id-${id}`, refresh_token: `re-${id}`, expires_in: '3600' }) : fail(400, 'USER_NOT_FOUND', 'INVALID_ARGUMENT');
    }
    const json = body ? JSON.parse(body) : null;
    if (u.host.startsWith('identitytoolkit')) {
      const user = users.find((x) => x.email === json.email || `id-${x.id}` === json.idToken);
      switch (u.pathname.split(':')[1]) {
        case 'signUp': {
          if (user) return fail(400, 'EMAIL_EXISTS');
          const n = { id: `u${users.length + 1}${Math.random()}`, email: json.email, password: json.password, displayName: json.displayName, createdAt: '1767225600000' };
          users.push(n); return reply(200, tokens(n));
        }
        case 'signInWithPassword': return user?.password === json.password ? reply(200, tokens(user)) : fail(400, 'INVALID_LOGIN_CREDENTIALS');
        case 'lookup': return reply(200, { users: [user] });
        case 'delete': users.splice(users.indexOf(user), 1); return reply(200, {});
      }
    }
    const me = headers.authorization?.slice('Bearer id-'.length);
    const path = decodeURIComponent(u.pathname).replace('/v1/', '');
    if (path.endsWith(':commit')) {
      for (const w of json.writes) if (w.currentDocument?.exists === false && docs.has(w.update.name)) return fail(409, 'ya existe', 'ALREADY_EXISTS');
      for (const w of json.writes) {
        if (w.delete) docs.delete(w.delete); else docs.set(w.update.name, { ...w.update, updateTime: stamp() });
      }
      return reply(200, {});
    }
    if (path.endsWith('/cupos')) return reply(200, { documents: [...docs.values()].filter((d) => d.name.includes('/cupos/')) });
    if (!path.endsWith(`/usuarios/${me}`)) return fail(403, 'no', 'PERMISSION_DENIED');
    const d = docs.get(path);
    if (!d) return fail(404, 'no', 'NOT_FOUND');
    if (method === 'GET') return reply(200, structuredClone(d));
    if (u.searchParams.get('currentDocument.updateTime') !== d.updateTime) return fail(400, 'cambió', 'FAILED_PRECONDITION');
    Object.assign(d.fields, json.fields); d.updateTime = stamp();
    return reply(200, structuredClone(d));
  };
  return fb;
}

export function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
}
