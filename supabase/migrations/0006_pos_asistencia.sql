-- Dos módulos nuevos, multiempresa como todos: Punto de venta (pos) y Asistencia y horas extra (asistencia).
-- Cada fila lleva negocio_id; la ve solo quien puede ver el negocio y tiene el módulo activo.

-- ===== Tablas compartidas =====
-- Productos y existencias los usa el inventario y también el punto de venta
drop policy if exists productos_rw on public.productos;
drop policy if exists existencias_rw on public.existencias;
drop policy if exists movimientos_inventario_rw on public.movimientos_inventario;
-- Empleados y marcaciones los usa Personas (nómina) y también Asistencia
drop policy if exists empleados_rw on public.empleados;
drop policy if exists asistencias_rw on public.asistencias;
do $$ declare r record; begin
  for r in select * from (values
    ('productos', array['inventario','pos']), ('existencias', array['inventario','pos']), ('movimientos_inventario', array['inventario','pos']),
    ('empleados', array['personas','asistencia']), ('asistencias', array['personas','asistencia'])
  ) as t(tabla, modulos) loop
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and (public.modulo_activo(negocio_id, %2$L) or public.modulo_activo(negocio_id, %3$L))) with check (public.puede_ver_negocio(negocio_id) and (public.modulo_activo(negocio_id, %2$L) or public.modulo_activo(negocio_id, %3$L)))', r.tabla, r.modulos[1], r.modulos[2]);
  end loop;
end $$;

-- ===== Punto de venta =====
-- Turno de caja del punto de venta: se abre con una base y se cierra contando el efectivo
create table public.pos_turnos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid not null references public.sedes(id),
  base numeric not null default 0,
  abierto_por uuid,
  abierto_at timestamptz not null default now(),
  cerrado_por uuid,
  cerrado_at timestamptz,
  esperado numeric,
  contado numeric,
  diferencia numeric,
  nota text,
  created_at timestamptz not null default now()
);
-- Un solo turno abierto por sede
create unique index pos_turnos_uno_abierto on public.pos_turnos (sede_id) where cerrado_at is null;

create table public.pos_ventas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid not null references public.sedes(id),
  turno_id uuid references public.pos_turnos(id),
  numero int not null,
  items jsonb not null default '[]',           -- [{producto_id, nombre, precio, cantidad}]
  subtotal numeric not null default 0,
  descuento numeric not null default 0,
  total numeric not null default 0,
  pagos jsonb not null default '[]',           -- lo que entregó el cliente [{metodo, valor}]
  aplicado jsonb not null default '[]',        -- lo que queda en caja por medio, ya sin la devuelta
  recibido numeric not null default 0,
  cambio numeric not null default 0,
  cliente_nombre text,
  cliente_documento text,
  contacto_id uuid references public.contactos(id) on delete set null,
  vendedor_id uuid,
  estado text not null default 'pagada' check (estado in ('pagada','anulada')),
  motivo_anulacion text,
  anulada_at timestamptz,
  anulada_por uuid,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero),
  check (total >= 0 and descuento >= 0 and cambio >= 0),
  check (estado <> 'anulada' or (motivo_anulacion is not null and length(trim(motivo_anulacion)) > 0))
);
create index pos_ventas_dia on public.pos_ventas (negocio_id, sede_id, created_at desc);

-- ===== Asistencia y horas extra =====
-- Cada sede tiene su QR de marcación (código aleatorio que se puede cambiar) y su área (centro y radio)
alter table public.sedes
  add column lat double precision,
  add column lng double precision,
  add column radio_m int not null default 100 check (radio_m between 10 and 2000),
  add column codigo_marcacion text not null default replace(gen_random_uuid()::text, '-', '');
create unique index sedes_codigo_marcacion on public.sedes (codigo_marcacion);
alter table public.sedes add constraint sedes_coordenadas check ((lat is null and lng is null) or (lat between -90 and 90 and lng between -180 and 180));

create table public.asistencia_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  tolerancia_min int not null default 10,          -- llegada tarde desde este minuto
  minimo_extra_min int not null default 15,        -- tiempo extra mínimo para pedir aprobación
  max_jornada_h int not null default 16,           -- más que esto sin salida = salida olvidada
  exigir_ubicacion boolean not null default true,
  max_precision_m int not null default 100,
  updated_at timestamptz not null default now()
);

-- Horario semanal: un turno por fila (turno partido = dos filas el mismo día; descanso = ninguna)
create table public.horarios (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6),   -- 0 = domingo
  inicio time not null,
  fin time not null,                                                   -- si es antes del inicio, termina al día siguiente
  created_at timestamptz not null default now()
);
-- Cambio puntual de un día: reemplaza el horario de esa fecha (sin inicio = descanso)
create table public.horario_excepciones (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  fecha date not null,
  inicio time,
  fin time,
  nota text,
  created_at timestamptz not null default now(),
  check ((inicio is null) = (fin is null))
);

-- La marcación guarda dónde y cómo se hizo, y el análisis de la jornada al cerrarla
alter table public.asistencias
  add column sede_id uuid references public.sedes(id),
  add column sede_salida_id uuid references public.sedes(id),
  add column origen text not null default 'panel' check (origen in ('qr','panel','correccion')),
  add column estado text not null default 'ok' check (estado in ('ok','revisar','sin_salida')),
  add column motivo_revision text,
  add column lat_entrada double precision, add column lng_entrada double precision, add column distancia_entrada_m int, add column precision_entrada_m int,
  add column lat_salida double precision, add column lng_salida double precision, add column distancia_salida_m int, add column precision_salida_m int,
  add column dispositivo_hash text,
  add column programado_min int, add column trabajado_min int, add column tarde_min int not null default 0,
  add column recargo_nocturno_min int not null default 0, add column dominical_min int not null default 0,
  add column en_nomina boolean not null default false,
  add column corregida_por uuid, add column motivo_correccion text;
-- Una sola jornada abierta por persona: impide la doble entrada aunque lleguen dos marcaciones a la vez
create unique index asistencias_una_abierta on public.asistencias (empleado_id) where salida is null and estado <> 'sin_salida';
-- Una corrección siempre lleva motivo
alter table public.asistencias add constraint asistencias_correccion_con_motivo check (origen <> 'correccion' or (motivo_correccion is not null and length(trim(motivo_correccion)) > 0));
alter table public.asistencias add constraint asistencias_salida_despues check (salida is null or salida > entrada);

-- Intentos rechazados (PIN errado, fuera del área, GPS impreciso…), para revisar
create table public.intentos_marcacion (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid references public.sedes(id),
  empleado_id uuid references public.empleados(id) on delete cascade,
  motivo text not null,
  detalle text,
  distancia_m int,
  created_at timestamptz not null default now()
);

-- Horas extra detectadas al cerrar cada jornada; el administrador aprueba todo, una parte o rechaza.
-- Rechazar no borra el tiempo registrado: solo define cuánto se paga como extra.
create table public.horas_extra (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  asistencia_id uuid not null unique references public.asistencias(id) on delete cascade,
  fecha date not null,
  detectadas_min int not null check (detectadas_min > 0),
  diurna_min int not null default 0, nocturna_min int not null default 0, diurna_dom_min int not null default 0, nocturna_dom_min int not null default 0,
  aprobadas_min int,
  aprobado jsonb,                                  -- reparto de lo aprobado {extra_diurna_min, …}
  estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','parcial','rechazada')),
  decidido_por uuid,
  decidido_at timestamptz,
  nota text,
  en_nomina boolean not null default false,
  created_at timestamptz not null default now(),
  check (aprobadas_min is null or (aprobadas_min >= 0 and aprobadas_min <= detectadas_min)),
  check (estado = 'pendiente' or (decidido_at is not null and aprobadas_min is not null))
);

-- La nómina recibe las extras y recargos por tipo
alter table public.novedades_nomina drop constraint if exists novedades_nomina_tipo_check;
alter table public.novedades_nomina add constraint novedades_nomina_tipo_check check (tipo in ('vacaciones','incapacidad','licencia_remunerada','licencia_no_remunerada',
  'hora_extra','hora_extra_nocturna','hora_extra_dominical','hora_extra_nocturna_dominical','recargo_nocturno','recargo_dominical','bonificacion','descuento'));

do $$ declare r record; begin
  for r in select * from (values
    ('pos_turnos','pos'), ('pos_ventas','pos'),
    ('asistencia_config','asistencia'), ('horarios','asistencia'), ('horario_excepciones','asistencia'), ('intentos_marcacion','asistencia'), ('horas_extra','asistencia')
  ) as t(tabla, modulo) loop
    execute format('alter table public.%I enable row level security', r.tabla);
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L)) with check (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L))', r.tabla, r.modulo);
  end loop;
end $$;
