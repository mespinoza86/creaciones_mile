// Avisos del panel: bandeja con contador, notificaciones push en este celular y aviso de prueba.
import { $, el, foto, aviso } from './comun.js';

const dialogo = $('#dialogo-avisos');
let pedir = null;
let alAbrirPieza = () => {};
let alLlegarNuevos = () => {};
let datos = { noLeidas: 0, lista: [], push: false, correo: false, clavePublica: null };
let ultimoId = null;
let temporizador = null;

const soportaPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const esIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function iniciarAvisos(opciones) {
  ({ pedir, alAbrirPieza, alLlegarNuevos } = opciones);
  ultimoId = null;
  refrescarAvisos().then(sincronizarSuscripcion);
  clearInterval(temporizador);
  // Para los celulares sin push: revisa cada 90 segundos mientras el panel está a la vista.
  temporizador = setInterval(() => { if (document.visibilityState === 'visible') refrescarAvisos(); }, 90000);
}
export function detenerAvisos() {
  clearInterval(temporizador);
  pedir = null;
  if (dialogo.open) dialogo.close();
}

export async function refrescarAvisos() {
  if (!pedir) return;
  try {
    datos = await pedir('/api/admin/notificaciones');
    const masReciente = datos.lista[0]?.id ?? 0;
    if (ultimoId !== null && masReciente > ultimoId) alLlegarNuevos();
    ultimoId = masReciente;
    pintarContador();
    if (dialogo.open) pintarLista();
  } catch { /* sin conexión: se reintenta en la próxima revisión */ }
}

function pintarContador() {
  const n = datos.noLeidas;
  $('#globo').textContent = n > 9 ? '9+' : String(n);
  $('#globo').classList.toggle('oculto', !n);
  $('#campana').setAttribute('aria-label', n ? `Avisos: ${n} sin ver` : 'Avisos');
  const primero = datos.lista.find(x => !x.leida_en);
  $('#nuevos').classList.toggle('oculto', !n);
  $('#nuevos').replaceChildren(
    el('span', { text: n === 1 && primero ? primero.titulo : `Tiene ${n} avisos nuevos` }),
    el('b', { text: 'Ver' }));
}

// ---------- Bandeja ----------
function hace(iso) {
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  if (min < 24 * 60) return `hace ${Math.round(min / 60)} h`;
  return new Intl.DateTimeFormat('es-CR', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

function pintarLista() {
  $('#sin-avisos').classList.toggle('oculto', datos.lista.length > 0);
  $('#lista-avisos').replaceChildren(...datos.lista.map(n => el('li', {},
    el('button', {
      type: 'button', class: `aviso-item ${n.tipo}${n.leida_en ? '' : ' nuevo'}`, disabled: !n.pieza_id,
      onclick: () => { dialogo.close(); alAbrirPieza(n.pieza_id); }
    },
    n.foto ? el('img', { src: foto(n.foto, 160), alt: '' }) : el('span', { class: 'sin-foto', 'aria-hidden': 'true', text: '🔔' }),
    el('span', { class: 'texto' },
      el('b', { text: n.titulo }),
      n.cuerpo && el('span', { class: 'cuerpo', text: n.cuerpo }),
      el('small', { text: hace(n.creada_en) }))))));
}

async function abrirAvisos() {
  pintarLista();
  pintarActivar();
  dialogo.showModal();
  await refrescarAvisos();
  // Se marcan como vistos los que ya se mostraron; siguen resaltados hasta cerrar la ventana.
  const hasta = datos.lista[0]?.id;
  if (datos.noLeidas && hasta) {
    try {
      datos.noLeidas = (await pedir('/api/admin/notificaciones/leidas', { method: 'POST', json: { hasta } })).noLeidas;
      pintarContador();
    } catch { /* se intenta la próxima vez */ }
  }
}
$('#campana').addEventListener('click', abrirAvisos);
$('#nuevos').addEventListener('click', abrirAvisos);
$('#cerrar-avisos').addEventListener('click', () => dialogo.close());
dialogo.addEventListener('close', () => { datos.lista.forEach(n => { n.leida_en ??= new Date().toISOString(); }); });

// ---------- Notificaciones push en este celular ----------
function claveBytes(base64url) {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}
async function suscripcionActual() {
  if (!soportaPush()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/admin');
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function pintarActivar() {
  const caja = $('#activar');
  const b = (texto, accion, clase = '') => el('button', { type: 'button', class: `boton ${clase}`, text: texto, onclick: accion });
  const probar = (datos.push || datos.correo) && b('Enviar aviso de prueba', probarAvisos);
  let contenido;
  if (!datos.clavePublica) {
    contenido = [el('p', { text: datos.correo ? 'Los avisos se envían por correo. Los avisos al celular todavía no están configurados.' : 'Los avisos al celular y por correo todavía no están configurados.' }), probar];
  } else if (!soportaPush() && esIphone() && !instalada()) {
    contenido = [
      el('p', {}, el('b', { text: 'Para recibir avisos en este iPhone:' })),
      el('ol', {},
        el('li', { text: 'Abra esta página en Safari.' }),
        el('li', { text: 'Toque Compartir (el cuadrito con la flecha hacia arriba) y luego "Agregar a inicio".' }),
        el('li', { text: 'Abra el panel desde ese ícono nuevo, toque la campana y luego "Activar avisos".' }))];
  } else if (!soportaPush()) {
    contenido = [el('p', { text: 'Este navegador no puede recibir avisos. Pruebe con Chrome, o con Safari en iPhone.' }), probar];
  } else if (Notification.permission === 'denied') {
    contenido = [el('p', { text: 'Los avisos están bloqueados para esta página. Actívelos en los ajustes del navegador, en "Notificaciones", y vuelva a abrir el panel.' }), probar];
  } else if (await suscripcionActual()) {
    contenido = [
      el('p', { class: 'activado', text: '✓ Este celular recibe un aviso cuando alguien aparta.' }),
      el('div', { class: 'botones' }, probar, b('Desactivar', desactivarPush))];
  } else {
    contenido = [
      el('p', { text: 'Reciba un aviso en este celular cada vez que alguien aparte una pieza, aunque el panel esté cerrado.' }),
      b('Activar avisos en este celular', activarPush, 'primario ancho'),
      probar];
  }
  caja.replaceChildren(...contenido.filter(Boolean));
  caja.classList.remove('oculto');
}

async function activarPush(e) {
  e.currentTarget.disabled = true;
  try {
    // El permiso se pide directo en el toque: iPhone no lo permite de otra forma.
    if (await Notification.requestPermission() !== 'granted') { aviso('Sin permiso no se pueden enviar avisos a este celular.', { error: true }); return; }
    await navigator.serviceWorker.register('/sw.js', { scope: '/admin' });
    const reg = await navigator.serviceWorker.ready;
    const opciones = { userVisibleOnly: true, applicationServerKey: claveBytes(datos.clavePublica) };
    let sub;
    try { sub = await reg.pushManager.subscribe(opciones); }
    catch {
      // Una suscripción vieja con otras claves impide crear la nueva.
      await (await reg.pushManager.getSubscription())?.unsubscribe();
      sub = await reg.pushManager.subscribe(opciones);
    }
    await pedir('/api/admin/push', { method: 'POST', json: sub.toJSON() });
    aviso('¡Listo! Este celular va a recibir los avisos.');
  } catch (error) { aviso(error.message?.startsWith('Sin conexión') ? error.message : 'No se pudieron activar los avisos. Intente de nuevo.', { error: true }); }
  finally { pintarActivar(); }
}

async function desactivarPush() {
  try {
    const sub = await suscripcionActual();
    if (sub) {
      await pedir('/api/admin/push/quitar', { method: 'POST', json: { endpoint: sub.endpoint } });
      await sub.unsubscribe();
    }
    aviso('Este celular ya no recibe avisos.');
  } catch (error) { aviso(error.message, { error: true }); }
  pintarActivar();
}

async function probarAvisos(e) {
  e.currentTarget.disabled = true;
  try {
    const r = await pedir('/api/admin/avisos/probar', { method: 'POST' });
    const destinos = [r.push && `${r.push} ${r.push === 1 ? 'celular' : 'celulares'}`, r.correo && `${r.correo} ${r.correo === 1 ? 'correo' : 'correos'}`].filter(Boolean);
    if (destinos.length) aviso(`Aviso de prueba enviado a ${destinos.join(' y ')}.`);
    else aviso('El aviso de prueba quedó en esta lista, pero no se pudo enviar al celular ni al correo.', { error: true });
    await refrescarAvisos();
  } catch (error) { aviso(error.message, { error: true }); }
  pintarActivar();
}

// Si el servidor olvidó este celular (por ejemplo, tras cambiar de base), se vuelve a registrar sin preguntar.
async function sincronizarSuscripcion() {
  try {
    if (!pedir || !datos.clavePublica || !soportaPush() || Notification.permission !== 'granted') return;
    const sub = await suscripcionActual();
    if (sub) await pedir('/api/admin/push', { method: 'POST', json: sub.toJSON() });
  } catch { /* no es grave */ }
}

// Mensajes del service worker: llegó un aviso, o tocaron una notificación con el panel abierto.
navigator.serviceWorker?.addEventListener('message', e => {
  if (e.data?.tipo === 'aviso') refrescarAvisos();
  if (e.data?.tipo === 'abrir') {
    const id = Number(new URL(e.data.url).searchParams.get('ver'));
    if (dialogo.open) dialogo.close();
    if (id) alAbrirPieza(id);
    refrescarAvisos();
  }
});
