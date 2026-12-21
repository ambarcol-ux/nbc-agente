-- Lotes y comisiones: venta de lotes por cuotas con vendedores a comisión.
-- Se apoya en lo que ya existe y solo crea lo que falta:
--   lote = producto del inventario · comprador = contacto del CRM · vendedor = aliado · promesa = contrato · pagos = abonos.
-- Necesita la 0004. No agrega columnas a negocios.

create table public.lotes_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  plantilla_id uuid references public.plantillas_contrato(id) on delete set null,  -- vacío = promesa base
  dias_separacion int not null default 8 check (dias_separacion between 1 and 90),
  plantilla_cuota text,                       -- plantilla de WhatsApp aprobada en Meta (5 variables)
  dias_antes int not null default 3 check (dias_antes between 0 and 15),
  dias_mora int not null default 7 check (dias_mora between 1 and 30),             -- cada cuánto se repite el aviso de mora
  periodicidad text not null default 'mensual' check (periodicidad in ('quincenal','mensual')),
  retencion_pct numeric not null default 0 check (retencion_pct between 0 and 100),
  updated_at timestamptz not null default now()
);

create table public.proyectos_lotes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  sede_id uuid not null references public.sedes(id),
  nombre text not null,
  ubicacion text,
  descripcion text,
  matricula text,                             -- matrícula inmobiliaria del predio
  notaria text,                               -- dónde se firma la escritura
  plano text,                                 -- imagen del plano (data URL reducida en el navegador)
  separacion numeric not null default 0 check (separacion >= 0),
  inicial_pct numeric not null default 30 check (inicial_pct between 0 and 100),
  cuotas_max int not null default 36 check (cuotas_max between 0 and 240),
  interes_mensual_pct numeric not null default 0 check (interes_mensual_pct between 0 and 5),
  publico boolean not null default true,
  created_at timestamptz not null default now(),
  unique (negocio_id, nombre)
);

-- Lo propio de un lote. Nombre, precio, foto y descripción viven en productos.
-- El estado (disponible, separado, vendido) no se guarda: sale de su venta vigente.
create table public.lotes (
  producto_id uuid primary key references public.productos(id) on delete cascade,
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  proyecto_id uuid not null references public.proyectos_lotes(id),
  manzana text not null default '',
  numero text not null,
  area_m2 numeric not null default 0 check (area_m2 >= 0),
  linderos text,
  matricula text,
  poligono jsonb,                             -- [[x,y],…] en porcentaje del plano; vacío = cuadrícula automática
  bloqueado boolean not null default false,
  created_at timestamptz not null default now(),
  unique (proyecto_id, manzana, numero)
);

create table public.ventas_lote (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  numero int not null,
  lote_id uuid not null references public.lotes(producto_id),
  contacto_id uuid references public.contactos(id) on delete set null,
  contrato_id uuid unique references public.contratos(id),
  venta_id uuid references public.ventas(id) on delete set null,   -- la venta que ve el CRM, desde que se confirma
  cliente_nombre text not null,
  precio_lista numeric not null check (precio_lista >= 0),
  descuento numeric not null default 0 check (descuento >= 0 and descuento <= precio_lista),
  precio numeric not null check (precio > 0),                       -- base de las comisiones
  total numeric not null check (total >= precio),                   -- lo que paga el cliente, con intereses
  interes_mensual_pct numeric not null default 0,
  fecha_escritura date,
  estado text not null default 'separada' check (estado in ('separada','activa','pagada','anulada')),
  separada_hasta date,
  motivo_anulacion text,
  anulada_at timestamptz,
  user_id uuid,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero),
  check (estado <> 'anulada' or length(trim(coalesce(motivo_anulacion, ''))) > 0)
);
-- Un lote no se puede separar ni vender dos veces, aunque dos vendedores lo intenten a la vez
create unique index ventas_lote_una_vigente on public.ventas_lote (lote_id) where estado <> 'anulada';

-- Plan de pagos. Cuánto lleva pagado cada cuota sale de los abonos del contrato, de la más vieja a la más nueva.
create table public.cuotas_lote (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  venta_id uuid not null references public.ventas_lote(id) on delete cascade,
  numero int not null,
  tipo text not null check (tipo in ('separacion','inicial','cuota')),
  vence date not null,
  valor numeric not null check (valor > 0),
  aviso_previo_at timestamptz,
  aviso_mora_at timestamptz,
  unique (venta_id, numero)
);
create index cuotas_lote_negocio on public.cuotas_lote (negocio_id, vence);

-- Reglas de comisión. Gana la más específica: vendedor + proyecto, vendedor, proyecto, general.
create table public.reglas_comision (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  proyecto_id uuid references public.proyectos_lotes(id) on delete cascade,
  aliado_id uuid references public.aliados(id) on delete cascade,
  tipo text not null default 'pct' check (tipo in ('pct','fijo')),
  valor numeric not null check (valor >= 0 and (tipo = 'fijo' or valor <= 100)),
  liberacion jsonb not null default '{"tipo":"proporcional"}',      -- proporcional | firma | hitos [{pagado, libera}]
  created_at timestamptz not null default now()
);
create unique index reglas_comision_unica on public.reglas_comision
  (negocio_id, coalesce(proyecto_id, '00000000-0000-0000-0000-000000000000'), coalesce(aliado_id, '00000000-0000-0000-0000-000000000000'));

-- Comisión de cada persona en cada venta. La regla queda copiada: cambiarla después no altera ventas ya hechas.
create table public.comisiones_lote (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  venta_id uuid not null references public.ventas_lote(id) on delete cascade,
  aliado_id uuid not null references public.aliados(id),
  valor numeric not null check (valor >= 0),
  detalle text,
  liberacion jsonb not null,
  created_at timestamptz not null default now(),
  unique (venta_id, aliado_id)
);

create table public.liquidaciones_comision (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  aliado_id uuid not null references public.aliados(id),
  hasta date not null,
  bruto numeric not null check (bruto > 0),
  retencion numeric not null default 0 check (retencion >= 0),
  neto numeric not null check (neto >= 0),
  estado text not null default 'pendiente' check (estado in ('pendiente','pagada','anulada')),
  metodo text,
  pagada_at timestamptz,
  created_at timestamptz not null default now()
);
-- Un solo corte por vendedor y fecha: la tarea diaria se puede repetir sin duplicar
create unique index liquidaciones_un_corte on public.liquidaciones_comision (aliado_id, hasta) where estado <> 'anulada';
create table public.liquidacion_items (
  liquidacion_id uuid not null references public.liquidaciones_comision(id) on delete cascade,
  comision_id uuid not null references public.comisiones_lote(id),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  valor numeric not null check (valor > 0),
  primary key (liquidacion_id, comision_id)
);

-- El enlace de pago de una cuota: al confirmarse, entra como abono del contrato
alter table public.cobros_chat add column venta_lote_id uuid references public.ventas_lote(id) on delete set null;

do $$ declare t text; begin
  foreach t in array array['lotes_config','proyectos_lotes','lotes','ventas_lote','cuotas_lote','reglas_comision','comisiones_lote','liquidaciones_comision','liquidacion_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, ''lotes'')) with check (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, ''lotes''))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
