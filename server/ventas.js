import { AppError, METODOS_PAGO } from './domain.js';
import { sincronizarApartado } from './apartados.js';

// Ventas y caja (Fase 3).
// - Vender registra, en UNA transacción: la venta, la entrada de dinero (caja si fue en efectivo,
//   banco si fue SINPE o transferencia), el estado "vendida" de la pieza y el cierre de su apartado.
// - Las ventas y los movimientos no se borran: se anulan. El saldo suma solo lo no anulado.
// - "Deshacer" dentro de 15 minutos recupera la misma venta, como pasa con los apartados.

export const zona = () => process.env.ZONA_HORARIA || 'America/Costa_Rica';
const cuentaDe = metodo => METODOS_PAGO.find(m => m.id === metodo).cuenta;
const codigo = id => `#${String(id).padStart(3, '0')}`;

// Fecha de hoy y mes actual en la hora de Costa Rica (el servidor de Render está en UTC).
export function hoy() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export async function vender(client, piezaId, datos) {
  const p = (await client.query('SELECT id,nombre,precio,estado,categoria,costo FROM piezas WHERE id=$1 FOR UPDATE', [piezaId])).rows[0];
  if (!p) throw new AppError('Pieza no encontrada.', 404);
  if ((await client.query('SELECT 1 FROM ventas WHERE pieza_id=$1 AND anulada_en IS NULL', [piezaId])).rowCount) {
    throw new AppError('Esta pieza ya tiene una venta registrada.', 409);
  }
  const apartado = (await client.query("SELECT id,nombre,telefono FROM apartados WHERE pieza_id=$1 AND estado='activo'", [piezaId])).rows[0];
  // Un día pasado se guarda al mediodía de ese día en Costa Rica; hoy se guarda con la hora real.
  const venta = (await client.query(`
    INSERT INTO ventas(pieza_id,pieza_nombre,apartado_id,precio_lista,precio_final,metodo_pago,cliente_nombre,cliente_telefono,nota,fecha,categoria,costo)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9, CASE WHEN $10::date IS NULL THEN now() ELSE ($10::date + time '12:00') AT TIME ZONE $11 END, $12, $13)
    RETURNING *`,
  [p.id, p.nombre, apartado?.id ?? null, p.precio, datos.precio, datos.metodo,
    datos.nombre || apartado?.nombre || '', datos.telefono || apartado?.telefono || '', datos.nota, datos.dia, zona(), p.categoria, p.costo])).rows[0];
  await client.query(`INSERT INTO movimientos_caja(tipo,cuenta,monto,motivo,fecha,venta_id) VALUES('entrada',$1,$2,$3,$4,$5)`,
    [cuentaDe(venta.metodo_pago), venta.precio_final, `Venta ${codigo(p.id)} ${p.nombre}`, venta.fecha, venta.id]);
  await client.query("UPDATE piezas SET estado='vendida', vendida_en=$2, actualizada_en=now() WHERE id=$1", [p.id, venta.fecha]);
  await sincronizarApartado(client, p.id, p.estado, 'vendida');
  return venta;
}

// Anula la venta vigente de una pieza (y su entrada de dinero). Devuelve la venta o null.
export async function anularVenta(client, piezaId) {
  const venta = (await client.query('UPDATE ventas SET anulada_en=now() WHERE pieza_id=$1 AND anulada_en IS NULL RETURNING *', [piezaId])).rows[0];
  if (venta) await client.query('UPDATE movimientos_caja SET anulado_en=now() WHERE venta_id=$1', [venta.id]);
  return venta ?? null;
}

// "Deshacer" justo después de anular: recupera la misma venta con su dinero.
export async function reactivarVentaReciente(client, piezaId) {
  const venta = (await client.query(`
    UPDATE ventas SET anulada_en=NULL WHERE id=(SELECT id FROM ventas WHERE pieza_id=$1 AND anulada_en > now()-interval '15 minutes'
      ORDER BY anulada_en DESC LIMIT 1) RETURNING *`, [piezaId])).rows[0];
  if (!venta) return null;
  await client.query('UPDATE movimientos_caja SET anulado_en=NULL WHERE venta_id=$1', [venta.id]);
  await client.query('UPDATE piezas SET vendida_en=$2 WHERE id=$1', [piezaId, venta.fecha]);
  return venta;
}

// Mantiene la venta coherente cuando el panel cambia el estado de una pieza.
export async function sincronizarVenta(client, piezaId, anterior, nuevo) {
  if (anterior === 'vendida' && nuevo !== 'vendida') await anularVenta(client, piezaId);
  if (nuevo === 'vendida' && anterior !== 'vendida' && !(await reactivarVentaReciente(client, piezaId))) {
    throw new AppError('Para marcar una pieza como vendida, toque "Vendida ✓" y anote el precio y cómo pagó.');
  }
}

export async function ventasVigentes(db, piezaId = null) {
  const { rows } = await db.query(`SELECT id,pieza_id,precio_lista,precio_final,metodo_pago,cliente_nombre,cliente_telefono,nota,fecha
    FROM ventas WHERE anulada_en IS NULL ${piezaId ? 'AND pieza_id=$1' : 'AND pieza_id IS NOT NULL'}`, piezaId ? [piezaId] : []);
  return new Map(rows.map(v => [v.pieza_id, v]));
}

export async function ventasDelMes(db, mes) {
  const ventas = (await db.query(`
    SELECT v.id, v.pieza_id, v.pieza_nombre, v.precio_lista, v.precio_final, v.metodo_pago, v.cliente_nombre, v.cliente_telefono, v.nota, v.fecha,
      (SELECT url FROM fotos f WHERE f.pieza_id=v.pieza_id ORDER BY orden LIMIT 1) AS foto
    FROM ventas v
    WHERE v.anulada_en IS NULL AND (v.fecha AT TIME ZONE $2) >= $1::date AND (v.fecha AT TIME ZONE $2) < ($1::date + interval '1 month')
    ORDER BY v.fecha DESC, v.id DESC`, [`${mes}-01`, zona()])).rows;
  const porMetodo = Object.fromEntries(METODOS_PAGO.map(m => [m.id, 0]));
  for (const v of ventas) porMetodo[v.metodo_pago] += v.precio_final;
  const sinRegistrar = (await db.query(`
    SELECT p.id, p.nombre, p.precio, p.vendida_en, (SELECT url FROM fotos f WHERE f.pieza_id=p.id ORDER BY orden LIMIT 1) AS foto
    FROM piezas p WHERE p.estado='vendida' AND NOT EXISTS (SELECT 1 FROM ventas v WHERE v.pieza_id=p.id AND v.anulada_en IS NULL)
    ORDER BY p.vendida_en DESC NULLS LAST, p.id DESC`)).rows;
  return { mes, ventas, total: ventas.reduce((s, v) => s + v.precio_final, 0), cantidad: ventas.length, porMetodo, sinRegistrar };
}

export async function saldos(db) {
  const { rows } = await db.query(`SELECT cuenta, COALESCE(SUM(CASE WHEN tipo='entrada' THEN monto ELSE -monto END),0)::int AS saldo
    FROM movimientos_caja WHERE anulado_en IS NULL GROUP BY cuenta`);
  return { caja: 0, banco: 0, ...Object.fromEntries(rows.map(r => [r.cuenta, r.saldo])) };
}

export async function resumenCaja(db) {
  const [s, movimientos, ultimos] = await Promise.all([
    saldos(db),
    db.query(`SELECT id,tipo,cuenta,monto,motivo,fecha,venta_id,arqueo_id FROM movimientos_caja
      WHERE anulado_en IS NULL ORDER BY fecha DESC, id DESC LIMIT 60`),
    db.query(`SELECT DISTINCT ON (cuenta) cuenta,esperado,contado,diferencia,fecha FROM arqueos ORDER BY cuenta, fecha DESC, id DESC`)
  ]);
  return { saldos: s, movimientos: movimientos.rows, ultimosConteos: Object.fromEntries(ultimos.rows.map(a => [a.cuenta, a])) };
}

// Conteo de caja: guarda lo que se esperaba y lo que se contó, y ajusta el saldo para que sea lo contado.
export async function arquear(client, { cuenta, contado, nota }) {
  await client.query('SELECT pg_advisory_xact_lock(51184512)');
  const esperado = (await saldos(client))[cuenta];
  const diferencia = contado - esperado;
  const arqueo = (await client.query('INSERT INTO arqueos(cuenta,esperado,contado,diferencia,nota) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [cuenta, esperado, contado, diferencia, nota])).rows[0];
  if (diferencia) {
    await client.query('INSERT INTO movimientos_caja(tipo,cuenta,monto,motivo,arqueo_id) VALUES($1,$2,$3,$4,$5)',
      [diferencia > 0 ? 'entrada' : 'salida', cuenta, Math.abs(diferencia), diferencia > 0 ? 'Ajuste: sobraba al contar' : 'Ajuste: faltaba al contar', arqueo.id]);
  }
  return arqueo;
}
