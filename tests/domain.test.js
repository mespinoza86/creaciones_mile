import { test } from 'node:test';
import assert from 'node:assert/strict';
import { precio, piezaInput, estado, AppError } from '../server/domain.js';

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

test('estado solo admite los valores definidos', () => {
  assert.equal(estado('vendida'), 'vendida');
  assert.throws(() => estado('perdida'), AppError);
});
