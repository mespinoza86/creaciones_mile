-- Fase 4: costo de materiales (para la ganancia real) y datos de la venta para los reportes.
-- El costo es opcional y nunca se muestra en la tienda.
ALTER TABLE piezas ADD COLUMN costo integer CHECK (costo IS NULL OR costo >= 0);

-- La venta guarda el costo y la categoría del momento en que se vendió,
-- así el reporte no cambia si después se edita o se borra la pieza.
ALTER TABLE ventas ADD COLUMN costo integer CHECK (costo IS NULL OR costo >= 0);
ALTER TABLE ventas ADD COLUMN categoria text;
UPDATE ventas v SET categoria = p.categoria FROM piezas p WHERE p.id = v.pieza_id;
