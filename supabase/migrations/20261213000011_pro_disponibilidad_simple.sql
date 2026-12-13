-- Disponibilidad en dos estados claros: "disponible" o "se libera el <fecha>".
-- Las reservas vigentes ya descuentan capacidad (pro__capacidad); acá solo se simplifica lo que se muestra.
create or replace function pro__disp(p_modelo uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cap jsonb; d int; c jsonb;
  base timestamptz := date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires';
begin
  cap := pro__capacidad(p_modelo, now(), now() + interval '1 day');
  if (cap->>'firmes')::int > 0 then return jsonb_build_object('estado', 'disponible', 'libres', (cap->>'firmes')::int); end if;
  for d in 1..30 loop
    if pro_es_facturable(base + d * interval '1 day' + interval '12 hours') then       -- no proponer domingos ni feriados
      c := pro__capacidad(p_modelo, base + d * interval '1 day', base + (d + 1) * interval '1 day');
      if (c->>'proyectadas')::int > 0 then
        return jsonb_build_object('estado', 'proxima', 'libres', 0, 'fecha', ((base + d * interval '1 day') at time zone 'America/Argentina/Buenos_Aires')::date);
      end if;
    end if;
  end loop;
  return jsonb_build_object('estado', 'no_disponible', 'libres', 0);
end $$;

create or replace function pro_estado_disponibilidad(p_modelo uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not (is_cliente() or is_staff()) then raise exception 'Sin acceso'; end if;
  perform pro_expirar_reservas();
  return pro__disp(p_modelo);
end $$;

-- Estado de todas las herramientas publicadas, para el listado del portal.
create or replace function pro_disponibilidades() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not (is_cliente() or is_staff()) then raise exception 'Sin acceso'; end if;
  perform pro_expirar_reservas();
  select coalesce(jsonb_object_agg(m.id, pro__disp(m.id)), '{}'::jsonb) into r from pro_modelos m where m.publicado and m.deleted_at is null;
  return r;
end $$;

-- Tablero del personal: cómo está cada herramienta hoy, contando alquileres y reservas.
create or replace function pro_tablero() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  perform pro_expirar_reservas();
  select coalesce(jsonb_agg(x order by x->>'nombre'), '[]'::jsonb) into r from (
    select jsonb_build_object('modelo_id', m.id, 'nombre', m.nombre,
      'unidades', (select count(*) from pro_unidades u where u.modelo_id = m.id and u.deleted_at is null and u.estado_fisico not in ('vendida','retirada','extraviada')),
      'apartadas', (select count(*) from pro_unidades u where u.modelo_id = m.id and u.deleted_at is null and u.estado_fisico in ('pendiente_inspeccion','mantenimiento','incompleta','danada')),
      'alquiladas', (select count(*) from pro_alquileres a where a.modelo_id = m.id and a.estado = 'activo'),
      'reservas', (select count(*) from pro_reservas v where v.modelo_id = m.id and v.estado in ('confirmada','condicionada')),
      'proxima_reserva', (select min(v.retiro_desde) from pro_reservas v where v.modelo_id = m.id and v.estado in ('confirmada','condicionada')),
      'disp', pro__disp(m.id)) as x
    from pro_modelos m where m.deleted_at is null) s;
  return r;
end $$;

revoke all on function pro__disp(uuid) from public, anon, authenticated;
revoke all on function pro_disponibilidades(), pro_tablero() from public, anon;
grant execute on function pro_disponibilidades(), pro_tablero() to authenticated;
