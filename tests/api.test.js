// Prueba de punta a punta contra una base de pruebas separada (creaciones_mile_test), con fotos locales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

process.env.CLOUDINARY_URL = '';
const uploads = await mkdtemp(join(tmpdir(), 'mile-uploads-'));
process.env.UPLOADS_DIR = uploads;

const { makePool, migrate } = await import('../server/db.js');
const { createApp } = await import('../server/app.js');
const { passwordHash } = await import('../server/auth.js');

const testUrl = new URL(process.env.DATABASE_URL);
testUrl.pathname = '/creaciones_mile_test';
let pool, server, base;
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

before(async () => {
  const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();
  if (!(await admin.query("SELECT 1 FROM pg_database WHERE datname='creaciones_mile_test'")).rowCount) await admin.query('CREATE DATABASE creaciones_mile_test');
  await admin.end();
  pool = makePool(testUrl.href);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate(pool);
  await pool.query('INSERT INTO usuarios(nombre,email,password_hash) VALUES($1,$2,$3)', ['Mile', 'mile@prueba.com', await passwordHash('clave-segura')]);
  server = createApp(pool).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await pool?.end(); await rm(uploads, { recursive: true, force: true }); });

let cookie = '', csrf = '';
async function api(ruta, { method = 'GET', json, body, headers = {} } = {}) {
  const res = await fetch(base + ruta, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}), ...headers },
    body: json ? JSON.stringify(json) : body
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null) };
}

test('flujo completo: ingresar, subir fotos, publicar, editar, vender y eliminar', async () => {
  assert.equal((await api('/api/admin/piezas')).status, 401);
  assert.equal((await api('/api/auth/ingresar', { method: 'POST', json: { email: 'mile@prueba.com', password: 'mala-clave' } })).status, 401);

  const login = await api('/api/auth/ingresar', { method: 'POST', json: { email: 'MILE@prueba.com', password: 'clave-segura' } });
  assert.equal(login.status, 200);
  csrf = login.data.csrf;
  assert.equal((await api('/api/auth/estado')).data.usuario.nombre, 'Mile');

  // Sin token CSRF no se permite modificar
  const guardado = csrf; csrf = '';
  assert.equal((await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).status, 403);
  csrf = guardado;

  assert.equal((await api('/api/admin/fotos', { method: 'POST', body: Buffer.from('no soy foto'), headers: { 'content-type': 'image/jpeg' } })).status, 400);
  const f1 = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  const f2 = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  const f3 = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  assert.match(f1.url, /^\/uploads\/.+\.jpg$/);
  assert.equal((await fetch(base + f1.url)).status, 200);

  // Foto ajena rechazada
  assert.equal((await api('/api/admin/piezas', { method: 'POST', json: { nombre: 'X', precio: 100, categoria: 'collar', fotos: [{ url: 'https://malo.com/x.jpg', public_id: 'local:x' }] } })).status, 400);

  const creada = await api('/api/admin/piezas', { method: 'POST', json: { nombre: 'Collar turquesa', precio: '15.000', categoria: 'collar', fotos: [f1, f2] } });
  assert.equal(creada.status, 201);
  const id = creada.data.id;
  assert.deepEqual(creada.data.fotos.map(f => f.public_id), [f1.public_id, f2.public_id]);

  let publico = await api('/api/piezas');
  assert.equal(publico.data.length, 1);
  assert.deepEqual(publico.data[0].fotos, [f1.url, f2.url]);
  assert.equal(publico.data[0].precio, 15000);

  // Editar: cambia orden, quita f1 y agrega f3. f1 debe borrarse del almacenamiento.
  const editada = await api(`/api/admin/piezas/${id}`, { method: 'PUT', json: { nombre: 'Collar turquesa flor', precio: 14000, categoria: 'collar', descripcion: 'Hecho a mano', fotos: [f3, f2] } });
  assert.equal(editada.status, 200);
  assert.deepEqual(editada.data.fotos.map(f => f.public_id), [f3.public_id, f2.public_id]);
  assert.ok(!(await readdir(uploads)).includes(f1.public_id.slice(6)));

  // Descartar no borra fotos en uso
  await api('/api/admin/fotos/descartar', { method: 'POST', json: { public_ids: [f2.public_id] } });
  assert.ok((await readdir(uploads)).includes(f2.public_id.slice(6)));

  // Vendida: sale del catálogo público pero su enlace sigue mostrando que se vendió
  const vendida = await api(`/api/admin/piezas/${id}/estado`, { method: 'PATCH', json: { estado: 'vendida' } });
  assert.equal(vendida.data.estado, 'vendida');
  assert.ok(vendida.data.vendida_en);
  assert.equal((await api('/api/piezas')).data.length, 0);
  assert.equal((await api(`/api/piezas/${id}`)).data.estado, 'vendida');

  const disponible = await api(`/api/admin/piezas/${id}/estado`, { method: 'PATCH', json: { estado: 'disponible' } });
  assert.equal(disponible.data.vendida_en, null);

  await api(`/api/admin/piezas/${id}/estado`, { method: 'PATCH', json: { estado: 'oculta' } });
  assert.equal((await api(`/api/piezas/${id}`)).status, 404);

  assert.equal((await api(`/api/admin/piezas/${id}`, { method: 'DELETE' })).status, 200);
  assert.deepEqual(await readdir(uploads), []);
  assert.equal((await api('/api/admin/piezas')).data.length, 0);

  assert.equal((await api('/api/auth/salir', { method: 'POST' })).status, 200);
  assert.equal((await api('/api/admin/piezas')).status, 401);
});

test('salud responde sin base de datos y config expone categorías', async () => {
  assert.deepEqual((await api('/api/salud')).data, { ok: true });
  const config = (await api('/api/config')).data;
  assert.ok(config.categorias.some(c => c.id === 'pulsera'));
});
