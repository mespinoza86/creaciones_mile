import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { rateLimit } from 'express-rate-limit';
import { AppError, email } from './domain.js';

const scrypt = promisify(scryptCallback);
const COOKIE = 'mile_sesion';
const DIAS = 30; // Sesión larga: la administradora no debe iniciar sesión cada vez.
const digest = token => createHash('sha256').update(token).digest('hex');

export async function passwordHash(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) throw new AppError('La contraseña debe tener entre 8 y 128 caracteres.');
  const salt = randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:${salt}:${hash.toString('hex')}`;
}
async function verify(password, stored) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const [, salt, hash] = stored.split(':');
  const result = await scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(result, Buffer.from(hash, 'hex'));
}
const tokenFrom = req => req.headers.cookie?.split(';').map(x => x.trim()).find(x => x.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/' });

export function installAuth(app, pool) {
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Demasiados intentos. Espere unos minutos e intente de nuevo.' } });

  app.use(['/api/auth', '/api/admin'], async (req, res, next) => {
    const token = tokenFrom(req);
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      const { rows } = await pool.query('SELECT u.id,u.nombre,u.email,s.csrf FROM sesiones s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token_hash=$1 AND s.expira_en>now()', [digest(token)]);
      req.usuario = rows[0]; req.tokenHash = digest(token);
    }
    next();
  });

  app.get('/api/auth/estado', (req, res) => {
    res.json({ usuario: req.usuario ? { nombre: req.usuario.nombre, email: req.usuario.email } : null, csrf: req.usuario?.csrf ?? null });
  });

  app.post('/api/auth/ingresar', limiter, async (req, res) => {
    const correo = email(req.body?.email);
    const usuario = (await pool.query('SELECT * FROM usuarios WHERE email=$1', [correo])).rows[0];
    const ok = await verify(req.body?.password, usuario?.password_hash ?? `scrypt:${'0'.repeat(32)}:${'00'.repeat(64)}`);
    if (!usuario || !ok) throw new AppError('Correo o contraseña incorrectos.', 401);
    const token = randomBytes(32).toString('hex');
    const csrf = randomBytes(32).toString('hex');
    await pool.query('DELETE FROM sesiones WHERE expira_en<now()');
    await pool.query(`INSERT INTO sesiones(token_hash,usuario_id,csrf,expira_en) VALUES($1,$2,$3,now()+interval '${DIAS} days')`, [digest(token), usuario.id, csrf]);
    res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: DIAS * 86400000 });
    res.json({ usuario: { nombre: usuario.nombre, email: usuario.email }, csrf });
  });

  app.use(['/api/auth/salir', '/api/admin'], (req, res, next) => {
    if (!req.usuario) throw new AppError('Inicie sesión para continuar.', 401);
    if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-csrf-token'] !== req.usuario.csrf) throw new AppError('La sesión cambió. Recargue la página.', 403);
    next();
  });

  app.post('/api/auth/salir', async (req, res) => {
    await pool.query('DELETE FROM sesiones WHERE token_hash=$1', [req.tokenHash]);
    res.clearCookie(COOKIE, cookieOptions());
    res.json({ ok: true });
  });
}
