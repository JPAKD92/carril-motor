-- Borrar un cliente (taller) con sus accesos y todo su historial. Solo administradores.
-- No deja borrar si tiene una herramienta en su poder: primero hay que registrar la devolución.
create or replace function pro_borrar_cliente(p_taller uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_nombre text; v_alq int; v_users uuid[];
begin
  if not is_admin() then raise exception 'Solo un administrador puede eliminar clientes'; end if;
  select nombre into v_nombre from pro_talleres where id = p_taller;
  if v_nombre is null then raise exception 'Ese cliente no existe'; end if;
  if exists (select 1 from pro_alquileres where taller_id = p_taller and estado = 'activo') then
    raise exception '% tiene una herramienta sin devolver. Registrá la devolución antes de eliminarlo.', v_nombre;
  end if;
  select count(*) into v_alq from pro_alquileres where taller_id = p_taller;
  select coalesce(array_agg(user_id), '{}') into v_users from pro_cuentas where taller_id = p_taller;

  delete from pro_adquisiciones where taller_id = p_taller or alquiler_id in (select id from pro_alquileres where taller_id = p_taller);
  delete from pro_acreditaciones where taller_id = p_taller or alquiler_id in (select id from pro_alquileres where taller_id = p_taller);
  delete from pro_movimientos where taller_id = p_taller or alquiler_id in (select id from pro_alquileres where taller_id = p_taller);
  delete from pro_inspecciones where alquiler_id in (select id from pro_alquileres where taller_id = p_taller);
  delete from pro_extensiones where alquiler_id in (select id from pro_alquileres where taller_id = p_taller);
  delete from pro_alquileres where taller_id = p_taller;
  delete from pro_reservas where taller_id = p_taller;
  delete from pro_compras where taller_id = p_taller;
  delete from pro_lista_espera where taller_id = p_taller;
  delete from pro_notificaciones where taller_id = p_taller;
  delete from pro_logros where taller_id = p_taller;
  delete from pro_canjes where taller_id = p_taller;
  delete from pro_cuentas where taller_id = p_taller;
  delete from auth.users where id = any(v_users);          -- borra también su perfil y su inicio de sesión
  delete from pro_talleres where id = p_taller;
  return jsonb_build_object('nombre', v_nombre, 'accesos', coalesce(array_length(v_users, 1), 0), 'alquileres', v_alq);
end $$;

revoke all on function pro_borrar_cliente(uuid) from public, anon;
grant execute on function pro_borrar_cliente(uuid) to authenticated;
