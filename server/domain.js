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
