export const $ = (selector, raiz = document) => raiz.querySelector(selector);

// Crea elementos sin innerHTML: el texto siempre se inserta como texto.
export function el(tag, attrs = {}, ...hijos) {
  const nodo = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') nodo.className = v;
    else if (k === 'text') nodo.textContent = v;
    else if (k.startsWith('on')) nodo.addEventListener(k.slice(2), v);
    else nodo.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) nodo.append(h instanceof Node ? h : String(h));
  return nodo;
}

// Cloudinary entrega la foto ya reducida y en el mejor formato para cada pantalla.
export function foto(url, ancho) {
  if (!url) return '';
  return url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/f_auto,q_auto,c_limit,w_${ancho}/`) : url;
}

export function dinero(monto, moneda = 'CRC') {
  return new Intl.NumberFormat('es-CR', { style: 'currency', currency: moneda, maximumFractionDigits: 0 }).format(monto);
}

export const codigo = id => `#${String(id).padStart(3, '0')}`;
export const enlacePieza = id => `${location.origin}/?pieza=${id}`;

export async function api(ruta, { method = 'GET', json, body, headers = {}, csrf } = {}) {
  let res;
  try {
    res = await fetch(ruta, {
      method,
      headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}), ...headers },
      body: json ? JSON.stringify(json) : body
    });
  } catch { throw new Error('Sin conexión. Revise el internet e intente de nuevo.'); }
  const data = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error(data?.error || 'Ocurrió un error. Intente de nuevo.'); e.status = res.status; throw e; }
  return data;
}

let temporizador;
export function aviso(mensaje, { accion, alHacer, error = false } = {}) {
  let caja = $('#aviso');
  if (!caja) { caja = el('div', { id: 'aviso', class: 'aviso', role: 'status', 'aria-live': 'polite' }); document.body.append(caja); }
  caja.replaceChildren(...[el('span', { text: mensaje }), accion && el('button', { type: 'button', text: accion, onclick: () => { caja.classList.remove('visible'); alHacer(); } })].filter(Boolean));
  caja.classList.toggle('error', error);
  caja.classList.add('visible');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => caja.classList.remove('visible'), accion ? 7000 : 3500);
}
