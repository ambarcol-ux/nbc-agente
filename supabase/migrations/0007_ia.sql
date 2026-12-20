-- Control completo de la IA (como en el ERP Ámbar) y cierre de columnas secretas.

-- ===== Ajustes de la IA por negocio =====
alter table public.negocios
  add column ia_modo text not null default 'automatico' check (ia_modo in ('automatico','sugerir','apagado')),
  add column ia_reactivar_horas int check (ia_reactivar_horas between 1 and 168),  -- vacío = no vuelve sola
  add column ia_modelo text not null default 'rapido' check (ia_modelo in ('rapido','avanzado')),
  add column ia_aprender_solo boolean not null default false,
  add column ia_instrucciones text,           -- reglas propias del negocio (tono, qué no decir, cuándo pasar a una persona)
  add column ia_sin_saldo_at timestamptz,     -- la clave propia se quedó sin crédito
  add column ia_aprendio_at timestamptz,      -- última vez que aprendió de las conversaciones
  add column anthropic_clave text,            -- clave propia, cifrada (AES-256-GCM); solo la lee el servidor
  add column anthropic_clave_fin text;        -- últimos 4 caracteres, para mostrarla

-- Pausa por conversación y sugerencias para la persona que atiende
alter table public.contactos
  add column ia_pausada_at timestamptz,
  add column ia_sugerencia text,
  add column ia_sugerencia_at timestamptz;

-- Chat para enseñarle a la IA (lo que el dueño le cuenta queda en el conocimiento)
create table public.ia_chat (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  rol text not null check (rol in ('dueno','ia')),
  texto text not null,
  guardado text,                              -- título de lo que guardó en el conocimiento, si guardó algo
  user_id uuid,
  created_at timestamptz not null default now()
);
create index ia_chat_negocio on public.ia_chat (negocio_id, created_at);
alter table public.ia_chat enable row level security;
create policy ia_chat_rw on public.ia_chat for all using (public.puede_ver_negocio(negocio_id)) with check (public.puede_ver_negocio(negocio_id));

-- Los ajustes de la IA los guarda el servidor después de confirmar que la persona ve el negocio.

-- ===== Columnas secretas =====
-- Quitar una columna con REVOKE no basta si la tabla entera está concedida: se concede columna por columna,
-- menos las secretas. Cada migración que agregue columnas a negocios debe volver a llamar esta función.
create or replace function public.nbc_permisos_negocios() returns void language plpgsql security definer set search_path = public as $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
   where table_schema = 'public' and table_name = 'negocios'
     and column_name not in ('wa_token','meta_ads_token','page_token','google_refresh_token','pasarela_llave','pasarela_secreto','anthropic_clave');
  execute 'revoke select on public.negocios from authenticated, anon';
  execute format('grant select (%s) on public.negocios to authenticated', cols);
end $$;
select public.nbc_permisos_negocios();
revoke execute on function public.nbc_permisos_negocios() from public, authenticated, anon;
