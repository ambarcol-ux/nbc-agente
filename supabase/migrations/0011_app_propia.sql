-- Empresa que conecta su WhatsApp con su propia app de Meta, en vez de la app de la plataforma.
-- El token y los identificadores del número siguen en negocios; aquí solo va lo necesario para validar su webhook.
create table public.whatsapp_app_propia (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  app_id text not null,
  app_secreto text not null,                  -- cifrado (lib/cifrado.ts)
  updated_at timestamptz not null default now()
);
-- Sin políticas: solo el servidor (service role) la lee y la escribe
alter table public.whatsapp_app_propia enable row level security;
revoke all on public.whatsapp_app_propia from anon, authenticated;
