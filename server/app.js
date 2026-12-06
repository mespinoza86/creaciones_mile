import express from 'express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { rateLimit } from 'express-rate-limit';
import { AppError, CATEGORIAS, METODOS_PAGO, piezaInput, estado as estadoInput, apartadoInput, horas as horasInput, suscripcionInput,
  ventaInput, movimientoInput, arqueoInput, mes as mesInput } from './domain.js';
import { transaction } from './db.js';
import { installAuth } from './auth.js';
import { horasApartado, liberarVencidos, apartar, sincronizarApartado, apartadosActivos } from './apartados.js';
import { crearAvisos, notificarApartado } from './avisos.js';
import { reporteAnual, ventasCsv, movimientosCsv, anio as anioInput } from './reportes.js';
import { hoy, vender, anularVenta, sincronizarVenta, ventasVigentes, ventasDelMes, resumenCaja, arquear } from './ventas.js';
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
async function piezaAdmin(db, id) {
  const [p] = await piezas(db, 'WHERE p.id=$1', [id]);
  if (!p) throw new AppError('Pieza no encontrada.', 404);
  const [apartados, ventas] = await Promise.all([apartadosActivos(db, id), ventasVigentes(db, id)]);
  return { ...p, apartado: apartados.get(id) ?? null, venta: ventas.get(id) ?? null };
}
const idDe = value => { const id = Number(value); if (!Number.isInteger(id) || id < 1) throw new AppError('Pieza no encontrada.', 404); return id; };

async function guardarFotos(client, piezaId, fotos) {
  await client.query('DELETE FROM fotos WHERE pieza_id=$1', [piezaId]);
  for (const [orden, f] of fotos.entries()) {
    const r = await client.query('INSERT INTO fotos(pieza_id,url,public_id,orden) VALUES($1,$2,$3,$4) ON CONFLICT (public_id) DO NOTHING', [piezaId, f.url, f.public_id, orden]);
    if (!r.rowCount) throw new AppError('Una de las fotos ya pertenece a otra pieza. Quítela y súbala de nuevo.', 409);
  }
}

// Dirección pública del sitio, para los enlaces de los correos.
const sitio = req => (process.env.SITIO_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

export function createApp(pool, { avisos = crearAvisos() } = {}) {
  const app = express();
  app.locals.avisos = avisos;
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
    moneda: process.env.MONEDA || 'CRC', categorias: CATEGORIAS, metodosPago: METODOS_PAGO.map(({ id, nombre }) => ({ id, nombre })),
    apartadoHoras: horasApartado(), codigoPais: (process.env.CODIGO_PAIS || '506').replace(/\D/g, '')
  }));

  // Catálogo público
  app.get('/api/piezas', async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    await liberarVencidos(pool);
    res.json((await piezas(pool, 'WHERE p.estado = ANY($1)', [VISIBLES])).map(publica));
  });
  app.get('/api/piezas/:id', async (req, res) => {
    await liberarVencidos(pool);
    const [p] = await piezas(pool, "WHERE p.id=$1 AND p.estado<>'oculta'", [idDe(req.params.id)]);
    if (!p) throw new AppError('Esta pieza ya no está disponible.', 404);
    res.json(publica(p));
  });

  const limiteApartados = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Ha hecho muchos apartados seguidos. Escríbanos por WhatsApp.' } });
  app.post('/api/piezas/:id/apartar', limiteApartados, async (req, res) => {
    const id = idDe(req.params.id);
    const datos = apartadoInput(req.body, { publico: true });
    await liberarVencidos(pool);
    const { apartado, aviso } = await transaction(pool, async client => {
      const a = await apartar(client, id, datos, { origen: 'web', horas: horasApartado() });
      return { apartado: a, aviso: await notificarApartado(client, a) };
    });
    avisos.enSegundoPlano(pool, aviso, sitio(req));
    const [p] = await piezas(pool, 'WHERE p.id=$1', [id]);
    res.status(201).json({ pieza: publica(p), vence_en: apartado.vence_en });
  });

  installAuth(app, pool);

  // Panel de administración
  app.get('/api/admin/piezas', async (req, res) => {
    await liberarVencidos(pool);
    const [lista, activos, ventas] = await Promise.all([piezas(pool), apartadosActivos(pool), ventasVigentes(pool)]);
    res.json(lista.map(p => ({ ...p, apartado: activos.get(p.id) ?? null, venta: ventas.get(p.id) ?? null })));
  });

  app.post('/api/admin/piezas/:id/apartar', async (req, res) => {
    const id = idDe(req.params.id);
    const datos = apartadoInput(req.body, { publico: false });
    const plazo = horasInput(req.body?.horas ?? horasApartado());
    await liberarVencidos(pool);
    await transaction(pool, client => apartar(client, id, datos, { origen: 'panel', horas: plazo }));
    res.status(201).json(await piezaAdmin(pool, id));
  });

  app.post('/api/admin/apartados/:id/extender', async (req, res) => {
    const plazo = horasInput(req.body?.horas ?? 24);
    const r = await pool.query(`UPDATE apartados SET vence_en=GREATEST(vence_en, now())+make_interval(hours=>$2::int)
      WHERE id=$1 AND estado='activo' RETURNING pieza_id`, [idDe(req.params.id), plazo]);
    if (!r.rowCount) throw new AppError('Este apartado ya no está activo. Recargue la página.', 409);
    res.json(await piezaAdmin(pool, r.rows[0].pieza_id));
  });

  // Avisos: bandeja del panel, notificaciones push y correo
  const noLeidas = async () => (await pool.query('SELECT count(*)::int AS n FROM notificaciones WHERE leida_en IS NULL')).rows[0].n;
  app.get('/api/admin/notificaciones', async (req, res) => {
    await liberarVencidos(pool);
    const { rows } = await pool.query(`
      SELECT n.id, n.tipo, n.titulo, n.cuerpo, n.pieza_id, n.creada_en, n.leida_en,
        (SELECT url FROM fotos f WHERE f.pieza_id=n.pieza_id ORDER BY orden LIMIT 1) AS foto
      FROM notificaciones n ORDER BY n.id DESC LIMIT 40`);
    res.json({ noLeidas: await noLeidas(), lista: rows, ...avisos.estado() });
  });
  app.post('/api/admin/notificaciones/leidas', async (req, res) => {
    const hasta = Number(req.body?.hasta);
    if (!Number.isInteger(hasta) || hasta < 1) throw new AppError('Solicitud inválida.');
    await pool.query('UPDATE notificaciones SET leida_en=now() WHERE id<=$1 AND leida_en IS NULL', [hasta]);
    await pool.query("DELETE FROM notificaciones WHERE leida_en IS NOT NULL AND creada_en < now()-interval '90 days'");
    res.json({ noLeidas: await noLeidas() });
  });
  app.post('/api/admin/push', async (req, res) => {
    const s = suscripcionInput(req.body);
    await pool.query(`INSERT INTO suscripciones_push(usuario_id,endpoint,p256dh,auth) VALUES($1,$2,$3,$4)
      ON CONFLICT (endpoint) DO UPDATE SET usuario_id=EXCLUDED.usuario_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth`,
      [req.usuario.id, s.endpoint, s.p256dh, s.auth]);
    res.status(201).json({ ok: true });
  });
  app.post('/api/admin/push/quitar', async (req, res) => {
    await pool.query('DELETE FROM suscripciones_push WHERE endpoint=$1', [String(req.body?.endpoint ?? '')]);
    res.json({ ok: true });
  });
  app.post('/api/admin/avisos/probar', async (req, res) => {
    const n = (await pool.query(`INSERT INTO notificaciones(tipo,titulo,cuerpo) VALUES('prueba','Aviso de prueba',$1) RETURNING *`,
      [`Si ve este aviso, ${req.usuario.nombre.split(' ')[0]}, los avisos funcionan.`])).rows[0];
    res.json(await avisos.enviar(pool, n, sitio(req)));
  });

  // Ventas y caja (Fase 3)
  app.post('/api/admin/piezas/:id/vender', async (req, res) => {
    const id = idDe(req.params.id);
    const datos = ventaInput(req.body, hoy());
    await liberarVencidos(pool);
    await transaction(pool, client => vender(client, id, datos));
    res.status(201).json(await piezaAdmin(pool, id));
  });
  app.get('/api/admin/ventas', async (req, res) => {
    res.json(await ventasDelMes(pool, mesInput(req.query.mes, hoy().slice(0, 7))));
  });
  // Anular desde el historial: la pieza vuelve a estar disponible.
  app.post('/api/admin/ventas/:id/anular', async (req, res) => {
    const ventaId = idDe(req.params.id);
    const piezaId = await transaction(pool, async client => {
      const v = (await client.query('SELECT pieza_id FROM ventas WHERE id=$1 AND anulada_en IS NULL', [ventaId])).rows[0];
      if (!v) throw new AppError('Esta venta ya estaba anulada. Recargue la página.', 409);
      if (!v.pieza_id) {
        await client.query('UPDATE ventas SET anulada_en=now() WHERE id=$1', [ventaId]);
        await client.query('UPDATE movimientos_caja SET anulado_en=now() WHERE venta_id=$1', [ventaId]);
        return null;
      }
      const p = (await client.query('SELECT estado FROM piezas WHERE id=$1 FOR UPDATE', [v.pieza_id])).rows[0];
      await anularVenta(client, v.pieza_id);
      if (p.estado === 'vendida') {
        await client.query("UPDATE piezas SET estado='disponible', vendida_en=NULL, actualizada_en=now() WHERE id=$1", [v.pieza_id]);
      }
      return v.pieza_id;
    });
    res.json({ pieza: piezaId ? await piezaAdmin(pool, piezaId) : null });
  });
  app.get('/api/admin/caja', async (req, res) => res.json(await resumenCaja(pool)));

  // Reportes (Fase 4)
  app.get('/api/admin/reportes', async (req, res) => {
    res.json(await reporteAnual(pool, anioInput(req.query.anio, Number(hoy().slice(0, 4)))));
  });
  // Archivos para Excel: separados por punto y coma y con BOM, como los abre Excel en español.
  for (const [nombre, generar] of [['ventas', ventasCsv], ['movimientos', movimientosCsv]]) {
    app.get(`/api/admin/reportes/${nombre}.csv`, async (req, res) => {
      const anio = anioInput(req.query.anio, Number(hoy().slice(0, 4)));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}-${anio}.csv"`, 'Cache-Control': 'no-store' });
      res.send(await generar(pool, anio));
    });
  }
  app.post('/api/admin/caja/movimientos', async (req, res) => {
    const m = movimientoInput(req.body);
    const { rows } = await pool.query('INSERT INTO movimientos_caja(tipo,cuenta,monto,motivo) VALUES($1,$2,$3,$4) RETURNING *', [m.tipo, m.cuenta, m.monto, m.motivo]);
    res.status(201).json({ movimiento: rows[0], ...(await resumenCaja(pool)) });
  });
  // Solo se anulan a mano las entradas y salidas manuales; las de ventas se anulan con la venta.
  app.post('/api/admin/caja/movimientos/:id/anular', async (req, res) => {
    const r = await pool.query('UPDATE movimientos_caja SET anulado_en=now() WHERE id=$1 AND anulado_en IS NULL AND venta_id IS NULL AND arqueo_id IS NULL', [idDe(req.params.id)]);
    if (!r.rowCount) throw new AppError('Este movimiento no se puede anular desde aquí.', 409);
    res.json(await resumenCaja(pool));
  });
  app.post('/api/admin/caja/movimientos/:id/restaurar', async (req, res) => {
    const r = await pool.query("UPDATE movimientos_caja SET anulado_en=NULL WHERE id=$1 AND anulado_en > now()-interval '15 minutes' AND venta_id IS NULL AND arqueo_id IS NULL", [idDe(req.params.id)]);
    if (!r.rowCount) throw new AppError('Ya no se puede deshacer.', 409);
    res.json(await resumenCaja(pool));
  });
  app.post('/api/admin/caja/arqueo', async (req, res) => {
    const datos = arqueoInput(req.body);
    const arqueo = await transaction(pool, client => arquear(client, datos));
    res.status(201).json({ arqueo, ...(await resumenCaja(pool)) });
  });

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
      const { rows } = await client.query('INSERT INTO piezas(nombre,descripcion,precio,categoria,costo) VALUES($1,$2,$3,$4,$5) RETURNING id', [data.nombre, data.descripcion, data.precio, data.categoria, data.costo]);
      await guardarFotos(client, rows[0].id, data.fotos);
      return rows[0].id;
    });
    res.status(201).json(await piezaAdmin(pool, id));
  });

  app.put('/api/admin/piezas/:id', async (req, res) => {
    const id = idDe(req.params.id);
    const data = piezaInput(req.body, fotoValida);
    const quitadas = await transaction(pool, async client => {
      const r = await client.query('UPDATE piezas SET nombre=$2,descripcion=$3,precio=$4,categoria=$5,costo=$6,actualizada_en=now() WHERE id=$1', [id, data.nombre, data.descripcion, data.precio, data.categoria, data.costo]);
      if (!r.rowCount) throw new AppError('Pieza no encontrada.', 404);
      const antes = (await client.query('SELECT public_id FROM fotos WHERE pieza_id=$1', [id])).rows.map(x => x.public_id);
      await guardarFotos(client, id, data.fotos);
      return antes.filter(pid => !data.fotos.some(f => f.public_id === pid));
    });
    await borrarFotos(quitadas);
    res.json(await piezaAdmin(pool, id));
  });

  app.patch('/api/admin/piezas/:id/estado', async (req, res) => {
    const id = idDe(req.params.id);
    const nuevo = estadoInput(req.body?.estado);
    await transaction(pool, async client => {
      const actual = (await client.query('SELECT estado FROM piezas WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!actual) throw new AppError('Pieza no encontrada.', 404);
      await client.query(`UPDATE piezas SET estado=$2, actualizada_en=now(),
        vendida_en = CASE WHEN $2='vendida' THEN COALESCE(vendida_en, now()) ELSE NULL END WHERE id=$1`, [id, nuevo]);
      await sincronizarVenta(client, id, actual.estado, nuevo);
      await sincronizarApartado(client, id, actual.estado, nuevo);
    });
    res.json(await piezaAdmin(pool, id));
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
