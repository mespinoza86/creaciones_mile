// Fase 3: registrar ventas, historial por mes y caja (efectivo y banco).
import { $, el, foto, dinero, codigo, aviso } from './comun.js';

let pedir = null;
let config = { metodosPago: [], moneda: 'CRC' };
let alVender = () => {};
let alCambiarPieza = () => {};
const plata = monto => dinero(monto, config.moneda);
const metodo = id => config.metodosPago.find(m => m.id === id)?.nombre ?? id;

export function iniciarVentas(opciones) {
  ({ pedir, config, alVender, alCambiarPieza } = opciones);
  $('#metodos').replaceChildren(...config.metodosPago.map(m => el('label', {},
    el('input', { type: 'radio', name: 'metodo', value: m.id }), el('span', { text: m.nombre }))));
}

// ---------- Fechas (hora del celular, que está en Costa Rica) ----------
const diaLocal = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fechaCorta = iso => new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short' }).format(new Date(iso));
const fechaHora = iso => new Intl.DateTimeFormat('es-CR', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const telefonoVisible = t => (t?.length === 8 ? `${t.slice(0, 4)} ${t.slice(4)}` : t);
const cerrarCon = dialogo => dialogo.querySelectorAll('[data-cerrar]').forEach(b => b.addEventListener('click', () => dialogo.close()));

// ---------- Registrar venta ----------
const dialogoVender = $('#dialogo-vender');
const formVender = $('#form-vender');
let piezaVender = null;
cerrarCon(dialogoVender);

export function abrirVender(p) {
  piezaVender = p;
  formVender.reset();
  $('#error-vender').textContent = '';
  $('#vender-pieza').textContent = `${p.nombre} · ${codigo(p.id)} · precio de lista ${plata(p.precio)}`;
  formVender.precio.value = p.precio;
  formVender.nombre.value = p.apartado?.nombre ?? '';
  formVender.telefono.value = telefonoVisible(p.apartado?.telefono ?? '');
  formVender.fecha.max = diaLocal();
  // Una pieza que ya estaba vendida (sin registrar) propone el día en que se marcó.
  formVender.fecha.value = p.vendida_en ? diaLocal(new Date(p.vendida_en)) : diaLocal();
  dialogoVender.showModal();
}

formVender.addEventListener('submit', async e => {
  e.preventDefault();
  const error = $('#error-vender');
  error.textContent = '';
  if (!formVender.metodo.value) { error.textContent = 'Elija cómo pagó.'; return; }
  const boton = formVender.querySelector('.primario');
  boton.disabled = true;
  try {
    const p = piezaVender;
    const actualizada = await pedir(`/api/admin/piezas/${p.id}/vender`, { method: 'POST', json: {
      precio: formVender.precio.value, metodo: formVender.metodo.value, nombre: formVender.nombre.value,
      telefono: formVender.telefono.value, nota: formVender.nota.value, fecha: formVender.fecha.value } });
    dialogoVender.close();
    alVender(actualizada, p.estado);
    if (!$('#vista-ventas').classList.contains('oculto')) mostrarVentas();
  } catch (err) { error.textContent = err.message; }
  finally { boton.disabled = false; }
});

// ---------- Historial de ventas ----------
let mesVisto = null;
let mesHoy = null;
$('#mes-anterior').addEventListener('click', () => mostrarVentas(moverMes(mesVisto, -1)));
$('#mes-siguiente').addEventListener('click', () => mostrarVentas(moverMes(mesVisto, 1)));
function moverMes(mes, paso) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(a, m - 1 + paso, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function mostrarVentas(mes = mesVisto) {
  try {
    const datos = await pedir(`/api/admin/ventas${mes ? `?mes=${mes}` : ''}`);
    mesVisto = datos.mes;
    mesHoy ??= datos.mes;
    pintarVentas(datos);
  } catch (e) { aviso(e.message, { error: true }); }
}

function pintarVentas(datos) {
  const [a, m] = datos.mes.split('-').map(Number);
  const nombreMes = new Intl.DateTimeFormat('es-CR', { month: 'long', year: 'numeric' }).format(new Date(a, m - 1, 15));
  $('#mes-nombre').textContent = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
  $('#mes-siguiente').disabled = datos.mes >= mesHoy;

  $('#resumen-ventas').replaceChildren(
    el('span', { class: 'etiqueta', text: 'Vendido en el mes' }),
    el('b', { class: 'grande', text: plata(datos.total) }),
    el('span', { class: 'etiqueta', text: datos.cantidad === 1 ? '1 pieza' : `${datos.cantidad} piezas` }),
    el('div', { class: 'por-metodo' }, config.metodosPago.map(mp => el('span', {}, `${mp.nombre}: `, el('b', { text: plata(datos.porMetodo[mp.id] ?? 0) })))));

  $('#sin-registrar').replaceChildren(...(datos.sinRegistrar.length ? [el('div', { class: 'sin-registrar' },
    el('h3', { text: datos.sinRegistrar.length === 1 ? '1 pieza vendida sin registrar' : `${datos.sinRegistrar.length} piezas vendidas sin registrar` }),
    el('p', { text: 'Se marcaron como vendidas antes de que existiera el registro de ventas. Si se acuerda, anote cuánto y cómo le pagaron.' }),
    el('ul', { class: 'lista' }, datos.sinRegistrar.map(p => el('li', { class: 'item compacto' },
      el('img', { src: foto(p.foto, 200), alt: '', loading: 'lazy' }),
      el('div', {},
        el('h3', { text: p.nombre }),
        el('p', { class: 'datos' }, el('b', { text: plata(p.precio) }), ` · ${codigo(p.id)}${p.vendida_en ? ` · ${fechaCorta(p.vendida_en)}` : ''}`),
        el('button', { type: 'button', class: 'boton primario', text: 'Registrar venta', onclick: () => abrirVender({ ...p, estado: 'vendida', apartado: null }) }))))))] : []));

  $('#sin-ventas').classList.toggle('oculto', datos.ventas.length > 0);
  $('#lista-ventas').replaceChildren(...datos.ventas.map(v => el('li', { class: 'item' },
    el('img', { src: foto(v.foto, 200), alt: '', loading: 'lazy' }),
    el('div', {},
      el('h3', { text: v.pieza_nombre }),
      el('p', { class: 'datos' },
        el('b', { text: plata(v.precio_final) }),
        v.precio_final !== v.precio_lista && el('s', { text: ` ${plata(v.precio_lista)}` }),
        ` · ${metodo(v.metodo_pago)} · ${fechaCorta(v.fecha)}`),
      (v.cliente_nombre || v.cliente_telefono || v.nota) && el('div', { class: 'cliente' },
        (v.cliente_nombre || v.cliente_telefono) && el('b', { text: [v.cliente_nombre, telefonoVisible(v.cliente_telefono)].filter(Boolean).join(' · ') }),
        v.nota && el('span', { text: `“${v.nota}”` })),
      el('div', { class: 'botones' }, el('button', { type: 'button', class: 'boton peligro', text: 'Anular venta', onclick: () => anularVenta(v) }))))));
}

async function anularVenta(v) {
  if (!confirm(`¿Anular la venta de "${v.pieza_nombre}"?\n\nLa pieza vuelve a estar disponible en la tienda y los ${plata(v.precio_final)} salen de ${v.metodo_pago === 'efectivo' ? 'la caja' : 'el banco'}.`)) return;
  try {
    const r = await pedir(`/api/admin/ventas/${v.id}/anular`, { method: 'POST' });
    if (r.pieza) alCambiarPieza(r.pieza);
    aviso(`Venta anulada: ${v.pieza_nombre}`);
    mostrarVentas();
  } catch (e) { aviso(e.message, { error: true }); }
}

// ---------- Caja ----------
let caja = null;
export async function mostrarCaja() {
  try { caja = await pedir('/api/admin/caja'); pintarCaja(); }
  catch (e) { aviso(e.message, { error: true }); }
}

function ultimoConteo(cuenta) {
  const a = caja.ultimosConteos[cuenta];
  if (!a) return cuenta === 'caja' ? 'Todavía no se ha contado' : '';
  const resultado = a.diferencia === 0 ? 'cuadraba' : a.diferencia < 0 ? `faltaban ${plata(-a.diferencia)}` : `sobraban ${plata(a.diferencia)}`;
  return `Contada el ${fechaCorta(a.fecha)}: ${resultado}`;
}

function pintarCaja() {
  $('#saldos').replaceChildren(...[
    el('div', { class: 'saldo caja' },
      el('span', { class: 'etiqueta', text: 'Debe haber en caja (efectivo)' }),
      el('b', { class: 'grande', text: plata(caja.saldos.caja) }),
      el('small', { text: ultimoConteo('caja') })),
    el('div', { class: 'saldo banco' },
      el('span', { class: 'etiqueta', text: 'En el banco (SINPE y transferencias)' }),
      el('b', { class: 'grande', text: plata(caja.saldos.banco) }),
      ultimoConteo('banco') && el('small', { text: ultimoConteo('banco') })),
    !caja.movimientos.length && !caja.ultimosConteos.caja && el('p', { class: 'nota', text: 'Para empezar, toque "Contar la caja" y escriba cuánto efectivo tiene hoy. Desde ahí, las ventas en efectivo se suman solas.' })
  ].filter(Boolean));

  $('#sin-movimientos').classList.toggle('oculto', caja.movimientos.length > 0);
  $('#movimientos').replaceChildren(...caja.movimientos.map(m => el('li', { class: `movimiento ${m.tipo}` },
    el('div', { class: 'detalle-mov' },
      el('span', { class: 'motivo', text: m.motivo }),
      el('small', { text: `${fechaHora(m.fecha)} · ${m.cuenta === 'caja' ? 'Caja' : 'Banco'}` })),
    el('b', { class: 'monto', text: `${m.tipo === 'entrada' ? '+' : '−'}${plata(m.monto)}` }),
    !m.venta_id && !m.arqueo_id && el('button', { type: 'button', class: 'quitar', 'aria-label': `Anular: ${m.motivo}`, text: '✕', onclick: () => anularMovimiento(m) }))));
}

async function anularMovimiento(m) {
  if (!confirm(`¿Anular "${m.motivo}" (${plata(m.monto)})?`)) return;
  try {
    caja = await pedir(`/api/admin/caja/movimientos/${m.id}/anular`, { method: 'POST' });
    pintarCaja();
    aviso('Movimiento anulado', { accion: 'Deshacer', alHacer: () => restaurar(m.id) });
  } catch (e) { aviso(e.message, { error: true }); }
}
async function restaurar(id) {
  try { caja = await pedir(`/api/admin/caja/movimientos/${id}/restaurar`, { method: 'POST' }); pintarCaja(); }
  catch (e) { aviso(e.message, { error: true }); }
}

// Entradas y salidas manuales
const dialogoMov = $('#dialogo-movimiento');
const formMov = $('#form-movimiento');
let tipoMov = 'entrada';
cerrarCon(dialogoMov);
const SUGERENCIAS = { entrada: ['Dinero inicial', 'Aporte', 'Cambio para la caja'], salida: ['Materiales', 'Envío', 'Retiro'] };
document.querySelectorAll('[data-movimiento]').forEach(b => b.addEventListener('click', () => {
  tipoMov = b.dataset.movimiento;
  formMov.reset();
  $('#error-movimiento').textContent = '';
  $('#titulo-movimiento').textContent = tipoMov === 'entrada' ? 'Entrada de dinero' : 'Salida de dinero';
  $('#sugerencias').replaceChildren(...SUGERENCIAS[tipoMov].map(s => el('button', { type: 'button', class: 'chip', text: s, onclick: () => { formMov.motivo.value = s; formMov.motivo.focus(); } })));
  dialogoMov.showModal();
}));
formMov.addEventListener('submit', async e => {
  e.preventDefault();
  const boton = formMov.querySelector('.primario');
  boton.disabled = true;
  try {
    const r = await pedir('/api/admin/caja/movimientos', { method: 'POST', json: {
      tipo: tipoMov, cuenta: formMov.cuenta.value, monto: formMov.monto.value, motivo: formMov.motivo.value } });
    caja = r;
    dialogoMov.close();
    pintarCaja();
    aviso(`${tipoMov === 'entrada' ? 'Entrada' : 'Salida'} de ${plata(r.movimiento.monto)} guardada`, { accion: 'Deshacer', alHacer: () => anularSinPreguntar(r.movimiento.id) });
  } catch (err) { $('#error-movimiento').textContent = err.message; }
  finally { boton.disabled = false; }
});
async function anularSinPreguntar(id) {
  try { caja = await pedir(`/api/admin/caja/movimientos/${id}/anular`, { method: 'POST' }); pintarCaja(); }
  catch (e) { aviso(e.message, { error: true }); }
}

// Contar la caja (arqueo)
const dialogoContar = $('#dialogo-contar');
const formContar = $('#form-contar');
cerrarCon(dialogoContar);
const pintarEsperado = () => {
  const cuenta = formContar.cuenta.value;
  $('#contar-esperado').textContent = `Según lo anotado, debería haber ${plata(caja?.saldos[cuenta] ?? 0)} ${cuenta === 'caja' ? 'en la caja' : 'en el banco'}.`;
};
formContar.addEventListener('change', e => { if (e.target.name === 'cuenta') pintarEsperado(); });
$('#contar').addEventListener('click', () => {
  formContar.reset();
  $('#error-contar').textContent = '';
  pintarEsperado();
  dialogoContar.showModal();
});
formContar.addEventListener('submit', async e => {
  e.preventDefault();
  const boton = formContar.querySelector('.primario');
  boton.disabled = true;
  try {
    const r = await pedir('/api/admin/caja/arqueo', { method: 'POST', json: { cuenta: formContar.cuenta.value, contado: formContar.contado.value, nota: formContar.nota.value } });
    caja = r;
    dialogoContar.close();
    pintarCaja();
    const d = r.arqueo.diferencia;
    aviso(d === 0 ? '¡Cuadra! ✓' : `${d < 0 ? 'Faltaban' : 'Sobraban'} ${plata(Math.abs(d))}. Se anotó el ajuste y ahora el saldo es ${plata(r.arqueo.contado)}.`,
      { accion: 'Entendido', alHacer: () => {} });
  } catch (err) { $('#error-contar').textContent = err.message; }
  finally { boton.disabled = false; }
});
