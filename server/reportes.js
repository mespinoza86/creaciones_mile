import { AppError, CATEGORIAS, METODOS_PAGO } from './domain.js';
import { zona } from './ventas.js';

// Fase 4: reportes del año y archivos para Excel.
// Ganancia = precio final − costo de materiales, solo en las ventas que tienen costo anotado.
// El costo sale de la venta (el del momento de vender) o, si no se había anotado, del de la pieza hoy.

export function anio(value, actual) {
  if (value === undefined || value === '') return actual;
  const n = Number(value);
  if (!/^\d{4}$/.test(String(value)) || n < 2020 || n > 2100) throw new AppError('Año inválido.');
  return n;
}

async function ventasDelAnio(db, anio) {
  return (await db.query(`
    SELECT v.id, v.fecha, (v.fecha AT TIME ZONE $2) AS local, v.pieza_id, v.pieza_nombre, v.precio_lista, v.precio_final, v.metodo_pago,
      v.cliente_nombre, v.cliente_telefono, v.nota, COALESCE(v.categoria, p.categoria, 'otro') AS categoria, COALESCE(v.costo, p.costo) AS costo
    FROM ventas v LEFT JOIN piezas p ON p.id = v.pieza_id
    WHERE v.anulada_en IS NULL AND EXTRACT(YEAR FROM v.fecha AT TIME ZONE $2) = $1
    ORDER BY v.fecha, v.id`, [anio, zona()])).rows;
}

export async function reporteAnual(db, anio) {
  const ventas = await ventasDelAnio(db, anio);
  const vacio = () => ({ cantidad: 0, total: 0, ganancia: 0, conCosto: 0 });
  const sumar = (acc, v) => {
    acc.cantidad++;
    acc.total += v.precio_final;
    if (v.costo !== null) { acc.conCosto++; acc.ganancia += v.precio_final - v.costo; }
  };
  const resumen = { ...vacio(), descuentos: 0 };
  const porMes = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, ...vacio() }));
  const porCategoria = new Map(CATEGORIAS.map(c => [c.id, { categoria: c.id, nombre: c.nombre, ...vacio() }]));
  const porMetodo = Object.fromEntries(METODOS_PAGO.map(m => [m.id, 0]));
  for (const v of ventas) {
    sumar(resumen, v);
    resumen.descuentos += Math.max(0, v.precio_lista - v.precio_final);
    sumar(porMes[v.local.getMonth()], v);
    if (!porCategoria.has(v.categoria)) porCategoria.set(v.categoria, { categoria: v.categoria, nombre: v.categoria, ...vacio() });
    sumar(porCategoria.get(v.categoria), v);
    porMetodo[v.metodo_pago] += v.precio_final;
  }
  // Años con ventas, para no navegar a años vacíos.
  const anios = (await db.query(`SELECT DISTINCT EXTRACT(YEAR FROM fecha AT TIME ZONE $1)::int AS anio FROM ventas WHERE anulada_en IS NULL ORDER BY 1`, [zona()])).rows.map(r => r.anio);
  return {
    anio, ...resumen,
    promedio: resumen.cantidad ? Math.round(resumen.total / resumen.cantidad) : 0,
    porMes,
    porCategoria: [...porCategoria.values()].filter(c => c.cantidad).sort((a, b) => b.total - a.total),
    porMetodo,
    anios
  };
}

// ---------- CSV para Excel ----------
// Una celda que empieza con = + - @ se abriría como fórmula en Excel: se antepone un apóstrofo.
function celda(valor) {
  if (valor === null || valor === undefined) return '';
  let t = String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
const csv = filas => `﻿${filas.map(f => f.map(celda).join(';')).join('\r\n')}\r\n`;
const fechaTexto = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const nombreCategoria = id => CATEGORIAS.find(c => c.id === id)?.nombre ?? id;
const nombreMetodo = id => METODOS_PAGO.find(m => m.id === id)?.nombre ?? id;

export async function ventasCsv(db, anio) {
  const ventas = await ventasDelAnio(db, anio);
  return csv([
    ['Fecha', 'Código', 'Pieza', 'Categoría', 'Precio de lista', 'Precio final', 'Descuento', 'Costo de materiales', 'Ganancia', 'Método de pago', 'Cliente', 'Teléfono', 'Nota'],
    ...ventas.map(v => [fechaTexto(v.local), v.pieza_id ? `#${String(v.pieza_id).padStart(3, '0')}` : '', v.pieza_nombre, nombreCategoria(v.categoria),
      v.precio_lista, v.precio_final, Math.max(0, v.precio_lista - v.precio_final), v.costo, v.costo === null ? '' : v.precio_final - v.costo,
      nombreMetodo(v.metodo_pago), v.cliente_nombre, v.cliente_telefono, v.nota])
  ]);
}

export async function movimientosCsv(db, anio) {
  const { rows } = await db.query(`
    SELECT (fecha AT TIME ZONE $2) AS local, tipo, cuenta, monto, motivo FROM movimientos_caja
    WHERE anulado_en IS NULL AND EXTRACT(YEAR FROM fecha AT TIME ZONE $2) = $1 ORDER BY fecha, id`, [anio, zona()]);
  return csv([
    ['Fecha', 'Cuenta', 'Tipo', 'Monto', 'Motivo'],
    ...rows.map(m => [fechaTexto(m.local), m.cuenta === 'caja' ? 'Caja (efectivo)' : 'Banco', m.tipo === 'entrada' ? 'Entrada' : 'Salida', m.tipo === 'entrada' ? m.monto : -m.monto, m.motivo])
  ]);
}
