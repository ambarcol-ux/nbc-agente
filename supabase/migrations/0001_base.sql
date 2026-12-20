-- Plataforma agente de ventas NBC: esquema base multicliente

-- Marca blanca: una agencia (NBC) con sus negocios clientes
create table public.agencias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  logo_url text,
  color_primario text not null default '#5B4BDB',
  color_secundario text not null default '#4535C2',
  dominio text unique,
  whatsapp_soporte text,
  created_at timestamptz not null default now()
);

create type public.plan_tipo as enum ('responde','vende','crece');
create type public.negocio_estado as enum ('formulario','configuracion','pruebas','activo','pausado');

create table public.negocios (
  id uuid primary key default gen_random_uuid(),
  agencia_id uuid not null references public.agencias(id),
  nombre text not null,
  sector text not null default 'general',
  plan public.plan_tipo not null default 'responde',
  estado public.negocio_estado not null default 'formulario',
  agente_nombre text not null default 'Asistente',
  agente_activo boolean not null default false,
  -- WhatsApp Cloud API
  waba_id text,
  phone_number_id text unique,
  wa_token text,              -- token de negocio (solo servidor; se lee con service role)
  wa_numero text,
  coexistencia boolean not null default false,
  -- Paso a humano
  humano_nombre text,
  humano_whatsapp text,
  horario_humano text,
  -- Ley 1581
  razon_social text,
  nit text,
  responsable_datos text,
  aviso_privacidad text,
  ultimo_mensaje_at timestamptz,
  created_at timestamptz not null default now()
);

create type public.rol_tipo as enum ('admin_agencia','dueno','equipo');
create table public.miembros (
  user_id uuid not null references auth.users(id) on delete cascade,
  agencia_id uuid references public.agencias(id),
  negocio_id uuid references public.negocios(id),
  rol public.rol_tipo not null,
  created_at timestamptz not null default now(),
  check (agencia_id is not null or negocio_id is not null)
);
create unique index miembros_unico on public.miembros (user_id, rol, coalesce(agencia_id, '00000000-0000-0000-0000-000000000000'), coalesce(negocio_id, '00000000-0000-0000-0000-000000000000'));

-- Instrucciones de neuroventas centralizadas (propiedad de NBC), con versiones
create table public.instrucciones_base (
  id uuid primary key default gen_random_uuid(),
  agencia_id uuid not null references public.agencias(id),
  version int not null,
  contenido text not null,
  activa boolean not null default false,
  created_at timestamptz not null default now(),
  unique (agencia_id, version)
);

-- Guiones por sector (restaurante, salud y estética, servicios, tienda)
create table public.plantillas_sector (
  id uuid primary key default gen_random_uuid(),
  agencia_id uuid not null references public.agencias(id),
  sector text not null,
  nombre text not null,
  guion text not null,
  objeciones jsonb not null default '[]',
  unique (agencia_id, sector)
);

-- Formulario de implementación (10 pasos, guarda avance)
create table public.formularios (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  datos jsonb not null default '{}',
  paso_actual int not null default 1,
  enviado_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Base de conocimiento
create type public.fuente_tipo as enum ('formulario','pdf','foto','enlace','texto','excel');
create table public.conocimiento (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo public.fuente_tipo not null,
  titulo text not null,
  archivo_path text,
  url text,
  contenido text,             -- texto extraído que usa el agente
  procesado boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.preguntas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  pregunta text not null,
  respuesta text,
  origen text not null default 'manual', -- manual | catalogo | formulario | aprendida
  aprobada boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.sin_respuesta (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  pregunta text not null,
  contacto_id uuid,
  respuesta text,
  resuelta_at timestamptz,
  created_at timestamptz not null default now()
);

-- 20 preguntas de prueba antes de activar
create table public.pruebas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  pregunta text not null,
  respuesta_agente text,
  aprobada boolean,
  comentario text,
  created_at timestamptz not null default now()
);

-- CRM
create type public.temperatura_tipo as enum ('frio','tibio','caliente');
create type public.etapa_tipo as enum ('nuevo','conversando','interesado','negociando','ganado','perdido');
create table public.contactos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  wa_id text not null,
  nombre text,
  temperatura public.temperatura_tipo not null default 'frio',
  etapa public.etapa_tipo not null default 'nuevo',
  en_humano boolean not null default false,
  motivo_humano text,
  origen text not null default 'organico',
  anuncio_id text,
  anuncio_titulo text,
  valor_venta numeric,
  notas text,
  consentimiento_at timestamptz,
  ultimo_mensaje_at timestamptz,
  created_at timestamptz not null default now(),
  unique (negocio_id, wa_id)
);

create table public.mensajes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  direccion text not null check (direccion in ('entrante','saliente')),
  autor text not null default 'cliente', -- cliente | agente | humano | sistema
  tipo text not null default 'texto',    -- texto | audio | imagen | documento
  texto text,
  media_id text,
  wa_message_id text unique,
  created_at timestamptz not null default now()
);
create index mensajes_contacto on public.mensajes (contacto_id, created_at);

-- Ley 1581: registro de autorización
create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  aviso_version text not null,
  aceptado boolean not null,
  evidencia text,             -- texto o botón con el que aceptó
  created_at timestamptz not null default now()
);

-- Medición de consumo por cliente
create table public.consumo (
  id bigserial primary key,
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  tipo text not null,         -- tokens_entrada | tokens_salida | voz_stt_seg | voz_tts_car | conversacion
  cantidad numeric not null,
  created_at timestamptz not null default now()
);
create index consumo_negocio on public.consumo (negocio_id, created_at);

create table public.reportes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  desde date not null,
  hasta date not null,
  indicadores jsonb not null,
  resumen text,
  enviado_at timestamptz,
  created_at timestamptz not null default now()
);

-- Soporte
create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid references public.negocios(id) on delete cascade,
  asunto text not null,
  detalle text,
  canal text not null default 'panel',
  prioridad text not null default 'normal', -- normal | critica
  estado text not null default 'abierto',   -- abierto | en_proceso | resuelto
  primera_respuesta_at timestamptz,
  resuelto_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.alertas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid references public.negocios(id) on delete cascade,
  tipo text not null,         -- cliente_caliente | agente_caido | cliente_nuevo | humano
  detalle text,
  atendida boolean not null default false,
  created_at timestamptz not null default now()
);

-- ===== Seguridad (RLS) =====
create or replace function public.es_admin_agencia(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from miembros m where m.user_id = auth.uid() and m.rol = 'admin_agencia' and m.agencia_id = a)
$$;
create or replace function public.puede_ver_negocio(n uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from miembros m where m.user_id = auth.uid() and m.negocio_id = n)
      or exists(select 1 from negocios g join miembros m on m.agencia_id = g.agencia_id
                where g.id = n and m.user_id = auth.uid() and m.rol = 'admin_agencia')
$$;

alter table public.agencias enable row level security;
alter table public.negocios enable row level security;
alter table public.miembros enable row level security;
alter table public.instrucciones_base enable row level security;
alter table public.plantillas_sector enable row level security;
alter table public.formularios enable row level security;
alter table public.conocimiento enable row level security;
alter table public.preguntas enable row level security;
alter table public.sin_respuesta enable row level security;
alter table public.pruebas enable row level security;
alter table public.contactos enable row level security;
alter table public.mensajes enable row level security;
alter table public.consentimientos enable row level security;
alter table public.consumo enable row level security;
alter table public.reportes enable row level security;
alter table public.tickets enable row level security;
alter table public.alertas enable row level security;

create policy agencias_ver on public.agencias for select using (
  public.es_admin_agencia(id) or exists(select 1 from negocios g join miembros m on m.negocio_id = g.id where g.agencia_id = agencias.id and m.user_id = auth.uid()));
create policy agencias_editar on public.agencias for update using (public.es_admin_agencia(id));
create policy miembros_ver on public.miembros for select using (user_id = auth.uid() or public.es_admin_agencia(agencia_id));

-- El token de WhatsApp no se expone: el cliente lee negocios por la vista segura
create policy negocios_ver on public.negocios for select using (public.puede_ver_negocio(id));
create policy negocios_admin on public.negocios for all using (public.es_admin_agencia(agencia_id)) with check (public.es_admin_agencia(agencia_id));
revoke select (wa_token) on public.negocios from authenticated, anon;

-- La metodología solo la ve y edita NBC
create policy instr_admin on public.instrucciones_base for all using (public.es_admin_agencia(agencia_id)) with check (public.es_admin_agencia(agencia_id));
create policy plant_admin on public.plantillas_sector for all using (public.es_admin_agencia(agencia_id)) with check (public.es_admin_agencia(agencia_id));

do $$ declare t text; begin
  foreach t in array array['formularios','conocimiento','preguntas','sin_respuesta','pruebas','contactos','mensajes','consentimientos','reportes','tickets','alertas'] loop
    execute format('create policy %1$s_rw on public.%1$s for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id))', t);
  end loop;
end $$;
create policy consumo_ver on public.consumo for select using (public.puede_ver_negocio(negocio_id));

-- Archivos de la base de conocimiento (privado)
insert into storage.buckets (id, name, public) values ('conocimiento','conocimiento', false) on conflict do nothing;
create policy conocimiento_archivos on storage.objects for all
  using (bucket_id = 'conocimiento' and public.puede_ver_negocio(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'conocimiento' and public.puede_ver_negocio(((storage.foldername(name))[1])::uuid));

-- Ventas cerradas (por el agente o por una persona)
create table public.ventas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  valor numeric not null default 0,
  por text not null default 'agente' check (por in ('agente','humano')),
  recuperada boolean not null default false, -- llegó gracias al seguimiento automático
  created_at timestamptz not null default now()
);
alter table public.ventas enable row level security;
create policy ventas_rw on public.ventas for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id));
create index ventas_negocio on public.ventas (negocio_id, created_at);

-- Pauta (plan Crece, solo lectura) y seguimiento automático (Vende y Crece)
alter table public.negocios add column meta_ads_cuenta text, add column meta_ads_token text,
  add column plantilla_seguimiento text, add column plantilla_reporte text;
revoke select (meta_ads_token) on public.negocios from authenticated, anon;

-- Autorización comercial aparte y opcional (como en el ERP Ámbar)
alter table public.contactos add column comercial boolean; -- null = no ha respondido
alter table public.consentimientos add column tipo text not null default 'tratamiento' check (tipo in ('tratamiento','comercial'));
