// Fase 4: reportes del año. Un gráfico de columnas (un solo color, sin leyenda), tarjetas con los
// números principales y tablas que repiten los datos del gráfico para quien prefiera leerlos.
import { $, el, dinero, aviso } from './comun.js';

let pedir = null;
let config = { moneda: 'CRC' };
let anioVisto = null;
let anioHoy = null;
const plata = n => dinero(n, config.moneda);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
const piezas = n => (n === 1 ? '1 pieza' : `${n} piezas`);

export function iniciarReportes(opciones) { ({ pedir, config } = opciones); }

$('#anio-anterior').addEventListener('click', () => mostrarReportes(anioVisto - 1));
$('#anio-siguiente').addEventListener('click', () => mostrarReportes(anioVisto + 1));

export async function mostrarReportes(anio = anioVisto) {
  try {
    const datos = await pedir(`/api/admin/reportes${anio ? `?anio=${anio}` : ''}`);
    anioVisto = datos.anio;
    anioHoy ??= datos.anio;
    pintar(datos);
  } catch (e) { aviso(e.message, { error: true }); }
}

// Montos cortos para el eje: ₡15 mil, ₡1,2 M.
function corto(n) {
  if (n >= 1e6) return `₡${String(Math.round(n / 1e5) / 10).replace('.', ',')} M`;
  if (n >= 1000) return `₡${Math.round(n / 1000)} mil`;
  return `₡${n}`;
}
// Tope "redondo" del eje: 1, 2 o 5 por una potencia de 10.
function tope(max) {
  if (max <= 0) return 10000;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map(m => m * p).find(v => v >= max);
}

function pintar(d) {
  $('#anio-nombre').textContent = String(d.anio);
  const primero = Math.min(anioHoy, ...d.anios);
  $('#anio-anterior').disabled = d.anio <= primero;
  $('#anio-siguiente').disabled = d.anio >= anioHoy;

  const tarjeta = (titulo, valor, detalle) => el('div', { class: 'tarjeta-dato' },
    el('span', { class: 'etiqueta', text: titulo }), el('b', { class: 'grande', text: valor }), detalle && el('small', { text: detalle }));
  $('#tarjetas-reporte').replaceChildren(
    tarjeta('Vendido', plata(d.total), piezas(d.cantidad)),
    tarjeta('Ganancia', d.conCosto ? plata(d.ganancia) : '—', d.conCosto ? `precio − materiales, en ${piezas(d.conCosto)}` : 'Falta anotar costos'),
    tarjeta('Promedio por pieza', d.cantidad ? plata(d.promedio) : '—'),
    tarjeta('Descuentos dados', plata(d.descuentos)));

  const sinCosto = d.cantidad - d.conCosto;
  $('#falta-costo').classList.toggle('oculto', !sinCosto);
  $('#falta-costo').textContent = sinCosto
    ? `${sinCosto === 1 ? '1 venta no tiene' : `${sinCosto} ventas no tienen`} el costo de materiales anotado, así que no entran en la ganancia. Se anota en "Editar" de cada pieza.`
    : '';

  pintarGrafico(d);

  const ganancia = c => (c.conCosto ? plata(c.ganancia) : '—');
  const tabla = (destino, encabezados, filas, vacio) => $(destino).replaceChildren(
    el('thead', {}, el('tr', {}, encabezados.map((h, i) => el('th', { scope: 'col', class: i ? 'num' : '', text: h })))),
    el('tbody', {}, filas.length ? filas.map(f => el('tr', {}, f.map((c, i) => el(i ? 'td' : 'th', { scope: i ? null : 'row', class: i ? 'num' : '', text: c }))))
      : el('tr', {}, el('td', { colspan: encabezados.length, class: 'vacia', text: vacio }))));
  tabla('#tabla-categorias', ['Categoría', 'Piezas', 'Vendido', 'Ganancia'],
    d.porCategoria.map(c => [c.nombre, c.cantidad, plata(c.total), ganancia(c)]), 'Sin ventas este año.');
  tabla('#tabla-meses', ['Mes', 'Piezas', 'Vendido', 'Ganancia'],
    d.porMes.filter(m => m.cantidad).map(m => [mayuscula(MESES[m.mes - 1]), m.cantidad, plata(m.total), ganancia(m)]), 'Sin ventas este año.');

  $('#bajar-ventas').href = `/api/admin/reportes/ventas.csv?anio=${d.anio}`;
  $('#bajar-movimientos').href = `/api/admin/reportes/movimientos.csv?anio=${d.anio}`;
}

function pintarGrafico(d) {
  const max = Math.max(...d.porMes.map(m => m.total));
  const alto = tope(max);
  const mayor = max > 0 ? d.porMes.find(m => m.total === max) : null;
  const detalle = m => (m.cantidad
    ? `${mayuscula(MESES[m.mes - 1])}: ${plata(m.total)} · ${piezas(m.cantidad)}${m.conCosto ? ` · ganancia ${plata(m.ganancia)}` : ''}`
    : `${mayuscula(MESES[m.mes - 1])}: sin ventas`);
  const mostrar = (m, boton) => {
    $('#detalle-mes').textContent = detalle(m);
    document.querySelectorAll('#grafico-meses .columna').forEach(b => b.setAttribute('aria-pressed', String(b === boton)));
  };
  $('#detalle-mes').textContent = max > 0 ? 'Toque una barra para ver el detalle del mes.' : 'Todavía no hay ventas en este año.';

  $('#grafico-meses').replaceChildren(
    // Líneas guía: 0, la mitad y el tope, con montos redondos.
    el('div', { class: 'guias', 'aria-hidden': 'true' }, [alto, alto / 2, 0].map(v => el('div', { class: 'guia' }, el('span', { text: corto(v) })))),
    el('div', { class: 'columnas' }, d.porMes.map(m => {
      const boton = el('button', {
        type: 'button', class: 'columna', 'aria-pressed': 'false', 'aria-label': detalle(m),
        onclick: e => mostrar(m, e.currentTarget), onmouseenter: e => mostrar(m, e.currentTarget)
      },
      el('span', { class: 'zona' },
        // Solo se rotula el mes más alto; los demás se ven al tocar o en la tabla.
        el('span', { class: 'pilar', style: `height:${(m.total / alto) * 100}%` },
          m === mayor && el('span', { class: 'rotulo', text: corto(m.total) }))),
      el('span', { class: 'inicial', 'aria-hidden': 'true', text: MESES[m.mes - 1].charAt(0).toUpperCase() }));
      return boton;
    })));
}
