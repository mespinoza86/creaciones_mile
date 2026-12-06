-- Fase 3: ventas, caja chica (efectivo) y banco (SINPE y transferencias), y conteos de caja.
-- Las piezas que ya estaban vendidas no reciben una venta inventada: el panel las muestra como
-- "vendidas sin registrar" para que la administradora complete el precio y el método si quiere.

CREATE TABLE ventas (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Si algún día se borra la pieza, la venta se conserva con su nombre.
  pieza_id integer REFERENCES piezas(id) ON DELETE SET NULL,
  pieza_nombre text NOT NULL,
  apartado_id integer REFERENCES apartados(id) ON DELETE SET NULL,
  precio_lista integer NOT NULL,
  precio_final integer NOT NULL CHECK (precio_final > 0),
  metodo_pago text NOT NULL CHECK (metodo_pago IN ('efectivo', 'sinpe', 'transferencia')),
  cliente_nombre text NOT NULL DEFAULT '',
  cliente_telefono text NOT NULL DEFAULT '',
  nota text NOT NULL DEFAULT '',
  fecha timestamptz NOT NULL DEFAULT now(),
  creada_en timestamptz NOT NULL DEFAULT now(),
  -- Las ventas no se borran: "Deshacer" o "Volver a disponible" las anulan.
  anulada_en timestamptz
);
-- Una pieza solo puede tener una venta vigente.
CREATE UNIQUE INDEX ventas_una_vigente ON ventas(pieza_id) WHERE anulada_en IS NULL;
CREATE INDEX ventas_fecha_idx ON ventas(fecha) WHERE anulada_en IS NULL;

CREATE TABLE arqueos (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cuenta text NOT NULL CHECK (cuenta IN ('caja', 'banco')),
  esperado integer NOT NULL,
  contado integer NOT NULL CHECK (contado >= 0),
  diferencia integer NOT NULL,
  nota text NOT NULL DEFAULT '',
  fecha timestamptz NOT NULL DEFAULT now()
);

-- Entradas y salidas de dinero. "caja" = efectivo; "banco" = SINPE y transferencias.
-- El saldo es la suma de los movimientos no anulados.
CREATE TABLE movimientos_caja (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('entrada', 'salida')),
  cuenta text NOT NULL CHECK (cuenta IN ('caja', 'banco')),
  monto integer NOT NULL CHECK (monto > 0),
  motivo text NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now(),
  venta_id integer REFERENCES ventas(id),
  arqueo_id integer REFERENCES arqueos(id),
  creado_en timestamptz NOT NULL DEFAULT now(),
  anulado_en timestamptz
);
CREATE INDEX movimientos_fecha_idx ON movimientos_caja(fecha DESC, id DESC);
CREATE UNIQUE INDEX movimientos_una_por_venta ON movimientos_caja(venta_id) WHERE venta_id IS NOT NULL;
