// Crea la cuenta de administración o le cambia la contraseña si ya existe.
// Uso: npm run admin -- --email correo@ejemplo.com --nombre "Mile"
// La contraseña se pide en pantalla (o se toma de ADMIN_PASSWORD, para automatizar).
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { makePool, migrate } from '../server/db.js';
import { passwordHash } from '../server/auth.js';
import { email as validarEmail, texto } from '../server/domain.js';

const { values } = parseArgs({ options: { email: { type: 'string' }, nombre: { type: 'string' } } });
const pool = makePool();
try {
  const correo = validarEmail(values.email);
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question('Contraseña (mínimo 8 caracteres): ');
    rl.close();
  }
  const hash = await passwordHash(password);
  await migrate(pool);
  const existe = (await pool.query('SELECT id FROM usuarios WHERE email=$1', [correo])).rows[0];
  if (existe) {
    await pool.query('UPDATE usuarios SET password_hash=$2 WHERE id=$1', [existe.id, hash]);
    await pool.query('DELETE FROM sesiones WHERE usuario_id=$1', [existe.id]);
    console.log(`Contraseña actualizada para ${correo}. Se cerraron sus sesiones abiertas.`);
  } else {
    await pool.query('INSERT INTO usuarios(nombre,email,password_hash) VALUES($1,$2,$3)', [texto(values.nombre, 'Nombre (--nombre)', { max: 80 }), correo, hash]);
    console.log(`Cuenta creada para ${correo}.`);
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { await pool.end(); }
