// Almacenamiento de fotos: Cloudinary en producción; carpeta local solo para desarrollo.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { AppError } from './domain.js';

const CARPETA = 'creaciones-mile';
const TIPOS = { jpg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };

function cloudinary() {
  const raw = (process.env.CLOUDINARY_URL || '').trim();
  if (!raw) return null;
  const url = new URL(raw);
  if (url.protocol !== 'cloudinary:' || !url.hostname || !url.username || !url.password) throw new Error('CLOUDINARY_URL debe tener la forma cloudinary://API_KEY:API_SECRET@CLOUD_NAME');
  return { cloud: url.hostname, key: decodeURIComponent(url.username), secret: decodeURIComponent(url.password) };
}
export const carpetaLocal = () => resolve(process.env.UPLOADS_DIR || join(import.meta.dirname, '..', '.local', 'uploads'));
export const almacenamiento = () => (cloudinary() ? 'cloudinary' : 'local');

function extension(buffer) {
  for (const [ext, firma] of Object.entries(TIPOS)) if (firma.every((b, i) => buffer[i] === b)) return ext;
  if (buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

async function llamarCloudinary(cfg, accion, params, archivo) {
  const firmados = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const base = Object.keys(firmados).sort().map(k => `${k}=${firmados[k]}`).join('&');
  const form = new FormData();
  for (const [k, v] of Object.entries(firmados)) form.append(k, String(v));
  form.append('api_key', cfg.key);
  form.append('signature', createHash('sha1').update(base + cfg.secret).digest('hex'));
  if (archivo) form.append('file', archivo, 'foto');
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/image/${accion}`, { method: 'POST', body: form, signal: AbortSignal.timeout(60000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Cloudinary ${accion} ${res.status}: ${data.error?.message ?? 'sin detalle'}`);
  return data;
}

export async function subirFoto(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new AppError('No se recibió ninguna foto.');
  const ext = extension(buffer);
  if (!ext) throw new AppError('El archivo no es una foto JPG, PNG o WEBP.');
  const cfg = cloudinary();
  if (cfg) {
    let data;
    try { data = await llamarCloudinary(cfg, 'upload', { folder: CARPETA }, new Blob([buffer], { type: `image/${ext === 'jpg' ? 'jpeg' : ext}` })); }
    catch (error) { console.error(error.message); throw new AppError('No se pudo guardar la foto. Intente de nuevo.', 502); }
    return { url: data.secure_url, public_id: data.public_id };
  }
  if (process.env.NODE_ENV === 'production') throw new AppError('Falta configurar CLOUDINARY_URL en el servidor.', 500);
  const nombre = `${randomUUID()}.${ext}`;
  await mkdir(carpetaLocal(), { recursive: true });
  await writeFile(join(carpetaLocal(), nombre), buffer);
  return { url: `/uploads/${nombre}`, public_id: `local:${nombre}` };
}

const LOCAL_ID = /^local:([0-9a-f-]{36}\.(?:jpg|png|webp))$/;
const NUBE_ID = new RegExp(`^${CARPETA}/[A-Za-z0-9_-]+$`);
export const publicIdValido = id => typeof id === 'string' && (cloudinary() ? NUBE_ID : LOCAL_ID).test(id);

export function fotoValida({ url, public_id }) {
  if (!publicIdValido(public_id)) return false;
  const cfg = cloudinary();
  if (cfg) return url.startsWith(`https://res.cloudinary.com/${cfg.cloud}/image/upload/`) && /^[^?#]+$/.test(url) && url.includes(`/${public_id}.`);
  return url === `/uploads/${LOCAL_ID.exec(public_id)[1]}`;
}

// Borrado de mejor esfuerzo: un fallo no debe impedir la operación del panel.
export async function borrarFotos(publicIds) {
  const cfg = cloudinary();
  await Promise.all(publicIds.map(async id => {
    try {
      if (!publicIdValido(id)) return;
      if (!cfg) await unlink(join(carpetaLocal(), id.slice(6)));
      else await llamarCloudinary(cfg, 'destroy', { public_id: id, invalidate: 'true' });
    } catch (error) { if (error.code !== 'ENOENT') console.error('No se pudo borrar la foto', id, error.message); }
  }));
}
