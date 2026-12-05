import { $, el, foto, dinero, codigo, api, aviso, enlacePieza } from './comun.js';

const grilla = $('#grilla');
const mensaje = $('#mensaje');
const dialogo = $('#detalle');
let config = { categorias: [], moneda: 'CRC', whatsapp: '' };
let piezas = [];
let filtro = 'todo';

const precioDe = p => dinero(p.precio, config.moneda);
const whatsapp = texto => `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(texto)}`;

async function iniciar() {
  try {
    [config, piezas] = await Promise.all([api('/api/config'), api('/api/piezas')]);
  } catch {
    mensaje.textContent = 'No pudimos cargar el catálogo. Revise su conexión y recargue la página.';
    return;
  }
  pintarRedes();
  pintarFiltros();
  pintarGrilla();
  const id = Number(new URLSearchParams(location.search).get('pieza'));
  if (id) abrir(id, { nuevoHistorial: false });
}

function pintarRedes() {
  $('#redes').replaceChildren(
    config.whatsapp && el('a', { class: 'boton whatsapp', href: whatsapp('Hola, vi el catálogo de Creaciones Mile y quisiera hacer una consulta.'), target: '_blank', rel: 'noopener', text: 'WhatsApp' }),
    config.instagram && el('a', { class: 'boton', href: config.instagram, target: '_blank', rel: 'noopener', text: 'Instagram' }),
    config.facebook && el('a', { class: 'boton', href: config.facebook, target: '_blank', rel: 'noopener', text: 'Facebook' })
  );
}

function pintarFiltros() {
  const presentes = new Set(piezas.map(p => p.categoria));
  const opciones = [{ id: 'todo', nombre: 'Todo' }, ...config.categorias.filter(c => presentes.has(c.id))];
  $('#filtros').classList.toggle('oculto', opciones.length <= 2);
  $('#filtros').replaceChildren(...opciones.map(c => el('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(c.id === filtro), text: c.nombre,
    onclick: () => { filtro = c.id; pintarFiltros(); pintarGrilla(); }
  })));
}

function pintarGrilla() {
  const visibles = piezas.filter(p => filtro === 'todo' || p.categoria === filtro);
  mensaje.textContent = piezas.length ? '' : 'Pronto tendremos piezas nuevas. ¡Vuelve pronto!';
  mensaje.classList.toggle('oculto', Boolean(piezas.length));
  grilla.replaceChildren(...visibles.map(p => el('li', {},
    el('button', { type: 'button', class: 'tarjeta', onclick: () => abrir(p.id), 'aria-label': `${p.nombre}, ${precioDe(p)}${p.estado === 'apartada' ? ', apartada' : ''}` },
      el('div', { class: 'marco' },
        el('img', { src: foto(p.fotos[0], 600), alt: '', loading: 'lazy', decoding: 'async', width: 600, height: 750 }),
        p.estado === 'apartada' && el('span', { class: 'sello', text: 'Apartada' })),
      el('span', { class: 'info' },
        el('span', { class: 'nombre', text: p.nombre }),
        el('span', { class: 'precio', text: precioDe(p) })))
  )));
}

async function abrir(id, { nuevoHistorial = true } = {}) {
  let pieza = piezas.find(p => p.id === id);
  if (!pieza) {
    try { pieza = await api(`/api/piezas/${id}`); }
    catch (e) { aviso(e.message, { error: true }); history.replaceState(null, '', location.pathname); return; }
  }
  pintarDetalle(pieza);
  if (nuevoHistorial) history.pushState({ pieza: id }, '', `?pieza=${id}`);
  if (!dialogo.open) dialogo.showModal();
  dialogo.scrollTop = 0;
}

function pintarDetalle(p) {
  const pista = el('div', { class: 'carrusel-pista' }, p.fotos.map((url, i) =>
    el('img', { src: foto(url, 1200), alt: `${p.nombre}, foto ${i + 1} de ${p.fotos.length}`, loading: i ? 'lazy' : 'eager' })));
  const puntos = el('div', { class: 'puntos', 'aria-hidden': 'true' }, p.fotos.map((_, i) => el('span', { class: i ? '' : 'activo' })));
  const mover = paso => pista.scrollBy({ left: paso * pista.clientWidth, behavior: 'smooth' });
  pista.addEventListener('scroll', () => {
    const actual = Math.round(pista.scrollLeft / pista.clientWidth);
    [...puntos.children].forEach((s, i) => s.classList.toggle('activo', i === actual));
  }, { passive: true });
  const varias = p.fotos.length > 1;

  const consulta = {
    disponible: { nota: null, boton: 'Preguntar por WhatsApp', texto: `Hola, me interesa la pieza ${codigo(p.id)} "${p.nombre}" (${precioDe(p)}).` },
    apartada: { nota: 'Esta pieza está apartada. Si se libera te avisamos: escríbenos.', boton: 'Avisarme si se libera', texto: `Hola, vi que la pieza ${codigo(p.id)} "${p.nombre}" está apartada. ¿Me avisan si se libera?` },
    vendida: { nota: 'Esta pieza ya se vendió. Podemos hacerte una parecida.', boton: 'Pedir una parecida', texto: `Hola, vi la pieza ${codigo(p.id)} "${p.nombre}" que ya se vendió. ¿Podrían hacerme una parecida?` }
  }[p.estado] ?? {};

  dialogo.replaceChildren(
    el('button', { type: 'button', class: 'cerrar', 'aria-label': 'Cerrar', text: '×', onclick: () => dialogo.close() }),
    el('div', { class: 'detalle-cuerpo' },
      el('div', { class: 'carrusel' }, pista,
        varias && el('button', { type: 'button', class: 'flecha izq', 'aria-label': 'Foto anterior', text: '‹', onclick: () => mover(-1) }),
        varias && el('button', { type: 'button', class: 'flecha der', 'aria-label': 'Foto siguiente', text: '›', onclick: () => mover(1) }),
        varias && puntos),
      el('div', { class: 'detalle-texto' },
        el('h2', { text: p.nombre }),
        el('p', { class: 'precio', text: precioDe(p) }),
        consulta.nota && el('p', { class: 'nota', text: consulta.nota }),
        p.descripcion && el('p', { class: 'descripcion', text: p.descripcion }),
        el('p', { class: 'codigo', text: `Código ${codigo(p.id)}` }),
        el('div', { class: 'acciones', id: 'acciones' },
          p.estado === 'disponible' && el('button', { type: 'button', class: 'boton primario', text: 'Apartar esta pieza', onclick: () => formularioApartar(p) }),
          config.whatsapp && el('a', { class: `boton ${p.estado === 'disponible' ? '' : 'whatsapp'}`, href: whatsapp(`${consulta.texto}\n${enlacePieza(p.id)}`), target: '_blank', rel: 'noopener', text: consulta.boton }),
          el('button', { type: 'button', class: 'boton', text: 'Compartir', onclick: () => compartir(p) }))))
  );
}

// ---------- Apartar ----------
const plazoTexto = horas => (horas % 24 === 0 ? `${horas / 24} ${horas === 24 ? 'día' : 'días'}` : `${horas} horas`);
const fechaLarga = iso => new Intl.DateTimeFormat('es-CR', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const recordado = () => { try { return JSON.parse(localStorage.getItem('mile_cliente')) || {}; } catch { return {}; } };

function formularioApartar(p) {
  const previo = recordado();
  const error = el('p', { class: 'error-form', role: 'alert' });
  const boton = el('button', { class: 'boton primario ancho', text: 'Confirmar apartado' });
  const form = el('form', { class: 'apartar', novalidate: true },
    el('p', { class: 'nota', text: `Te la guardamos ${plazoTexto(config.apartadoHoras)}. Déjanos tus datos y coordinamos el pago y la entrega por WhatsApp.` }),
    el('label', { class: 'campo' }, el('span', { text: 'Tu nombre' }), el('input', { name: 'nombre', autocomplete: 'name', maxlength: 80, required: true, value: previo.nombre ?? '' })),
    el('label', { class: 'campo' }, el('span', { text: 'Tu teléfono (WhatsApp)' }), el('input', { name: 'telefono', type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '8888 8888', required: true, value: previo.telefono ?? '' })),
    el('label', { class: 'campo' }, el('span', {}, 'Comentario ', el('small', { text: '· opcional' })), el('input', { name: 'nota', maxlength: 300, placeholder: 'Ej.: la recojo el sábado' })),
    error, boton,
    el('button', { type: 'button', class: 'boton ancho', text: 'Volver', onclick: () => pintarDetalle(p) }));

  form.addEventListener('input', () => { error.textContent = ''; });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    error.textContent = '';
    const datos = { nombre: form.nombre.value.trim(), telefono: form.telefono.value.trim(), nota: form.nota.value.trim() };
    if (!datos.nombre || !datos.telefono) { error.textContent = 'Escribe tu nombre y tu teléfono.'; return; }
    boton.disabled = true;
    boton.textContent = 'Apartando…';
    try {
      const r = await api(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: datos });
      try { localStorage.setItem('mile_cliente', JSON.stringify({ nombre: datos.nombre, telefono: datos.telefono })); } catch { /* sin almacenamiento */ }
      actualizar(r.pieza);
      confirmacion(r.pieza, datos, r.vence_en);
    } catch (err) {
      error.textContent = err.message;
      boton.disabled = false;
      boton.textContent = 'Confirmar apartado';
      if (err.status === 409 || err.status === 404) {
        try { const fresca = await api(`/api/piezas/${p.id}`); actualizar(fresca); } catch { actualizar({ ...p, estado: 'oculta' }); }
      }
    }
  });
  $('#acciones').replaceChildren(form);
  form.nombre.focus({ preventScroll: true });
  form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function confirmacion(p, datos, venceEn) {
  const mensaje = `Hola, soy ${datos.nombre}. Acabo de apartar en la página la pieza ${codigo(p.id)} "${p.nombre}" (${precioDe(p)}).${datos.nota ? `\n${datos.nota}` : ''}\n${enlacePieza(p.id)}`;
  const hasta = fechaLarga(venceEn);
  dialogo.querySelector('.detalle-texto > .nota')?.remove();
  $('#acciones').replaceChildren(el('div', { class: 'exito' },
    el('p', { class: 'exito-titulo', text: `¡Listo, ${datos.nombre.split(' ')[0]}!` }),
    el('p', { text: `La pieza quedó apartada a tu nombre hasta el ${hasta}${hasta.endsWith('.') ? '' : '.'}` }),
    el('p', { text: 'Escríbenos por WhatsApp para coordinar el pago y la entrega.' }),
    config.whatsapp && el('a', { class: 'boton whatsapp ancho', href: whatsapp(mensaje), target: '_blank', rel: 'noopener', text: 'Avisar por WhatsApp' }),
    el('button', { type: 'button', class: 'boton ancho', text: 'Seguir viendo', onclick: () => dialogo.close() })));
}

// Refleja en la grilla el nuevo estado de una pieza (apartada, vendida u oculta).
function actualizar(pieza) {
  const visible = ['disponible', 'apartada'].includes(pieza.estado);
  const existe = piezas.some(x => x.id === pieza.id);
  piezas = visible ? (existe ? piezas.map(x => (x.id === pieza.id ? pieza : x)) : [pieza, ...piezas]) : piezas.filter(x => x.id !== pieza.id);
  pintarGrilla();
  const abierta = $('#acciones');
  if (abierta && !abierta.querySelector('.exito') && pieza.estado !== 'disponible') {
    const error = abierta.querySelector('.error-form')?.textContent;
    pintarDetalle(pieza);
    if (error) $('#acciones').prepend(el('p', { class: 'error-form', role: 'alert', text: error }));
  }
}

async function compartir(p) {
  const datos = { title: p.nombre, text: `${p.nombre} · ${precioDe(p)} · Creaciones Mile`, url: enlacePieza(p.id) };
  if (navigator.share) { try { await navigator.share(datos); } catch { /* cancelado */ } return; }
  try { await navigator.clipboard.writeText(datos.url); aviso('Enlace copiado'); }
  catch { prompt('Copie el enlace:', datos.url); }
}

// El botón "atrás" del celular cierra la pieza en vez de salir de la página.
dialogo.addEventListener('close', () => {
  if (history.state?.pieza) history.back();
  else if (location.search) history.replaceState(null, '', location.pathname);
});
window.addEventListener('popstate', () => {
  const id = history.state?.pieza;
  if (id) abrir(id, { nuevoHistorial: false });
  else if (dialogo.open) dialogo.close();
});
dialogo.addEventListener('click', e => { if (e.target === dialogo) dialogo.close(); });

iniciar();
