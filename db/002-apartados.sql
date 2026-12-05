-- Fase 2: apartados con datos del cliente y vencimiento automático.
CREATE TABLE apartados (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pieza_id integer NOT NULL REFERENCES piezas(id) ON DELETE CASCADE,
  nombre text NOT NULL DEFAULT '',
  telefono text NOT NULL DEFAULT '',
  nota text NOT NULL DEFAULT '',
  origen text NOT NULL CHECK (origen IN ('web', 'panel')),
  estado text NOT NULL DEFAULT 'activo' CHECK (estado IN ('activo', 'completado', 'cancelado', 'vencido')),
  creado_en timestamptz NOT NULL DEFAULT now(),
  vence_en timestamptz NOT NULL,
  cerrado_en timestamptz
);
-- Una pieza solo puede tener un apartado activo a la vez.
CREATE UNIQUE INDEX apartados_un_activo ON apartados(pieza_id) WHERE estado = 'activo';
CREATE INDEX apartados_vence_idx ON apartados(vence_en) WHERE estado = 'activo';

-- Piezas marcadas como apartadas antes de esta fase: se registran sin datos del cliente, con 7 días de plazo.
INSERT INTO apartados(pieza_id, origen, vence_en)
SELECT id, 'panel', now() + interval '7 days' FROM piezas WHERE estado = 'apartada';
