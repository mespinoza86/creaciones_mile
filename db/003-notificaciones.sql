-- Avisos para la administradora: bandeja dentro del panel, notificaciones push y correo.
CREATE TABLE notificaciones (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('apartado', 'vencido', 'prueba')),
  titulo text NOT NULL,
  cuerpo text NOT NULL DEFAULT '',
  pieza_id integer REFERENCES piezas(id) ON DELETE SET NULL,
  apartado_id integer REFERENCES apartados(id) ON DELETE SET NULL,
  creada_en timestamptz NOT NULL DEFAULT now(),
  -- Una sola bandeja compartida: si cualquiera de las cuentas la abre, queda leída.
  leida_en timestamptz
);
CREATE INDEX notificaciones_recientes_idx ON notificaciones(id DESC);
CREATE INDEX notificaciones_no_leidas_idx ON notificaciones(id) WHERE leida_en IS NULL;

-- Celulares o computadoras donde se activaron los avisos push (uno por navegador).
CREATE TABLE suscripciones_push (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now(),
  usada_en timestamptz
);
