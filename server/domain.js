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

// ---------- Ventas y caja ----------
export const METODOS_PAGO = [
  { id: 'efectivo', nombre: 'Efectivo', cuenta: 'caja' },
  { id: 'sinpe', nombre: 'SINPE', cuenta: 'banco' },
  { id: 'transferencia', nombre: 'Transferencia', cuenta: 'banco' }
];
export const CUENTAS = ['caja', 'banco'];

// Monto en colones enteros. Con { cero: true } acepta 0 (por ejemplo, una caja vacía al contar).
export function monto(value, label = 'Monto', { cero = false } = {}) {
  const limpio = String(value ?? '').replace(/[\s.,]/g, '');
  if (!/^\d{1,9}$/.test(limpio) || (!cero && Number(limpio) === 0)) throw new AppError(`${label}: indique un monto${cero ? '' : ' mayor que cero'}, sin decimales.`);
  return Number(limpio);
}

// Día de la venta (AAAA-MM-DD). Vacío = ahora. No se aceptan fechas futuras.
export function dia(value, hoy) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T12:00:00Z`))) throw new AppError('Fecha inválida.');
  if (value > hoy) throw new AppError('La fecha no puede ser futura.');
  return value === hoy ? null : value;
}

export function ventaInput(body, hoy) {
  const metodo = body?.metodo;
  if (!METODOS_PAGO.some(m => m.id === metodo)) throw new AppError('Elija cómo pagó: efectivo, SINPE o transferencia.');
  return {
    precio: monto(body?.precio, 'Precio final'),
    metodo,
    nombre: texto(body?.nombre, 'Nombre', { optional: true, max: 80 }),
    telefono: telefono(body?.telefono, { optional: true }),
    nota: texto(body?.nota, 'Nota', { optional: true, max: 300 }),
    dia: dia(body?.fecha, hoy)
  };
}

export function movimientoInput(body) {
  if (!['entrada', 'salida'].includes(body?.tipo)) throw new AppError('Tipo de movimiento inválido.');
  if (!CUENTAS.includes(body?.cuenta)) throw new AppError('Elija si es de la caja o del banco.');
  return { tipo: body.tipo, cuenta: body.cuenta, monto: monto(body?.monto), motivo: texto(body?.motivo, 'Motivo', { max: 120 }) };
}

export function arqueoInput(body) {
  if (!CUENTAS.includes(body?.cuenta)) throw new AppError('Elija si contó la caja o el banco.');
  return { cuenta: body.cuenta, contado: monto(body?.contado, 'Lo que contó', { cero: true }), nota: texto(body?.nota, 'Nota', { optional: true, max: 300 }) };
}

// Mes del historial (AAAA-MM).
export function mes(value, actual) {
  if (value === undefined || value === '') return actual;
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) throw new AppError('Mes inválido.');
  return value;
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
    // Costo de materiales: opcional, solo para la administradora. Vacío = sin anotar.
    costo: body.costo === undefined || body.costo === null || String(body.costo).trim() === '' ? null : monto(body.costo, 'Costo de materiales', { cero: true }),
    categoria,
    fotos: limpias
  };
}
