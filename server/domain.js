export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const CATEGORIAS = [
  { id: 'collar', nombre: 'Collares' },
  { id: 'pulsera', nombre: 'Pulseras' },
  { id: 'aretes', nombre: 'Aretes' },
  { id: 'juego', nombre: 'Juegos' },
  { id: 'otro', nombre: 'Otros' }
];
export const ESTADOS = ['disponible', 'apartada', 'vendida', 'oculta'];
export const MAX_FOTOS = 10;

export function texto(value, label, { optional = false, max = 200 } = {}) {
  if (optional && (value === undefined || value === null || (typeof value === 'string' && !value.trim()))) return '';
  if (typeof value !== 'string' || !value.trim()) throw new AppError(`${label}: campo obligatorio.`);
  if (value.trim().length > max) throw new AppError(`${label}: máximo ${max} caracteres.`);
  return value.trim();
}

export function email(value) {
  const result = texto(value, 'Correo', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) throw new AppError('Indique un correo electrónico válido.');
  return result;
}

// Precio en unidades enteras (colones). Acepta "15000", "15 000" o "15.000".
export function precio(value) {
  const limpio = String(value ?? '').replace(/[\s.,]/g, '');
  if (!/^\d{1,9}$/.test(limpio) || Number(limpio) <= 0) throw new AppError('Precio: indique un monto mayor que cero, sin decimales.');
  return Number(limpio);
}

export function estado(value) {
  if (!ESTADOS.includes(value)) throw new AppError('Estado inválido.');
  return value;
}

// Teléfono: se guardan solo los dígitos (8 a 15), aceptando espacios, guiones, paréntesis y "+".
export function telefono(value, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || String(value).trim() === '')) return '';
  const limpio = String(value ?? '').replace(/[\s\-().+]/g, '');
  if (!/^\d{8,15}$/.test(limpio)) throw new AppError('Teléfono: indique un número válido, por ejemplo 8888 8888.');
  return limpio;
}

export const HORAS_MAX_APARTADO = 24 * 30;
export function horas(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > HORAS_MAX_APARTADO) throw new AppError('Plazo del apartado inválido.');
  return n;
}

// El público debe dejar nombre y teléfono; desde el panel son opcionales (apartados acordados por WhatsApp).
export function apartadoInput(body, { publico }) {
  return {
    nombre: texto(body?.nombre, 'Nombre', { optional: !publico, max: 80 }),
    telefono: telefono(body?.telefono, { optional: !publico }),
    nota: texto(body?.nota, 'Nota', { optional: true, max: 300 })
  };
}

// Suscripción push que entrega el navegador (PushSubscription.toJSON()).
export function suscripcionInput(body) {
  const endpoint = body?.endpoint;
  let url = null;
  try { url = new URL(endpoint); } catch { /* inválida */ }
  const p256dh = body?.keys?.p256dh, auth = body?.keys?.auth;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || url?.protocol !== 'https:'
    || typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{80,100}={0,2}$/.test(p256dh)
    || typeof auth !== 'string' || !/^[A-Za-z0-9_-]{16,32}={0,2}$/.test(auth)) {
    throw new AppError('Este navegador entregó datos de aviso inválidos.');
  }
  return { endpoint, p256dh, auth };
}

export function piezaInput(body, fotoValida) {
  const categoria = body?.categoria;
  if (!CATEGORIAS.some(c => c.id === categoria)) throw new AppError('Elija una categoría.');
  const fotos = body?.fotos;
  if (!Array.isArray(fotos) || fotos.length < 1) throw new AppError('Agregue al menos una foto.');
  if (fotos.length > MAX_FOTOS) throw new AppError(`Puede agregar hasta ${MAX_FOTOS} fotos por pieza.`);
  const vistas = new Set();
  const limpias = fotos.map(f => {
    if (!f || typeof f.url !== 'string' || typeof f.public_id !== 'string' || !fotoValida(f) || vistas.has(f.public_id)) {
      throw new AppError('Una de las fotos no es válida. Quítela y vuelva a subirla.');
    }
    vistas.add(f.public_id);
    return { url: f.url, public_id: f.public_id };
  });
  return {
    nombre: texto(body.nombre, 'Nombre', { max: 120 }),
    descripcion: texto(body.descripcion, 'Descripción', { optional: true, max: 2000 }),
    precio: precio(body.precio),
    categoria,
    fotos: limpias
  };
}
