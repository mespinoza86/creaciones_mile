import { AppError } from './domain.js';

export function horasApartado() {
  const n = Number(process.env.APARTADO_HORAS || 48);
  return Number.isInteger(n) && n > 0 ? n : 48;
}

// No hay tareas programadas en el plan gratis: los vencidos se liberan cada vez que alguien consulta.
// Cada pieza liberada deja un aviso en la bandeja del panel (sin push ni correo).
export async function liberarVencidos(db) {
  await db.query(`
    WITH v AS (UPDATE apartados SET estado='vencido', cerrado_en=now() WHERE estado='activo' AND vence_en<=now() RETURNING id, pieza_id, nombre),
    p AS (UPDATE piezas SET estado='disponible', actualizada_en=now() WHERE id IN (SELECT pieza_id FROM v) AND estado='apartada' RETURNING id, nombre)
    INSERT INTO notificaciones(tipo,titulo,cuerpo,pieza_id,apartado_id)
    SELECT 'vencido', 'Venció un apartado: ' || p.nombre,
      'Volvió a estar disponible en la tienda (#' || lpad(p.id::text, 3, '0') || ').'
        || CASE WHEN v.nombre <> '' THEN ' La había apartado ' || v.nombre || '.' ELSE '' END,
      p.id, v.id
    FROM v JOIN p ON p.id = v.pieza_id`);
}

// El UPDATE condicionado a 'disponible' garantiza que, si dos personas apartan a la vez, solo una lo logre.
export async function apartar(client, piezaId, datos, { origen, horas }) {
  const r = await client.query("UPDATE piezas SET estado='apartada', actualizada_en=now() WHERE id=$1 AND estado='disponible'", [piezaId]);
  if (!r.rowCount) {
    const p = (await client.query('SELECT estado FROM piezas WHERE id=$1', [piezaId])).rows[0];
    if (!p || p.estado === 'oculta') throw new AppError('Esta pieza ya no está disponible.', 404);
    throw new AppError(p.estado === 'apartada' ? 'Alguien acaba de apartar esta pieza.' : 'Esta pieza ya se vendió.', 409);
  }
  return (await client.query(
    'INSERT INTO apartados(pieza_id,nombre,telefono,nota,origen,vence_en) VALUES($1,$2,$3,$4,$5,now()+make_interval(hours=>$6::int)) RETURNING *',
    [piezaId, datos.nombre, datos.telefono, datos.nota, origen, horas])).rows[0];
}

// Mantiene el apartado coherente cuando el panel cambia el estado de una pieza.
export async function sincronizarApartado(client, piezaId, anterior, nuevo) {
  if (anterior === 'apartada' && nuevo !== 'apartada') {
    await client.query("UPDATE apartados SET estado=$2, cerrado_en=now() WHERE pieza_id=$1 AND estado='activo'",
      [piezaId, nuevo === 'vendida' ? 'completado' : 'cancelado']);
  }
  if (nuevo === 'apartada' && anterior !== 'apartada') {
    // "Deshacer" justo después de vender o liberar recupera el mismo apartado, con los datos del cliente.
    const r = await client.query(`
      UPDATE apartados SET estado='activo', cerrado_en=NULL, vence_en=GREATEST(vence_en, now()+interval '1 hour')
      WHERE id=(SELECT id FROM apartados WHERE pieza_id=$1 AND estado IN ('completado','cancelado')
                AND cerrado_en > now()-interval '15 minutes' ORDER BY cerrado_en DESC LIMIT 1)`, [piezaId]);
    if (!r.rowCount) await client.query("INSERT INTO apartados(pieza_id,origen,vence_en) VALUES($1,'panel',now()+make_interval(hours=>$2::int))", [piezaId, horasApartado()]);
  }
}

export async function apartadosActivos(db, piezaId = null) {
  const { rows } = await db.query(`SELECT id,pieza_id,nombre,telefono,nota,origen,creado_en,vence_en FROM apartados
    WHERE estado='activo' ${piezaId ? 'AND pieza_id=$1' : ''}`, piezaId ? [piezaId] : []);
  return new Map(rows.map(a => [a.pieza_id, a]));
}
