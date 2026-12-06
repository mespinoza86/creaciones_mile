import { $, el, foto, dinero, codigo, api, aviso, enlacePieza } from './comun.js';
import { iniciarAvisos, detenerAvisos, refrescarAvisos } from './avisos.js';
import { iniciarVentas, abrirVender, mostrarVentas, mostrarCaja } from './ventas.js';
import { iniciarReportes, mostrarReportes } from './reportes.js';

let csrf = null;
let config = { categorias: [], moneda: 'CRC' };
let piezas = [];
let pestana = 'disponible';
const TITULOS = { piezas: 'Mis piezas', ventas: 'Ventas', caja: 'Caja', reportes: 'Reportes' };

const PESTANAS = [
  { id: 'disponible', nombre: 'Disponibles' },
  { id: 'apartada', nombre: 'Apartadas' },
  { id: 'vendida', nombre: 'Vendidas' },
  { id: 'oculta', nombre: 'Ocultas' }
];
const VACIO = {
  disponible: 'No hay piezas publicadas. Toque "+ Nueva pieza" para subir la primera.',
  apartada: 'No hay piezas apartadas.',
  vendida: 'Aún no hay piezas vendidas.',
  oculta: 'No hay piezas ocultas.'
};
const pedir = (ruta, opciones = {}) => api(ruta, { ...opciones, csrf }).catch(e => {
  if (e.status === 401 || e.status === 403) { mostrarIngreso(); throw new Error('Su sesión terminó. Vuelva a entrar.'); }
  throw e;
});

// ---------- Ingreso ----------
async function iniciar() {
  try {
    const [cfg, estado] = await Promise.all([api('/api/config'), api('/api/auth/estado')]);
    config = cfg;
    const simbolo = dinero(0, config.moneda).replace(/[\d\s.,]/g, '') || '₡';
    document.querySelectorAll('#simbolo, .simbolo').forEach(x => { x.textContent = simbolo; });
    if (estado.usuario) { csrf = estado.csrf; await mostrarPanel(); } else mostrarIngreso();
  } catch { document.body.replaceChildren(el('p', { class: 'mensaje', text: 'No se pudo conectar. Revise el internet y recargue la página.' })); }
}

function mostrarIngreso() {
  csrf = null;
  detenerAvisos();
  $('#panel').classList.add('oculto');
  if ($('#editor').open) $('#editor').close();
  $('#ingreso').classList.remove('oculto');
}

$('#ingreso').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.currentTarget;
  const boton = form.querySelector('button');
  $('#error-ingreso').textContent = '';
  boton.disabled = true;
  try {
    const r = await api('/api/auth/ingresar', { method: 'POST', json: { email: form.email.value, password: form.password.value } });
    csrf = r.csrf;
    form.reset();
    await mostrarPanel();
  } catch (error) { $('#error-ingreso').textContent = error.message; }
  finally { boton.disabled = false; }
});

$('#salir').addEventListener('click', async () => {
  try { await pedir('/api/auth/salir', { method: 'POST' }); } catch { /* igual se muestra el ingreso */ }
  mostrarIngreso();
});

// ---------- Lista ----------
async function mostrarPanel() {
  $('#ingreso').classList.add('oculto');
  $('#panel').classList.remove('oculto');
  mostrarSeccion('piezas');
  await cargar();
  iniciarAvisos({ pedir, alAbrirPieza: irAPieza, alLlegarNuevos: cargar });
  iniciarVentas({ pedir, config, alVender: vendida, alCambiarPieza: reemplazar });
  iniciarReportes({ pedir, config });
  // Al tocar una notificación con el panel cerrado, se abre /admin?ver=ID.
  const ver = Number(new URLSearchParams(location.search).get('ver'));
  if (ver) { history.replaceState(null, '', '/admin'); irAPieza(ver, { recargar: false }); }
}

// Lleva a la pestaña donde está la pieza y la resalta.
async function irAPieza(id, { recargar = true } = {}) {
  mostrarSeccion('piezas');
  if (recargar) await cargar();
  const p = piezas.find(x => x.id === id);
  if (!p) { aviso('Esa pieza ya no existe.', { error: true }); return; }
  pestana = p.estado;
  pintar();
  const item = $(`#lista [data-id="${id}"]`);
  item?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  item?.classList.add('resaltada');
}

// ---------- Secciones: Piezas, Ventas y Caja ----------
function mostrarSeccion(nueva) {
  $('#titulo-seccion').textContent = TITULOS[nueva];
  document.querySelectorAll('[data-seccion]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.seccion === nueva)));
  for (const id of Object.keys(TITULOS)) $('#vista-' + id).classList.toggle('oculto', id !== nueva);
  if (nueva === 'ventas') mostrarVentas();
  if (nueva === 'caja') mostrarCaja();
  if (nueva === 'reportes') mostrarReportes();
}
const seccionActual = () => document.querySelector('[data-seccion][aria-pressed="true"]')?.dataset.seccion ?? 'piezas';
document.querySelectorAll('[data-seccion]').forEach(b => b.addEventListener('click', () => { mostrarSeccion(b.dataset.seccion); scrollTo(0, 0); }));

const reemplazar = actualizada => { piezas = piezas.map(x => (x.id === actualizada.id ? actualizada : x)); pintar(); };
// Después de registrar una venta: aviso con "Deshacer" (salvo si ya estaba vendida sin registrar).
function vendida(actualizada, anterior) {
  reemplazar(actualizada);
  const texto = 'Venta registrada: ' + actualizada.nombre + ' · ' + dinero(actualizada.venta.precio_final, config.moneda);
  aviso(texto, anterior === 'vendida' ? {} : { accion: 'Deshacer', alHacer: () => cambiarEstado(actualizada, anterior, { deshacer: false }) });
}

async function cargar() {
  try { piezas = await pedir('/api/admin/piezas'); pintar(); }
  catch (e) { aviso(e.message, { error: true }); }
}

function pintar() {
  $('#pestanas').replaceChildren(...PESTANAS.map(p => el('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(p.id === pestana),
    onclick: () => { pestana = p.id; pintar(); }
  }, p.nombre, el('span', { text: piezas.filter(x => x.estado === p.id).length }))));
  const lista = piezas.filter(p => p.estado === pestana);
  $('#vacio').textContent = VACIO[pestana];
  $('#vacio').classList.toggle('oculto', lista.length > 0);
  $('#lista').replaceChildren(...lista.map(itemPieza));
}

function itemPieza(p) {
  const b = (texto, accion, clase = '') => el('button', { type: 'button', class: `boton ${clase}`, text: texto, onclick: accion });
  const acciones = {
    disponible: [b('Vendida ✓', () => abrirVender(p), 'primario'), b('Apartar', () => abrirApartar(p)), b('Editar', () => abrirEditor(p)), b('Copiar enlace', () => copiar(p))],
    apartada: [
      b('Vendida ✓', () => abrirVender(p), 'primario'),
      p.apartado?.telefono && el('a', { class: 'boton whatsapp', href: whatsappCliente(p), target: '_blank', rel: 'noopener', text: 'Escribirle' }),
      p.apartado && b('+1 día', () => extender(p)),
      b('Liberar', () => cambiarEstado(p, 'disponible')),
      b('Editar', () => abrirEditor(p))],
    vendida: [!p.venta && b('Registrar venta', () => abrirVender(p), 'primario'), b('Volver a disponible', () => cambiarEstado(p, 'disponible')), b('Editar', () => abrirEditor(p))],
    oculta: [b('Mostrar en la tienda', () => cambiarEstado(p, 'disponible'), 'primario'), b('Editar', () => abrirEditor(p))]
  }[p.estado];
  const nombreCategoria = config.categorias.find(c => c.id === p.categoria)?.nombre ?? p.categoria;
  return el('li', { class: 'item', 'data-id': p.id },
    el('img', { src: foto(p.fotos[0]?.url, 200), alt: '', loading: 'lazy' }),
    el('div', {},
      el('h3', { text: p.nombre }),
      el('p', { class: 'datos' }, el('b', { text: dinero(p.precio, config.moneda) }), ` · ${nombreCategoria} · ${codigo(p.id)}`),
      p.estado === 'apartada' && p.apartado && datosCliente(p.apartado),
      p.estado === 'vendida' && datosVenta(p.venta),
      el('div', { class: 'botones' }, acciones)));
}

function datosVenta(v) {
  if (!v) return el('div', { class: 'cliente' }, el('span', { text: 'Venta sin registrar: toque "Registrar venta" para anotar cuánto y cómo le pagaron.' }));
  const metodo = config.metodosPago.find(m => m.id === v.metodo_pago)?.nombre ?? v.metodo_pago;
  const fecha = new Intl.DateTimeFormat('es-CR', { day: 'numeric', month: 'short' }).format(new Date(v.fecha));
  return el('div', { class: 'cliente vendida' },
    el('b', { text: 'Vendida en ' + dinero(v.precio_final, config.moneda) + ' · ' + metodo + ' · ' + fecha }),
    (v.cliente_nombre || v.cliente_telefono) && el('span', { text: [v.cliente_nombre, v.cliente_telefono && telefonoVisible(v.cliente_telefono)].filter(Boolean).join(' · ') }));
}

// ---------- Apartados ----------
const telefonoVisible = t => (t.length === 8 ? `${t.slice(0, 4)} ${t.slice(4)}` : t);
const telefonoWhatsapp = t => (t.length === 8 ? `${config.codigoPais}${t}` : t);
function whatsappCliente(p) {
  const saludo = p.apartado.nombre ? `Hola ${p.apartado.nombre.split(' ')[0]}` : 'Hola';
  const texto = `${saludo}, te escribo de Creaciones Mile por la pieza ${codigo(p.id)} "${p.nombre}" (${dinero(p.precio, config.moneda)}) que apartaste.`;
  return `https://wa.me/${telefonoWhatsapp(p.apartado.telefono)}?text=${encodeURIComponent(texto)}`;
}
function faltan(iso) {
  const min = Math.round((new Date(iso) - Date.now()) / 60000);
  if (min <= 0) return 'vence ya';
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  if (d) return `vence en ${d} ${d === 1 ? 'día' : 'días'}${h ? ` y ${h} h` : ''}`;
  if (h) return `vence en ${h} h${m ? ` ${m} min` : ''}`;
  return `vence en ${m} min`;
}
function datosCliente(a) {
  const pronto = new Date(a.vence_en) - Date.now() < 6 * 3600e3;
  return el('div', { class: 'cliente' },
    a.origen === 'web' && el('span', { class: 'web', text: 'Desde la página' }),
    el('b', { text: [a.nombre || 'Sin nombre', a.telefono && telefonoVisible(a.telefono)].filter(Boolean).join(' · ') }),
    a.nota && el('span', { text: `“${a.nota}”` }),
    el('span', { class: `vence ${pronto ? 'pronto' : ''}`, text: faltan(a.vence_en) }));
}

async function extender(p) {
  try {
    const actualizada = await pedir(`/api/admin/apartados/${p.apartado.id}/extender`, { method: 'POST', json: { horas: 24 } });
    piezas = piezas.map(x => (x.id === p.id ? actualizada : x));
    pintar();
    aviso(`Plazo extendido: ${faltan(actualizada.apartado.vence_en)}`);
  } catch (e) { aviso(e.message, { error: true }); }
}

const dialogoApartar = $('#dialogo-apartar');
const formApartar = $('#form-apartar');
let piezaApartar = null;
function abrirApartar(p) {
  piezaApartar = p;
  formApartar.reset();
  $('#error-apartar').textContent = '';
  $('#apartar-pieza').textContent = `${p.nombre} · ${dinero(p.precio, config.moneda)}`;
  dialogoApartar.showModal();
}
$('#cancelar-apartar').addEventListener('click', () => dialogoApartar.close());
formApartar.addEventListener('submit', async e => {
  e.preventDefault();
  const boton = formApartar.querySelector('.primario');
  boton.disabled = true;
  try {
    const p = piezaApartar;
    const actualizada = await pedir(`/api/admin/piezas/${p.id}/apartar`, { method: 'POST', json: {
      nombre: formApartar.nombre.value, telefono: formApartar.telefono.value, nota: formApartar.nota.value, horas: Number(formApartar.horas.value) } });
    piezas = piezas.map(x => (x.id === p.id ? actualizada : x));
    dialogoApartar.close();
    pintar();
    aviso(`Apartada: ${p.nombre}`, { accion: 'Deshacer', alHacer: () => cambiarEstado(actualizada, 'disponible', { deshacer: false }) });
  } catch (err) { $('#error-apartar').textContent = err.message; }
  finally { boton.disabled = false; }
});

// Al volver a la app (por ejemplo, desde WhatsApp) se ven los apartados nuevos.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !csrf) return;
  refrescarAvisos();
  if (document.querySelector('dialog[open]')) return;
  cargar();
  if (seccionActual() === 'ventas') mostrarVentas();
  if (seccionActual() === 'caja') mostrarCaja();
  if (seccionActual() === 'reportes') mostrarReportes();
});

const MENSAJES = { vendida: 'Marcada como vendida', apartada: 'Marcada como apartada', disponible: 'Visible en la tienda', oculta: 'Oculta de la tienda' };
async function cambiarEstado(p, nuevo, { deshacer = true } = {}) {
  const anterior = p.estado;
  try {
    const actualizada = await pedir(`/api/admin/piezas/${p.id}/estado`, { method: 'PATCH', json: { estado: nuevo } });
    piezas = piezas.map(x => x.id === p.id ? actualizada : x);
    pintar();
    aviso(`${MENSAJES[nuevo]}: ${p.nombre}`, deshacer ? { accion: 'Deshacer', alHacer: () => cambiarEstado(actualizada, anterior, { deshacer: false }) } : {});
  } catch (e) { aviso(e.message, { error: true }); }
}

async function copiar(p) {
  try { await navigator.clipboard.writeText(enlacePieza(p.id)); aviso('Enlace copiado. Péguelo en Facebook, Instagram o WhatsApp.'); }
  catch { prompt('Copie el enlace:', enlacePieza(p.id)); }
}

// ---------- Editor ----------
const editor = $('#editor');
const form = $('#form-pieza');
let editando = null;   // pieza existente o null si es nueva
let fotos = [];        // { clave, url, public_id, preview, estado: 'lista'|'subiendo'|'fallo', nueva, mensaje }
let cambios = false;
let cola = Promise.resolve();

function pintarCategorias(seleccion) {
  $('#categorias').replaceChildren(...config.categorias.map(c => el('label', {},
    el('input', { type: 'radio', name: 'categoria', value: c.id, checked: c.id === seleccion }),
    el('span', { text: c.nombre }))));
}

function abrirEditor(p = null) {
  editando = p;
  cambios = false;
  form.reset();
  $('#error-pieza').textContent = '';
  $('#titulo-editor').textContent = p ? 'Editar pieza' : 'Nueva pieza';
  $('#guardar').textContent = p ? 'Guardar cambios' : 'Publicar';
  $('#eliminar').classList.toggle('oculto', !p);
  $('#ocultar').classList.toggle('oculto', !p || p.estado === 'oculta');
  form.nombre.value = p?.nombre ?? '';
  form.precio.value = p?.precio ?? '';
  form.costo.value = p?.costo ?? '';
  form.descripcion.value = p?.descripcion ?? '';
  pintarCategorias(p?.categoria);
  fotos = (p?.fotos ?? []).map(f => ({ ...f, clave: f.public_id, estado: 'lista', nueva: false }));
  pintarFotos();
  editor.showModal();
  editor.scrollTop = 0;
}
$('#nueva').addEventListener('click', () => abrirEditor());

function pintarFotos() {
  const subiendo = fotos.some(f => f.estado === 'subiendo');
  $('#guardar').disabled = subiendo;
  $('#guardar').textContent = subiendo ? 'Subiendo fotos…' : (editando ? 'Guardar cambios' : 'Publicar');
  const listas = fotos.filter(f => f.estado !== 'fallo');
  $('#fotos').replaceChildren(
    ...fotos.map((f, i) => el('div', { class: `foto ${f.estado}` },
      el('img', { src: f.preview || foto(f.url, 400), alt: `Foto ${i + 1}` }),
      f.estado === 'lista' && listas[0] === f && el('span', { class: 'portada', text: 'Portada' }),
      f.estado !== 'lista' && el('span', { class: 'estado-foto', text: f.estado === 'subiendo' ? 'Subiendo…' : f.mensaje }),
      el('div', { class: 'controles' },
        el('button', { type: 'button', 'aria-label': 'Mover a la izquierda', text: '←', disabled: i === 0, onclick: () => mover(i, -1) }),
        el('button', { type: 'button', 'aria-label': 'Quitar foto', text: '✕', onclick: () => quitar(i) }),
        el('button', { type: 'button', 'aria-label': 'Mover a la derecha', text: '→', disabled: i === fotos.length - 1, onclick: () => mover(i, 1) })))),
    fotos.length < 10 && el('label', { class: 'agregar', for: 'archivo' }, el('b', { text: '+' }), fotos.length ? 'Agregar más' : 'Agregar fotos')
  );
}

function mover(i, paso) {
  const j = i + paso;
  [fotos[i], fotos[j]] = [fotos[j], fotos[i]];
  cambios = true;
  pintarFotos();
}
function quitar(i) {
  const [f] = fotos.splice(i, 1);
  if (f.preview) URL.revokeObjectURL(f.preview);
  if (f.nueva && f.public_id) descartar([f.public_id]);
  f.cancelada = true;
  cambios = true;
  pintarFotos();
}
const descartar = ids => ids.length && pedir('/api/admin/fotos/descartar', { method: 'POST', json: { public_ids: ids } }).catch(() => {});

// Reduce la foto en el celular antes de subirla: menos datos móviles y subida más rápida.
async function reducir(archivo, max = 1600) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const lienzo = el('canvas', { width: Math.round(img.naturalWidth * escala), height: Math.round(img.naturalHeight * escala) });
    lienzo.getContext('2d').drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return await new Promise((ok, mal) => lienzo.toBlob(b => (b ? ok(b) : mal(new Error())), 'image/jpeg', 0.85));
  } catch { throw new Error('No se pudo abrir esta foto'); }
  finally { URL.revokeObjectURL(url); }
}

$('#archivo').addEventListener('change', e => {
  const archivos = [...e.target.files].slice(0, 10 - fotos.length);
  e.target.value = '';
  if (!archivos.length) return;
  cambios = true;
  for (const archivo of archivos) {
    const f = { clave: crypto.randomUUID(), preview: URL.createObjectURL(archivo), estado: 'subiendo', nueva: true };
    fotos.push(f);
    // Una a la vez para no saturar la conexión del celular.
    cola = cola.then(() => subir(f, archivo));
  }
  pintarFotos();
});

async function subir(f, archivo) {
  if (f.cancelada) return;
  try {
    const blob = await reducir(archivo);
    const r = await pedir('/api/admin/fotos', { method: 'POST', body: blob, headers: { 'content-type': 'image/jpeg' } });
    if (f.cancelada || !editor.open) { descartar([r.public_id]); return; }
    Object.assign(f, r, { estado: 'lista' });
  } catch (e) {
    Object.assign(f, { estado: 'fallo', mensaje: `${e.message}. Quítela e intente de nuevo.` });
  }
  pintarFotos();
}

form.addEventListener('input', () => { cambios = true; });

form.addEventListener('submit', async e => {
  e.preventDefault();
  const error = $('#error-pieza');
  error.textContent = '';
  const listas = fotos.filter(f => f.estado === 'lista');
  const faltan = [];
  if (!listas.length) faltan.push('al menos una foto');
  if (!form.nombre.value.trim()) faltan.push('el nombre');
  if (!form.precio.value.trim()) faltan.push('el precio');
  if (!form.categoria.value) faltan.push('la categoría');
  if (faltan.length) { error.textContent = `Falta ${faltan.join(', ')}.`; return; }
  if (fotos.some(f => f.estado === 'fallo')) { error.textContent = 'Quite las fotos con error antes de guardar.'; return; }

  const datos = {
    nombre: form.nombre.value, precio: form.precio.value, costo: form.costo.value, categoria: form.categoria.value, descripcion: form.descripcion.value,
    fotos: listas.map(({ url, public_id }) => ({ url, public_id }))
  };
  const boton = $('#guardar');
  boton.disabled = true;
  try {
    const guardada = editando
      ? await pedir(`/api/admin/piezas/${editando.id}`, { method: 'PUT', json: datos })
      : await pedir('/api/admin/piezas', { method: 'POST', json: datos });
    piezas = editando ? piezas.map(x => x.id === guardada.id ? guardada : x) : [guardada, ...piezas];
    fotos.forEach(f => { f.nueva = false; });
    cambios = false;
    editor.close();
    if (!editando) pestana = 'disponible';
    pintar();
    aviso(editando ? 'Cambios guardados' : '¡Pieza publicada!', editando ? {} : { accion: 'Copiar enlace', alHacer: () => copiar(guardada) });
  } catch (err) { error.textContent = err.message; }
  finally { boton.disabled = false; }
});

function cerrarEditor() {
  if (cambios && !confirm('¿Salir sin guardar los cambios?')) return;
  editor.close();
}
editor.addEventListener('close', () => {
  // Fotos subidas en esta edición que no se guardaron
  descartar(fotos.filter(f => f.nueva && f.public_id).map(f => f.public_id));
  fotos.forEach(f => { f.cancelada = true; if (f.preview) URL.revokeObjectURL(f.preview); });
  fotos = [];
});
editor.addEventListener('cancel', e => { e.preventDefault(); cerrarEditor(); });
form.querySelectorAll('[data-cancelar]').forEach(b => b.addEventListener('click', cerrarEditor));

$('#ocultar').addEventListener('click', () => {
  const p = editando;
  if (cambios && !confirm('Hay cambios sin guardar que se perderán. ¿Ocultar de todas formas?')) return;
  cambios = false;
  editor.close();
  cambiarEstado(p, 'oculta');
});

$('#eliminar').addEventListener('click', async () => {
  if (!editando || !confirm(`¿Eliminar "${editando.nombre}" para siempre? Esto no se puede deshacer.\n\nSi se vendió, mejor márquela como "Vendida".`)) return;
  try {
    await pedir(`/api/admin/piezas/${editando.id}`, { method: 'DELETE' });
    piezas = piezas.filter(x => x.id !== editando.id);
    cambios = false;
    editor.close();
    pintar();
    aviso('Pieza eliminada');
  } catch (e) { aviso(e.message, { error: true }); }
});

iniciar();
