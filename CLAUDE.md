# Continuidad del proyecto Creaciones Mile

El usuario pidió conservar el contexto completo entre sesiones: si abre una conversación nueva, leyendo estos documentos se debe saber exactamente dónde estamos, qué se está haciendo y qué falta.

## Qué es (en una línea)
Catálogo web para la bisutería de la mamá del usuario. La tienda pública permite apartar piezas, y la mamá las administra desde un panel en el celular. Stack: Node 24 + Express 5 en Render (gratis), PostgreSQL en Neon y fotos en Cloudinary.
Producción: https://creaciones-mile.onrender.com (panel en `/admin`). Repositorio: `mespinoza86/creaciones_mile`, rama `main`.

## Antes de trabajar
1. Leer `proyecto.md` completo. La **sección 1** dice el estado y los **próximos pasos en orden**. Las demás explican las decisiones, la arquitectura, los pendientes (sección 13) y los problemas ya resueltos (sección 11).
2. Leer `conversacion.md` para recuperar lo que pidió el usuario y lo que se le respondió.
3. Verificar el estado real cuando importe: `git log`, `git status`, `/api/salud` en producción y las migraciones en Neon. Los documentos describen la última comprobación.
4. Arrancar la base local con `npm run db:start` antes de `npm run dev` o de las pruebas.

## Mantener la memoria
- Agregar a `conversacion.md` cada mensaje nuevo del usuario y cada respuesta visible del asistente, en orden y sin resumir mensajes viejos. Cada sesión nueva empieza con `> Sesión: AAAA-MM-DD.`
- Actualizar `proyecto.md` cuando haya cambios: estado y próximos pasos (sección 1), fases, pendientes y bitácora.
- Nunca copiar a estos documentos contraseñas, `DATABASE_URL`, `CLOUDINARY_URL`, claves VAPID, `BREVO_API_KEY`, `RESEND_API_KEY` ni contenido de `.env` o `.env.neon`.
- Los tres documentos (`CLAUDE.md`, `proyecto.md` y `conversacion.md`) **están en Git** desde el 2026-12-06, por decisión del usuario. Antes de subirlos, revisar que no tengan datos personales: IPs, correos personales, teléfonos de clientes. La IP de la casa se tapó.
- Los datos de clientes de producción (nombres y teléfonos de los apartados) **no se copian** a los documentos.

## Reglas del proyecto
- `.env` = base **local**; `.env.neon` = **producción** (Neon, Cloudinary y claves VAPID). Nunca poner Neon en `.env`.
- Los cambios de esquema van en **migraciones nuevas numeradas** en `db/` (la última es `005`). No se editan las ya aplicadas. Se aplican solas al desplegar.
- Correr `npm test` y `npm run test:integration` antes de subir.
- Antes de cada commit, buscar secretos: `git grep --cached -nE "neon\.tech|cloudinary://[0-9]|npg_"`. Solo deben aparecer las líneas que documentan esta misma búsqueda y las URLs de ejemplo de `conversacion.md` (`ep-xxxx…neon.tech`, `cloudinary://123456789012345:…`), que son texto de relleno.
- Agregar los archivos al commit por nombre, no con `git add -A`, para no subir `.env*` ni archivos sueltos por error.
- `git push` a `main` publica en producción (Render): hacerlo solo cuando el usuario lo pida.
- Las variables de Render se cargan **a mano en su panel**: el servicio no se creó desde `render.yaml`. El usuario las agrega; el asistente le dice cuáles.
- **No cambiar las claves VAPID**: si cambian, cada celular tiene que volver a activar los avisos. `npm run push:claves` no las reemplaza si ya existen.
- El correo va por la API HTTPS de **Brevo**, como en el otro proyecto del usuario, la quiniela (`../quiniela/14_Agosto_2026/quinieladeportivaglobal`). Brevo verifica un remitente sin dominio. Resend solo sirve con dominio propio. Render gratis bloquea SMTP: no proponer Gmail ni nodemailer en Render.
- Antes de elegir un servicio externo, revisar cómo lo resolvió el usuario en sus otros proyectos de `../`.
- En CSS, revisar que una clase nueva no choque con una existente (por ejemplo, `.barra` es el encabezado del panel; en el gráfico se usa `.pilar`).
- La interfaz es en español y pensada para que la mamá la use desde el celular: pocos botones, grandes y claros. Revisar en 360 px de ancho.
- Para probar en el navegador se usa el Playwright de `../CircuitoDashboard` con `channel: 'msedge'`. Para probar push hace falta `headless: false` (ver sección 9 de `proyecto.md`).
