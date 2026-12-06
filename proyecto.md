# Creaciones Mile: memoria completa del proyecto

> Este documento existe para que quien lo lea otro día (persona o asistente) entienda a fondo qué se construyó, por qué, cómo funciona, qué falta y qué cuidados tener. Va junto con `conversacion.md`, que guarda la conversación completa en orden.
> Última actualización: 2026-12-05.

---

## 1. Estado actual (resumen)

| Tema | Estado |
|---|---|
| Fase 1: catálogo público y panel para subir piezas | **Hecha y publicada** |
| Fase 2: apartados desde la tienda con vencimiento automático | **Hecha y publicada** |
| Avisos de apartados: bandeja en el panel, push al celular y correo | **Publicado.** Correo por Brevo **probado en producción el 2026-12-06**. Falta confirmar el push en un celular real |
| Fase 3: ventas y caja chica | **Hecha y publicada** (2026-12-06, commit `6dfd7f6`) |
| Fase 4: reportes y ganancia | **Hecha y probada en local** (2026-12-06), sin commit ni push todavía |
| Sitio en producción | https://creaciones-mile.onrender.com (panel en `/admin`) |
| Repositorio | https://github.com/mespinoza86/creaciones_mile (rama `main`) |
| Último commit publicado | `6dfd7f6` Fase 3: ventas y caja chica |

### Próximos pasos, en orden (al 2026-12-05)
1. **Usuario:** cargar `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en Render (copiadas de `.env.neon`). Luego, en el celular de la mamá: agregar el panel a la pantalla de inicio, campana → "Activar avisos en este celular" → "Enviar aviso de prueba". **Todavía no se confirmó** que el push llegue a un iPhone o Android real. Si falla, preguntar modelo y versión del celular y si abrió el panel desde el ícono de inicio.
2. **Usuario:** pendientes operativos de la sección 13 (UptimeRobot, borrar piezas de prueba, cuenta de la mamá, enlace en Facebook).
3. **Fase 3 publicada; Fase 4 hecha en local** (2026-12-06). Falta que el usuario pida subir la Fase 4 y que la mamá use ventas, caja y reportes: empezar con Caja → "Contar la caja", y anotar el costo de materiales en "Editar". Después, recoger sus comentarios. Opcionales: dominio, Instagram y respaldos.
4. **Confirmar el push en un celular real** y hacer un apartado de prueba completo. El correo por Brevo ya funciona.
5. **Después:** Fase 4 y, opcionalmente, un dominio propio.

### Documentos de memoria
- `proyecto.md` (este) **está en GitHub**.
- `CLAUDE.md` y `conversacion.md` **también están en Git** desde el 2026-12-06, por decisión del usuario. Antes de subirlos se tapó la IP de la casa.
- No hacen falta para que el sitio funcione, pero si se pierde la carpeta, se pierden. Si se suben, la búsqueda de secretos va a mostrar las URLs de ejemplo de `conversacion.md`, que son texto de relleno y no secretos reales.

---

## 2. Contexto y requisitos del usuario

- El usuario (Marco) arma este sitio para su mamá, que hace bisutería a mano: collares, pulseras, aretes y juegos. Ella publica fotos en Facebook e Instagram con el rótulo "Creaciones Mile 84511505".
- Página de Facebook: https://www.facebook.com/profile.php?id=61597121400428
- WhatsApp: **+506 8451 1505** (Costa Rica, confirmado por el usuario). Instagram: **todavía no existe**.
- Requisitos confirmados por el usuario:
  1. Que sea **fácil para la mamá** subir fotos y publicar, sobre todo desde el celular.
  2. **No vender ni cobrar en la página.** La gente ve las piezas y las puede **apartar**; el pago y la entrega se coordinan por WhatsApp.
  3. Alojamiento en **Render**, como otros proyectos del usuario, con **costo $0**.
  4. Para la administradora: **registro de ventas, a qué precio, cuánto debe haber en caja chica**, etc. Esto decidió el uso de SQL.
  5. Le preocupaba que fuera fácil subir fotos y "borrar las vendidas". Se resolvió con estados (vendida, oculta) y botones grandes, no con borrado.
- El usuario pidió saltar directo a la Fase 2 sin esperar a que la mamá probara la Fase 1.

---

## 3. Decisiones tomadas y su razón

| Decisión | Razón |
|---|---|
| **PostgreSQL en Neon** (no MongoDB) | Al principio se sugirió Mongo, pero el usuario pidió ventas, caja chica y reportes. SQL resuelve mejor sumas, agrupaciones y transacciones. Neon gratis: 0.5 GB y ~100 horas de cómputo al mes; se duerme sin uso. |
| **Fotos en Cloudinary**, nunca en la base | Las imágenes llenarían el espacio gratis. La base guarda solo `url` y `public_id`. Cloudinary gratis: 25 créditos al mes. |
| **Render, plan gratis, Web Service** | Lo usa el usuario. El servicio se duerme a los 15 minutos sin visitas; se evita con un ping externo a `/api/salud`, que no consulta la base y por eso no gasta horas de Neon. |
| **No usar el Postgres de Render** | El gratuito se borra a los 30 días. |
| **Node 24 + Express 5 + `pg` + JavaScript sin framework** | Es el estilo del otro proyecto del usuario, `CircuitoDashboard`, que le resulta familiar. Un solo servicio sirve el API y las páginas. |
| **Migraciones SQL numeradas** en `db/`, aplicadas al arrancar | Mismo patrón que CircuitoDashboard. Nunca se edita una migración ya aplicada; los cambios van en una migración nueva. |
| **Reducir las fotos en el celular** (máx. 1600 px, JPEG 0.85) antes de subirlas | Menos datos móviles y subida más rápida. Además convierte HEIC de iPhone a JPEG. |
| **Cloudinary entrega tamaños optimizados** (`f_auto,q_auto,c_limit,w_N`) | La grilla pide 600 px, el detalle 1200 px y la lista del panel 200 px. |
| **"Vendida" en lugar de borrar** | Se puede deshacer, deja historial y prepara la Fase 3. Borrar existe, pero pide confirmación y lo desaconseja. |
| **Sesión de 30 días** para el panel | Que la mamá no tenga que escribir la contraseña cada vez. |
| **Vencimiento de apartados "perezoso"** | El plan gratis no tiene tareas programadas: cada consulta a la tienda o al panel libera primero los vencidos. |
| **Región Oregon en Render** | El proyecto de Neon quedó en `us-west-2` (Oregon); el servidor se puso en la misma región para reducir la latencia. |
| **Correo por la API HTTPS de Brevo**, no SMTP (cambiado el 2026-12-06) | Render gratis bloquea los puertos SMTP (25, 465 y 587), así que Gmail con contraseña de aplicación no sirve ahí. Primero se eligió Resend, pero sin dominio propio Resend solo entrega al dueño de la cuenta. El usuario señaló que en la quiniela usa **Brevo**, que verifica una sola dirección remitente sin dominio y envía a cualquiera (300 al día gratis). Se adoptó Brevo con el mismo `fetch` a `api.brevo.com/v3/smtp/email`. Resend queda como alternativa por si hay dominio. |
| **Web Push con `web-push` y claves VAPID** | Es lo que permite avisar con el panel cerrado. En iPhone exige iOS 16.4 o superior y el panel agregado a la pantalla de inicio; por eso se agregaron el manifiesto y los íconos PNG. |
| **Una sola bandeja compartida** (`leida_en` global) | Es una tienda familiar: si cualquiera de las cuentas abre los avisos, quedan vistos para todos. |
| **Avisos solo para apartados desde la tienda** | Los del panel los hace la misma administradora. Los vencimientos dejan aviso solo en la bandeja, sin push ni correo. |
| **`sslmode=verify-full`** en la URL de Neon | Elimina el aviso de `pg` sobre el cambio de semántica de `sslmode=require` y mantiene la verificación completa. |

---

## 4. Servicios, cuentas y dónde está cada cosa

> **No hay contraseñas ni claves en este documento.** Los secretos viven solo en archivos locales ignorados por Git y en el panel de Render.

| Servicio | Uso | Detalle |
|---|---|---|
| Render | Servidor y páginas | Web Service **creado a mano** (no Blueprint), plan Free, región Oregon, rama `main`, despliegue automático con cada `git push`. |
| Neon | PostgreSQL 18 | Proyecto en `us-west-2`, base `neondb`, conexión con pooler (`-pooler` en el host). |
| Cloudinary | Fotos | Carpeta `creaciones-mile/`. Subida firmada desde el servidor (sin SDK). |
| GitHub | Código | `mespinoza86/creaciones_mile`. |
| UptimeRobot | Ping anti-sueño | **Pendiente de configurar** (sección 13). |
| Brevo | Correo de avisos | El usuario ya tiene cuenta (la usa la quiniela). **Pendiente:** verificar un remitente para la tienda en *Senders*, crear una API key y cargarla en Render. |

### Archivos de configuración local (ignorados por Git)

| Archivo | Contenido | Para qué |
|---|---|---|
| `.env` | Base **local** (`127.0.0.1:55433/creaciones_mile`), `CLOUDINARY_URL` vacío, claves VAPID **locales** | Desarrollo y pruebas. Las fotos van a `.local/uploads`. |
| `.env.neon` | `DATABASE_URL` de **Neon** (con `sslmode=verify-full`), `CLOUDINARY_URL` real y claves VAPID de **producción** (generadas el 2026-12-05) | Tareas contra producción desde la compu: `npm run admin:neon` y `npm run db:migrate:neon`. |
| `.env.example` | Plantilla sin secretos | Se versiona. |

**Importante:** no poner la URL de Neon en `.env`, porque las pruebas de integración crearían la base `creaciones_mile_test` en Neon y escribirían ahí. Ya pasó una vez y se corrigió (sección 11).

### Variables de entorno en Render (cargadas a mano en el panel)

`NODE_VERSION=24`, `NODE_ENV=production`, `HOST=0.0.0.0`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `MONEDA=CRC`, `WHATSAPP=50684511505`, `FACEBOOK_URL=…`, `DATABASE_URL` (secreta), `CLOUDINARY_URL` (secreta).
Opcionales: `INSTAGRAM_URL` (cuando exista), `APARTADO_HORAS` (por defecto 48) y `CODIGO_PAIS` (por defecto 506).
Avisos (**todavía no cargadas en Render**): `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (se copian de `.env.neon`), `BREVO_API_KEY` y `CORREO_REMITENTE` (la dirección verificada en Brevo), y, si hace falta, `AVISO_CORREOS` (por defecto, el correo de todas las cuentas del panel), `CORREO_NOMBRE`, `RESEND_API_KEY` (solo con dominio propio), `ZONA_HORARIA` (por defecto `America/Costa_Rica`) y `SITIO_URL` (por defecto se toma de la petición).
Health Check Path recomendado: `/api/salud`.
`render.yaml` existe y describe lo mismo como Blueprint, pero **el servicio real no se creó desde él**. Si se cambian variables, hay que hacerlo en el panel.

### Cuentas de administración

- **Producción (Neon):** una cuenta con el correo del usuario, creada por él con `npm run admin:neon`. Falta decidir si la mamá tendrá una cuenta propia.
- **Local:** `mile@prueba.com` / `prueba1234`, solo para la base de la compu.
- Crear una cuenta o cambiar su contraseña: `npm run admin:neon -- --email X --nombre "Y"`, o `npm run admin` para la base local. La contraseña se pide en la terminal; mínimo 8 caracteres. Si el correo ya existe, le cambia la contraseña y cierra sus sesiones.

---

## 5. Estructura del código

```
creaciones_mile/
├─ server/
│  ├─ index.js        Arranque: aplica migraciones y escucha en HOST:PORT
│  ├─ app.js          Rutas Express (públicas y del panel), CSP, errores
│  ├─ auth.js         Ingreso, sesiones (cookie mile_sesion, 30 días), CSRF, scrypt
│  ├─ db.js           Pool pg, transaction(), migrate() con advisory lock
│  ├─ domain.js       Validaciones: texto, email, precio, teléfono, horas, piezaInput, apartadoInput
│  ├─ images.js       Cloudinary (subida/borrado firmados) o carpeta local en desarrollo
│  ├─ apartados.js    Lógica de apartados: apartar, liberar vencidos (con aviso), sincronizar con estado
│  ├─ reportes.js     Fase 4: reporte anual (por mes, categoría y método), ganancia y CSV para Excel
│  ├─ ventas.js       Fase 3: vender, anular, reactivar, historial del mes, saldos y conteo de caja
│  └─ avisos.js       Texto de los avisos, envío por push (web-push) y por correo (Brevo, o Resend si hay dominio), sin lanzar errores
├─ db/
│  ├─ 001-inicial.sql     usuarios, sesiones, piezas, fotos
│  ├─ 002-apartados.sql   apartados (+ migra piezas que ya estaban "apartada")
│  ├─ 003-notificaciones.sql   notificaciones y suscripciones_push
│  ├─ 004-ventas-caja.sql      ventas, arqueos y movimientos_caja
│  └─ 005-costos-reportes.sql  costo en piezas; costo y categoría en ventas
├─ public/
│  ├─ index.html, catalogo.js   Tienda pública
│  ├─ admin.html, admin.js      Panel de administración
│  ├─ avisos.js                 Campana, bandeja, activar push en el celular, aviso de prueba
│  ├─ reportes.js               Fase 4: sección Reportes (tarjetas, gráfico por mes, tablas, descargas)
│  ├─ ventas.js                 Fase 3: formulario de venta, sección Ventas (por mes) y sección Caja
│  ├─ sw.js                     Service worker (alcance /admin): muestra los push y abre la pieza al tocarlos
│  ├─ admin.webmanifest         Para instalar el panel en la pantalla de inicio (necesario para push en iPhone)
│  ├─ icono-192.png, icono-512.png, apple-touch-icon.png   Íconos generados desde favicon.svg
│  ├─ comun.js                  Utilidades: el() sin innerHTML, foto(), dinero(), api(), aviso()
│  ├─ styles.css                Estilos de ambas páginas
│  └─ favicon.svg
├─ scripts/
│  ├─ local-postgres.js   Crea, arranca y detiene un PostgreSQL propio en .local/ (puerto 55433)
│  ├─ migrate.js          Aplica migraciones
│  ├─ crear-admin.js      Crea una cuenta o le cambia la contraseña
│  └─ claves-push.js      Genera las claves VAPID y las escribe en un .env sin mostrar la privada
├─ tests/
│  ├─ domain.test.js      Validaciones (6 pruebas)
│  ├─ avisos.test.js      Envío por Brevo y Resend con un fetch falso (4 pruebas)
│  └─ api.test.js         API completa contra creaciones_mile_test (4 pruebas; los avisos usan canales falsos)
├─ render.yaml, package.json, .env.example, .gitignore
├─ README.md            Guía técnica breve (instalación, despliegue, estados)
├─ proyecto.md          Este documento
├─ conversacion.md      Conversación completa
└─ CLAUDE.md            Instrucciones de continuidad para el asistente
```

Convenciones del código:
- La interfaz está en **español** y los mensajes de error se escriben para la mamá.
- **Nunca `innerHTML`**: todo se construye con `el()`, que inserta el texto como texto.
- El servidor valida todo en `domain.js`; los errores de usuario son `AppError(mensaje, status)`.
- Los precios son **enteros en colones**. Se aceptan "15000", "15 000" y "15.000".

---

## 6. Modelo de datos

**usuarios**: `id uuid`, `nombre`, `email` (único), `password_hash` (`scrypt:salt:hash`), `creado_en`.

**sesiones**: `token_hash` (sha256 del token de la cookie), `usuario_id`, `csrf`, `expira_en` (30 días).

**piezas**: `id` (identity, se muestra como código `#001`), `nombre` (1–120), `descripcion`, `precio` (entero > 0), `categoria` (`collar|pulsera|aretes|juego|otro`, validada en código), `estado` (`disponible|apartada|vendida|oculta`), `creada_en`, `actualizada_en`, `vendida_en` (se llena al marcarla vendida y vuelve a NULL si se deshace).

**fotos**: `pieza_id` (cascade), `url`, `public_id` (único), `orden` (0 = portada; único por pieza). Al editar, se borran y reinsertan en el nuevo orden; las que se quitaron se borran de Cloudinary después del commit.

**apartados**: `pieza_id` (cascade), `nombre`, `telefono` (solo dígitos, 8–15), `nota`, `origen` (`web|panel`), `estado` (`activo|completado|cancelado|vencido`), `creado_en`, `vence_en`, `cerrado_en`.
- Índice único parcial: **un solo apartado `activo` por pieza**.
- `completado` = se vendió; `cancelado` = se liberó u ocultó; `vencido` = se cumplió el plazo.

**notificaciones**: `tipo` (`apartado|vencido|prueba`), `titulo`, `cuerpo` (texto ya armado, con saltos de línea), `pieza_id` y `apartado_id` (SET NULL al borrar), `creada_en`, `leida_en`. La de un apartado web se inserta **en la misma transacción** que el apartado. Las leídas de más de 90 días se borran al marcar como leídas.

**suscripciones_push**: `usuario_id`, `endpoint` (único), `p256dh`, `auth`, `creada_en`, `usada_en`. Si el servicio de push responde 404 o 410, la suscripción se borra sola.

**schema_migrations**: control de migraciones aplicadas.

---

## 7. API

### Pública
| Método y ruta | Qué hace |
|---|---|
| `GET /api/salud` | `{ok:true}` **sin tocar la base** (para el ping) |
| `GET /api/config` | WhatsApp, Facebook, Instagram, moneda, categorías, `apartadoHoras`, `codigoPais` |
| `GET /api/piezas` | Libera los vencidos y lista las piezas `disponible` y `apartada` (sin datos de clientes) |
| `GET /api/piezas/:id` | Una pieza (incluye las vendidas, para enlaces viejos; 404 si está oculta) |
| `POST /api/piezas/:id/apartar` | `{nombre, telefono, nota}` → 201 `{pieza, vence_en}`. 409 si ya está apartada o vendida, 404 si está oculta. **Límite: 8 por hora por IP.** |

### Sesión
`GET /api/auth/estado`, `POST /api/auth/ingresar` (límite de 20 intentos cada 15 minutos), `POST /api/auth/salir`.

### Panel (requiere sesión; los POST, PUT, PATCH y DELETE requieren el encabezado `x-csrf-token`)
| Método y ruta | Qué hace |
|---|---|
| `GET /api/admin/piezas` | Todas las piezas con sus fotos y su `apartado` activo (o `null`) |
| `POST /api/admin/fotos` | Cuerpo binario (JPG, PNG o WEBP, máx. 12 MB, validado por *magic bytes*) → `{url, public_id}` |
| `POST /api/admin/fotos/descartar` | `{public_ids}` borra fotos subidas que no se usan en ninguna pieza |
| `POST /api/admin/piezas` | Crear (`nombre, precio, categoria, descripcion, fotos[1..10]`) |
| `PUT /api/admin/piezas/:id` | Editar (reemplaza la lista y el orden de fotos; borra las quitadas) |
| `PATCH /api/admin/piezas/:id/estado` | `{estado}` y sincroniza el apartado (ver sección 8) |
| `DELETE /api/admin/piezas/:id` | Borra la pieza y sus fotos de Cloudinary |
| `POST /api/admin/piezas/:id/apartar` | Apartado manual `{nombre?, telefono?, nota?, horas}` (1 a 720 horas) |
| `POST /api/admin/apartados/:id/extender` | `{horas}` (por defecto 24): suma al mayor entre el vencimiento actual y ahora |
| `GET /api/admin/notificaciones` | Libera vencidos y devuelve `{noLeidas, lista[40], push, correo, clavePublica}`; cada aviso trae la foto de portada |
| `POST /api/admin/notificaciones/leidas` | `{hasta}`: marca como leídas las de id ≤ hasta (así no se marca una que llegó después) |
| `POST /api/admin/push` | Guarda la suscripción del navegador (`PushSubscription.toJSON()`, validada en `domain.js`); repetir no duplica |
| `POST /api/admin/push/quitar` | `{endpoint}` |
| `POST /api/admin/avisos/probar` | Crea un aviso de prueba y lo envía; responde `{push, correo, fallos}` con cuántos llegaron |

Seguridad: Helmet con CSP (imágenes solo de `self`, `data:`, `blob:` y `res.cloudinary.com`); cookie `httpOnly`, `SameSite=Lax` y `Secure` en producción; `trust proxy` en Render.

---

## 8. Flujos importantes

### Subir una pieza (panel)
1. "+ Nueva pieza" → "Agregar fotos" abre la cámara o la galería; se pueden elegir varias (hasta 10).
2. Cada foto se reduce en el navegador, se sube **una por una** y muestra "Subiendo…". "Publicar" queda bloqueado mientras se sube.
3. Las fotos se reordenan con ← →; la primera es la **portada**. ✕ quita la foto, y si era nueva se borra de Cloudinary.
4. Nombre, precio, categoría y descripción opcional. Si falta algo, se indica exactamente qué falta.
5. Cancelar, o cerrar con cambios, pide confirmación y descarta las fotos nuevas no guardadas.

### Estados desde el panel
- **Disponibles:** Vendida ✓ · Apartar · Editar · Copiar enlace. "Ocultar" está dentro de Editar.
- **Apartadas:** datos del cliente y tiempo restante, más Vendida ✓ · Escribirle (WhatsApp al cliente) · +1 día · Liberar · Editar.
- **Vendidas:** Volver a disponible · Editar.
- **Ocultas:** Mostrar en la tienda · Editar.
- Cada cambio de estado muestra un aviso con **Deshacer**.

### Sincronización de apartados al cambiar el estado (`sincronizarApartado`)
- De `apartada` a `vendida`: el apartado pasa a `completado`.
- De `apartada` a `disponible` u `oculta`: el apartado pasa a `cancelado`.
- De cualquier estado a `apartada` (por ejemplo, "Deshacer"): si hay un apartado cerrado en los **últimos 15 minutos**, se **reactiva el mismo**, con los datos del cliente. Si no, se crea uno vacío de origen `panel`.

### Apartar desde la tienda
1. El cliente toca "Apartar esta pieza" y deja nombre, teléfono y comentario opcional. El navegador recuerda nombre y teléfono en `localStorage` (`mile_cliente`).
2. Servidor: libera los vencidos y luego ejecuta `UPDATE piezas SET estado='apartada' WHERE id=$1 AND estado='disponible'` en una transacción con el INSERT del apartado. **Si dos personas lo hacen a la vez, solo una gana** (está probado).
3. Confirmación: "¡Listo, Ana! … hasta el domingo, 6 de diciembre, 8:42 p. m." y el botón **Avisar por WhatsApp** con el mensaje armado: nombre, código, pieza, precio, nota y enlace.
4. Si otro cliente ya la apartó, se muestra el error y la pieza se refresca como "apartada".

### Vencimiento
`liberarVencidos()` es un solo `UPDATE … WITH` que pasa los apartados vencidos a `vencido` y sus piezas a `disponible`. Corre en `GET /api/piezas`, `GET /api/piezas/:id`, al apartar y en `GET /api/admin/piezas`.

### Avisos de apartados (2026-12-05)
1. El cliente aparta desde la tienda. En la misma transacción se crea la notificación, con nombre, teléfono, precio, código, vencimiento en hora de Costa Rica y nota.
2. Después del commit, `avisos.enSegundoPlano()` manda el push a todas las suscripciones y el correo a `AVISO_CORREOS` (o a todas las cuentas). El cliente no espera, y los errores solo se registran.
3. **Panel:** campana con globo rojo y franja verde ("Nuevo apartado: X · Ver", o "Tiene N avisos nuevos"). Al abrir la campana, los avisos se marcan como leídos pero siguen resaltados hasta cerrarla. Tocar un aviso lleva a la pestaña donde está la pieza y la resalta.
4. El panel revisa los avisos cada 90 segundos mientras está a la vista, y también al volver a la app. Si hay push, el service worker le avisa al panel abierto y se actualiza al instante.
5. Al tocar la notificación del celular se abre `/admin?ver=ID`, o se enfoca el panel si ya estaba abierto.
6. **Activar en el celular:** campana → "Activar avisos en este celular", que pide permiso, registra `/sw.js` con alcance `/admin` y se suscribe. En un iPhone que no tiene el panel en la pantalla de inicio, muestra los pasos para agregarlo. Si el permiso está bloqueado, explica cómo desbloquearlo. Al entrar al panel, la suscripción se vuelve a registrar sola.

### Mensajes de WhatsApp
- Del cliente a la mamá: `https://wa.me/50684511505?text=…`
- De la mamá al cliente: si el teléfono tiene 8 dígitos, se le antepone `CODIGO_PAIS` (506).

### Enlaces para compartir
Cada pieza tiene `/?pieza=ID`. Abre el detalle directo, y el botón "atrás" del celular cierra el detalle sin salir de la página. Una pieza vendida muestra "ya se vendió, podemos hacerte una parecida"; una oculta da 404.

---

## 9. Desarrollo local

Requisitos: Node 22 o superior (hay 24.18) y PostgreSQL 18 instalado en `C:/Program Files/PostgreSQL/18/bin`. Solo se usan sus programas: el proyecto crea su propio clúster.

```bash
npm install
npm run setup:local      # crea .local/postgres (puerto 55433), la base creaciones_mile y .env
npm run db:start | db:stop
npm run dev              # http://127.0.0.1:3000 y /admin (con --watch)
npm run admin -- --email x@y.com --nombre "Nombre"     # cuenta local
npm test                 # validaciones (5)
npm run test:integration # API contra creaciones_mile_test, que se recrea en cada corrida (3)
npm run admin:neon -- --email … --nombre "…"           # cuenta en PRODUCCIÓN (usa .env.neon)
npm run db:migrate:neon  # migraciones en PRODUCCIÓN (también se aplican solas al desplegar)
npm run push:claves -- .env.neon   # claves VAPID (solo si el archivo no las tiene; no las cambia)
```

**Pruebas en navegador:** se hicieron con el Playwright instalado en `../CircuitoDashboard/node_modules/playwright`, usando `chromium.launch({ channel: 'msedge' })`, porque los navegadores descargados de Playwright no coinciden con su versión. Los scripts de prueba quedaron en el scratchpad de la sesión, que no es permanente. Si se necesitan otra vez, hay que reescribirlos con el mismo enfoque: emulación de iPhone 13, ingreso, crear piezas con `setInputFiles`, apartar desde otro contexto y capturas.

**Probar notificaciones push:** el modo sin ventana (headless) de Edge no puede suscribirse. Hay que usar `chromium.launchPersistentContext(perfil, { channel: 'msedge', headless: false, args: ['--window-position=-2400,0'] })` con `grantPermissions(['notifications'])`. Con eso se suscribe al servicio de push de Windows y llega una notificación real, que puede aparecer en la pantalla del usuario. El perfil del navegador se borra antes de cada prueba, para probar la activación desde cero. La base local ya tiene piezas y apartados de esas pruebas.

Hay fotos de prueba sueltas en `.local/uploads/`. El asistente no pudo borrarlas porque un control de seguridad bloqueó el `rm`. Son inofensivas y el usuario puede borrar esa carpeta.

---

## 10. Despliegue

1. `git push` a `main` → Render compila (`npm ci --omit=dev`) y arranca (`npm start`). Tarda unos 2 a 4 minutos.
2. Al arrancar, `migrate()` aplica las migraciones nuevas en Neon, con un advisory lock para que no corran dos a la vez.
3. Verificación: `GET /api/config` debe reflejar los campos nuevos.

En producción ya están aplicadas `001-inicial.sql` y `002-apartados.sql`. `003-notificaciones.sql` se aplicará sola al subir los avisos.

Antes de cada commit se buscan claves con `git grep --cached -nE "neon\.tech|cloudinary://[0-9]|npg_"` y el resultado debe estar vacío.

---

## 11. Problemas que aparecieron y cómo se resolvieron

| Problema | Causa | Resolución |
|---|---|---|
| Las fotos de prueba salían en blanco | El generador de imágenes del script de prueba (`setContent` con script en línea) fallaba | Se dibujó con `page.evaluate`; la app no tenía el problema |
| `python` no existe en la máquina | Windows sin Python | Se usaron Node o las herramientas de edición |
| `rm .local/uploads/*` bloqueado | Control de seguridad del asistente | No se borró; queda para el usuario |
| Playwright no encontraba su navegador | Versión distinta a los navegadores descargados | `channel: 'msedge'` |
| El usuario pegó la URL de Neon en `.env` y Cloudinary como `CLOUDINARY_URL=CLOUDINARY_URL=…` | Confusión entre `.env` y `.env.neon` | Un script movió Neon a `.env.neon` y quitó el prefijo duplicado **sin imprimir secretos**. La contraseña de la base local se había perdido: se restableció agregando temporalmente `trust` para `mile_owner` en `.local/postgres/pg_hba.conf`, con `ALTER ROLE mile_app PASSWORD`, y se restauró el archivo |
| Aviso de SSL de `pg` | `sslmode=require` cambiará de significado en pg v9 | Se cambió a `sslmode=verify-full` en `.env.neon`; en Render se copió desde ahí |
| "Contraseña incorrecta" al probar en local | La cuenta del usuario se creó en Neon, y `npm run dev` usa la base local | Se explicó que son dos bases; en local se usa `mile@prueba.com` o se crea otra cuenta con `npm run admin` |
| El usuario creó un Web Service en vez de un Blueprint | — | Se le pasó la configuración manual completa (sección 4) |
| Prueba de integración de apartados fallaba | Las dos llamadas simultáneas del "cliente anónimo" se pisaban las variables globales de sesión de la prueba | Opción `anonimo` en el helper `api()` de la prueba |
| Las tarjetas del catálogo salían de distinto alto | La imagen empujaba el marco `aspect-ratio` | `.marco img { position:absolute; inset:0 }` |
| `pushManager.subscribe` fallaba en las pruebas con Playwright | El modo sin ventana (headless) de Edge no tiene servicio de push | `launchPersistentContext` con `headless:false` y la ventana fuera de la pantalla; así se suscribe a WNS (Windows) y se probó un push real de punta a punta |
| El aviso flotante mostraba "undefined" a la derecha | `replaceChildren(texto, undefined)` escribe "undefined" cuando no hay botón de acción. Pasaba desde la Fase 1 | Se filtran los vacíos en `aviso()` de `comun.js` |
| El encabezado del panel se partía en celulares de 360 px | Se agregó la campana | Textos sin cortar y botones más compactos por debajo de 380 px |
| El aviso flotante salía angosto y tapaba "+ Nueva pieza" | Ancho por contenido con `translate -50%` | `width: fit-content` centrado y `bottom: 92px` cuando el panel está visible |

---

## 12. Fases

### Fase 1 (hecha, publicada el 2026-12-04, commit `8cbb176`)
Tienda pública (grilla de 2, 3 o 4 columnas, filtros por categoría, detalle con carrusel, WhatsApp, compartir, enlace por pieza) y panel (ingreso, subir y editar con fotos, estados con Deshacer, copiar enlace, eliminar).

### Fase 2 (hecha, publicada el 2026-12-04, commit `0f2d712`)
Apartados desde la tienda y desde el panel, vencimiento automático, extender, escribirle al cliente, protección contra apartados simultáneos y límite por IP.

### Avisos de apartados (hecho y publicado el 2026-12-05, commit `c000459`)
El usuario pidió los tres canales: correo, notificación push y avisos dentro de la app. Detalle en las secciones 3, 6, 7 y 8.

Probado:
- Pruebas automáticas (6 de validación y 4 de integración), con canales falsos.
- En Edge con un push **real** por WNS: suscribirse, recibir el aviso con el panel abierto, actualización sin recargar e ir a la pieza.
- La bandeja en 390 y 360 px.

Falta probar:
- El correo con una clave real de Resend.
- El push en un iPhone y un Android de verdad.

### Fase 3: ventas y caja chica (hecha el 2026-12-06; ver sección 15)
Diseño original acordado, con los ajustes que se cuentan en la sección 15:
Diseño acordado con el usuario:
- Al tocar **Vendida ✓**, abrir un diálogo con **precio final** (prellenado con el precio de lista), **método de pago** (`efectivo | sinpe | transferencia | otro`) y **cliente** (prellenado si venía de un apartado).
- Tabla `ventas`: `pieza_id`, `apartado_id?`, `precio_final`, `metodo_pago`, `cliente_nombre`, `cliente_telefono`, `fecha`, `nota`, `anulada_en?`. "Deshacer" o "Volver a disponible" debe **anular** la venta, no borrarla.
- Tabla `movimientos_caja`: `tipo` (`entrada|salida`), `monto`, `motivo`, `fecha`, `venta_id?`, `cuenta` (`caja|banco`). Las ventas en efectivo generan una entrada en `caja` y las de SINPE o transferencia, una en `banco`. La venta, el movimiento y el cambio de estado van en **una sola transacción**.
- **Saldo**: "Debe haber ₡X en caja". Botones **+ Entrada** y **− Salida** con motivo (materiales, envío, retiro…).
- **Arqueo**: la mamá escribe cuánto contó; se guarda y se muestra la diferencia. Tabla `arqueos`: `fecha`, `esperado`, `contado`, `diferencia`, `nota`.
- **Historial de ventas** con filtro por fechas.
- Ojo con las piezas que ya están `vendida` antes de la Fase 3: no tendrán registro de venta. Conviene que la migración no invente ventas y que el historial empiece desde la fecha de la migración, o que la mamá pueda completar el precio de esas piezas después.

### Fase 4: reportes y ganancia (hecha el 2026-12-06; ver sección 16)
Ventas por mes y por categoría, piezas más vendidas, **costo de materiales** por pieza (campo nuevo en `piezas`) para la ganancia real, y exportar a Excel o CSV.

---

## 13. Pendientes operativos (los hace el usuario)

- [ ] **Push (ahora):** en Render, agregar `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`, copiadas de `.env.neon`. Después, en cada celular: campana → "Activar avisos en este celular" (en iPhone, antes agregar el panel a inicio desde Safari) → "Enviar aviso de prueba". Mientras falten las claves, la campana dice "Los avisos al celular y por correo todavía no están configurados".
- [ ] **Correo por Brevo:**
  - en Brevo, *Senders* → agregar y verificar la dirección remitente de la tienda;
  - *SMTP & API* → *API Keys* → crear una clave;
  - en Render, agregar `BREVO_API_KEY` y `CORREO_REMITENTE` (esa dirección) y, si hace falta, `AVISO_CORREOS` (por defecto, todas las cuentas del panel);
  - **autorizar en Brevo (Security → Authorized IPs) las IPs de salida de Render** (servicio → Connect → Outbound); sin eso, Brevo responde 401;
  - subir el cambio de Resend a Brevo.
- [ ] **UptimeRobot**: monitor HTTP(s) a `https://creaciones-mile.onrender.com/api/salud` cada 5 minutos. Las 750 horas gratis de Render son por cuenta; CircuitoDashboard está en la misma cuenta, pero dormido (se usa en local), así que no hay conflicto. Después de unos días, revisar el consumo en Neon (Usage).
- [ ] Borrar las piezas de prueba "Collar 1" y "Collar 2" y los apartados de prueba en producción.
- [x] Cuenta propia de la mamá: hay 2 cuentas en Neon, y el aviso de prueba saludó a "Milena" (2026-12-06).
- [ ] Agregar el panel a la pantalla de inicio del celular de la mamá.
- [ ] Poner el enlace de la tienda en la bio de Facebook (y de Instagram cuando exista).
- [ ] Cuando exista Instagram: variable `INSTAGRAM_URL` en Render.
- [ ] (Opcional) Dominio propio; respaldos semanales de Neon cuando haya ventas registradas.
- [ ] (Opcional) Borrar `.local/uploads/`, que tiene fotos de prueba.
- [ ] **Antes de diciembre de 2027:** renovar la clave de Brevo `creaciones-mile`, o antes si pasa 90 días sin uso. Crear una nueva y reemplazar `BREVO_API_KEY` en Render.

---

## 14. Bitácora

### 2026-12-04

1. El usuario mostró un collage de collares y su página de Facebook y pidió una propuesta. Se propuso Mongo o Neon, Cloudinary y Render; apartados por WhatsApp; panel sencillo.
2. El usuario preguntó por la facilidad para la mamá. Se explicó: 3 pasos para subir y 1 toque para marcar vendida.
3. El usuario preguntó Mongo o SQL. Primero se recomendó Mongo.
4. El usuario pidió ventas, precios y caja chica. **Se cambió a PostgreSQL en Neon.**
5. "Empecemos". Se revisó CircuitoDashboard para copiar su estilo. Se hizo la Fase 1 con pruebas (unitarias, integración y navegador) y ajustes de usabilidad.
6. El usuario confirmó el WhatsApp y dijo que no tiene Instagram y que Neon estaba lista. Se creó `.env.neon`.
7. Se configuró Cloudinary. Se corrigieron los archivos de configuración, se restableció la base local, se migró Neon (5 tablas) y se probó subir y borrar en Cloudinary. Se ajustaron `verify-full` y la región Oregon.
8. El usuario no podía entrar en local: se aclaró que son dos bases distintas.
9. El usuario creó el repositorio en GitHub. Se hizo el commit `8cbb176` sin secretos y se subió.
10. El usuario creó un Web Service (no Blueprint). Se le pasó la configuración manual. El sitio se publicó y se verificó: fotos de Cloudinary optimizadas, CSP y HSTS presentes, panel protegido.
11. Arreglo de las tarjetas del mismo alto.
12. "Directo a la Fase 2". Se hicieron apartados con migración `002`, pruebas y verificación en navegador. Commit `0f2d712`, subido y verificado en Render y Neon.
13. El usuario pidió guardar toda la memoria: este archivo, `conversacion.md` y `CLAUDE.md`.

### 2026-12-05
14. Nueva sesión. Se leyeron los tres documentos y se resumió el estado.
15. El usuario pidió los avisos de apartados por correo, por notificación push y dentro de la app.
    - Se hicieron la migración `003`, `server/avisos.js`, las rutas, la bandeja con campana y franja, el service worker, el manifiesto y los íconos, y `npm run push:claves`.
    - Se generaron claves VAPID en `.env` y `.env.neon`.
    - Se corrigieron el "undefined" del aviso flotante y el encabezado en 360 px.
    - Pruebas y navegador en verde.
    - El usuario pidió subirlo y dejar Resend para después. Commit `c000459` publicado. `CLAUDE.md` y `conversacion.md` siguen sin subir, porque el usuario no lo ha decidido.
16. Verificado en producción:
    - Render publicó en unos 4,5 minutos.
    - `/sw.js`, `/admin.webmanifest`, `/icono-192.png` y `/avisos.js` responden 200.
    - `/api/admin/notificaciones` responde 401 sin sesión.
    - La tienda sigue funcionando.
    - En Neon están aplicadas `001`, `002` y `003`, y la tabla de notificaciones está vacía.
    - Al usuario se le dieron los pasos para cargar las claves VAPID y activar los avisos en el celular.
17. El usuario pidió dejar los tres documentos completos para retomar desde cero otro día. Se agregaron:
    - los próximos pasos en orden y el estado de los documentos (sección 1);
    - el pendiente de push separado del de correo (sección 13);
    - cómo probar el push (sección 9);
    - reglas nuevas en `CLAUDE.md`.
    - Ojo: `conversacion.md` tiene URLs de ejemplo con `neon.tech` y `cloudinary://123…` (de relleno, no son secretos). Si se sube, la búsqueda de secretos va a mostrar esas líneas.

### 2026-12-06
18. El usuario preguntó cómo mantener activa la página y cómo evitar que el ping gaste la base de datos.
    - Se explicó UptimeRobot cada 5 minutos a `/api/salud`.
    - Se verificó que esa ruta está declarada antes de cualquier consulta (`server/app.js`): no toca Neon.
    - En vivo, la primera llamada tardó 22 s porque Render estaba dormido.
    - Advertencias que se le dieron:
      - Las 750 horas gratis de Render son **por cuenta** y se comparten entre todos sus servicios gratis. Si CircuitoDashboard también se mantiene despierto, no alcanzan.
      - El panel abierto consulta la base cada 90 s.
      - Las visitas reales sí despiertan Neon, y eso es normal.
    - El usuario confirmó que CircuitoDashboard está en la misma cuenta de Render, pero hoy lo usa en local y sin ping. Si su servicio de Render no recibe visitas, duerme y casi no gasta horas, así que alcanza para tener Creaciones Mile despierta todo el mes. Si algún día CircuitoDashboard necesita estar despierto en Render, hay que pasar uno de los dos a plan pago o a otra cuenta.
19. El usuario preguntó cómo registrar otro correo de administración. Se le explicó `npm run admin:neon -- --email … --nombre "…"`, que pide la contraseña en la terminal. No existe un comando para borrar cuentas; si hace falta, hay que hacerlo con SQL o agregar un script.
20. El usuario preguntó cómo se corre "en Neon" desde su PC. Se le explicó:
    - El comando se corre en la terminal de VS Code, en la carpeta del proyecto.
    - `:neon` solo hace que use `.env.neon` y se conecte a Neon por internet.
    - No hace falta el servidor ni la base local.
21. El usuario no entendió la limitación de Resend. Se le explicó que, sin dominio, solo entrega al correo dueño de la cuenta de Resend. Opciones:
    - crear Resend con el correo de la mamá;
    - crear Resend con un correo y reenviar con una regla de Gmail;
    - comprar un dominio y verificarlo en Resend.

    Recomendación: por ahora, push en los dos celulares. El correo es un extra.
22. El usuario preguntó por qué en la quiniela sí puede enviar correos a cualquiera sin dominio.
    - Se revisó `../quiniela/14_Agosto_2026/quinieladeportivaglobal/src/correo.js`: allá usa **Brevo**, con un remitente verificado y sin dominio.
    - Se reconoció el error de haber elegido Resend sin revisar eso.
    - Se cambió `server/avisos.js` a Brevo (`correoWeb()`; Resend queda como alternativa) y se agregó `tests/avisos.test.js`.
    - Pruebas: 10 de validación y correo, y 4 de integración, en verde.
    - **Sin commit**: falta que el usuario pida subirlo.
23. El usuario quiere un Gmail nuevo para la tienda (`creacionesmile@gmail.com` está ocupado). Se recomendaron `creacionesmilecr`, `creacionesmile84511505` y `tiendacreacionesmile`. Pendiente: que diga cuál creó, para registrarlo como remitente de Brevo.
24. El usuario creó el Gmail nuevo (falta saber cuál). Se le dieron los pasos: verificar el remitente en Brevo (Senders), crear la API key `creaciones-mile`, cargar `BREVO_API_KEY`, `CORREO_REMITENTE` y las VAPID en Render, y opcionalmente poner `BREVO_API_KEY` y `CORREO_REMITENTE` en `.env.neon` para enviar una prueba real desde la PC antes de subir.
25. Clave de Brevo: se recomendó **Restricted**, solo con permiso de envío transaccional. Si da error de permisos, usar Full access.
26. Se creó la clave de Brevo `creaciones-mile`: Restricted, con Transactional email en "All" y el resto en "None". **Vence el 6 de diciembre de 2027, o tras 90 días sin uso.** Si vence, solo dejan de salir los correos; la bandeja y el push siguen. "Enviar aviso de prueba" cuenta como uso.
27. Se indicó poner `BREVO_API_KEY` y `CORREO_REMITENTE` **solo en `.env.neon`** (en `.env` mandaría correos reales al probar en local) y las mismas variables en Render.
28. El remitente quedó como `creacionesmilecr@gmail.com` (en `.env.neon` junto con `BREVO_API_KEY`).
    - La prueba real desde la PC **falló con un 401 de Brevo**: la cuenta tiene **bloqueo de IP** (Security → Authorized IPs) y la IP de la casa no está autorizada.
    - Hay que autorizar las IPs de salida de Render (servicio → Connect → Outbound) en Brevo. Si no, en producción también fallará.
    - Se recomendó no desactivar el bloqueo.
    - Pendiente: que el usuario autorice las IPs, y después subir el cambio a Brevo y probar.
29. El usuario señaló que en la quiniela nunca tuvo que autorizar IPs. Probablemente las de Render ya están autorizadas en Brevo, y la prueba desde la PC solo mostró que falta la IP de la casa. Se decidió probar desde Render. El cambio a Brevo está **preparado, pero sin commit**: el push fue bloqueado por permisos y espera que el usuario diga "súbelo". Después: "Enviar aviso de prueba" en la campana.
30. Commit `ca0abfa` (correo por Brevo) hecho **en local, sin push**. Falta el push para probar desde Render.
31. El usuario dijo "ya lo hice", pero `origin/main` seguía en `c000459` (el local va 1 commit adelante con `ca0abfa`). Se le pidió hacer el push o autorizarlo. Se le dio el plan de prueba: "Enviar aviso de prueba" en la campana y, si falla, buscar en los Logs de Render la línea "Aviso por correo: Brevo respondió…".
32. El usuario pidió el push: `ca0abfa` subido a `main` (Render lo publica solo).
33. El usuario cargó las variables en Render. Se le dio el plan de prueba: "Enviar aviso de prueba" (correo), activar el push en el celular y un apartado real desde otro teléfono. Pendiente: su resultado.
34. **El correo por Brevo funciona en producción.** "Enviar aviso de prueba" llegó a la bandeja de entrada (no a spam).
    - Render ya estaba autorizado en Brevo, así que no hubo que agregar IPs.
    - El remitente se ve como `creacionesmilecr@11898995.brevosend.com`: Brevo reescribe así los remitentes Gmail, y es normal.
    - Brevo agrega "Darse de baja": si alguien lo toca, esa dirección queda en *Blocked contacts* de Brevo.
    - Gmail detectó el correo como inglés. Se ofreció agregar `lang="es"` al HTML; pendiente de respuesta.
    - El botón se tocó desde la cuenta "Milena".
35. Se agregó `lang="es"` (documento HTML completo) al correo de avisos, más una aserción en `tests/api.test.js`. Pruebas en verde. **Sin commit ni push**: espera la confirmación del usuario.
36. El usuario pidió commit y push: `75b8635` subido.
37. El usuario preguntó qué falta. Se resumió: probar el push en un celular real y un apartado real, pendientes operativos, Fase 3 (siguiente desarrollo), Fase 4 y opcionales. Se le preguntó si se empieza la Fase 3.
38. El usuario dijo que UptimeRobot y el panel en el celular de la mamá ya están, pidió borrar lo de prueba y subir los md a Git.
    - En producción hay 43 piezas reales. "Collar 2" (#002) tiene una **foto real** (collar rosado con flor), así que se le preguntó si borrarla o renombrarla.
    - El apartado activo sobre "Pulsera nativa" parece de un cliente real y no se tocó.
    - **`suscripciones_push` tiene 0 filas**: ningún celular completó "Activar avisos". Se le pidió revisar.
    - Se subieron los tres documentos, con la IP de la casa tapada.
39. El usuario decidió dejar "Collar 2", porque es una pieza real con nombre de prueba. Se borraron de producción solo el apartado de prueba #2 y los avisos de prueba #1 y #3; quedan 43 piezas, 1 apartado activo y 1 aviso.
40. **Fase 3 hecha en local** (detalle en la sección 15).
    - Migración `004`, `server/ventas.js`, rutas, `public/ventas.js`, secciones Piezas, Ventas y Caja, y tres ventanas: vender, movimiento y contar.
    - Pruebas: 12 unitarias y 5 de integración; una es nueva y cubre toda la fase.
    - En el navegador (390 y 360 px), sin errores. Se corrigió un "false" suelto en la sección Caja.
    - Sin commit ni push.

---

## 15. Fase 3: ventas y caja (2026-12-06)

### Decisiones
- **Tres métodos de pago:** efectivo (va a la **caja**), SINPE y transferencia (van al **banco**). Se quitó "otro" del diseño original para que la caja siempre cuadre y haya menos botones.
- **Nada se borra:** ventas y movimientos tienen `anulada_en` y `anulado_en`. El saldo es la suma de los movimientos no anulados.
- **La venta guarda `pieza_nombre` y `precio_lista`.** `pieza_id` usa ON DELETE SET NULL, así que borrar una pieza no borra su venta.
- **Contar la caja** (tabla `arqueos`): guarda lo esperado, lo contado y la diferencia. Si hay diferencia, crea un movimiento de ajuste ("Ajuste: faltaba al contar" o "Ajuste: sobraba al contar") y el saldo pasa a ser lo contado. Sirve también para cargar el efectivo inicial. Se puede contar la caja o el banco.
- **Ya no se puede pasar una pieza a "vendida" con PATCH** sin registrar la venta (error 400). La excepción es "Deshacer": si la venta se anuló hace menos de 15 minutos, se reactiva la misma.
- **Las piezas vendidas antes de la Fase 3** no reciben ventas inventadas. Aparecen como "vendidas sin registrar" (en Ventas y en la pestaña Vendidas) con el botón "Registrar venta".
- **Fecha de la venta:** por defecto, ahora. Para un día pasado se guarda el mediodía de ese día en Costa Rica. No se aceptan fechas futuras. Los meses se agrupan en la hora de Costa Rica (`ZONA_HORARIA`).

### Tablas (migración 004)
- **ventas:** `pieza_id` (SET NULL), `pieza_nombre`, `apartado_id`, `precio_lista`, `precio_final` (> 0), `metodo_pago`, `cliente_nombre`, `cliente_telefono`, `nota`, `fecha`, `creada_en`, `anulada_en`. Índice único: una venta vigente por pieza.
- **movimientos_caja:** `tipo` (entrada o salida), `cuenta` (caja o banco), `monto` (> 0), `motivo`, `fecha`, `venta_id` (único si existe), `arqueo_id`, `creado_en`, `anulado_en`.
- **arqueos:** `cuenta`, `esperado`, `contado` (≥ 0), `diferencia`, `nota`, `fecha`.

### API (requiere sesión y CSRF)
| Ruta | Qué hace |
|---|---|
| `POST /api/admin/piezas/:id/vender` | `{precio, metodo, nombre?, telefono?, nota?, fecha?}`. Responde la pieza con su `venta`. 409 si ya tiene una venta vigente. Toma el cliente del apartado si no se indica |
| `GET /api/admin/ventas?mes=AAAA-MM` | `{mes, ventas[], total, cantidad, porMetodo, sinRegistrar[]}`. Sin `mes`, usa el actual |
| `POST /api/admin/ventas/:id/anular` | Anula la venta y su dinero; la pieza vuelve a "disponible" |
| `GET /api/admin/caja` | `{saldos:{caja,banco}, movimientos[60], ultimosConteos}` |
| `POST /api/admin/caja/movimientos` | `{tipo, cuenta, monto, motivo}` |
| `POST /api/admin/caja/movimientos/:id/anular` y `/restaurar` | Solo para movimientos manuales. `restaurar` funciona dentro de los 15 minutos |
| `POST /api/admin/caja/arqueo` | `{cuenta, contado, nota?}` |
| `GET /api/admin/piezas` | Ahora cada pieza trae también `venta` (la vigente, o `null`) |
| `PATCH .../estado` | Al salir de "vendida", anula la venta. Al entrar a "vendida", solo reactiva una venta anulada hace menos de 15 minutos |

### Panel
- Debajo del encabezado hay tres botones grandes: **Piezas · Ventas · Caja**. El título cambia según la sección.
- **"Vendida ✓"** abre "Registrar venta". El aviso posterior trae "Deshacer".
- **Pestaña "Vendidas":** muestra "Vendida en ₡X · método · fecha" y el cliente, o el botón "Registrar venta" si falta.
- **Ventas:** selector de mes (‹ ›), total del mes, desglose por método, "vendidas sin registrar" y la lista de ventas con "Anular venta".
- **Caja:**
  - "Debe haber en caja" en verde, el último conteo y el saldo del banco;
  - botones "+ Entrada", "− Salida" (con sugerencias de motivo) y "Contar la caja";
  - los últimos 60 movimientos (los manuales se anulan con ✕);
  - si no hay movimientos, una nota explica que se empieza contando la caja.
41. El usuario pidió subir la Fase 3: commit `6dfd7f6` subido. Preguntó si debía hacer algo en Neon; se le explicó que no, porque la migración 004 se aplica sola al arrancar.
42. Fase 3 verificada en producción: se publicó en unos 100 s, se aplicó la migración 004 en Neon (tablas vacías; 43 piezas y 1 apartado activo intactos), `/api/config` trae `metodosPago` y `/api/admin/caja` responde 401 sin sesión.
43. El usuario pidió seguir con la Fase 4 (detalle en la sección 16). Se hizo en local con:
    - la migración `005`, `server/reportes.js` y `public/reportes.js`;
    - el costo en el editor y la sección "Reportes" (cuarto botón);
    - archivos CSV para Excel;
    - una prueba nueva de integración (6 en total) y una de validación ampliada.

    En el navegador, a 390 y 360 px, aparecieron dos problemas visuales y se corrigieron:
    - Los meses sin ventas mostraban una barrita de 28 px: la clase `.barra` chocaba con el encabezado del panel. Se renombró a `.pilar`.
    - El rótulo del mes más alto ensanchaba su columna. Ahora flota encima de la barra.

    **Sin commit ni push.**

---

## 16. Fase 4: reportes (2026-12-06)

### Decisiones
- **"Piezas más vendidas" no aplica** porque cada pieza es única. Se reemplazó por **ventas por categoría**, que responde lo mismo: qué se vende más.
- **Costo de materiales** (`piezas.costo`): opcional, se anota en "Editar" y nunca se muestra en la tienda (`publica()` elige los campos uno por uno). La venta guarda `costo` y `categoria` del momento de vender. Si el costo se anota después, el reporte usa `COALESCE(ventas.costo, piezas.costo)`.
- **Ganancia** = precio final − costo, solo en las ventas con costo. La tarjeta dice "en N piezas" y una nota cuenta cuántas ventas no tienen costo.
- **Año calendario en la hora de Costa Rica.** La navegación entre años va del primer año con ventas al año actual.
- **Gráfico** (siguiendo la guía de visualización): columnas de un solo color (`--acento`, validado contra el fondo), de 24 px como máximo, con la punta redondeada de 4 px. Tiene guías en 0, la mitad y un tope redondo; solo se rotula el mes más alto; al tocar una barra se ve el detalle, y la tabla "Mes por mes" repite los datos. No lleva leyenda porque es una sola serie.
- **CSV:** separado por punto y coma, con BOM UTF-8 y fin de línea CRLF, para que Excel en español lo abra bien. Las celdas que empiezan con `= + - @` llevan un apóstrofo para evitar fórmulas.

### API (requiere sesión)
| Ruta | Qué hace |
|---|---|
| `GET /api/admin/reportes?anio=AAAA` | `{anio, cantidad, total, ganancia, conCosto, descuentos, promedio, porMes[12], porCategoria[], porMetodo, anios[]}` |
| `GET /api/admin/reportes/ventas.csv?anio=AAAA` | Columnas: Fecha, Código, Pieza, Categoría, Precio de lista, Precio final, Descuento, Costo, Ganancia, Método, Cliente, Teléfono y Nota |
| `GET /api/admin/reportes/movimientos.csv?anio=AAAA` | Columnas: Fecha, Cuenta, Tipo, Monto (las salidas en negativo) y Motivo |
| `POST/PUT /api/admin/piezas` | Aceptan `costo` (opcional; vacío = sin anotar) |
