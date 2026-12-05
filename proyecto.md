# Estado del proyecto

## Resumen

Catálogo web para Creaciones Mile (bisutería). El objetivo es que la administradora publique piezas desde el celular y que el público las vea y las pida por WhatsApp, sin pagos en línea.

## Decisiones confirmadas

- Base de datos: **PostgreSQL en Neon**. Se eligió SQL en lugar de MongoDB porque el sistema va a llevar ventas, caja chica y reportes.
- Fotos en **Cloudinary**. La base solo guarda los enlaces.
- Hosting en **Render**, plan gratis.
- Stack: Node + Express 5 + `pg`, con frontend sin framework. Es el mismo estilo de CircuitoDashboard.

## Fases

1. **Catálogo y panel para subir piezas** (hecha, 2026-12-04)
   - Tienda pública con filtros por categoría, detalle con carrusel, botón de WhatsApp con mensaje prellenado, enlace para compartir cada pieza y vista adaptada a celular.
   - Panel `/admin`: ingreso con sesión de 30 días; subir fotos (se reducen en el celular, máximo 10 por pieza, se reordenan y la primera es la portada); nombre, precio, categoría y descripción; marcar como vendida, apartada, liberada u oculta, con botón para deshacer; copiar enlace; eliminar.
   - Pruebas: `npm test` (4) y `npm run test:integration` (2, flujo completo). Además se probó en navegador con Playwright y Edge, simulando un iPhone y una computadora.
2. **Apartados desde la web** (hecha, 2026-12-04; migración `002-apartados.sql`)
   - Tienda: botón "Apartar esta pieza" con nombre, teléfono y comentario. La confirmación muestra la fecha de vencimiento y un botón para avisar por WhatsApp. El navegador recuerda los datos del cliente.
   - Panel: en "Apartadas" se ven el nombre, el teléfono, la nota, el tiempo restante (en rojo si faltan menos de 6 h) y la etiqueta "Desde la página". Botones: Escribirle (WhatsApp al cliente), +1 día, Vendida, Liberar. Desde "Disponibles" se puede apartar a mano con un plazo elegido. El panel se recarga al volver a la app.
   - Seguridad: si dos clientes apartan a la vez, solo uno lo logra. La tienda no expone los datos del cliente. Hay un límite de 8 apartados por hora por IP.
   - Pruebas: 5 unitarias y 3 de integración. El flujo cliente → panel se probó en navegador.
3. **Ventas y caja chica** (pendiente): al marcar una pieza como vendida se registran el precio final, el método de pago y el cliente. La caja tiene entradas, salidas y arqueo.
4. **Reportes y ganancia** (pendiente): ventas por mes y por categoría, costo de materiales, exportar a Excel.

## Pendientes de configuración

- WhatsApp `50684511505` confirmado por el usuario (2026-12-04).
- Instagram: todavía no hay cuenta. Cuando exista, se agrega `INSTAGRAM_URL` en el panel de Render.
- Publicado el 2026-12-04 en https://creaciones-mile.onrender.com, con Neon (us-west-2) y Cloudinary verificados. Repositorio: https://github.com/mespinoza86/creaciones_mile. El servicio se creó como Web Service manual, no como Blueprint, así que las variables están en el panel de Render.
- Las claves locales de producción están en `.env.neon`, que no se sube a Git. `.env` es solo para la base local.
- Pendiente: configurar el ping de UptimeRobot a `/api/salud`.
- Pendiente: crear la cuenta de la mamá con `npm run admin:neon` y borrar las piezas de prueba "Collar 1" y "Collar 2".
