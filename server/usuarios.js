// Administración desde la terminal. Detén el servidor antes de cambiar algo.
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { openDb, MAX_USERS } from './db.js';

const db = openDb(process.env.DATA_DIR || join(dirname(fileURLToPath(import.meta.url)), '..', 'data'));
const [action, name] = process.argv.slice(2);
try {
  if (action === 'clave' && name) {
    const temporary = randomBytes(6).toString('base64url');
    db.resetPassword(name, temporary);
    console.log(`Nueva contraseña de ${name}: ${temporary}`);
  } else if (action === 'borrar' && name) {
    db.forceRemove(name);
    console.log(`Se borró a ${name} y todos sus datos.`);
  } else {
    const users = db.list();
    console.log(`Cuentas: ${users.length} de ${MAX_USERS}`);
    for (const u of users) console.log(`  ${u.name} (desde ${u.createdAt.slice(0, 10)})`);
    console.log('\nnpm run usuarios clave <nombre>    genera una contraseña nueva\nnpm run usuarios borrar <nombre>   borra la cuenta y sus datos');
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
