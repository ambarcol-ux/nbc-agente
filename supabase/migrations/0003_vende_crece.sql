-- Vende y Crece: Instagram y Messenger, agenda, pagos, remarketing, equipo, cobro a clientes, finanzas de la alianza.

-- Canales: el mismo contacto puede llegar por WhatsApp, Instagram o Messenger
alter table public.contactos add column canal text not null default 'whatsapp' check (canal in ('whatsapp','instagram','messenger')),
  add column ctwa_clid text, add column asignado_a uuid references auth.users(id), add column fecha_cita timestamptz;
alter table public.contactos drop constraint contactos_negocio_id_wa_id_key;
create unique index contactos_canal_unico on public.contactos (negocio_id, canal, wa_id);

alter table public.negocios
  add column fb_page_id text unique, add column ig_id text unique, add column page_token text,
  add column google_refresh_token text, add column google_calendario text default 'primary',
  add column agenda jsonb not null default '{"duracion_min":60,"dias":[1,2,3,4,5,6],"desde":"09:00","hasta":"18:00"}',
  add column pasarela text check (pasarela in ('wompi','bold','mercadopago')), add column pasarela_llave text, add column pasarela_secreto text,
  add column dueno_whatsapp text, add column pausado_por_cartera boolean not null default false;
revoke select (page_token, google_refresh_token, pasarela_llave, pasarela_secreto) on public.negocios from authenticated, anon;

-- Citas agendadas en el chat
create table public.citas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  servicio text,
  inicio timestamptz not null,
  fin timestamptz not null,
  google_evento_id text,
  estado text not null default 'agendada' check (estado in ('agendada','cancelada','asistio','no_asistio')),
  created_at timestamptz not null default now()
);

-- Enlaces de pago enviados en el chat
create table public.cobros_chat (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  pasarela text not null,
  referencia text not null unique,
  valor numeric not null,
  descripcion text,
  url text,
  estado text not null default 'pendiente' check (estado in ('pendiente','pagado','rechazado','vencido')),
  pagado_at timestamptz,
  created_at timestamptz not null default now()
);

-- Remarketing por etapa (plantillas aprobadas, solo a quien autorizó lo comercial)
create table public.campanas (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  nombre text not null,
  plantilla text not null,
  filtro jsonb not null default '{}',   -- {etapas:[], temperaturas:[], dias_sin_hablar:n}
  enviados int not null default 0,
  respondieron int not null default 0,
  enviada_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.mensajes add column campana_id uuid references public.campanas(id);

-- Equipo del negocio: invitaciones pendientes
create table public.invitaciones (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  correo text not null,
  created_at timestamptz not null default now(),
  unique (negocio_id, correo)
);

-- Cobro recurrente de NBC a sus clientes (implementación y mensualidad)
create table public.facturas_nbc (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  concepto text not null check (concepto in ('implementacion','mensualidad','extras')),
  periodo date not null,
  valor numeric not null,         -- antes de IVA
  iva numeric not null,
  referencia text not null unique,
  url text,
  estado text not null default 'pendiente' check (estado in ('pendiente','pagada','vencida','anulada')),
  vence date not null,
  pagada_at timestamptz,
  created_at timestamptz not null default now(),
  unique (negocio_id, concepto, periodo)
);

-- Clientes grandes referidos al software del aliado tecnológico (comisión sugerida 20 % + 15 %)
create table public.referidos (
  id uuid primary key default gen_random_uuid(),
  agencia_id uuid not null references public.agencias(id),
  empresa text not null,
  contacto text,
  estado text not null default 'referido' check (estado in ('referido','en_negociacion','cerrado','perdido')),
  implementacion numeric, mensualidad numeric,
  pct_implementacion numeric not null default 20, pct_mensualidad numeric not null default 15,
  notas text,
  created_at timestamptz not null default now()
);

-- Centro de ayuda (videos cortos)
alter table public.agencias add column videos jsonb not null default '[]', add column fondo_pauta_pct numeric not null default 10;

alter table public.citas enable row level security;
alter table public.cobros_chat enable row level security;
alter table public.campanas enable row level security;
alter table public.invitaciones enable row level security;
alter table public.facturas_nbc enable row level security;
alter table public.referidos enable row level security;
do $$ declare t text; begin
  foreach t in array array['citas','cobros_chat','campanas','invitaciones'] loop
    execute format('create policy %1$s_rw on public.%1$s for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id))', t);
  end loop;
end $$;
create policy facturas_ver on public.facturas_nbc for select using (public.puede_ver_negocio(negocio_id));
create policy facturas_admin on public.facturas_nbc for all using (exists(select 1 from negocios g where g.id = negocio_id and public.es_admin_agencia(g.agencia_id)));
create policy referidos_admin on public.referidos for all using (public.es_admin_agencia(agencia_id)) with check (public.es_admin_agencia(agencia_id));
-- El dueño ve a su equipo
create policy miembros_equipo on public.miembros for select using (negocio_id is not null and public.puede_ver_negocio(negocio_id));
