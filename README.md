# Creaciones Mile

Catálogo web de bisutería hecha a mano. La administradora sube fotos desde el celular y el público ve las piezas y las pide por WhatsApp. No hay pagos en línea.

- **Tienda pública:** `/`. Un enlace directo a una pieza tiene la forma `/?pieza=12`.
- **Panel de administración:** `/admin`

## Arquitectura

| Parte | Servicio | Plan |
|---|---|---|
| Servidor (Node 24 + Express 5) y páginas | Render, Web Service | Gratis |
| Base de datos (PostgreSQL) | Neon | Gratis (0.5 GB) |
| Fotos | Cloudinary | Gratis (25 créditos/mes) |

En la base solo se guardan los enlaces de las fotos. Las imágenes viven en Cloudinary. El celular reduce cada foto a 1600 px antes de subirla, y Cloudinary entrega a cada pantalla el tamaño y el formato óptimos.

## Desarrollo local

Requiere Node 22 o superior y PostgreSQL 18 instalado (solo se usan sus programas: el proyecto crea su propio servidor en el puerto 55433).

```bash
npm install
npm run setup:local                       # crea .local/postgres y .env
npm run admin -- --email correo@x.com --nombre "Mile"   # pide la contraseña
npm run dev                               # http://127.0.0.1:3000
```

Si `CLOUDINARY_URL` está vacío, las fotos se guardan en `.local/uploads`. Esto sirve solo para desarrollo.

Pruebas:

```bash
npm test                  # validaciones
npm run test:integration  # API completa contra la base creaciones_mile_test
```

## Publicar en Render

1. **Neon:** crear un proyecto en la región de Estados Unidos y copiar la *connection string*. Sirve la versión con pooler, que contiene `-pooler` en el host.
2. **Cloudinary:** crear una cuenta y copiar la `CLOUDINARY_URL` desde *Settings → API Keys*. Tiene la forma `cloudinary://KEY:SECRET@CLOUD`.
3. Subir este proyecto a GitHub.
4. En Render, ir a **New → Blueprint** y elegir el repositorio. Render lee `render.yaml` y pide `DATABASE_URL`, `CLOUDINARY_URL` e `INSTAGRAM_URL`.
5. Crear la cuenta de la administradora contra la base de Neon, desde esta computadora. Para eso, el archivo `.env.neon` (excluido de Git) debe tener `DATABASE_URL` y `CLOUDINARY_URL`:
   ```bash
   npm run admin:neon -- --email correo@x.com --nombre "Mile"
   ```
   El mismo comando con un correo que ya existe le cambia la contraseña.

La conexión a Neon usa `sslmode=verify-full`. La base está en `us-west-2`, y por eso Render está en `oregon`.

Las migraciones (`db/*.sql`) se aplican solas al arrancar el servidor.

### Evitar que Render se duerma

El plan gratis apaga el servidor tras 15 minutos sin visitas, y el primer visitante espera unos 50 segundos. Para evitarlo, crear un monitor gratis en [UptimeRobot](https://uptimerobot.com) o [cron-job.org](https://cron-job.org) que visite `https://SU-SITIO.onrender.com/api/salud` cada 10 minutos. Esa ruta no consulta la base, así que Neon sí puede dormir y no gasta horas.

## Estados de una pieza

| Estado | En la tienda |
|---|---|
| `disponible` | Se muestra |
| `apartada` | Se muestra con el sello "Apartada"; nadie más puede apartarla |
| `vendida` | No aparece en la lista, pero su enlace dice que se vendió y ofrece pedir una parecida |
| `oculta` | No se muestra |

## Apartados

- **Desde la tienda:** el cliente deja su nombre, su teléfono y, si quiere, un comentario. La pieza queda apartada `APARTADO_HORAS` (48 por defecto). El UPDATE condicionado a `estado='disponible'` impide que dos personas aparten la misma pieza.
- **Desde el panel:** "Apartar" registra un apartado acordado por WhatsApp. Ahí el nombre y el teléfono son opcionales y el plazo va de 1 día a 2 semanas.
- **Vencimiento:** no hay tareas programadas (plan gratis). Cada consulta a la tienda o al panel libera primero los apartados vencidos.
- **Estados del apartado:** `activo`, `completado` (se vendió), `cancelado` (se liberó) y `vencido`. "Deshacer" dentro de los 15 minutos siguientes reactiva el mismo apartado.
