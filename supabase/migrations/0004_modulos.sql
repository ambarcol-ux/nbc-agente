-- Dos planes (Responde y Crece) + módulos que se activan por negocio. Todo multiempresa: cada fila lleva negocio_id
-- y la ve solo quien puede ver ese negocio y tiene el módulo activo.

-- ===== Planes =====
-- "vende" deja de venderse. Quien lo tenía pasa a Responde con los módulos que traía Vende, para no perder nada.
-- (El valor queda en el enum porque Postgres no permite quitarlo; la app ya no lo ofrece.)
create table public.negocio_modulos (
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  modulo text not null,
  activo boolean not null default true,
  precio_mensual numeric,          -- vacío = precio de lista; se usa para "producción a la medida" (cotización)
  precio_implementacion numeric,
  desde date not null default current_date,
  created_at timestamptz not null default now(),
  primary key (negocio_id, modulo)
);
insert into public.negocio_modulos (negocio_id, modulo)
  select id, m from public.negocios, unnest(array['remarketing','pagos','alertas','agenda']) m where plan = 'vende'
  on conflict do nothing;
insert into public.negocio_modulos (negocio_id, modulo)
  select id, m from public.negocios, unnest(array['remarketing','pagos','alertas','pauta']) m where plan = 'crece'
  on conflict do nothing;
update public.negocios set plan = 'responde' where plan = 'vende';

create or replace function public.modulo_activo(n uuid, m text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from negocio_modulos x where x.negocio_id = n and x.modulo = m and x.activo)
      or exists(select 1 from negocios g where g.id = n and g.plan = 'crece' and m in ('inventario','agenda'))
$$;

alter table public.negocio_modulos enable row level security;
create policy negocio_modulos_ver on public.negocio_modulos for select using (public.puede_ver_negocio(negocio_id));
create policy negocio_modulos_admin on public.negocio_modulos for all
  using (exists(select 1 from negocios g where g.id = negocio_id and public.es_admin_agencia(g.agencia_id)))
  with check (exists(select 1 from negocios g where g.id = negocio_id and public.es_admin_agencia(g.agencia_id)));

-- Solicitudes de módulos desde el panel del negocio (las activa NBC)
create table public.solicitudes_modulo (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  modulo text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','activado','rechazado')),
  created_at timestamptz not null default now()
);
alter table public.solicitudes_modulo enable row level security;
create policy solicitudes_modulo_rw on public.solicitudes_modulo for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id));

-- ===== Sedes (la primera viene con el plan; cada adicional se cobra) =====
create table public.sedes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  direccion text,
  telefono text,
  principal boolean not null default false,
  activa boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.sedes (negocio_id, nombre, principal) select id, 'Principal', true from public.negocios;
alter table public.sedes enable row level security;
create policy sedes_rw on public.sedes for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id));

-- Cobro: una mensualidad con el detalle (plan, módulos, sedes) y una implementación por módulo
alter table public.facturas_nbc add column clave text not null default '', add column detalle jsonb;
alter table public.facturas_nbc drop constraint facturas_nbc_negocio_id_concepto_periodo_key;
alter table public.facturas_nbc drop constraint facturas_nbc_concepto_check;
alter table public.facturas_nbc add constraint facturas_nbc_concepto_check check (concepto in ('implementacion','mensualidad','extras','modulo'));
create unique index facturas_nbc_unica on public.facturas_nbc (negocio_id, concepto, periodo, clave);

-- ===== Inventario y disponibilidad =====
create table public.productos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  sku text,
  categoria text,
  descripcion text,
  modo text not null default 'venta' check (modo in ('venta','alquiler','servicio')),
  precio numeric not null default 0,       -- venta o valor del alquiler por evento
  costo numeric not null default 0,
  stock_minimo int not null default 0,
  foto_url text,
  publico boolean not null default true,   -- sale en el catálogo público y la IA lo ofrece
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (negocio_id, sku)
);
create table public.existencias (
  producto_id uuid not null references public.productos(id) on delete cascade,
  sede_id uuid not null references public.sedes(id) on delete cascade,
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  cantidad numeric not null default 0,
  en_mantenimiento numeric not null default 0,
  primary key (producto_id, sede_id)
);
create table public.movimientos_inventario (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  producto_id uuid not null references public.productos(id) on delete cascade,
  sede_id uuid not null references public.sedes(id),
  sede_destino_id uuid references public.sedes(id),
  tipo text not null check (tipo in ('entrada','salida','traslado','ajuste','a_mantenimiento','de_mantenimiento')),
  cantidad numeric not null,
  nota text,
  origen text,               -- manual | compra | venta | contrato
  user_id uuid,
  created_at timestamptz not null default now()
);
-- Agenda de cada artículo (alquiler o apartado): bloquea la disponibilidad entre dos fechas
create table public.reservas_articulo (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  producto_id uuid not null references public.productos(id) on delete cascade,
  sede_id uuid not null references public.sedes(id),
  contacto_id uuid references public.contactos(id) on delete set null,
  cliente text,
  desde date not null,
  hasta date not null,
  cantidad numeric not null default 1,
  estado text not null default 'reservado' check (estado in ('reservado','entregado','devuelto','cancelado')),
  contrato_id uuid,
  created_at timestamptz not null default now(),
  check (hasta >= desde)
);

-- ===== Agenda y citas =====
create table public.servicios (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  duracion_min int not null default 60,
  precio numeric,
  primera_visita boolean not null default false,  -- valoración o primera cita
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.citas
  add column sede_id uuid references public.sedes(id),
  add column servicio_id uuid references public.servicios(id),
  add column primera_visita boolean not null default false,
  add column codigo_llegada text unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 16),
  add column llegada_at timestamptz,
  add column recordatorio_at timestamptz,
  add column origen text not null default 'chat';   -- chat | en_linea | panel
alter table public.negocios add column plantilla_recordatorio text;

-- ===== Contratos y firma =====
create table public.plantillas_contrato (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  cuerpo text not null,                 -- con variables {{cliente}}, {{documento}}, {{valor}}, {{fecha}}, {{detalle}}, {{negocio}}
  clausulas jsonb not null default '[]',-- [{titulo, texto}] editables por contrato
  created_at timestamptz not null default now()
);
create table public.contratos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  numero int not null,
  sede_id uuid references public.sedes(id),
  contacto_id uuid references public.contactos(id) on delete set null,
  plantilla_id uuid references public.plantillas_contrato(id) on delete set null,
  cliente_nombre text not null,
  cliente_documento text,
  cliente_telefono text,
  cliente_correo text,
  detalle text,
  valor numeric not null default 0,
  cuerpo text not null,                 -- texto final con las variables ya puestas
  clausulas jsonb not null default '[]',
  estado text not null default 'borrador' check (estado in ('borrador','enviado','firmado','anulado')),
  token_firma text not null unique default replace(gen_random_uuid()::text, '-', ''),
  firma_png text,                        -- imagen de la firma (data URL)
  firmado_at timestamptz,
  firmado_ip text,
  firmado_agente text,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero)
);
alter table public.reservas_articulo add constraint reservas_contrato_fk foreign key (contrato_id) references public.contratos(id) on delete set null;
create table public.abonos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contrato_id uuid not null references public.contratos(id) on delete cascade,
  valor numeric not null check (valor > 0),
  metodo text not null default 'efectivo',
  fecha date not null default current_date,
  nota text,
  created_at timestamptz not null default now()
);
create table public.historial_contrato (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contrato_id uuid not null references public.contratos(id) on delete cascade,
  evento text not null,
  detalle text,
  created_at timestamptz not null default now()
);

-- ===== Caja y finanzas =====
create table public.cuentas_bancarias (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  banco text,
  numero text,
  saldo_inicial numeric not null default 0,
  created_at timestamptz not null default now()
);
create table public.movimientos_caja (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid references public.sedes(id),
  tipo text not null check (tipo in ('ingreso','gasto','deposito')),
  categoria text not null default 'general',
  valor numeric not null check (valor > 0),
  metodo text not null default 'efectivo' check (metodo in ('efectivo','transferencia','tarjeta','otro')),
  cuenta_id uuid references public.cuentas_bancarias(id) on delete set null,
  fecha date not null default current_date,
  descripcion text,
  origen text not null default 'manual',     -- manual | abono | venta | compra | nomina | cobro_chat
  origen_id uuid,
  conciliado boolean not null default false,
  cierre_id uuid,
  created_at timestamptz not null default now()
);
create index movimientos_caja_fecha on public.movimientos_caja (negocio_id, fecha);
create table public.cierres_caja (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid references public.sedes(id),
  fecha date not null,
  esperado numeric not null,
  contado numeric not null,
  diferencia numeric not null,
  nota text,
  user_id uuid,
  created_at timestamptz not null default now()
);

-- ===== Facturación electrónica (Siigo) =====
-- Credenciales: solo las lee el servidor (sin políticas para usuarios)
create table public.siigo_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  usuario text not null,
  llave text not null,
  documento_factura int, documento_recibo int, documento_nota int, documento_soporte int,
  impuesto_iva int, forma_pago int, vendedor int,
  updated_at timestamptz not null default now()
);
create table public.documentos_electronicos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('factura','recibo','anticipo','nota_credito','documento_soporte')),
  contrato_id uuid references public.contratos(id) on delete set null,
  referencia_id uuid references public.documentos_electronicos(id),   -- factura que corrige la nota crédito
  tercero_nombre text not null,
  tercero_documento text not null,
  tercero_correo text,
  items jsonb not null default '[]',     -- [{codigo, descripcion, cantidad, precio, iva}]
  total numeric not null default 0,
  estado text not null default 'borrador' check (estado in ('borrador','enviado','aceptado','rechazado','error')),
  siigo_id text, numero text, cufe text, error text,
  enviado_at timestamptz,
  created_at timestamptz not null default now()
);

-- ===== Personas =====
create table public.empleados (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid references public.sedes(id),
  nombre text not null,
  documento text,
  cargo text,
  telefono text,
  correo text,
  salario numeric not null default 0,
  tipo_contrato text not null default 'indefinido' check (tipo_contrato in ('indefinido','fijo','obra','aprendizaje','prestacion')),
  inicio date not null default current_date,
  fin date,
  activo boolean not null default true,
  pin text,                                 -- para marcar asistencia
  created_at timestamptz not null default now()
);
create table public.asistencias (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  entrada timestamptz not null default now(),
  salida timestamptz,
  created_at timestamptz not null default now()
);
create table public.novedades_nomina (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  tipo text not null check (tipo in ('vacaciones','incapacidad','licencia_remunerada','licencia_no_remunerada','hora_extra','recargo_nocturno','bonificacion','descuento')),
  desde date, hasta date,
  dias numeric, horas numeric, valor numeric,
  nota text,
  created_at timestamptz not null default now()
);
create table public.nominas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  inicio date not null,
  fin date not null,
  estado text not null default 'borrador' check (estado in ('borrador','pagada')),
  total numeric not null default 0,
  detalle jsonb not null default '[]',
  pagada_at timestamptz,
  created_at timestamptz not null default now(),
  unique (negocio_id, inicio, fin)
);

-- ===== Tablero gerencial =====
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid references public.sedes(id) on delete cascade,
  mes date not null,                    -- primer día del mes
  ventas numeric not null default 0,
  clientes int not null default 0,
  unique (negocio_id, sede_id, mes)
);
alter table public.contactos add column sede_id uuid references public.sedes(id);
alter table public.ventas add column sede_id uuid references public.sedes(id);

-- ===== Marketing con IA =====
create table public.piezas_marketing (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null check (tipo in ('post','historia','reel','correo','promocion','informe_anuncios')),
  tema text not null,
  contenido text not null,
  costo_usd numeric not null default 0,
  created_at timestamptz not null default now()
);

-- ===== Proveedores y compras =====
create table public.proveedores (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  nit text,
  contacto text,
  telefono text,
  correo text,
  token_portal text not null unique default replace(gen_random_uuid()::text, '-', ''),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.compras (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  proveedor_id uuid not null references public.proveedores(id) on delete cascade,
  sede_id uuid references public.sedes(id),
  numero int not null,
  items jsonb not null default '[]',     -- [{producto_id, nombre, cantidad, costo}]
  total numeric not null default 0,
  pagado numeric not null default 0,
  estado text not null default 'pedida' check (estado in ('pedida','recibida','anulada')),
  fecha date not null default current_date,
  vence date,
  recibida_at timestamptz,
  nota text,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero)
);
create table public.pagos_proveedor (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  compra_id uuid not null references public.compras(id) on delete cascade,
  valor numeric not null check (valor > 0),
  metodo text not null default 'transferencia',
  fecha date not null default current_date,
  created_at timestamptz not null default now()
);

-- ===== Aliados y referidos =====
create table public.aliados (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  telefono text,
  correo text,
  codigo text not null,
  descuento_pct numeric not null default 0,
  comision_pct numeric not null default 10,
  token_portal text not null unique default replace(gen_random_uuid()::text, '-', ''),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (negocio_id, codigo)
);
create table public.referidos_aliado (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  aliado_id uuid not null references public.aliados(id) on delete cascade,
  contacto_id uuid references public.contactos(id) on delete set null,
  cliente text,
  valor_venta numeric not null default 0,
  comision numeric not null default 0,
  estado text not null default 'referido' check (estado in ('referido','compro','comision_pagada')),
  created_at timestamptz not null default now(),
  unique (aliado_id, contacto_id)
);
alter table public.contactos add column aliado_id uuid references public.aliados(id) on delete set null;

-- ===== Producción a la medida =====
alter table public.negocios add column etapas_produccion jsonb not null default '["Recibido","En proceso","Control de calidad","Listo","Entregado"]';
create table public.ordenes_trabajo (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  numero int not null,
  sede_id uuid references public.sedes(id),
  contacto_id uuid references public.contactos(id) on delete set null,
  contrato_id uuid references public.contratos(id) on delete set null,
  cliente text not null,
  descripcion text not null,
  etapa text not null default 'Recibido',
  responsable text,
  entrega date,
  valor numeric not null default 0,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero)
);

-- ===== Seguridad: cada tabla de un módulo exige ver el negocio Y tener el módulo activo =====
do $$ declare r record; begin
  for r in select * from (values
    ('productos','inventario'), ('existencias','inventario'), ('movimientos_inventario','inventario'), ('reservas_articulo','inventario'),
    ('servicios','agenda'),
    ('plantillas_contrato','contratos'), ('contratos','contratos'), ('abonos','contratos'), ('historial_contrato','contratos'),
    ('cuentas_bancarias','caja'), ('movimientos_caja','caja'), ('cierres_caja','caja'),
    ('documentos_electronicos','facturacion'),
    ('empleados','personas'), ('asistencias','personas'), ('novedades_nomina','personas'), ('nominas','personas'),
    ('metas','gerencial'),
    ('piezas_marketing','marketing'),
    ('proveedores','proveedores'), ('compras','proveedores'), ('pagos_proveedor','proveedores'),
    ('aliados','aliados'), ('referidos_aliado','aliados'),
    ('ordenes_trabajo','produccion')
  ) as t(tabla, modulo) loop
    execute format('alter table public.%I enable row level security', r.tabla);
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L)) with check (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L))', r.tabla, r.modulo);
  end loop;
end $$;
alter table public.siigo_config enable row level security;  -- sin políticas: solo el servidor
