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

## Avisos de apartados

Cuando un cliente aparta desde la tienda, la administradora se entera por tres vías:

| Canal | Cómo funciona | Qué necesita |
|---|---|---|
| **Bandeja del panel** | Campana con contador y franja verde "Nuevo apartado". El vencimiento de un apartado también deja un aviso. | Nada: siempre está activa |
| **Notificación en el celular** | Web Push. Se activa en cada celular desde la campana, con "Activar avisos en este celular". En iPhone, primero hay que agregar el panel a la pantalla de inicio desde Safari. | `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` |
| **Correo** | API HTTPS de [Brevo](https://www.brevo.com). No se usa SMTP porque Render gratis bloquea esos puertos. | `BREVO_API_KEY`, `CORREO_REMITENTE` (la dirección verificada en Brevo) y, opcionalmente, `AVISO_CORREOS` |

- Las claves push se generan una sola vez con `npm run push:claves -- .env.neon`, y después se copian a Render. Si se cambian, cada celular tiene que volver a activar los avisos.
- Brevo no necesita dominio: se verifica una sola dirección remitente (por ejemplo, un Gmail) en *Senders* y desde ahí envía a cualquier correo. Gratis: 300 correos al día.
- `RESEND_API_KEY` queda como alternativa para cuando haya dominio propio. Sin dominio, Resend solo entrega al dueño de la cuenta. Si hay `BREVO_API_KEY`, se usa Brevo.
- "Enviar aviso de prueba", dentro de la campana, prueba los dos canales y dice a cuántos celulares y correos llegó.
- Los apartados hechos desde el panel no generan aviso, porque los hizo la misma administradora.

## Ventas y caja (Fase 3)

- **Registrar una venta:** "Vendida ✓" abre un formulario con el precio final (prellenado con el de lista), el método de pago (efectivo, SINPE o transferencia), el cliente (prellenado si venía de un apartado), la fecha y una nota. En **una sola transacción** se guardan la venta, la entrada de dinero, el estado "vendida" de la pieza y el cierre del apartado.
- **Cuentas:** las ventas en efectivo entran a la **caja**; las de SINPE o transferencia, al **banco**. El saldo de cada cuenta es la suma de sus movimientos no anulados.
- **Nada se borra, todo se anula:** "Volver a disponible", "Deshacer" o "Anular venta" anulan la venta y su dinero. "Deshacer" dentro de 15 minutos recupera la misma venta.
- **Entradas y salidas manuales** (materiales, envíos, retiros…), que se pueden anular con ✕.
- **Contar la caja (arqueo):** se guarda lo esperado y lo contado. Si hay diferencia, se anota un ajuste y el saldo pasa a ser lo contado. El primer conteo sirve para cargar el efectivo inicial.
- **Historial por mes**, con el total y el desglose por método.
- Las piezas marcadas como vendidas antes de la Fase 3 aparecen como "vendidas sin registrar": se puede completar su venta.
- Una pieza ya no se puede pasar a "vendida" sin registrar la venta, salvo para deshacer una venta recién anulada.

## Reportes (Fase 4)

- **Costo de materiales:** campo opcional en "Editar" de cada pieza. Nunca se muestra en la tienda. La venta guarda el costo y la categoría del momento en que se vendió; si el costo se anota después, el reporte usa el de la pieza.
- **Ganancia** = precio final − costo de materiales, solo en las ventas con costo anotado. El reporte dice cuántas ventas quedan fuera.
- **Sección Reportes**, por año: vendido, ganancia, promedio por pieza, descuentos dados, un gráfico de ventas por mes (tocando una barra se ve el detalle), una tabla por categoría y una tabla mes por mes.
- **Descargar para Excel:** `ventas-AAAA.csv` y `movimientos-AAAA.csv`, separados por punto y coma y con BOM, para que Excel en español los abra con tildes y columnas bien. Las celdas que empiezan con `=`, `+`, `-` o `@` llevan un apóstrofo para que no se ejecuten como fórmulas.
