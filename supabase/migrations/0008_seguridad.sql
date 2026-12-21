-- Endurecimiento de seguridad (auditoría del 21/12/2026).
-- Se puede correr más de una vez.

-- 1. Las funciones de permisos (security definer) no se pueden llamar sin iniciar sesión.
--    Las políticas RLS las siguen usando con el rol authenticated.
revoke execute on function public.es_admin_agencia(uuid) from public, anon;
revoke execute on function public.puede_ver_negocio(uuid) from public, anon;
revoke execute on function public.modulo_activo(uuid, text) from public, anon;
grant execute on function public.es_admin_agencia(uuid) to authenticated;
grant execute on function public.puede_ver_negocio(uuid) to authenticated;
grant execute on function public.modulo_activo(uuid, text) to authenticated;

-- 2. Tokens y llaves de negocios: un "revoke select (columna)" no sirve si el rol tiene SELECT
--    sobre toda la tabla (así viene en Supabase). Se quita el SELECT de tabla y se da por columna,
--    sin las columnas secretas. Si la migración 0007 ya creó la función, se reutiliza.
do $$
declare cols text;
begin
  if to_regprocedure('public.nbc_permisos_negocios()') is not null then
    perform public.nbc_permisos_negocios();
  else
    select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
     where table_schema = 'public' and table_name = 'negocios'
       and column_name not in ('wa_token','meta_ads_token','page_token','google_refresh_token','pasarela_llave','pasarela_secreto','anthropic_clave');
    execute 'revoke select on public.negocios from authenticated, anon';
    execute format('grant select (%s) on public.negocios to authenticated', cols);
  end if;
end $$;

-- 3. Los clientes anónimos no tienen nada que hacer en las tablas de NBC: todo lo público pasa por el servidor.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('revoke all on public.%I from anon', t.relname);
  end loop;
end $$;
alter default privileges for role postgres in schema public revoke all on tables from anon;
