import express from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { AppError, CATEGORIAS, piezaInput, estado as estadoInput } from './domain.js';
import { transaction } from './db.js';
import { installAuth } from './auth.js';
import { subirFoto, fotoValida, publicIdValido, borrarFotos, carpetaLocal, almacenamiento } from './images.js';

const PUBLICO = resolve(import.meta.dirname, '..', 'public');
const VISIBLES = ['disponible', 'apartada'];

async function piezas(db, where = '', values = []) {
  const { rows } = await db.query(`
    SELECT p.*, COALESCE(json_agg(json_build_object('url',f.url,'public_id',f.public_id) ORDER BY f.orden) FILTER (WHERE f.id IS NOT NULL),'[]') AS fotos
    FROM piezas p LEFT JOIN fotos f ON f.pieza_id=p.id ${where}
    GROUP BY p.id ORDER BY p.creada_en DESC, p.id DESC`, values);
  return rows;
}
const publica = p => ({ id: p.id, nombre: p.nombre, descripcion: p.descripcion, precio: p.precio, categoria: p.categoria, estado: p.estado, fotos: p.fotos.map(f => f.url) });
const idDe = value => { const id = Number(value); if (!Number.isInteger(id) || id < 1) throw new AppError('Pieza no encontrada.', 404); return id; };

async function guardarFotos(client, piezaId, fotos) {
  await client.query('DELETE FROM fotos WHERE pieza_id=$1', [piezaId]);
  for (const [orden, f] of fotos.entries()) {
    const r = await client.query('INSERT INTO fotos(pieza_id,url,public_id,orden) VALUES($1,$2,$3,$4) ON CONFLICT (public_id) DO NOTHING', [piezaId, f.url, f.public_id, orden]);
    if (!r.rowCount) throw new AppError('Una de las fotos ya pertenece a otra pieza. Quítela y súbala de nuevo.', 409);
  }
}

export function createApp(pool) {
  const app = express();
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com'],
      'upgrade-insecure-requests': process.env.COOKIE_SECURE === 'true' ? [] : null
    } }
  }));
  app.use(express.json({ limit: '100kb' }));

  // Salud sin consultar la base: sirve para el ping que mantiene despierto a Render sin gastar horas de Neon.
  app.get('/api/salud', (req, res) => res.json({ ok: true }));
  app.get('/api/config', (req, res) => res.json({
    whatsapp: (process.env.WHATSAPP || '').replace(/\D/g, ''),
    facebook: process.env.FACEBOOK_URL || '', instagram: process.env.INSTAGRAM_URL || '',
    moneda: process.env.MONEDA || 'CRC', categorias: CATEGORIAS
  }));

  // Catálogo público
  app.get('/api/piezas', async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.json((await piezas(pool, 'WHERE p.estado = ANY($1)', [VISIBLES])).map(publica));
  });
  app.get('/api/piezas/:id', async (req, res) => {
    const [p] = await piezas(pool, "WHERE p.id=$1 AND p.estado<>'oculta'", [idDe(req.params.id)]);
    if (!p) throw new AppError('Esta pieza ya no está disponible.', 404);
    res.json(publica(p));
  });

  installAuth(app, pool);

  // Panel de administración
  app.get('/api/admin/piezas', async (req, res) => res.json(await piezas(pool)));

  app.post('/api/admin/fotos', express.raw({ type: () => true, limit: '12mb' }), async (req, res) => {
    res.status(201).json(await subirFoto(req.body));
  });
  // Fotos subidas en el editor que no se llegaron a guardar (se quitaron o se canceló).
  app.post('/api/admin/fotos/descartar', async (req, res) => {
    const ids = Array.isArray(req.body?.public_ids) ? req.body.public_ids.filter(publicIdValido).slice(0, 50) : [];
    const usadas = new Set((await pool.query('SELECT public_id FROM fotos WHERE public_id = ANY($1)', [ids])).rows.map(r => r.public_id));
    await borrarFotos(ids.filter(id => !usadas.has(id)));
    res.json({ ok: true });
  });

  app.post('/api/admin/piezas', async (req, res) => {
    const data = piezaInput(req.body, fotoValida);
    const id = await transaction(pool, async client => {
      const { rows } = await client.query('INSERT INTO piezas(nombre,descripcion,precio,categoria) VALUES($1,$2,$3,$4) RETURNING id', [data.nombre, data.descripcion, data.precio, data.categoria]);
      await guardarFotos(client, rows[0].id, data.fotos);
      return rows[0].id;
    });
    res.status(201).json((await piezas(pool, 'WHERE p.id=$1', [id]))[0]);
  });

  app.put('/api/admin/piezas/:id', async (req, res) => {
    const id = idDe(req.params.id);
    const data = piezaInput(req.body, fotoValida);
    const quitadas = await transaction(pool, async client => {
      const r = await client.query('UPDATE piezas SET nombre=$2,descripcion=$3,precio=$4,categoria=$5,actualizada_en=now() WHERE id=$1', [id, data.nombre, data.descripcion, data.precio, data.categoria]);
      if (!r.rowCount) throw new AppError('Pieza no encontrada.', 404);
      const antes = (await client.query('SELECT public_id FROM fotos WHERE pieza_id=$1', [id])).rows.map(x => x.public_id);
      await guardarFotos(client, id, data.fotos);
      return antes.filter(pid => !data.fotos.some(f => f.public_id === pid));
    });
    await borrarFotos(quitadas);
    res.json((await piezas(pool, 'WHERE p.id=$1', [id]))[0]);
  });

  app.patch('/api/admin/piezas/:id/estado', async (req, res) => {
    const id = idDe(req.params.id);
    const nuevo = estadoInput(req.body?.estado);
    const r = await pool.query(`UPDATE piezas SET estado=$2, actualizada_en=now(),
      vendida_en = CASE WHEN $2='vendida' THEN COALESCE(vendida_en, now()) ELSE NULL END WHERE id=$1`, [id, nuevo]);
    if (!r.rowCount) throw new AppError('Pieza no encontrada.', 404);
    res.json((await piezas(pool, 'WHERE p.id=$1', [id]))[0]);
  });

  app.delete('/api/admin/piezas/:id', async (req, res) => {
    const id = idDe(req.params.id);
    const ids = await transaction(pool, async client => {
      const fotos = (await client.query('SELECT public_id FROM fotos WHERE pieza_id=$1', [id])).rows.map(x => x.public_id);
      if (!(await client.query('DELETE FROM piezas WHERE id=$1', [id])).rowCount) throw new AppError('Pieza no encontrada.', 404);
      return fotos;
    });
    await borrarFotos(ids);
    res.json({ ok: true });
  });

  app.use('/api', () => { throw new AppError('Ruta no encontrada.', 404); });

  if (almacenamiento() === 'local') app.use('/uploads', express.static(carpetaLocal(), { maxAge: '7d', immutable: true }));
  app.get('/admin', (req, res) => res.sendFile(resolve(PUBLICO, 'admin.html')));
  app.use(express.static(PUBLICO, { extensions: ['html'] }));

  app.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'La foto es demasiado grande.' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Solicitud inválida.' });
    if (error instanceof AppError) return res.status(error.status).json({ error: error.message });
    console.error(error);
    res.status(500).json({ error: 'Ocurrió un error inesperado. Intente de nuevo.' });
  });
  return app;
}
