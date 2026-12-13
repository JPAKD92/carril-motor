-- Carril Motor PRO · Etapa 3 · Gestión comercial: pagos, garantías, promociones ligadas a compras, importación de costos.
-- Principios: nada se borra (se anula con motivo y queda auditado); importes numeric; condiciones congeladas por operación.
set search_path = public, extensions;

insert into pro_config(clave, valor, descripcion) values
 ('umbral_variacion_pct', '30', 'Al importar costos, una variación mayor a este % se marca como extraordinaria'),
 ('iva_pct', '21', 'IVA para quitar de listas con IVA incluido')
on conflict do nothing;

-- ───────── promociones ─────────
create table pro_promociones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tipo text not null check (tipo in ('gratis','pct','fijo','periodos_gratis')),
  valor numeric(14,2),                     -- % (pct), importe (fijo) o cantidad de períodos (periodos_gratis)
  activa boolean not null default true,
  desde date, hasta date,
  categorias uuid[],                       -- null = todas
  requiere_compra boolean not null default true,
  condicion_texto text,                    -- lo que lee el cliente: "comprando el kit de distribución"
  codigos_repuesto text[] not null default '{}',
  monto_minimo numeric(14,2),
  max_periodos int,                        -- tope de períodos bonificables (null = todo el alquiler)
  usos_por_compra int not null default 1,
  created_at timestamptz not null default now()
);
create table pro_promocion_modelos (
  promocion_id uuid not null references pro_promociones(id) on delete cascade,
  modelo_id uuid not null references pro_modelos(id),
  primary key (promocion_id, modelo_id)
);
create table pro_compras (
  id uuid primary key default gen_random_uuid(),
  promocion_id uuid not null references pro_promociones(id),
  taller_id uuid not null references pro_talleres(id),
  comprobante text, codigo_producto text, monto numeric(14,2),
  estado text not null default 'vigente' check (estado in ('vigente','anulada')),
  anulada_motivo text, operador uuid,
  created_at timestamptz not null default now()
);
create index on pro_compras(lower(comprobante), promocion_id) where estado = 'vigente';

alter table pro_alquileres
  add column promocion_id uuid references pro_promociones(id),
  add column compra_id uuid references pro_compras(id),
  add column importe_bonificado numeric(14,2) not null default 0,
  add column descuento_pct numeric(5,2) not null default 0;

-- ───────── movimientos económicos (libro auxiliar por alquiler) ─────────
create table pro_movimientos (
  id uuid primary key default gen_random_uuid(),
  alquiler_id uuid not null references pro_alquileres(id),
  taller_id uuid not null references pro_talleres(id),
  tipo text not null check (tipo in ('cobro','cargo','bonificacion','cobro_garantia','devolucion_garantia','aplicacion_garantia')),
  monto numeric(14,2) not null check (monto > 0),
  medio text check (medio in ('efectivo','transferencia','otro')),
  referencia text, nota text,
  idem_key uuid unique,                    -- evita doble cobro por reintento/doble toque
  operador uuid,
  anulado_at timestamptz, anulado_motivo text,
  created_at timestamptz not null default now()
);
create index on pro_movimientos(alquiler_id);

-- ───────── importación de costos ─────────
create table pro_importaciones (
  id uuid primary key default gen_random_uuid(),
  proveedor text, archivo text, tipo_cambio numeric(14,4), mapeo jsonb,
  filas int not null default 0,
  estado text not null default 'aplicada' check (estado in ('aplicada','revertida','revertida_parcial')),
  usuario uuid, created_at timestamptz not null default now());
create table pro_importacion_items (
  id uuid primary key default gen_random_uuid(),
  importacion_id uuid not null references pro_importaciones(id) on delete cascade,
  modelo_id uuid not null references pro_modelos(id),
  costo_anterior numeric(14,2) not null, costo_nuevo numeric(14,2) not null,
  revertido boolean not null default false);
create table pro_import_configs (
  id uuid primary key default gen_random_uuid(), proveedor text not null unique, mapeo jsonb not null, updated_at timestamptz not null default now());
create table pro_costos_historial (
  id bigint generated always as identity primary key,
  modelo_id uuid not null references pro_modelos(id), costo_anterior numeric(14,2), costo_nuevo numeric(14,2),
  importacion_id uuid, origen text not null default 'manual', usuario uuid, at timestamptz not null default now());

create or replace function pro_log_costo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.costo_reposicion is distinct from old.costo_reposicion then
    insert into pro_costos_historial(modelo_id, costo_anterior, costo_nuevo, importacion_id, origen, usuario)
    values (new.id, old.costo_reposicion, new.costo_reposicion, nullif(current_setting('pro.imp_id', true), '')::uuid,
            coalesce(nullif(current_setting('pro.origen', true), ''), 'manual'), auth.uid());
  end if;
  return new;
end $$;
create trigger log_costo after update on pro_modelos for each row execute function pro_log_costo();

-- ───────── RLS + auditoría ─────────
do $$ declare t text; begin
  foreach t in array array['pro_promociones','pro_promocion_modelos','pro_compras','pro_movimientos','pro_importaciones','pro_importacion_items','pro_import_configs','pro_costos_historial'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
  end loop;
  foreach t in array array['pro_promociones','pro_compras','pro_movimientos','pro_importaciones','pro_import_configs'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.pro_audit()', t);
  end loop;
end $$;
create policy admin_write on pro_promociones for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on pro_promocion_modelos for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on pro_import_configs for all to authenticated using (is_admin()) with check (is_admin());
-- movimientos, compras e importaciones solo se escriben por funciones (sin policy de escritura)

-- ───────── cálculo de bonificación ─────────
create or replace function pro__bonif_calc(p_tipo text, p_valor numeric, p_max int, per int, tarifa numeric, desc_pct numeric) returns numeric
language sql immutable as $$
  with b as (select round(per * tarifa * (1 - coalesce(desc_pct,0) / 100), 2) as bruto,
                    round(least(per, coalesce(p_max, per)) * tarifa * (1 - coalesce(desc_pct,0) / 100), 2) as topeado)
  select case p_tipo
    when 'gratis' then (select topeado from b)
    when 'pct' then round((select topeado from b) * coalesce(p_valor,0) / 100, 2)
    when 'fijo' then least(coalesce(p_valor,0), (select topeado from b))
    when 'periodos_gratis' then round(least(per, coalesce(p_valor,0)::int, coalesce(p_max, per)) * tarifa * (1 - coalesce(desc_pct,0) / 100), 2)
    else 0 end $$;

create or replace function pro__aplicar_bonif(p_alquiler uuid) returns void language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; p pro_promociones; c pro_compras;
begin
  select * into a from pro_alquileres where id = p_alquiler;
  if a.promocion_id is null or a.periodos_facturables is null then update pro_alquileres set importe_bonificado = 0 where id = p_alquiler; return; end if;
  select * into p from pro_promociones where id = a.promocion_id;
  select * into c from pro_compras where id = a.compra_id;
  if c.id is null or c.estado <> 'vigente' then update pro_alquileres set importe_bonificado = 0 where id = p_alquiler; return; end if;
  update pro_alquileres set importe_bonificado = pro__bonif_calc(p.tipo, p.valor, p.max_periodos, a.periodos_facturables, a.tarifa_24h, a.descuento_pct) where id = p_alquiler;
end $$;

create or replace function pro__promo_ok(p pro_promociones, p_modelo uuid, p_categoria uuid, p_fecha date) returns boolean
language sql stable security definer set search_path = public as $$
  select p.activa and (p.desde is null or p.desde <= p_fecha) and (p.hasta is null or p.hasta >= p_fecha)
     and (p.categorias is null or p_categoria = any(p.categorias))
     and exists (select 1 from pro_promocion_modelos pm where pm.promocion_id = p.id and pm.modelo_id = p_modelo) $$;

-- ───────── reemplazos de funciones de etapa 2 (descuento de categoría, tarifa congelada de la reserva, promo pendiente) ─────────
drop function if exists pro_reservar(uuid, timestamptz, timestamptz, boolean);

create or replace function pro__evaluar(p_taller uuid, p_modelo uuid, p_retiro timestamptz, p_dev timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m pro_modelos; t pro_talleres; k pro_categorias; cap jsonb; tarifa numeric; per int; hh int; maxd numeric; expo numeric; nres int; nsim int;
  tz text := 'America/Argentina/Buenos_Aires'; fail text; est numeric;
begin
  select * into m from pro_modelos where id = p_modelo and publicado and deleted_at is null;
  select * into t from pro_talleres where id = p_taller and estado = 'activo';
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'La herramienta no está disponible.'); end if;
  if t.id is null then return jsonb_build_object('ok', false, 'motivo', 'Tu cuenta no está habilitada para reservar.'); end if;
  select * into k from pro_categorias where id = t.categoria_id;
  tarifa := pro_tarifa(m); per := pro_periodos(p_retiro, p_dev);
  est := round(per * tarifa * (1 - coalesce(k.descuento_pct,0) / 100), 2);
  hh := extract(hour from p_retiro at time zone tz); maxd := pro_cfg_num('duracion_maxima_dias', 10);
  if k.id is null or not k.activa or not k.acceso_alquiler then fail := 'Tu categoría todavía no tiene el alquiler habilitado. Consultanos.';
  elsif p_dev <= p_retiro then fail := 'La devolución tiene que ser posterior al retiro.';
  elsif p_retiro < now() - interval '5 minutes' then fail := 'El retiro no puede ser en el pasado.';
  elsif not pro_es_facturable(p_retiro) then fail := 'Ese día estamos cerrados (domingo o feriado). Elegí otro día de retiro.';
  elsif hh < pro_cfg_num('horario_retiro_desde', 8) or hh >= pro_cfg_num('horario_retiro_hasta', 18) then
       fail := format('Retiramos entre las %s:00 y las %s:00 hs.', pro_cfg_num('horario_retiro_desde', 8)::int, pro_cfg_num('horario_retiro_hasta', 18)::int);
  elsif p_dev - p_retiro > make_interval(days => maxd::int) then fail := format('La duración máxima es de %s días.', maxd::int);
  end if;
  if fail is not null then return jsonb_build_object('ok', false, 'motivo', fail, 'tarifa_24h', tarifa); end if;
  select count(*) into nres from pro_reservas where taller_id = p_taller and estado in ('confirmada','condicionada');
  if k.max_reservas is not null and nres >= k.max_reservas then
    return jsonb_build_object('ok', false, 'motivo', format('Llegaste al máximo de %s reservas activas.', k.max_reservas), 'tarifa_24h', tarifa); end if;
  select (select count(*) from pro_alquileres where taller_id = p_taller and estado = 'activo' and devolucion_prevista > p_retiro - interval '1 second')
       + (select count(*) from pro_reservas where taller_id = p_taller and estado in ('confirmada','condicionada') and retiro_desde < p_dev and devolucion_prevista > p_retiro) into nsim;
  if k.max_simultaneos is not null and nsim >= k.max_simultaneos then
    return jsonb_build_object('ok', false, 'motivo', format('Podés tener hasta %s herramientas a la vez en esas fechas.', k.max_simultaneos), 'tarifa_24h', tarifa); end if;
  if k.limite_exposicion is not null then
    select coalesce(sum(mm.costo_reposicion),0) into expo from (
      select modelo_id from pro_alquileres where taller_id = p_taller and estado = 'activo'
      union all select modelo_id from pro_reservas where taller_id = p_taller and estado in ('confirmada','condicionada')) x join pro_modelos mm on mm.id = x.modelo_id;
    if expo + m.costo_reposicion > k.limite_exposicion then
      return jsonb_build_object('ok', false, 'motivo', 'Superaste el valor máximo de herramientas que podés tener a la vez. Consultanos.', 'tarifa_24h', tarifa); end if;
  end if;
  cap := pro__capacidad(p_modelo, p_retiro, p_dev);
  if (cap->>'firmes')::int > 0 then
    return jsonb_build_object('ok', true, 'estado', 'confirmada', 'tarifa_24h', tarifa, 'periodos', per, 'estimado', est, 'descuento_pct', coalesce(k.descuento_pct,0), 'garantia', pro_garantia(m, t));
  elsif (cap->>'proyectadas')::int > 0 then
    return jsonb_build_object('ok', true, 'estado', 'condicionada', 'tarifa_24h', tarifa, 'periodos', per, 'estimado', est, 'descuento_pct', coalesce(k.descuento_pct,0), 'garantia', pro_garantia(m, t),
      'aviso', 'Esta fecha depende de que otro cliente devuelva a tiempo. Si hay una demora te avisamos y te ofrecemos alternativas.');
  end if;
  return jsonb_build_object('ok', false, 'motivo', 'No hay disponibilidad para esas fechas.', 'sin_disponibilidad', true, 'tarifa_24h', tarifa);
end $$;

create or replace function pro_cotizar(p_modelo uuid, p_retiro timestamptz, p_dev timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ev jsonb; tid uuid := pro_mi_taller(); cat uuid; promos jsonb;
begin
  if not is_cliente() then raise exception 'Sin acceso'; end if;
  perform pro_expirar_reservas();
  ev := pro__evaluar(tid, p_modelo, p_retiro, p_dev);
  if (ev->>'ok')::boolean then
    select categoria_id into cat from pro_talleres where id = tid;
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'tipo', p.tipo, 'valor', p.valor, 'condicion_texto', p.condicion_texto, 'requiere_compra', p.requiere_compra,
        'estimado_con_promo', (ev->>'estimado')::numeric - pro__bonif_calc(p.tipo, p.valor, p.max_periodos, (ev->>'periodos')::int, (ev->>'tarifa_24h')::numeric, (ev->>'descuento_pct')::numeric))), '[]'::jsonb)
      into promos from pro_promociones p where pro__promo_ok(p, p_modelo, cat, (p_retiro at time zone 'America/Argentina/Buenos_Aires')::date);
    ev := ev || jsonb_build_object('promociones', promos);
  end if;
  return ev;
end $$;

create or replace function pro_reservar(p_modelo uuid, p_retiro timestamptz, p_dev timestamptz, p_acepta boolean, p_promocion uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tid uuid := pro_mi_taller(); ev jsonb; rid uuid; term uuid; p pro_promociones; cat uuid; cond jsonb;
begin
  if not is_cliente() or tid is null then raise exception 'Sin acceso'; end if;
  if not coalesce(p_acepta, false) then raise exception 'Tenés que aceptar las condiciones'; end if;
  perform pg_advisory_xact_lock(hashtext('pro_modelo:' || p_modelo::text));
  perform pro_expirar_reservas();
  select id into rid from pro_reservas where taller_id = tid and modelo_id = p_modelo and retiro_desde = p_retiro and devolucion_prevista = p_dev and estado in ('confirmada','condicionada');
  if rid is not null then return jsonb_build_object('ok', true, 'reserva_id', rid, 'repetida', true); end if;
  ev := pro__evaluar(tid, p_modelo, p_retiro, p_dev);
  if not (ev->>'ok')::boolean then return ev; end if;
  cond := ev - 'ok' - 'estado' || jsonb_build_object('aceptado_at', now());
  if p_promocion is not null then
    select categoria_id into cat from pro_talleres where id = tid;
    select * into p from pro_promociones where id = p_promocion;
    if p.id is null or not pro__promo_ok(p, p_modelo, cat, (p_retiro at time zone 'America/Argentina/Buenos_Aires')::date) then
      return jsonb_build_object('ok', false, 'motivo', 'Esa promoción no está disponible para esta herramienta o fecha.'); end if;
    cond := cond || jsonb_build_object('promocion_pendiente', jsonb_build_object('id', p.id, 'nombre', p.nombre, 'tipo', p.tipo, 'valor', p.valor, 'condicion_texto', p.condicion_texto, 'requiere_compra', p.requiere_compra));
  end if;
  select id into term from pro_terminos where vigente order by version desc limit 1;
  insert into pro_reservas(taller_id, cuenta_id, modelo_id, retiro_desde, devolucion_prevista, estado, condiciones, terminos_id, creado_por)
  values (tid, auth.uid(), p_modelo, p_retiro, p_dev, ev->>'estado', cond, term, auth.uid()) returning id into rid;
  return ev || jsonb_build_object('reserva_id', rid);
end $$;

create or replace function pro_entregar(p_taller uuid, p_unidades uuid[], p_dev timestamptz, p_reserva uuid default null, p_excepcion text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t pro_talleres; u pro_unidades; m pro_modelos; aid uuid := gen_random_uuid(); ids uuid[] := '{}'; nid uuid; cap jsonb; r pro_reservas; uid uuid; reserva_usada boolean := false;
  tar numeric; gar jsonb; cat pro_categorias; cond jsonb;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  select * into t from pro_talleres where id = p_taller;
  if t.id is null or t.estado <> 'activo' then raise exception 'El taller no existe o está suspendido'; end if;
  if p_dev <= now() then raise exception 'La devolución prevista tiene que ser futura'; end if;
  if cardinality(p_unidades) = 0 then raise exception 'Elegí al menos una unidad'; end if;
  select * into cat from pro_categorias where id = t.categoria_id;
  foreach uid in array p_unidades loop
    select * into u from pro_unidades where id = uid and deleted_at is null for update;
    if u.id is null then raise exception 'Unidad inexistente'; end if;
    perform pg_advisory_xact_lock(hashtext('pro_modelo:' || u.modelo_id::text));
    if u.estado_fisico <> 'operativa' then raise exception 'La unidad % no está operativa (%)', u.codigo, u.estado_fisico; end if;
    if exists (select 1 from pro_alquileres where unidad_id = u.id and estado = 'activo') then raise exception 'La unidad % ya está entregada', u.codigo; end if;
    select * into m from pro_modelos where id = u.modelo_id;
    r := null;
    if p_reserva is not null and not reserva_usada then
      select * into r from pro_reservas where id = p_reserva for update;
      if r.id is null or r.taller_id <> p_taller or r.modelo_id <> u.modelo_id or r.estado not in ('confirmada','condicionada') then r := null; end if;
    end if;
    if r.id is null then
      cap := pro__capacidad(u.modelo_id, now(), p_dev);
      if ((cap->>'operativas')::int - (select count(*) from pro_alquileres where modelo_id = u.modelo_id and estado = 'activo')
          - (select count(*) from pro_reservas where modelo_id = u.modelo_id and estado in ('confirmada','condicionada') and retiro_desde < p_dev and devolucion_prevista > now())) <= 0
         and nullif(trim(coalesce(p_excepcion,'')),'') is null then
        raise exception 'Todas las unidades de este modelo están reservadas en ese período. Para entregar igual hace falta una excepción con motivo.';
      end if;
    end if;
    -- una reserva congela tarifa y garantía: un cambio de costos posterior no las altera
    tar := coalesce((r.condiciones->>'tarifa_24h')::numeric, pro_tarifa(m));
    gar := coalesce(r.condiciones->'garantia', pro_garantia(m, t));
    cond := jsonb_build_object('categoria', cat.nombre, 'tarifa_pct_general', pro_cfg_num('tarifa_pct', 12));
    if r.id is not null and r.condiciones ? 'promocion_pendiente' then cond := cond || jsonb_build_object('promocion_pendiente', r.condiciones->'promocion_pendiente'); end if;
    insert into pro_alquileres(atencion_id, taller_id, reserva_id, unidad_id, modelo_id, devolucion_prevista, tarifa_24h, garantia, condiciones, operador, excepcion_motivo, descuento_pct)
    values (aid, p_taller, r.id, u.id, u.modelo_id, p_dev, tar, gar, cond, auth.uid(), nullif(trim(coalesce(p_excepcion,'')),''), coalesce(cat.descuento_pct,0))
    returning id into nid;
    ids := ids || nid;
    if r.id is not null then update pro_reservas set estado = 'cumplida' where id = r.id; reserva_usada := true; end if;
  end loop;
  return jsonb_build_object('atencion_id', aid, 'alquileres', to_jsonb(ids));
end $$;

create or replace function pro_devolver(p_alquiler uuid, p_resultado text, p_notas text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; per int; imp numeric; nuevo_estado text; ahora timestamptz := now(); bon numeric;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  if p_resultado not in ('ok','incompleta','danada') then raise exception 'Resultado inválido'; end if;
  select * into a from pro_alquileres where id = p_alquiler for update;
  if a.id is null then raise exception 'No existe el alquiler'; end if;
  if a.estado <> 'activo' then raise exception 'Este alquiler ya fue devuelto'; end if;
  per := pro_periodos(a.retirado_at, ahora);
  imp := round(per * a.tarifa_24h * (1 - a.descuento_pct / 100), 2);
  update pro_alquileres set devuelto_at = ahora, estado = 'devuelto', periodos_facturables = per, importe_devengado = imp where id = a.id;
  perform pro__aplicar_bonif(a.id);
  select importe_bonificado into bon from pro_alquileres where id = a.id;
  nuevo_estado := case p_resultado when 'incompleta' then 'incompleta' when 'danada' then 'danada'
                  else case when (select c.valor from pro_config c where c.clave = 'inspeccion_obligatoria') = 'true'::jsonb then 'pendiente_inspeccion' else 'operativa' end end;
  update pro_unidades set estado_fisico = nuevo_estado where id = a.unidad_id;
  insert into pro_inspecciones(alquiler_id, unidad_id, resultado, notas, operador) values (a.id, a.unidad_id, p_resultado, p_notas, auth.uid());
  return jsonb_build_object('periodos', per, 'importe_devengado', imp, 'bonificado', bon, 'a_cobrar', imp - bon,
    'horas_ocupacion', round(extract(epoch from (ahora - a.retirado_at)) / 3600, 1), 'unidad_estado', nuevo_estado, 'sin_dias_facturables', per = 0);
end $$;

-- ───────── funciones de pagos y promociones ─────────
create or replace function pro_registrar_movimiento(p_alquiler uuid, p_tipo text, p_monto numeric, p_medio text default null, p_ref text default null, p_nota text default null, p_idem uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; ret numeric; mid uuid; existente uuid;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  if p_monto is null or p_monto <= 0 then raise exception 'El importe tiene que ser mayor a cero'; end if;
  if p_idem is not null then select id into existente from pro_movimientos where idem_key = p_idem; if existente is not null then return jsonb_build_object('id', existente, 'repetido', true); end if; end if;
  select * into a from pro_alquileres where id = p_alquiler for update;       -- serializa movimientos de un mismo alquiler
  if a.id is null then raise exception 'No existe el alquiler'; end if;
  if p_tipo in ('cobro','cobro_garantia','devolucion_garantia') and p_medio is null then raise exception 'Indicá el medio (efectivo / transferencia)'; end if;
  if p_tipo in ('cargo','bonificacion','aplicacion_garantia') and nullif(trim(coalesce(p_nota,'')),'') is null then raise exception 'Este movimiento requiere una nota con el motivo'; end if;
  if p_tipo in ('devolucion_garantia','aplicacion_garantia') then
    if p_tipo = 'aplicacion_garantia' and not is_admin() then raise exception 'Aplicar la garantía requiere un administrador'; end if;
    if a.estado <> 'devuelto' then raise exception 'La garantía se resuelve cuando la herramienta ya fue devuelta'; end if;
    select coalesce(sum(case tipo when 'cobro_garantia' then monto else -monto end), 0) into ret from pro_movimientos
      where alquiler_id = a.id and anulado_at is null and tipo in ('cobro_garantia','devolucion_garantia','aplicacion_garantia');
    if p_monto > ret then raise exception 'La garantía retenida es solo %', ret; end if;
  end if;
  insert into pro_movimientos(alquiler_id, taller_id, tipo, monto, medio, referencia, nota, idem_key, operador)
  values (a.id, a.taller_id, p_tipo, p_monto, p_medio, p_ref, p_nota, p_idem, auth.uid()) returning id into mid;
  return jsonb_build_object('id', mid);
end $$;

create or replace function pro_anular_movimiento(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  if nullif(trim(coalesce(p_motivo,'')),'') is null then raise exception 'Indicá el motivo'; end if;
  update pro_movimientos set anulado_at = now(), anulado_motivo = p_motivo where id = p_id and anulado_at is null;
  if not found then raise exception 'Movimiento inexistente o ya anulado'; end if;
end $$;

create or replace function pro_validar_compra(p_alquiler uuid, p_promocion uuid, p_comprobante text, p_codigo text default null, p_monto numeric default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; p pro_promociones; t pro_talleres; cid uuid; usos int;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  select * into a from pro_alquileres where id = p_alquiler for update;
  if a.id is null then raise exception 'No existe el alquiler'; end if;
  if a.promocion_id is not null then raise exception 'Este alquiler ya tiene una promoción aplicada'; end if;
  select * into p from pro_promociones where id = p_promocion;
  select * into t from pro_talleres where id = a.taller_id;
  if p.id is null or not pro__promo_ok(p, a.modelo_id, t.categoria_id, (a.retirado_at at time zone 'America/Argentina/Buenos_Aires')::date) then raise exception 'La promoción no aplica a esta herramienta, categoría o fecha'; end if;
  if p.requiere_compra then
    if nullif(trim(coalesce(p_comprobante,'')),'') is null then raise exception 'Cargá el número de comprobante de la compra'; end if;
    if p.monto_minimo is not null and coalesce(p_monto,0) < p.monto_minimo then raise exception 'La compra no alcanza el mínimo de %', p.monto_minimo; end if;
    select count(*) into usos from pro_compras where promocion_id = p.id and lower(comprobante) = lower(trim(p_comprobante)) and estado = 'vigente';
    if usos >= p.usos_por_compra then raise exception 'Ese comprobante ya fue usado en esta promoción'; end if;
  end if;
  insert into pro_compras(promocion_id, taller_id, comprobante, codigo_producto, monto, operador)
  values (p.id, a.taller_id, nullif(trim(coalesce(p_comprobante,'')),''), p_codigo, p_monto, auth.uid()) returning id into cid;
  update pro_alquileres set promocion_id = p.id, compra_id = cid where id = a.id;
  perform pro__aplicar_bonif(a.id);
  return jsonb_build_object('compra_id', cid, 'bonificado', (select importe_bonificado from pro_alquileres where id = a.id));
end $$;

create or replace function pro_anular_compra(p_compra uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  if nullif(trim(coalesce(p_motivo,'')),'') is null then raise exception 'Indicá el motivo'; end if;
  update pro_compras set estado = 'anulada', anulada_motivo = p_motivo where id = p_compra and estado = 'vigente';
  if not found then raise exception 'Compra inexistente o ya anulada'; end if;
  for aid in select id from pro_alquileres where compra_id = p_compra loop perform pro__aplicar_bonif(aid); end loop;
end $$;

-- ───────── importación de costos ─────────
create or replace function pro_aplicar_importacion(p_meta jsonb, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare iid uuid; it jsonb; m pro_modelos; n int := 0;
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'No hay filas para aplicar'; end if;
  insert into pro_importaciones(proveedor, archivo, tipo_cambio, mapeo, usuario) values (p_meta->>'proveedor', p_meta->>'archivo', nullif(p_meta->>'tipo_cambio','')::numeric, p_meta->'mapeo', auth.uid()) returning id into iid;
  perform set_config('pro.imp_id', iid::text, true); perform set_config('pro.origen', 'importacion', true);
  for it in select * from jsonb_array_elements(p_items) loop
    select * into m from pro_modelos where id = (it->>'modelo_id')::uuid for update;
    if m.id is null then continue; end if;
    if (it->>'costo_nuevo')::numeric is null or (it->>'costo_nuevo')::numeric <= 0 then continue; end if;
    if (it->>'costo_nuevo')::numeric = m.costo_reposicion then continue; end if;
    insert into pro_importacion_items(importacion_id, modelo_id, costo_anterior, costo_nuevo) values (iid, m.id, m.costo_reposicion, round((it->>'costo_nuevo')::numeric, 2));
    update pro_modelos set costo_reposicion = round((it->>'costo_nuevo')::numeric, 2) where id = m.id;
    n := n + 1;
  end loop;
  update pro_importaciones set filas = n where id = iid;
  return iid;
end $$;

create or replace function pro_revertir_importacion(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare i record; revertidos int := 0; omitidos int := 0; imp pro_importaciones;
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  select * into imp from pro_importaciones where id = p_id for update;
  if imp.id is null or imp.estado = 'revertida' then raise exception 'La importación no existe o ya fue revertida'; end if;
  perform set_config('pro.imp_id', p_id::text, true); perform set_config('pro.origen', 'reversion', true);
  for i in select * from pro_importacion_items where importacion_id = p_id and not revertido loop
    -- solo se revierte si el costo sigue siendo el que puso la importación (no pisa cambios posteriores)
    if (select costo_reposicion from pro_modelos where id = i.modelo_id) = i.costo_nuevo then
      update pro_modelos set costo_reposicion = i.costo_anterior where id = i.modelo_id;
      update pro_importacion_items set revertido = true where id = i.id; revertidos := revertidos + 1;
    else omitidos := omitidos + 1; end if;
  end loop;
  update pro_importaciones set estado = case when omitidos = 0 then 'revertida' else 'revertida_parcial' end where id = p_id;
  return jsonb_build_object('revertidos', revertidos, 'omitidos_por_cambios_posteriores', omitidos);
end $$;

-- ───────── vistas ─────────
create view pro_saldos as
select a.id as alquiler_id, a.taller_id, a.estado,
  coalesce(a.importe_devengado, 0) as devengado,
  a.importe_bonificado as bonificado,
  coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo = 'cargo'), 0) as cargos,
  coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo = 'bonificacion'), 0) as bonif_manual,
  coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo in ('cobro','aplicacion_garantia')), 0) as cobrado,
  coalesce((a.garantia->>'monto')::numeric, 0) as garantia_requerida,
  coalesce((select sum(case x.tipo when 'cobro_garantia' then x.monto else -x.monto end) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo in ('cobro_garantia','devolucion_garantia','aplicacion_garantia')), 0) as garantia_retenida
from pro_alquileres a
where is_staff() or a.taller_id = pro_mi_taller();

create view pro_promociones_vigentes as
select p.id, p.nombre, p.tipo, p.valor, p.condicion_texto, p.requiere_compra, p.hasta, pm.modelo_id
from pro_promociones p join pro_promocion_modelos pm on pm.promocion_id = p.id
where is_cliente() and pro__promo_ok(p, pm.modelo_id, (select categoria_id from pro_talleres where id = pro_mi_taller()), (now() at time zone 'America/Argentina/Buenos_Aires')::date);

drop view pro_mis_alquileres;
create view pro_mis_alquileres as
select a.id, a.modelo_id, m.nombre as modelo, u.codigo as unidad, a.retirado_at, a.devolucion_prevista, a.devuelto_at, a.estado,
       a.tarifa_24h, a.garantia->>'monto' as garantia_monto, a.periodos_facturables, a.importe_devengado,
       (select e.estado from pro_extensiones e where e.alquiler_id = a.id and e.estado = 'pendiente' limit 1) as extension_pendiente,
       s.bonificado, s.cobrado, s.garantia_retenida,
       (s.devengado + s.cargos - s.bonificado - s.bonif_manual - s.cobrado) as saldo,
       a.condiciones->'promocion_pendiente'->>'nombre' as promo_pendiente, (a.compra_id is not null) as promo_aplicada
from pro_alquileres a join pro_modelos m on m.id = a.modelo_id join pro_unidades u on u.id = a.unidad_id
join pro_saldos s on s.alquiler_id = a.id
where a.taller_id = pro_mi_taller();

-- ───────── permisos ─────────
revoke all on pro_saldos, pro_promociones_vigentes, pro_mis_alquileres from anon, public;
grant select on pro_saldos, pro_promociones_vigentes, pro_mis_alquileres to authenticated;
do $$ declare f text; begin
  foreach f in array array['pro__bonif_calc(text,numeric,int,int,numeric,numeric)','pro__aplicar_bonif(uuid)','pro__promo_ok(pro_promociones,uuid,uuid,date)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  grant execute on function public.pro__promo_ok(pro_promociones,uuid,uuid,date) to authenticated;   -- la usa una vista (dueño distinto)
  foreach f in array array['pro_registrar_movimiento(uuid,text,numeric,text,text,text,uuid)','pro_anular_movimiento(uuid,text)','pro_validar_compra(uuid,uuid,text,text,numeric)',
    'pro_anular_compra(uuid,text)','pro_aplicar_importacion(jsonb,jsonb)','pro_revertir_importacion(uuid)','pro_reservar(uuid,timestamptz,timestamptz,boolean,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['pro_cotizar(uuid,timestamptz,timestamptz)','pro_entregar(uuid,uuid[],timestamptz,uuid,text)','pro_devolver(uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
