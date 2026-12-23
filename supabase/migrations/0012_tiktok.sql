-- TikTok: mensajes directos con la Business Messaging API.
-- Las claves van cifradas y en su propia tabla: solo el servidor (service_role) la lee o la escribe.
create table if not exists public.tiktok_cuentas (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  business_id text not null unique,          -- open_id de la cuenta en nuestra app de TikTok
  usuario text,
  acceso_cifrado text not null,              -- vence cada día
  renovacion_cifrada text not null,          -- vence al año: después hay que volver a conectar
  acceso_vence_at timestamptz not null,
  renovacion_vence_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tiktok_cuentas enable row level security;
revoke all on public.tiktok_cuentas from anon, authenticated;

-- En TikTok el identificador del contacto (wa_id) es el id de la conversación, que es a donde se responde
alter table public.contactos drop constraint if exists contactos_canal_check;
alter table public.contactos add constraint contactos_canal_check check (canal in ('whatsapp','instagram','messenger','tiktok'));
