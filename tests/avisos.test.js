import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correoWeb } from '../server/avisos.js';

const mensaje = { asunto: 'Nuevo apartado', texto: 'Ana', html: '<p>Ana</p>' };
function conFetchFalso(respuesta = { ok: true, status: 201, text: async () => '' }) {
  const llamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opciones) => { llamadas.push({ url, ...opciones, body: JSON.parse(opciones.body) }); return respuesta; };
  return { llamadas, restaurar: () => { globalThis.fetch = original; } };
}

test('correo: sin claves no hay correo', () => {
  assert.equal(correoWeb({}), null);
  assert.equal(correoWeb({ BREVO_API_KEY: 'x' }), null, 'Brevo sin remitente verificado no envía');
});

test('correo por Brevo: remitente verificado y cualquier destinatario', async () => {
  const f = conFetchFalso();
  try {
    await correoWeb({ BREVO_API_KEY: 'clave', CORREO_REMITENTE: 'tienda@gmail.com' })('mama@gmail.com', mensaje);
    const [l] = f.llamadas;
    assert.equal(l.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(l.headers['api-key'], 'clave');
    assert.deepEqual(l.body.sender, { email: 'tienda@gmail.com', name: 'Creaciones Mile' });
    assert.deepEqual(l.body.to, [{ email: 'mama@gmail.com' }]);
    assert.equal(l.body.subject, 'Nuevo apartado');
    assert.equal(l.body.htmlContent, '<p>Ana</p>');
  } finally { f.restaurar(); }
});

test('correo: Brevo tiene prioridad sobre Resend, y un error del proveedor se informa', async () => {
  const f = conFetchFalso({ ok: false, status: 400, text: async () => 'sender not valid' });
  try {
    const enviar = correoWeb({ BREVO_API_KEY: 'b', RESEND_API_KEY: 'r', CORREO_REMITENTE: 'tienda@gmail.com' });
    await assert.rejects(enviar('x@y.com', mensaje), /Brevo respondió 400: sender not valid/);
  } finally { f.restaurar(); }
});

test('correo por Resend (para cuando haya dominio)', async () => {
  const f = conFetchFalso();
  try {
    await correoWeb({ RESEND_API_KEY: 'r' })('x@y.com', mensaje);
    assert.equal(f.llamadas[0].url, 'https://api.resend.com/emails');
    assert.equal(f.llamadas[0].body.from, 'Creaciones Mile <onboarding@resend.dev>');
  } finally { f.restaurar(); }
});
