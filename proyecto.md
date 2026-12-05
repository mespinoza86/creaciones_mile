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
2. **Apartados desde la web** (pendiente): el cliente deja nombre y teléfono, la pieza queda apartada y el apartado vence solo a las 48 h.
3. **Ventas y caja chica** (pendiente): al marcar una pieza como vendida se registran el precio final, el método de pago y el cliente. La caja tiene entradas, salidas y arqueo.
4. **Reportes y ganancia** (pendiente): ventas por mes y por categoría, costo de materiales, exportar a Excel.

## Pendientes de configuración

- WhatsApp `50684511505` confirmado por el usuario (2026-12-04).
- Instagram: todavía no hay cuenta. Cuando exista, se agrega `INSTAGRAM_URL` en el panel de Render.
- Neon: la cuenta ya existe (2026-12-04). Falta crear la base, aplicar las migraciones y crear la cuenta de administración.
- Falta crear la cuenta de Cloudinary, subir el proyecto a GitHub y desplegarlo en Render (ver README).
- Configurar el ping de UptimeRobot.
