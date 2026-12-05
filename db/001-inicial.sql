-- Fase 1: cuenta de administración, catálogo de piezas y sus fotos.
CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sesiones (
  token_hash text PRIMARY KEY,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  csrf text NOT NULL,
  expira_en timestamptz NOT NULL
);
CREATE INDEX sesiones_usuario_idx ON sesiones(usuario_id);

CREATE TABLE piezas (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nombre text NOT NULL CHECK (length(nombre) BETWEEN 1 AND 120),
  descripcion text NOT NULL DEFAULT '',
  precio integer NOT NULL CHECK (precio > 0),
  categoria text NOT NULL,
  estado text NOT NULL DEFAULT 'disponible' CHECK (estado IN ('disponible','apartada','vendida','oculta')),
  creada_en timestamptz NOT NULL DEFAULT now(),
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  vendida_en timestamptz
);
CREATE INDEX piezas_estado_idx ON piezas(estado, creada_en DESC);

-- Las imágenes viven en Cloudinary; aquí solo el enlace y su identificador para poder borrarlas.
CREATE TABLE fotos (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pieza_id integer NOT NULL REFERENCES piezas(id) ON DELETE CASCADE,
  url text NOT NULL,
  public_id text NOT NULL UNIQUE,
  orden smallint NOT NULL,
  UNIQUE (pieza_id, orden)
);
