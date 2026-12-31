-- Límite de uso por persona y por IP (lib/limites.ts). Solo la usa el servidor. Se puede correr más de una vez.
-- Mientras no esté aplicada, la app funciona igual pero sin límite.
create table if not exists public.limites_uso (
  clave text not null,       -- tipo de límite + huella (hash) del usuario o la IP
  ventana bigint not null,   -- número de la ventana de tiempo
  usos integer not null default 0,
  vence timestamptz not null,
  primary key (clave, ventana)
);
create index if not exists limites_uso_vence on public.limites_uso (vence);
alter table public.limites_uso enable row level security;
revoke all on public.limites_uso from public, anon, authenticated;
grant select, insert, update, delete on public.limites_uso to service_role;

/* Suma un uso y dice si sigue dentro del tope. Una sola sentencia: dos peticiones a la vez no se cuentan como una. */
create or replace function public.nbc_consumir(p_clave text, p_max integer, p_segundos integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n integer; v bigint := floor(extract(epoch from now()) / p_segundos);
begin
  insert into public.limites_uso as l (clave, ventana, usos, vence)
  values (p_clave, v, 1, to_timestamp((v + 1) * p_segundos))
  on conflict (clave, ventana) do update set usos = l.usos + 1
  returning l.usos into n;
  if random() < 0.02 then delete from public.limites_uso where vence < now() - interval '1 hour'; end if;
  return n <= p_max;
end $$;
revoke execute on function public.nbc_consumir(text, integer, integer) from public, anon, authenticated;
grant execute on function public.nbc_consumir(text, integer, integer) to service_role;
