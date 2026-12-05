import { test } from 'node:test';
import assert from 'node:assert/strict';
import { precio, piezaInput, estado, apartadoInput, horas, suscripcionInput, AppError } from '../server/domain.js';

const valida = () => true;
const base = { nombre: 'Collar turquesa', precio: '15000', categoria: 'collar', fotos: [{ url: '/uploads/a.jpg', public_id: 'local:a' }] };

test('precio acepta formatos comunes y rechaza inválidos', () => {
  assert.equal(precio('15000'), 15000);
  assert.equal(precio('15 000'), 15000);
  assert.equal(precio('15.000'), 15000);
  assert.equal(precio(8500), 8500);
  for (const malo of ['', '0', '-5', 'abc', null, '1234567890']) assert.throws(() => precio(malo), AppError);
});

test('pieza válida queda normalizada', () => {
  const p = piezaInput({ ...base, nombre: '  Collar turquesa ', descripcion: '   ' }, valida);
  assert.deepEqual(p, { nombre: 'Collar turquesa', descripcion: '', precio: 15000, categoria: 'collar', fotos: base.fotos });
});

test('pieza exige categoría conocida, fotos y nombre', () => {
  assert.throws(() => piezaInput({ ...base, categoria: 'anillo' }, valida), /categoría/);
  assert.throws(() => piezaInput({ ...base, fotos: [] }, valida), /al menos una foto/);
  assert.throws(() => piezaInput({ ...base, fotos: Array(11).fill(base.fotos[0]) }, valida), /hasta 10/);
  assert.throws(() => piezaInput({ ...base, fotos: [base.fotos[0], base.fotos[0]] }, valida), /no es válida/);
  assert.throws(() => piezaInput({ ...base, nombre: ' ' }, valida), /Nombre/);
  assert.throws(() => piezaInput(base, () => false), /no es válida/);
});

test('apartado: público exige nombre y teléfono, el panel no', () => {
  assert.deepEqual(apartadoInput({ nombre: ' Ana ', telefono: '+506 8888-8888' }, { publico: true }), { nombre: 'Ana', telefono: '50688888888', nota: '' });
  assert.throws(() => apartadoInput({ nombre: 'Ana', telefono: '' }, { publico: true }), /Teléfono/);
  assert.throws(() => apartadoInput({ nombre: '', telefono: '88888888' }, { publico: true }), /Nombre/);
  assert.deepEqual(apartadoInput({}, { publico: false }), { nombre: '', telefono: '', nota: '' });
  assert.equal(horas(48), 48);
  assert.throws(() => horas(0), AppError);
  assert.throws(() => horas(1.5), AppError);
});

test('estado solo admite los valores definidos', () => {
  assert.equal(estado('vendida'), 'vendida');
  assert.throws(() => estado('perdida'), AppError);
});

test('suscripción push: acepta la que entrega el navegador y rechaza datos raros', () => {
  const buena = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc123', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
  assert.deepEqual(suscripcionInput(buena), { endpoint: buena.endpoint, p256dh: buena.keys.p256dh, auth: buena.keys.auth });
  assert.throws(() => suscripcionInput({ ...buena, endpoint: 'http://inseguro.com/x' }), AppError);
  assert.throws(() => suscripcionInput({ ...buena, endpoint: 'no es url' }), AppError);
  assert.throws(() => suscripcionInput({ ...buena, keys: { p256dh: 'corta', auth: buena.keys.auth } }), AppError);
  assert.throws(() => suscripcionInput({ ...buena, keys: { p256dh: buena.keys.p256dh, auth: '<script>' } }), AppError);
  assert.throws(() => suscripcionInput(null), AppError);
});
