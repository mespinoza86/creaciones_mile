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
const { crearAvisos } = await import('../server/avisos.js');

// Canales falsos: registran lo que se habría enviado, sin salir a internet.
const enviadosPush = [], enviadosCorreo = [];
const avisos = crearAvisos({
  destinatarios: '',
  correo: async (para, mensaje) => { enviadosCorreo.push({ para, ...mensaje }); },
  push: {
    clavePublica: 'clave-de-prueba',
    enviar: async (s, datos) => {
      if (s.endpoint.includes('olvidado')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
      enviadosPush.push({ endpoint: s.endpoint, ...datos });
    }
  }
});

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
  server = createApp(pool, { avisos }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await pool?.end(); await rm(uploads, { recursive: true, force: true }); });

let cookie = '', csrf = '';
async function api(ruta, { method = 'GET', json, body, headers = {}, anonimo = false } = {}) {
  const sesion = anonimo ? {} : { ...(cookie ? { cookie } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}) };
  const res = await fetch(base + ruta, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...sesion, ...headers },
    body: json ? JSON.stringify(json) : body
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie && !anonimo) cookie = setCookie.split(';')[0];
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
  // Marcar vendida sin registrar la venta no se permite
  assert.equal((await api(`/api/admin/piezas/${id}/estado`, { method: 'PATCH', json: { estado: 'vendida' } })).status, 400);
  const vendida = await api(`/api/admin/piezas/${id}/vender`, { method: 'POST', json: { precio: 14000, metodo: 'efectivo' } });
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

async function ingresar() {
  csrf = '';
  csrf = (await api('/api/auth/ingresar', { method: 'POST', json: { email: 'mile@prueba.com', password: 'clave-segura' } })).data.csrf;
}
async function nuevaPieza(nombre) {
  const f = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  return (await api('/api/admin/piezas', { method: 'POST', json: { nombre, precio: 10000, categoria: 'pulsera', fotos: [f] } })).data;
}
const publicoApi = (ruta, opciones = {}) => api(ruta, { ...opciones, anonimo: true });

test('apartados: cliente aparta, solo uno gana, vence solo y el panel lo gestiona', async () => {
  await ingresar();
  const p = await nuevaPieza('Pulsera coral');

  // Validación del formulario público
  assert.equal((await publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Ana', telefono: '12' } })).status, 400);
  assert.equal((await publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: '', telefono: '8888 8888' } })).status, 400);

  // Dos clientes al mismo tiempo: solo uno lo logra
  const [a, b] = await Promise.all([
    publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Ana', telefono: '8888-8888', nota: 'La recojo el sábado' } }),
    publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Beto', telefono: '7777 7777' } })
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  const ganador = a.status === 201 ? a : b;
  assert.equal(ganador.data.pieza.estado, 'apartada');
  assert.ok(new Date(ganador.data.vence_en) > new Date(Date.now() + 47 * 3600e3));
  assert.equal(JSON.stringify(ganador.data).includes('8888'), false, 'la respuesta pública no expone datos del cliente');

  // El panel ve quién apartó
  let enPanel = (await api('/api/admin/piezas')).data.find(x => x.id === p.id);
  assert.equal(enPanel.apartado.origen, 'web');
  assert.match(enPanel.apartado.telefono, /^(88888888|77777777)$/);

  // Extender un día
  const antes = new Date(enPanel.apartado.vence_en);
  const extendida = await api(`/api/admin/apartados/${enPanel.apartado.id}/extender`, { method: 'POST', json: { horas: 24 } });
  assert.equal(new Date(extendida.data.apartado.vence_en) - antes, 24 * 3600e3);

  // Vendida cierra el apartado; deshacer lo recupera con los mismos datos
  const apartadoId = enPanel.apartado.id;
  const venta = await api(`/api/admin/piezas/${p.id}/vender`, { method: 'POST', json: { precio: 10000, metodo: 'sinpe' } });
  assert.equal(venta.data.venta.cliente_nombre, enPanel.apartado.nombre, 'el cliente del apartado pasa a la venta');
  assert.equal((await pool.query('SELECT estado FROM apartados WHERE id=$1', [apartadoId])).rows[0].estado, 'completado');
  const deshecha = await api(`/api/admin/piezas/${p.id}/estado`, { method: 'PATCH', json: { estado: 'apartada' } });
  assert.equal(deshecha.data.apartado.id, apartadoId);

  // Liberar cancela el apartado
  const liberada = await api(`/api/admin/piezas/${p.id}/estado`, { method: 'PATCH', json: { estado: 'disponible' } });
  assert.equal(liberada.data.apartado, null);
  assert.equal((await pool.query('SELECT estado FROM apartados WHERE id=$1', [apartadoId])).rows[0].estado, 'cancelado');

  // Apartado desde el panel, sin datos del cliente; al vencer vuelve sola a disponible
  const manual = await api(`/api/admin/piezas/${p.id}/apartar`, { method: 'POST', json: { horas: 72 } });
  assert.equal(manual.status, 201);
  assert.equal(manual.data.apartado.origen, 'panel');
  await pool.query("UPDATE apartados SET vence_en=now()-interval '1 minute' WHERE id=$1", [manual.data.apartado.id]);
  const publico = (await publicoApi('/api/piezas')).data.find(x => x.id === p.id);
  assert.equal(publico.estado, 'disponible');
  assert.equal((await pool.query('SELECT estado FROM apartados WHERE id=$1', [manual.data.apartado.id])).rows[0].estado, 'vencido');

  // No se puede apartar una pieza vendida ni una oculta
  await api(`/api/admin/piezas/${p.id}/vender`, { method: 'POST', json: { precio: 10000, metodo: 'efectivo' } });
  assert.equal((await publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Ana', telefono: '88888888' } })).status, 409);
  await api(`/api/admin/piezas/${p.id}/estado`, { method: 'PATCH', json: { estado: 'oculta' } });
  assert.equal((await publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Ana', telefono: '88888888' } })).status, 404);
});

test('avisos: un apartado web llega a la bandeja, al celular y al correo', async () => {
  await ingresar();
  const sub = endpoint => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
  await avisos.esperar();
  enviadosPush.length = 0;
  enviadosCorreo.length = 0;

  // Bandeja vacía para empezar (la prueba anterior dejó un aviso de vencimiento)
  let bandeja = (await api('/api/admin/notificaciones')).data;
  assert.equal(bandeja.push, true);
  assert.equal(bandeja.clavePublica, 'clave-de-prueba');
  if (bandeja.lista.length) await api('/api/admin/notificaciones/leidas', { method: 'POST', json: { hasta: bandeja.lista[0].id } });
  assert.equal((await api('/api/admin/notificaciones')).data.noLeidas, 0);

  // Dos celulares: uno real y otro que ya desactivó los avisos
  assert.equal((await api('/api/admin/push', { method: 'POST', json: sub('http://inseguro.com/x') })).status, 400);
  assert.equal((await api('/api/admin/push', { method: 'POST', json: sub('https://push.ejemplo.com/celular') })).status, 201);
  assert.equal((await api('/api/admin/push', { method: 'POST', json: sub('https://push.ejemplo.com/celular') })).status, 201, 'repetir no duplica');
  await api('/api/admin/push', { method: 'POST', json: sub('https://push.ejemplo.com/olvidado') });
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM suscripciones_push')).rows[0].n, 2);

  // Un apartado desde el panel no avisa (lo hizo ella misma)
  const manual = await nuevaPieza('Aretes perla');
  await api(`/api/admin/piezas/${manual.id}/apartar`, { method: 'POST', json: { horas: 24 } });
  assert.equal((await api('/api/admin/notificaciones')).data.noLeidas, 0);

  // Apartado desde la tienda
  const p = await nuevaPieza('Collar coral');
  const r = await publicoApi(`/api/piezas/${p.id}/apartar`, { method: 'POST', json: { nombre: 'Ana Mora', telefono: '8888-1234', nota: 'Paso el sábado' } });
  assert.equal(r.status, 201);
  await avisos.esperar();

  assert.equal(enviadosPush.length, 1);
  assert.equal(enviadosPush[0].endpoint, 'https://push.ejemplo.com/celular');
  assert.equal(enviadosPush[0].titulo, 'Nuevo apartado: Collar coral');
  assert.match(enviadosPush[0].cuerpo, /Ana Mora · 8888 1234/);
  assert.match(enviadosPush[0].cuerpo, /“Paso el sábado”/);
  assert.equal(enviadosPush[0].url, `/admin?ver=${p.id}`);
  assert.ok(enviadosPush[0].imagen, 'lleva la foto de la pieza');
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM suscripciones_push WHERE endpoint LIKE '%olvidado'")).rows[0].n, 0, 'el celular olvidado se borra');

  assert.equal(enviadosCorreo.length, 1);
  assert.equal(enviadosCorreo[0].para, 'mile@prueba.com');
  assert.equal(enviadosCorreo[0].asunto, 'Nuevo apartado: Collar coral');
  assert.ok(enviadosCorreo[0].texto.includes(`${base}/admin?ver=${p.id}`));
  assert.match(enviadosCorreo[0].html, /<html lang="es">/, 'el correo va marcado como español');

  bandeja = (await api('/api/admin/notificaciones')).data;
  assert.equal(bandeja.noLeidas, 1);
  assert.equal(bandeja.lista[0].tipo, 'apartado');
  assert.equal(bandeja.lista[0].pieza_id, p.id);
  assert.ok(bandeja.lista[0].foto);

  const leidas = await api('/api/admin/notificaciones/leidas', { method: 'POST', json: { hasta: bandeja.lista[0].id } });
  assert.equal(leidas.data.noLeidas, 0);
  assert.equal((await api('/api/admin/notificaciones/leidas', { method: 'POST', json: { hasta: 'x' } })).status, 400);

  // Al vencer, queda un aviso en la bandeja (sin push ni correo)
  await pool.query("UPDATE apartados SET vence_en=now()-interval '1 minute' WHERE pieza_id=$1 AND estado='activo'", [p.id]);
  await publicoApi('/api/piezas');
  bandeja = (await api('/api/admin/notificaciones')).data;
  assert.equal(bandeja.noLeidas, 1);
  assert.equal(bandeja.lista[0].tipo, 'vencido');
  assert.match(bandeja.lista[0].cuerpo, /La había apartado Ana Mora/);
  assert.equal(enviadosPush.length, 1);

  // Aviso de prueba
  const prueba = await api('/api/admin/avisos/probar', { method: 'POST' });
  assert.deepEqual([prueba.data.push, prueba.data.correo], [1, 1]);

  // Desactivar en este celular
  await api('/api/admin/push/quitar', { method: 'POST', json: { endpoint: 'https://push.ejemplo.com/celular' } });
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM suscripciones_push')).rows[0].n, 0);

  // Sin sesión no se ve la bandeja
  assert.equal((await publicoApi('/api/admin/notificaciones')).status, 401);
});

test('ventas y caja: vender, deshacer, historial, entradas, salidas y conteo', async () => {
  await ingresar();
  const caja = async () => (await api('/api/admin/caja')).data;
  const saldoInicial = (await caja()).saldos;

  // Venta en efectivo con descuento: entra a la caja
  const a = await nuevaPieza('Collar ámbar');
  assert.equal((await api(`/api/admin/piezas/${a.id}/vender`, { method: 'POST', json: { precio: 10000, metodo: 'cheque' } })).status, 400);
  const va = await api(`/api/admin/piezas/${a.id}/vender`, { method: 'POST', json: { precio: '8.500', metodo: 'efectivo', nombre: 'Lucía', nota: 'Descuento por cliente frecuente' } });
  assert.equal(va.status, 201);
  assert.equal(va.data.estado, 'vendida');
  assert.deepEqual([va.data.venta.precio_lista, va.data.venta.precio_final, va.data.venta.cliente_nombre], [10000, 8500, 'Lucía']);
  assert.equal((await api(`/api/admin/piezas/${a.id}/vender`, { method: 'POST', json: { precio: 1, metodo: 'efectivo' } })).status, 409, 'no se vende dos veces');
  assert.equal((await caja()).saldos.caja, saldoInicial.caja + 8500);

  // Venta por SINPE de una pieza apartada: entra al banco y cierra el apartado
  const b = await nuevaPieza('Pulsera jade');
  await publicoApi(`/api/piezas/${b.id}/apartar`, { method: 'POST', json: { nombre: 'Rosa', telefono: '7000 1111' } });
  const vb = await api(`/api/admin/piezas/${b.id}/vender`, { method: 'POST', json: { precio: 10000, metodo: 'sinpe' } });
  assert.equal(vb.data.venta.cliente_nombre, 'Rosa');
  assert.equal(vb.data.venta.cliente_telefono, '70001111');
  assert.equal(vb.data.apartado, null);
  let estado = await caja();
  assert.equal(estado.saldos.banco, saldoInicial.banco + 10000);
  assert.match(estado.movimientos[0].motivo, /^Venta #\d{3} Pulsera jade$/);

  // "Volver a disponible" anula la venta y su dinero; "Deshacer" la recupera igual
  await api(`/api/admin/piezas/${a.id}/estado`, { method: 'PATCH', json: { estado: 'disponible' } });
  assert.equal((await caja()).saldos.caja, saldoInicial.caja);
  const recuperada = await api(`/api/admin/piezas/${a.id}/estado`, { method: 'PATCH', json: { estado: 'vendida' } });
  assert.equal(recuperada.status, 200);
  assert.equal(recuperada.data.venta.id, va.data.venta.id);
  assert.equal((await caja()).saldos.caja, saldoInicial.caja + 8500);

  // Venta de un día anterior (por ejemplo, una que se olvidó anotar)
  const c = await nuevaPieza('Aretes luna');
  assert.equal((await api(`/api/admin/piezas/${c.id}/vender`, { method: 'POST', json: { precio: 5000, metodo: 'transferencia', fecha: '2099-01-01' } })).status, 400, 'fecha futura');
  const vc = await api(`/api/admin/piezas/${c.id}/vender`, { method: 'POST', json: { precio: 5000, metodo: 'transferencia', fecha: '2026-01-15' } });
  assert.equal(vc.status, 201);

  // Historial del mes, con totales por método
  const mesActual = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica', year: 'numeric', month: '2-digit' }).format(new Date());
  let ventas = (await api('/api/admin/ventas')).data;
  assert.equal(ventas.mes, mesActual);
  const ids = ventas.ventas.map(v => v.id);
  assert.ok(ids.includes(va.data.venta.id) && ids.includes(vb.data.venta.id) && !ids.includes(vc.data.venta.id));
  assert.ok(ventas.porMetodo.efectivo >= 8500 && ventas.porMetodo.sinpe >= 10000);
  assert.equal(ventas.total, ventas.ventas.reduce((s, v) => s + v.precio_final, 0));
  ventas = (await api('/api/admin/ventas?mes=2026-01')).data;
  assert.deepEqual(ventas.ventas.map(v => v.id), [vc.data.venta.id]);
  assert.deepEqual(ventas.porMetodo, { efectivo: 0, sinpe: 0, transferencia: 5000 });
  assert.equal((await api('/api/admin/ventas?mes=2026-13')).status, 400);

  // Una pieza vendida antes de la Fase 3 aparece "sin registrar" y se puede registrar después
  const d = await nuevaPieza('Collar viejo');
  await pool.query("UPDATE piezas SET estado='vendida', vendida_en=now() WHERE id=$1", [d.id]);
  assert.ok((await api('/api/admin/ventas')).data.sinRegistrar.some(x => x.id === d.id));
  assert.equal((await api(`/api/admin/piezas/${d.id}/vender`, { method: 'POST', json: { precio: 9000, metodo: 'efectivo' } })).status, 201);
  assert.ok(!(await api('/api/admin/ventas')).data.sinRegistrar.some(x => x.id === d.id));

  // Anular desde el historial: la pieza vuelve a la tienda
  const anulada = await api(`/api/admin/ventas/${vb.data.venta.id}/anular`, { method: 'POST' });
  assert.equal(anulada.data.pieza.estado, 'disponible');
  assert.equal((await api(`/api/admin/ventas/${vb.data.venta.id}/anular`, { method: 'POST' })).status, 409);
  assert.equal((await caja()).saldos.banco, saldoInicial.banco + 5000);

  // Entradas y salidas manuales; anular y deshacer
  assert.equal((await api('/api/admin/caja/movimientos', { method: 'POST', json: { tipo: 'salida', cuenta: 'caja', monto: 0, motivo: 'x' } })).status, 400);
  assert.equal((await api('/api/admin/caja/movimientos', { method: 'POST', json: { tipo: 'salida', cuenta: 'caja', monto: 2000, motivo: '' } })).status, 400);
  const salida = await api('/api/admin/caja/movimientos', { method: 'POST', json: { tipo: 'salida', cuenta: 'caja', monto: '2 000', motivo: 'Materiales: hilo y cierres' } });
  assert.equal(salida.status, 201);
  const antesDeAnular = salida.data.saldos.caja;
  assert.equal((await api(`/api/admin/caja/movimientos/${salida.data.movimiento.id}/anular`, { method: 'POST' })).data.saldos.caja, antesDeAnular + 2000);
  assert.equal((await api(`/api/admin/caja/movimientos/${salida.data.movimiento.id}/restaurar`, { method: 'POST' })).data.saldos.caja, antesDeAnular);
  const deVenta = (await caja()).movimientos.find(m => m.venta_id);
  assert.equal((await api(`/api/admin/caja/movimientos/${deVenta.id}/anular`, { method: 'POST' })).status, 409, 'el dinero de una venta se anula con la venta');

  // Conteo: faltan ₡500; el saldo pasa a ser lo contado
  const esperado = (await caja()).saldos.caja;
  const conteo = await api('/api/admin/caja/arqueo', { method: 'POST', json: { cuenta: 'caja', contado: esperado - 500 } });
  assert.equal(conteo.status, 201);
  assert.deepEqual([conteo.data.arqueo.esperado, conteo.data.arqueo.diferencia], [esperado, -500]);
  assert.equal(conteo.data.saldos.caja, esperado - 500);
  assert.equal(conteo.data.movimientos[0].motivo, 'Ajuste: faltaba al contar');
  assert.equal(conteo.data.ultimosConteos.caja.diferencia, -500);
  const cuadra = await api('/api/admin/caja/arqueo', { method: 'POST', json: { cuenta: 'caja', contado: esperado - 500 } });
  assert.equal(cuadra.data.arqueo.diferencia, 0);
  assert.equal(cuadra.data.movimientos[0].motivo, 'Ajuste: faltaba al contar', 'si cuadra no hay ajuste nuevo');

  // Borrar una pieza vendida conserva la venta con su nombre
  await api(`/api/admin/piezas/${d.id}`, { method: 'DELETE' });
  const historial = (await pool.query("SELECT pieza_id, pieza_nombre FROM ventas WHERE pieza_nombre='Collar viejo'")).rows[0];
  assert.deepEqual(historial, { pieza_id: null, pieza_nombre: 'Collar viejo' });

  assert.equal((await publicoApi('/api/admin/caja')).status, 401);
});

test('reportes: costo de materiales, ganancia, por mes, por categoría y Excel', async () => {
  await ingresar();
  const f = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  const crear = (nombre, categoria, precio, costo) => api('/api/admin/piezas', { method: 'POST', json: { nombre, categoria, precio, costo, fotos: [{ ...f }] } });

  // El costo es opcional, se valida y nunca sale en la tienda
  assert.equal((await crear('X', 'collar', 1000, '-5')).status, 400);
  const c1 = (await crear('Collar reporte', 'collar', 12000, '4.000')).data;
  assert.equal(c1.costo, 4000);
  const f2 = (await api('/api/admin/fotos', { method: 'POST', body: JPG, headers: { 'content-type': 'image/jpeg' } })).data;
  const p2 = (await api('/api/admin/piezas', { method: 'POST', json: { nombre: 'Pulsera reporte', categoria: 'pulsera', precio: 5000, fotos: [f2] } })).data;
  assert.equal(p2.costo, null);
  assert.equal(JSON.stringify((await publicoApi(`/api/piezas/${c1.id}`)).data).includes('4000'), false);
  assert.ok(!('costo' in (await publicoApi('/api/piezas')).data[0]));

  const antes = (await api('/api/admin/reportes?anio=2025')).data;
  await api(`/api/admin/piezas/${c1.id}/vender`, { method: 'POST', json: { precio: 10000, metodo: 'efectivo', fecha: '2025-03-10', nombre: '=HYPERLINK("x")' } });
  await api(`/api/admin/piezas/${p2.id}/vender`, { method: 'POST', json: { precio: 5000, metodo: 'sinpe', fecha: '2025-03-20' } });

  const r = (await api('/api/admin/reportes?anio=2025')).data;
  assert.equal(r.anio, 2025);
  assert.equal(r.cantidad - antes.cantidad, 2);
  assert.equal(r.total - antes.total, 15000);
  assert.equal(r.ganancia - antes.ganancia, 6000, 'solo cuenta la venta con costo: 10000 − 4000');
  assert.equal(r.conCosto - antes.conCosto, 1);
  assert.equal(r.descuentos - antes.descuentos, 2000);
  assert.equal(r.porMes[2].total - antes.porMes[2].total, 15000, 'marzo');
  assert.equal(r.porMes.length, 12);
  assert.ok(r.porCategoria.some(c => c.categoria === 'collar' && c.nombre === 'Collares'));
  assert.ok(r.anios.includes(2025));

  // Si se anota el costo después de vender, el reporte lo usa
  await api(`/api/admin/piezas/${p2.id}`, { method: 'PUT', json: { nombre: 'Pulsera reporte', categoria: 'pulsera', precio: 5000, costo: 1500, fotos: [f2] } });
  assert.equal((await api('/api/admin/reportes?anio=2025')).data.ganancia - antes.ganancia, 6000 + 3500);

  // Excel (CSV con punto y coma y BOM), sin fórmulas peligrosas
  const res = await fetch(`${base}/api/admin/reportes/ventas.csv?anio=2025`, { headers: { cookie } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /ventas-2025\.csv/);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], 'BOM para que Excel lea las tildes');
  const texto = bytes.toString('utf8');
  assert.ok(texto.includes('Fecha;Código;Pieza;Categoría'));
  assert.ok(texto.includes('2025-03-10;') && texto.includes(';Collares;12000;10000;2000;4000;6000;Efectivo;'));
  assert.ok(texto.includes(`"'=HYPERLINK(""x"")"`), 'la fórmula queda como texto');
  const mov = await (await fetch(`${base}/api/admin/reportes/movimientos.csv?anio=2025`, { headers: { cookie } })).text();
  assert.ok(mov.includes('Caja (efectivo);Entrada;10000;Venta'));
  assert.equal((await api('/api/admin/reportes?anio=19')).status, 400);
  assert.equal((await fetch(`${base}/api/admin/reportes/ventas.csv`)).status, 401);
});

test('salud responde sin base de datos y config expone categorías', async () => {
  assert.deepEqual((await api('/api/salud')).data, { ok: true });
  const config = (await api('/api/config')).data;
  assert.ok(config.categorias.some(c => c.id === 'pulsera'));
});
