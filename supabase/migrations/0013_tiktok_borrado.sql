-- Al desconectar TikTok se borran los datos que llegaron de TikTok (lo exige para dar acceso a los mensajes).
-- Se conservan, sin nombre ni identificador, las ventas, citas, pagos y pruebas de autorización del contacto.
create or replace function public.nbc_borrar_tiktok(p_negocio uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  -- Las alertas no guardan el contacto: se reconocen por el usuario de TikTok (@usuario)
  delete from public.alertas a using public.contactos c
    where c.negocio_id = p_negocio and c.canal = 'tiktok' and c.nombre like '@%' and length(c.nombre) > 2
      and a.negocio_id = p_negocio and position(c.nombre in a.detalle) > 0;
  delete from public.sin_respuesta s using public.contactos c
    where c.negocio_id = p_negocio and c.canal = 'tiktok' and s.contacto_id = c.id;
  delete from public.mensajes m using public.contactos c
    where c.negocio_id = p_negocio and c.canal = 'tiktok' and m.contacto_id = c.id;
  update public.contactos
    set wa_id = 'borrado:' || id, nombre = 'Cliente de TikTok', notas = null, motivo_humano = null, ia_sugerencia = null, ia_sugerencia_at = null
    where negocio_id = p_negocio and canal = 'tiktok';
end $$;
revoke all on function public.nbc_borrar_tiktok(uuid) from public, anon, authenticated;
grant execute on function public.nbc_borrar_tiktok(uuid) to service_role;
