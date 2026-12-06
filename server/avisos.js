import { setVapidDetails, sendNotification } from 'web-push';

// Avisos a la administradora. Hay tres canales:
// 1. Bandeja dentro del panel (tabla notificaciones). Siempre funciona.
// 2. Notificación push al celular (Web Push con claves VAPID). Requiere VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY.
// 3. Correo por la API HTTPS de Brevo (BREVO_API_KEY y CORREO_REMITENTE). No se usa SMTP porque Render gratis bloquea esos puertos.
// Push y correo son opcionales: sin sus variables, simplemente no se envían.

const zona = () => process.env.ZONA_HORARIA || 'America/Costa_Rica';
export const codigo = id => `#${String(id).padStart(3, '0')}`;
export const dinero = monto => new Intl.NumberFormat('es-CR', { style: 'currency', currency: process.env.MONEDA || 'CRC', maximumFractionDigits: 0 }).format(monto);
export const fecha = valor => new Intl.DateTimeFormat('es-CR', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: zona() }).format(new Date(valor));
const telefono = t => (t?.length === 8 ? `${t.slice(0, 4)} ${t.slice(4)}` : t);

// Texto de la notificación de un apartado hecho desde la tienda. Se guarda dentro de la misma transacción.
export async function notificarApartado(client, apartado) {
  const p = (await client.query('SELECT id,nombre,precio FROM piezas WHERE id=$1', [apartado.pieza_id])).rows[0];
  const cuerpo = [
    [apartado.nombre, telefono(apartado.telefono)].filter(Boolean).join(' · '),
    `${dinero(p.precio)} · ${codigo(p.id)}`,
    `Apartada hasta el ${fecha(apartado.vence_en)}`,
    apartado.nota && `“${apartado.nota}”`
  ].filter(Boolean).join('\n');
  return (await client.query(`INSERT INTO notificaciones(tipo,titulo,cuerpo,pieza_id,apartado_id) VALUES('apartado',$1,$2,$3,$4) RETURNING *`,
    [`Nuevo apartado: ${p.nombre}`, cuerpo, p.id, apartado.id])).rows[0];
}

// Correo. Brevo (lo mismo que usa la quiniela): permite verificar UNA dirección remitente
// sin tener dominio propio y desde ahí envía a cualquier correo. Gratis: 300 al día.
// Resend queda para el día que haya dominio propio: sin dominio solo entrega al dueño de la cuenta.
export function correoWeb(env = process.env) {
  const nombre = env.CORREO_NOMBRE || 'Creaciones Mile';
  if (env.BREVO_API_KEY) {
    if (!env.CORREO_REMITENTE) { console.error('Falta CORREO_REMITENTE (la dirección verificada en Brevo): no se enviarán correos.'); return null; }
    return enviarCon('Brevo', 'https://api.brevo.com/v3/smtp/email', { 'api-key': env.BREVO_API_KEY, accept: 'application/json' },
      (para, m) => ({ sender: { email: env.CORREO_REMITENTE, name: nombre }, to: [{ email: para }], subject: m.asunto, textContent: m.texto, htmlContent: m.html }));
  }
  if (env.RESEND_API_KEY) {
    const remitente = env.CORREO_REMITENTE || 'onboarding@resend.dev';
    return enviarCon('Resend', 'https://api.resend.com/emails', { authorization: `Bearer ${env.RESEND_API_KEY}` },
      (para, m) => ({ from: `${nombre} <${remitente}>`, to: [para], subject: m.asunto, text: m.texto, html: m.html }));
  }
  return null;
}
function enviarCon(proveedor, url, encabezados, cuerpo) {
  return async (para, mensaje) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...encabezados },
      body: JSON.stringify(cuerpo(para, mensaje)),
      signal: AbortSignal.timeout(10000)
    });
    // El cuerpo del error dice si falta verificar el remitente o si se acabó la cuota del día.
    if (!res.ok) throw new Error(`${proveedor} respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  };
}

export function pushWeb(env = process.env) {
  const { VAPID_PUBLIC_KEY: publica, VAPID_PRIVATE_KEY: privada } = env;
  if (!publica || !privada) return null;
  // Apple rechaza los "subject" que no son un mailto o una URL real.
  setVapidDetails(env.VAPID_SUBJECT || 'https://creaciones-mile.onrender.com', publica, privada);
  return {
    clavePublica: publica,
    enviar: (s, datos) => sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(datos), { TTL: 86400, urgency: 'high', timeout: 10000 })
  };
}

const portada = async (db, piezaId) => (await db.query('SELECT url FROM fotos WHERE pieza_id=$1 ORDER BY orden LIMIT 1', [piezaId])).rows[0]?.url;
// La foto de la pieza en la notificación: Cloudinary la entrega en JPG y reducida.
const fotoAviso = url => (url?.includes('/image/upload/') ? url.replace('/image/upload/', '/image/upload/f_jpg,q_auto,c_limit,w_720/') : url || undefined);

const escapar = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function mensajeCorreo({ titulo, cuerpo, enlace }) {
  return {
    asunto: titulo,
    texto: `${cuerpo}\n\nVer en el panel: ${enlace}`,
    // lang="es" para que Gmail no lo tome por inglés y ofrezca traducirlo.
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="Content-Language" content="es"></head>
<body><div lang="es" style="font-family:system-ui,sans-serif;font-size:16px;color:#3a2a21">
<h2 style="font-weight:500">${escapar(titulo)}</h2>
<p style="white-space:pre-line">${escapar(cuerpo)}</p>
<p><a href="${escapar(enlace)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#a8643f;color:#fff;text-decoration:none;font-weight:600">Abrir el panel</a></p>
</div></body></html>`
  };
}

export function crearAvisos({ correo = correoWeb(), push = pushWeb(), destinatarios = process.env.AVISO_CORREOS } = {}) {
  const enCurso = new Set();

  async function correos(db) {
    const lista = (destinatarios || '').split(',').map(x => x.trim()).filter(Boolean);
    return lista.length ? lista : (await db.query('SELECT email FROM usuarios ORDER BY creado_en')).rows.map(r => r.email);
  }

  // Envía una notificación ya guardada por push y por correo. Nunca lanza: los errores solo se registran.
  async function enviar(db, n, sitio) {
    const resultado = { push: 0, correo: 0, fallos: 0 };
    const url = n.pieza_id ? `/admin?ver=${n.pieza_id}` : '/admin';
    const tareas = [];
    if (push) {
      const subs = (await db.query('SELECT id,endpoint,p256dh,auth FROM suscripciones_push')).rows;
      const imagen = subs.length && n.pieza_id ? fotoAviso(await portada(db, n.pieza_id)) : undefined;
      for (const s of subs) {
        tareas.push(push.enviar(s, { titulo: n.titulo, cuerpo: n.cuerpo, url, tag: `aviso-${n.id}`, imagen })
          .then(() => { resultado.push++; return db.query('UPDATE suscripciones_push SET usada_en=now() WHERE id=$1', [s.id]); })
          .catch(error => {
            // 404 y 410: el navegador ya no existe o se desactivaron los avisos; se olvida esa suscripción.
            if ([404, 410].includes(error.statusCode)) return db.query('DELETE FROM suscripciones_push WHERE id=$1', [s.id]);
            resultado.fallos++;
            console.error('Aviso push:', error.statusCode ?? error.message);
          }));
      }
    }
    if (correo) {
      const mensaje = mensajeCorreo({ titulo: n.titulo, cuerpo: n.cuerpo, enlace: `${sitio}${url}` });
      for (const para of await correos(db)) {
        tareas.push(correo(para, mensaje).then(() => { resultado.correo++; })
          .catch(error => { resultado.fallos++; console.error('Aviso por correo:', error.message); }));
      }
    }
    await Promise.all(tareas);
    return resultado;
  }

  return {
    estado: () => ({ push: Boolean(push), correo: Boolean(correo), clavePublica: push?.clavePublica ?? null }),
    enviar: (db, n, sitio) => enviar(db, n, sitio).catch(error => { console.error('Avisos:', error.message); return { push: 0, correo: 0, fallos: 1 }; }),
    // Sin esperar: el cliente que aparta no tiene por qué esperar el correo.
    enSegundoPlano(db, n, sitio) {
      const tarea = this.enviar(db, n, sitio).finally(() => enCurso.delete(tarea));
      enCurso.add(tarea);
    },
    esperar: () => Promise.all([...enCurso])
  };
}
