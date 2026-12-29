-- Alquiler de artículos, varios catálogos públicos y facturación electrónica con MATIAS API.
-- Se apoya en lo que ya existe: artículo = producto del inventario · fechas ocupadas = reservas_articulo · contrato y firma = contratos.
-- Necesita la 0004 y la 0008. No agrega columnas a negocios.

-- ===== Datos y fotos de cada artículo =====
alter table public.productos
  add column talla text,
  add column color text,
  add column coleccion text,
  add column fotos jsonb not null default '[]';      -- más fotos (enlaces); la principal sigue en foto_url

-- Fotos de los artículos: se ven sin iniciar sesión (salen en el catálogo) y solo las cambia el negocio dueño de la carpeta
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('catalogo', 'catalogo', true, 1048576, array['image/jpeg']) on conflict (id) do nothing;
create policy catalogo_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'catalogo' and public.puede_ver_negocio(((storage.foldername(name))[1])::uuid) and public.modulo_activo(((storage.foldername(name))[1])::uuid, 'inventario'));
create policy catalogo_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'catalogo' and public.puede_ver_negocio(((storage.foldername(name))[1])::uuid) and public.modulo_activo(((storage.foldername(name))[1])::uuid, 'inventario'));

-- ===== Alquiler =====
create table public.alquiler_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  dias_antes int not null default 1 check (dias_antes between 0 and 30),            -- se aparta desde estos días antes de la entrega
  dias_lavanderia int not null default 2 check (dias_lavanderia between 0 and 30),  -- no se ofrece hasta estos días después de la devolución
  multa_dia numeric not null default 0 check (multa_dia >= 0),
  garantia numeric not null default 0 check (garantia >= 0),                        -- depósito sugerido
  plantilla_id uuid references public.plantillas_contrato(id) on delete set null,   -- vacío = contrato base de alquiler
  updated_at timestamptz not null default now()
);

create table public.alquileres (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  numero int not null,
  sede_id uuid not null references public.sedes(id),
  contacto_id uuid references public.contactos(id) on delete set null,
  contrato_id uuid unique references public.contratos(id) on delete set null,
  cliente_nombre text not null,
  cliente_documento text,
  cliente_telefono text,
  cliente_correo text,
  ocasion text,
  fecha_evento date not null,
  entrega date not null,
  devolucion date not null,
  valor numeric not null default 0 check (valor >= 0),
  garantia numeric not null default 0 check (garantia >= 0),       -- lo que debe dejar; lo recibido sale de alquiler_pagos
  medidas text,
  arreglos text,
  arreglos_estado text not null default 'ninguno' check (arreglos_estado in ('ninguno','pendiente','listo')),
  nota text,
  estado text not null default 'reservado' check (estado in ('reservado','entregado','devuelto','cancelado')),
  entregado_at timestamptz,
  recibe_nombre text,
  recibe_documento text,
  entrega_nota text,
  entrega_firma text,                                              -- firma de quien recibe (data URL)
  devuelto_el date,
  devolucion_nota text,
  multa numeric not null default 0 check (multa >= 0),
  dano numeric not null default 0 check (dano >= 0),
  motivo_cancelacion text,
  user_id uuid,
  created_at timestamptz not null default now(),
  unique (negocio_id, numero),
  check (entrega <= devolucion)
);
create index alquileres_fechas on public.alquileres (negocio_id, estado, entrega);

-- Todo el dinero de un alquiler. La garantía no es un ingreso: es plata del cliente mientras no se le descuente algo.
create table public.alquiler_pagos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  alquiler_id uuid not null references public.alquileres(id) on delete cascade,
  tipo text not null check (tipo in ('abono','garantia','garantia_devuelta')),
  valor numeric not null check (valor > 0),
  metodo text not null default 'efectivo',
  fecha date not null default ((now() at time zone 'America/Bogota')::date),
  nota text,
  created_at timestamptz not null default now()
);
create index alquiler_pagos_de on public.alquiler_pagos (alquiler_id);

alter table public.reservas_articulo add column alquiler_id uuid references public.alquileres(id) on delete cascade, add column precio numeric;
create index reservas_articulo_alquiler on public.reservas_articulo (alquiler_id);
alter table public.reservas_articulo drop constraint reservas_articulo_estado_check;
alter table public.reservas_articulo add constraint reservas_articulo_estado_check check (estado in ('reservado','entregado','lavanderia','devuelto','cancelado'));

-- Una unidad no se aparta dos veces para las mismas fechas, aunque dos personas lo intenten a la vez.
-- Solo revisa al apartar o al cambiar fechas de un apartado: una devolución tarde nunca se bloquea.
create or replace function public.revisar_reserva_articulo() returns trigger language plpgsql set search_path = public as $$
declare total numeric; ocupado numeric; hoy date := (now() at time zone 'America/Bogota')::date;
begin
  if new.estado <> 'reservado' then return new; end if;
  if tg_op = 'UPDATE' and old.estado = 'reservado' and old.producto_id = new.producto_id and old.sede_id = new.sede_id
     and old.desde = new.desde and old.hasta = new.hasta and old.cantidad = new.cantidad then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(new.producto_id::text || new.sede_id::text, 0));
  select coalesce(sum(cantidad - en_mantenimiento), 0) into total from existencias where producto_id = new.producto_id and sede_id = new.sede_id;
  select coalesce(sum(cantidad), 0) into ocupado from reservas_articulo r
   where r.producto_id = new.producto_id and r.sede_id = new.sede_id and r.id <> new.id and r.estado in ('reservado','entregado','lavanderia')
     and r.desde <= new.hasta and (case when r.estado = 'reservado' then r.hasta else greatest(r.hasta, hoy) end) >= new.desde;
  if total - ocupado < new.cantidad then raise exception 'SIN_CUPO: no hay unidades libres en esas fechas'; end if;
  return new;
end $$;
create trigger reservas_articulo_cupo before insert or update on public.reservas_articulo for each row execute function public.revisar_reserva_articulo();

-- ===== Catálogos =====
create table public.catalogos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  token text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),   -- va en el enlace público
  nombre text not null,
  descripcion text,
  categorias text[] not null default '{}',      -- vacío = todas
  colecciones text[] not null default '{}',     -- vacío = todas
  modo text check (modo in ('venta','alquiler','servicio')),
  sede_id uuid references public.sedes(id) on delete cascade,
  con_precios boolean not null default true,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
create index catalogos_negocio on public.catalogos (negocio_id);

-- ===== Facturación con MATIAS API =====
alter table public.documentos_electronicos
  add column proveedor text not null default 'siigo' check (proveedor in ('siigo','matias')),
  add column tercero_tipo text not null default 'cedula' check (tercero_tipo in ('cedula','nit')),
  add column alquiler_id uuid references public.alquileres(id) on delete set null,
  add column pdf_url text,
  add column qr_url text;
alter table public.documentos_electronicos drop constraint documentos_electronicos_estado_check;
alter table public.documentos_electronicos add constraint documentos_electronicos_estado_check
  check (estado in ('borrador','enviando','por_confirmar','enviado','aceptado','rechazado','error'));

-- La llena el equipo de la plataforma en la implementación. Sin políticas: solo el servidor.
create table public.matias_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  activo boolean not null default false,
  ambiente text not null default 'pruebas' check (ambiente in ('pruebas','produccion')),
  token text,                                   -- cifrado; vacío = token general de la plataforma (MATIAS_TOKEN)
  token_vence date,
  empresa_uuid text,                            -- subcuenta de la empresa en MATIAS
  resolucion text not null,
  prefijo text not null default '',
  desde int not null check (desde > 0),
  hasta int not null,
  siguiente int not null,
  resolucion_vence date,
  nota_resolucion text,
  nota_prefijo text not null default 'NC',
  nota_siguiente int not null default 1 check (nota_siguiente > 0),
  certificado_vence date,                       -- firma digital ante la DIAN
  cupo_mes int check (cupo_mes > 0),            -- vacío = sin tope
  updated_at timestamptz not null default now(),
  check (hasta >= desde and siguiente >= desde)
);
-- Número que tomó cada documento. Un reintento usa el mismo número, así la DIAN no recibe la factura dos veces.
create table public.matias_envios (
  documento_id uuid primary key references public.documentos_electronicos(id) on delete no action,   -- un documento con número no se borra
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nota boolean not null default false,
  prefijo text not null,
  consecutivo int not null,
  intento_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (negocio_id, nota, prefijo, consecutivo)
);

create or replace function public.matias_tomar_numero(p_negocio uuid, p_documento uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c matias_config; d documentos_electronicos; e matias_envios; es_nota boolean; usados int; hoy date := (now() at time zone 'America/Bogota')::date;
begin
  select * into c from matias_config where negocio_id = p_negocio for update;
  if not found or not c.activo then return jsonb_build_object('error', 'La facturación con MATIAS no está activa'); end if;
  select * into d from documentos_electronicos where id = p_documento and negocio_id = p_negocio for update;
  if not found or d.tipo not in ('factura','nota_credito') then return jsonb_build_object('error', 'Ese documento no se envía por MATIAS'); end if;
  select * into e from matias_envios where documento_id = p_documento;
  if d.estado not in ('borrador','error','rechazado','por_confirmar') and not (d.estado = 'enviando' and e.intento_at < now() - interval '2 minutes') then
    return jsonb_build_object('error', 'Ese documento ya se envió o se está enviando');
  end if;
  es_nota := d.tipo = 'nota_credito';
  if e.documento_id is null then
    if c.cupo_mes is not null then
      select count(*) into usados from matias_envios where negocio_id = p_negocio and (created_at at time zone 'America/Bogota')::date >= date_trunc('month', hoy)::date;
      if usados >= c.cupo_mes then return jsonb_build_object('error', 'Ya usaste los ' || c.cupo_mes || ' documentos de este mes'); end if;
    end if;
    if es_nota then
      insert into matias_envios (documento_id, negocio_id, nota, prefijo, consecutivo) values (p_documento, p_negocio, true, c.nota_prefijo, c.nota_siguiente) returning * into e;
      update matias_config set nota_siguiente = nota_siguiente + 1 where negocio_id = p_negocio;
    else
      if c.siguiente > c.hasta then return jsonb_build_object('error', 'Se acabaron los números de la resolución'); end if;
      if c.resolucion_vence is not null and c.resolucion_vence < hoy then return jsonb_build_object('error', 'La resolución de facturación está vencida'); end if;
      insert into matias_envios (documento_id, negocio_id, prefijo, consecutivo) values (p_documento, p_negocio, c.prefijo, c.siguiente) returning * into e;
      update matias_config set siguiente = siguiente + 1 where negocio_id = p_negocio;
    end if;
  else
    update matias_envios set intento_at = now() where documento_id = p_documento;
  end if;
  update documentos_electronicos set estado = 'enviando', proveedor = 'matias', numero = e.prefijo || e.consecutivo, error = null, enviado_at = coalesce(enviado_at, now()) where id = p_documento;
  return jsonb_build_object('prefijo', e.prefijo, 'consecutivo', e.consecutivo);
end $$;
revoke execute on function public.matias_tomar_numero(uuid, uuid) from public, anon, authenticated;
grant execute on function public.matias_tomar_numero(uuid, uuid) to service_role;

-- ===== Permisos =====
do $$ declare r record; begin
  for r in select * from (values ('alquiler_config','alquiler'), ('alquileres','alquiler'), ('alquiler_pagos','alquiler'), ('catalogos','catalogos')) as t(tabla, modulo) loop
    execute format('alter table public.%I enable row level security', r.tabla);
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L)) with check (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, %2$L))', r.tabla, r.modulo);
    execute format('revoke all on public.%I from anon', r.tabla);
  end loop;
end $$;
alter table public.matias_config enable row level security;   -- sin políticas: solo el servidor
alter table public.matias_envios enable row level security;
revoke all on public.matias_config, public.matias_envios from anon, authenticated;
