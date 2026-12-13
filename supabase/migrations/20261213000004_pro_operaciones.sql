-- Carril Motor PRO · Etapa 2 · Operaciones: disponibilidad, reservas, entregas, devoluciones, extensiones.
-- Toda escritura operativa pasa por funciones SECURITY DEFINER (validan rol y reglas en el servidor).
-- Zona horaria de negocio: America/Argentina/Buenos_Aires. Importes: numeric (sin coma flotante).

create extension if not exists btree_gist with schema extensions;
set search_path = public, extensions;

-- ───────── config nueva ─────────
insert into pro_config(clave, valor, descripcion) values
 ('horario_retiro_desde', '8',  'Hora (0-23) desde la que se puede retirar'),
 ('horario_retiro_hasta', '18', 'Hora (0-23) hasta la que se puede retirar (exclusiva)'),
 ('tolerancia_retiro_horas', '3', 'Horas de espera tras la hora de retiro antes de liberar una reserva no retirada'),
 ('tolerancia_periodo_min', '60', 'Minutos de gracia al vencer un período de 24 h antes de cobrar el siguiente'),
 ('duracion_maxima_dias', '10', 'Duración máxima de un alquiler (incluidas extensiones)'),
 ('umbral_limitada', '1', 'Con esta cantidad de unidades libres o menos se muestra "Disponibilidad limitada"'),
 ('preparacion_horas', '0', 'Horas de preparación entre una devolución y el siguiente retiro'),
 ('inspeccion_obligatoria', 'false', 'Si es true, toda devolución deja la unidad "pendiente de inspección"')
on conflict do nothing;
revoke execute on function public.pro_cfg_num(text, numeric) from public, anon, authenticated;

-- ───────── tablas ─────────
create table pro_feriados (fecha date primary key, nombre text not null);
create table pro_terminos (
  id uuid primary key default gen_random_uuid(), version int not null, titulo text not null,
  texto text not null, vigente boolean not null default false, created_at timestamptz not null default now());

create table pro_reservas (
  id uuid primary key default gen_random_uuid(),
  taller_id uuid not null references pro_talleres(id),
  cuenta_id uuid references pro_cuentas(user_id),
  modelo_id uuid not null references pro_modelos(id),
  retiro_desde timestamptz not null,
  devolucion_prevista timestamptz not null,
  estado text not null default 'confirmada' check (estado in ('confirmada','condicionada','cumplida','cancelada','vencida')),
  condiciones jsonb not null default '{}'::jsonb,
  terminos_id uuid references pro_terminos(id),
  creado_por uuid,
  cancelada_at timestamptz,
  created_at timestamptz not null default now(),
  check (devolucion_prevista > retiro_desde)
);
create index on pro_reservas(modelo_id, estado);
create index on pro_reservas(taller_id);

create table pro_alquileres (
  id uuid primary key default gen_random_uuid(),
  atencion_id uuid not null default gen_random_uuid(),
  taller_id uuid not null references pro_talleres(id),
  reserva_id uuid references pro_reservas(id),
  unidad_id uuid not null references pro_unidades(id),
  modelo_id uuid not null references pro_modelos(id),
  retirado_at timestamptz not null default now(),
  devolucion_prevista timestamptz not null,
  devuelto_at timestamptz,
  estado text not null default 'activo' check (estado in ('activo','devuelto')),
  tarifa_24h numeric(14,2) not null,
  garantia jsonb not null default '{}'::jsonb,
  condiciones jsonb not null default '{}'::jsonb,
  periodos_facturables int,
  importe_devengado numeric(14,2),
  operador uuid,
  excepcion_motivo text,
  created_at timestamptz not null default now(),
  -- una unidad no puede estar en dos alquileres a la vez (defensa final contra doble asignación)
  constraint alquiler_sin_solape exclude using gist (
    unidad_id with =,
    tstzrange(retirado_at, coalesce(devuelto_at, 'infinity'::timestamptz), '[)') with &&)
);
create index on pro_alquileres(taller_id);
create index on pro_alquileres(modelo_id, estado);

create table pro_inspecciones (
  id uuid primary key default gen_random_uuid(),
  alquiler_id uuid not null references pro_alquileres(id),
  unidad_id uuid not null references pro_unidades(id),
  resultado text not null check (resultado in ('ok','incompleta','danada')),
  notas text, operador uuid, at timestamptz not null default now());

create table pro_extensiones (
  id uuid primary key default gen_random_uuid(),
  alquiler_id uuid not null references pro_alquileres(id),
  anterior timestamptz not null, nueva timestamptz not null,
  estado text not null default 'pendiente' check (estado in ('aprobada','rechazada','pendiente')),
  motivo text, solicitada_por uuid, resuelta_por uuid, created_at timestamptz not null default now());

create table pro_lista_espera (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null references pro_modelos(id),
  taller_id uuid not null references pro_talleres(id),
  cuenta_id uuid references pro_cuentas(user_id),
  estado text not null default 'esperando' check (estado in ('esperando','avisado','cancelada')),
  created_at timestamptz not null default now(), avisado_at timestamptz);
create unique index on pro_lista_espera(modelo_id, taller_id) where estado = 'esperando';

do $$ declare t text; begin
  foreach t in array array['pro_feriados','pro_terminos','pro_reservas','pro_alquileres','pro_inspecciones','pro_extensiones','pro_lista_espera'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
  end loop;
  foreach t in array array['pro_reservas','pro_alquileres','pro_extensiones'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.pro_audit()', t);
  end loop;
end $$;
create policy admin_write on pro_feriados for all to authenticated using (is_admin()) with check (is_admin());
create policy admin_write on pro_terminos for all to authenticated using (is_admin()) with check (is_admin());
-- el cliente lee términos vigentes y sus feriados (para mostrar cuándo no se cobra)
create policy cliente_read on pro_terminos for select to authenticated using (is_cliente() and vigente);
create policy cliente_read on pro_feriados for select to authenticated using (is_cliente());

insert into pro_terminos(version, titulo, texto, vigente) values
 (1, 'Condiciones del alquiler (BORRADOR)', 'BORRADOR pendiente de revisión profesional. El cliente se responsabiliza por la herramienta desde el retiro hasta la devolución presencial. Responde por daños, faltantes y pérdidas. El alquiler se cobra por períodos de 24 horas desde el retiro efectivo; domingos y feriados no se cobran. La garantía no constituye un ingreso por alquiler. Las reservas no retiradas dentro de la tolerancia se liberan.', true);

-- feriados inamovibles (los trasladables y puentes se cargan a mano desde Configuración)
insert into pro_feriados(fecha, nombre) values
 ('2026-12-25','Navidad'),('2027-01-01','Año Nuevo'),('2027-03-24','Día de la Memoria'),('2027-04-02','Día del Veterano de Malvinas'),
 ('2027-05-01','Día del Trabajador'),('2027-05-25','Revolución de Mayo'),('2027-06-20','Paso a la Inmortalidad del Gral. Belgrano'),
 ('2027-07-09','Día de la Independencia'),('2027-12-08','Inmaculada Concepción'),('2027-12-25','Navidad')
on conflict do nothing;

-- ───────── funciones base ─────────
create or replace function pro_mi_taller() returns uuid language sql stable security definer set search_path = public as $$
  select c.taller_id from pro_cuentas c join pro_talleres t on t.id = c.taller_id
  where c.user_id = auth.uid() and c.estado = 'activa' and t.estado = 'activo' $$;

create or replace function pro_es_facturable(ts timestamptz) returns boolean language sql stable security definer set search_path = public as $$
  select extract(dow from ts at time zone 'America/Argentina/Buenos_Aires') <> 0
     and not exists (select 1 from pro_feriados f where f.fecha = (ts at time zone 'America/Argentina/Buenos_Aires')::date) $$;

-- Períodos facturables: períodos de 24 h desde el retiro; se cobra cada período INICIADO que arranca en día hábil.
-- El primero siempre cuenta (mínimo); los siguientes solo si arrancan antes de (fin - tolerancia).
create or replace function pro_periodos(p_ini timestamptz, p_fin timestamptz) returns int language plpgsql stable security definer set search_path = public as $$
declare k int := 0; n int := 0; s timestamptz; tol interval := make_interval(mins => pro_cfg_num('tolerancia_periodo_min', 60)::int);
begin
  if p_fin <= p_ini then return 0; end if;
  loop
    s := p_ini + k * interval '24 hours';
    exit when s >= p_fin or k > 400;
    if (k = 0 or s < p_fin - tol) and pro_es_facturable(s) then n := n + 1; end if;
    k := k + 1;
  end loop;
  return n;
end $$;

-- Garantía efectiva. Precedencia: herramienta obligatoria > excepción del cliente > herramienta > categoría > general.
create or replace function pro_garantia(m pro_modelos, t pro_talleres) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k pro_categorias; v_tipo text; v_valor numeric; v_origen text;
begin
  select * into k from pro_categorias where id = t.categoria_id;
  if m.garantia_obligatoria and m.garantia_tipo <> 'general' then v_tipo := m.garantia_tipo; v_valor := m.garantia_valor; v_origen := 'herramienta (obligatoria)';
  elsif t.excepciones ? 'garantia_tipo' then v_tipo := t.excepciones->>'garantia_tipo'; v_valor := nullif(t.excepciones->>'garantia_valor','')::numeric; v_origen := 'cliente (excepción)';
  elsif m.garantia_tipo <> 'general' then v_tipo := m.garantia_tipo; v_valor := m.garantia_valor; v_origen := 'herramienta';
  elsif k.id is not null and k.garantia_tipo <> 'general' then v_tipo := k.garantia_tipo; v_valor := k.garantia_valor; v_origen := 'categoría ' || k.nombre;
  else v_tipo := coalesce((select c.valor #>> '{}' from pro_config c where c.clave = 'garantia_tipo'), 'exenta');
       v_valor := pro_cfg_num('garantia_valor', 0); v_origen := 'general'; end if;
  return jsonb_build_object('tipo', v_tipo, 'valor', v_valor, 'origen', v_origen,
    'monto', case v_tipo when 'fija' then coalesce(v_valor,0) when 'porcentaje' then round(m.costo_reposicion * coalesce(v_valor,0) / 100, 2) else 0 end);
end $$;

create or replace function pro_expirar_reservas() returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update pro_reservas set estado = 'vencida'
  where estado in ('confirmada','condicionada')
    and retiro_desde + make_interval(hours => pro_cfg_num('tolerancia_retiro_horas', 3)::int) < now();
  get diagnostics n = row_count; return n;
end $$;

-- Capacidad de un modelo para una ventana. Conservador: cada reserva que se solapa con la ventana consume una unidad.
-- Un alquiler vencido sin devolver NUNCA libera su unidad.
create or replace function pro__capacidad(p_modelo uuid, p_desde timestamptz, p_hasta timestamptz,
                                         p_excl_alquiler uuid default null, p_excl_reserva uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ops int; activos int; bloquean int; resv int; prep interval := make_interval(hours => pro_cfg_num('preparacion_horas', 0)::int);
begin
  select count(*) into ops from pro_unidades where modelo_id = p_modelo and estado_fisico = 'operativa' and deleted_at is null;
  select count(*) into activos from pro_alquileres where modelo_id = p_modelo and estado = 'activo' and id is distinct from p_excl_alquiler;
  select count(*) into bloquean from pro_alquileres where modelo_id = p_modelo and estado = 'activo' and id is distinct from p_excl_alquiler
     and (devolucion_prevista < now() or devolucion_prevista + prep > p_desde);
  select count(*) into resv from pro_reservas where modelo_id = p_modelo and estado in ('confirmada','condicionada')
     and id is distinct from p_excl_reserva and retiro_desde < p_hasta and devolucion_prevista + prep > p_desde;
  return jsonb_build_object('operativas', ops, 'firmes', ops - activos - resv, 'proyectadas', ops - bloquean - resv);
end $$;

-- Evaluación completa de una solicitud de reserva (misma lógica para cotizar y reservar).
create or replace function pro__evaluar(p_taller uuid, p_modelo uuid, p_retiro timestamptz, p_dev timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m pro_modelos; t pro_talleres; k pro_categorias; cap jsonb; tarifa numeric; per int; hh int; maxd numeric; lim numeric; expo numeric; nres int; nsim int;
  tz text := 'America/Argentina/Buenos_Aires';
  fail text;
begin
  select * into m from pro_modelos where id = p_modelo and publicado and deleted_at is null;
  select * into t from pro_talleres where id = p_taller and estado = 'activo';
  if m.id is null then return jsonb_build_object('ok', false, 'motivo', 'La herramienta no está disponible.'); end if;
  if t.id is null then return jsonb_build_object('ok', false, 'motivo', 'Tu cuenta no está habilitada para reservar.'); end if;
  select * into k from pro_categorias where id = t.categoria_id;
  tarifa := pro_tarifa(m);
  per := pro_periodos(p_retiro, p_dev);
  hh := extract(hour from p_retiro at time zone tz);
  maxd := pro_cfg_num('duracion_maxima_dias', 10);

  if k.id is null or not k.activa or not k.acceso_alquiler then fail := 'Tu categoría todavía no tiene el alquiler habilitado. Consultanos.';
  elsif p_dev <= p_retiro then fail := 'La devolución tiene que ser posterior al retiro.';
  elsif p_retiro < now() - interval '5 minutes' then fail := 'El retiro no puede ser en el pasado.';
  elsif not pro_es_facturable(p_retiro) then fail := 'Ese día estamos cerrados (domingo o feriado). Elegí otro día de retiro.';
  elsif hh < pro_cfg_num('horario_retiro_desde', 8) or hh >= pro_cfg_num('horario_retiro_hasta', 18) then
       fail := format('Retiramos entre las %s:00 y las %s:00 hs.', pro_cfg_num('horario_retiro_desde', 8)::int, pro_cfg_num('horario_retiro_hasta', 18)::int);
  elsif p_dev - p_retiro > make_interval(days => maxd::int) then fail := format('La duración máxima es de %s días.', maxd::int);
  end if;
  if fail is not null then return jsonb_build_object('ok', false, 'motivo', fail, 'tarifa_24h', tarifa); end if;

  -- límites de la categoría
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
    return jsonb_build_object('ok', true, 'estado', 'confirmada', 'tarifa_24h', tarifa, 'periodos', per, 'estimado', per * tarifa, 'garantia', pro_garantia(m, t));
  elsif (cap->>'proyectadas')::int > 0 then
    return jsonb_build_object('ok', true, 'estado', 'condicionada', 'tarifa_24h', tarifa, 'periodos', per, 'estimado', per * tarifa, 'garantia', pro_garantia(m, t),
      'aviso', 'Esta fecha depende de que otro cliente devuelva a tiempo. Si hay una demora te avisamos y te ofrecemos alternativas.');
  end if;
  return jsonb_build_object('ok', false, 'motivo', 'No hay disponibilidad para esas fechas.', 'sin_disponibilidad', true, 'tarifa_24h', tarifa);
end $$;

-- ───────── RPC del cliente ─────────
create or replace function pro_cotizar(p_modelo uuid, p_retiro timestamptz, p_dev timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not is_cliente() then raise exception 'Sin acceso'; end if;
  perform pro_expirar_reservas();
  return pro__evaluar(pro_mi_taller(), p_modelo, p_retiro, p_dev);
end $$;

create or replace function pro_reservar(p_modelo uuid, p_retiro timestamptz, p_dev timestamptz, p_acepta boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tid uuid := pro_mi_taller(); ev jsonb; rid uuid; term uuid;
begin
  if not is_cliente() or tid is null then raise exception 'Sin acceso'; end if;
  if not coalesce(p_acepta, false) then raise exception 'Tenés que aceptar las condiciones'; end if;
  perform pg_advisory_xact_lock(hashtext('pro_modelo:' || p_modelo::text));  -- serializa reservas del mismo modelo
  perform pro_expirar_reservas();
  -- idempotencia: el mismo pedido repetido devuelve la reserva ya hecha
  select id into rid from pro_reservas where taller_id = tid and modelo_id = p_modelo and retiro_desde = p_retiro
     and devolucion_prevista = p_dev and estado in ('confirmada','condicionada');
  if rid is not null then return jsonb_build_object('ok', true, 'reserva_id', rid, 'repetida', true); end if;
  ev := pro__evaluar(tid, p_modelo, p_retiro, p_dev);
  if not (ev->>'ok')::boolean then return ev; end if;
  select id into term from pro_terminos where vigente order by version desc limit 1;
  insert into pro_reservas(taller_id, cuenta_id, modelo_id, retiro_desde, devolucion_prevista, estado, condiciones, terminos_id, creado_por)
  values (tid, auth.uid(), p_modelo, p_retiro, p_dev, ev->>'estado',
          ev - 'ok' - 'estado' || jsonb_build_object('aceptado_at', now()), term, auth.uid())
  returning id into rid;
  return ev || jsonb_build_object('reserva_id', rid);
end $$;

create or replace function pro_cancelar_reserva(p_reserva uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r pro_reservas;
begin
  select * into r from pro_reservas where id = p_reserva for update;
  if r.id is null then raise exception 'No existe'; end if;
  if not (is_staff() or (is_cliente() and r.taller_id = pro_mi_taller())) then raise exception 'Sin acceso'; end if;
  if r.estado not in ('confirmada','condicionada') then raise exception 'La reserva ya no se puede cancelar'; end if;
  update pro_reservas set estado = 'cancelada', cancelada_at = now() where id = p_reserva;
end $$;

create or replace function pro_estado_disponibilidad(p_modelo uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cap jsonb; d int; c jsonb; umbral int := pro_cfg_num('umbral_limitada', 1)::int;
  base timestamptz := date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires';
begin
  if not (is_cliente() or is_staff()) then raise exception 'Sin acceso'; end if;
  perform pro_expirar_reservas();
  cap := pro__capacidad(p_modelo, now(), now() + interval '1 day');
  if (cap->>'firmes')::int > umbral then return jsonb_build_object('estado', 'disponible'); end if;
  if (cap->>'firmes')::int > 0 then return jsonb_build_object('estado', 'limitada'); end if;
  for d in 1..21 loop
    c := pro__capacidad(p_modelo, base + d * interval '1 day', base + (d + 1) * interval '1 day');
    if (c->>'proyectadas')::int > 0 then
      return jsonb_build_object('estado', 'proxima', 'fecha', (base + d * interval '1 day' at time zone 'America/Argentina/Buenos_Aires')::date); end if;
  end loop;
  return jsonb_build_object('estado', 'no_disponible');
end $$;

create or replace function pro_unirse_lista_espera(p_modelo uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_cliente() then raise exception 'Sin acceso'; end if;
  insert into pro_lista_espera(modelo_id, taller_id, cuenta_id) values (p_modelo, pro_mi_taller(), auth.uid()) on conflict do nothing;
end $$;

create or replace function pro_solicitar_extension(p_alquiler uuid, p_nueva timestamptz, p_motivo text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; cap jsonb; ok boolean; eid uuid; maxd int := pro_cfg_num('duracion_maxima_dias', 10)::int;
begin
  select * into a from pro_alquileres where id = p_alquiler for update;
  if a.id is null or a.estado <> 'activo' then raise exception 'El alquiler no está activo'; end if;
  if not (is_staff() or (is_cliente() and a.taller_id = pro_mi_taller())) then raise exception 'Sin acceso'; end if;
  if p_nueva <= a.devolucion_prevista then raise exception 'La nueva fecha tiene que ser posterior a la actual'; end if;
  if p_nueva - a.retirado_at > make_interval(days => maxd) then raise exception 'Superaría la duración máxima de % días', maxd; end if;
  perform pg_advisory_xact_lock(hashtext('pro_modelo:' || a.modelo_id::text));
  cap := pro__capacidad(a.modelo_id, a.devolucion_prevista, p_nueva, a.id);
  -- esta unidad ya está en poder del cliente: la extensión solo es posible si sobra capacidad para las reservas que se solapan
  ok := (cap->>'proyectadas')::int - 1 >= 0;
  insert into pro_extensiones(alquiler_id, anterior, nueva, estado, motivo, solicitada_por)
  values (a.id, a.devolucion_prevista, p_nueva, case when ok then 'aprobada' else 'pendiente' end, p_motivo, auth.uid()) returning id into eid;
  if ok then update pro_alquileres set devolucion_prevista = p_nueva where id = a.id; end if;
  return jsonb_build_object('extension_id', eid, 'estado', case when ok then 'aprobada' else 'pendiente' end,
    'mensaje', case when ok then 'Extensión confirmada.' else 'Hay una reserva posterior. Lo revisamos con vos y te avisamos.' end);
end $$;

-- ───────── RPC del personal ─────────
create or replace function pro_entregar(p_taller uuid, p_unidades uuid[], p_dev timestamptz, p_reserva uuid default null, p_excepcion text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t pro_talleres; u pro_unidades; m pro_modelos; aid uuid := gen_random_uuid(); ids uuid[] := '{}'; nid uuid; cap jsonb; r pro_reservas; uid uuid; reserva_usada boolean := false;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  select * into t from pro_talleres where id = p_taller;
  if t.id is null or t.estado <> 'activo' then raise exception 'El taller no existe o está suspendido'; end if;
  if p_dev <= now() then raise exception 'La devolución prevista tiene que ser futura'; end if;
  if cardinality(p_unidades) = 0 then raise exception 'Elegí al menos una unidad'; end if;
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
      -- sin reserva propia: no se puede pisar la reserva de otro cliente salvo excepción documentada
      cap := pro__capacidad(u.modelo_id, now(), p_dev);
      if ((cap->>'operativas')::int - (select count(*) from pro_alquileres where modelo_id = u.modelo_id and estado = 'activo')
          - (select count(*) from pro_reservas where modelo_id = u.modelo_id and estado in ('confirmada','condicionada') and retiro_desde < p_dev and devolucion_prevista > now())) <= 0
         and nullif(trim(coalesce(p_excepcion,'')),'') is null then
        raise exception 'Todas las unidades de este modelo están reservadas en ese período. Para entregar igual hace falta una excepción con motivo.';
      end if;
    end if;
    insert into pro_alquileres(atencion_id, taller_id, reserva_id, unidad_id, modelo_id, devolucion_prevista, tarifa_24h, garantia, condiciones, operador, excepcion_motivo)
    values (aid, p_taller, r.id, u.id, u.modelo_id, p_dev, pro_tarifa(m), pro_garantia(m, t),
            jsonb_build_object('categoria', (select nombre from pro_categorias where id = t.categoria_id), 'tarifa_pct_general', pro_cfg_num('tarifa_pct', 12)), auth.uid(), nullif(trim(coalesce(p_excepcion,'')),''))
    returning id into nid;
    ids := ids || nid;
    if r.id is not null then update pro_reservas set estado = 'cumplida' where id = r.id; reserva_usada := true; end if;
  end loop;
  return jsonb_build_object('atencion_id', aid, 'alquileres', to_jsonb(ids));
end $$;

create or replace function pro_devolver(p_alquiler uuid, p_resultado text, p_notas text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; per int; imp numeric; nuevo_estado text; ahora timestamptz := now();
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  if p_resultado not in ('ok','incompleta','danada') then raise exception 'Resultado inválido'; end if;
  select * into a from pro_alquileres where id = p_alquiler for update;
  if a.id is null then raise exception 'No existe el alquiler'; end if;
  if a.estado <> 'activo' then raise exception 'Este alquiler ya fue devuelto'; end if;
  per := pro_periodos(a.retirado_at, ahora);
  imp := per * a.tarifa_24h;
  update pro_alquileres set devuelto_at = ahora, estado = 'devuelto', periodos_facturables = per, importe_devengado = imp where id = a.id;
  nuevo_estado := case p_resultado when 'incompleta' then 'incompleta' when 'danada' then 'danada'
                  else case when (select c.valor from pro_config c where c.clave = 'inspeccion_obligatoria') = 'true'::jsonb then 'pendiente_inspeccion' else 'operativa' end end;
  update pro_unidades set estado_fisico = nuevo_estado where id = a.unidad_id;
  insert into pro_inspecciones(alquiler_id, unidad_id, resultado, notas, operador) values (a.id, a.unidad_id, p_resultado, p_notas, auth.uid());
  return jsonb_build_object('periodos', per, 'importe_devengado', imp, 'horas_ocupacion', round(extract(epoch from (ahora - a.retirado_at)) / 3600, 1),
    'unidad_estado', nuevo_estado, 'sin_dias_facturables', per = 0);
end $$;

create or replace function pro_resolver_extension(p_ext uuid, p_aprobar boolean) returns void
language plpgsql security definer set search_path = public as $$
declare e pro_extensiones;
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  select * into e from pro_extensiones where id = p_ext for update;
  if e.id is null or e.estado <> 'pendiente' then raise exception 'Solicitud no pendiente'; end if;
  update pro_extensiones set estado = case when p_aprobar then 'aprobada' else 'rechazada' end, resuelta_por = auth.uid() where id = p_ext;
  if p_aprobar then update pro_alquileres set devolucion_prevista = e.nueva where id = e.alquiler_id and estado = 'activo'; end if;
end $$;

-- ───────── permisos de ejecución ─────────
do $$ declare f text; begin
  foreach f in array array['pro_es_facturable(timestamptz)','pro_periodos(timestamptz,timestamptz)','pro_garantia(pro_modelos,pro_talleres)','pro_expirar_reservas()',
    'pro__capacidad(uuid,timestamptz,timestamptz,uuid,uuid)','pro__evaluar(uuid,uuid,timestamptz,timestamptz)','pro_mi_taller()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['pro_cotizar(uuid,timestamptz,timestamptz)','pro_reservar(uuid,timestamptz,timestamptz,boolean)','pro_cancelar_reserva(uuid)',
    'pro_estado_disponibilidad(uuid)','pro_unirse_lista_espera(uuid)','pro_solicitar_extension(uuid,timestamptz,text)',
    'pro_entregar(uuid,uuid[],timestamptz,uuid,text)','pro_devolver(uuid,text,text)','pro_resolver_extension(uuid,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ───────── vistas para el cliente ─────────
create view pro_mis_reservas as
select r.id, r.modelo_id, m.nombre as modelo, r.retiro_desde, r.devolucion_prevista, r.estado, r.condiciones->>'estimado' as estimado, r.created_at
from pro_reservas r join pro_modelos m on m.id = r.modelo_id
where r.taller_id = pro_mi_taller();

create view pro_mis_alquileres as
select a.id, a.modelo_id, m.nombre as modelo, u.codigo as unidad, a.retirado_at, a.devolucion_prevista, a.devuelto_at, a.estado,
       a.tarifa_24h, a.garantia->>'monto' as garantia_monto, a.periodos_facturables, a.importe_devengado,
       (select e.estado from pro_extensiones e where e.alquiler_id = a.id and e.estado = 'pendiente' limit 1) as extension_pendiente
from pro_alquileres a join pro_modelos m on m.id = a.modelo_id join pro_unidades u on u.id = a.unidad_id
where a.taller_id = pro_mi_taller();

revoke all on pro_mis_reservas, pro_mis_alquileres from anon, public;
grant select on pro_mis_reservas, pro_mis_alquileres to authenticated;

-- ───────── limpieza programada de reservas vencidas (si pg_cron está disponible) ─────────
do $$ begin
  begin
    create extension if not exists pg_cron;
    perform cron.schedule('pro_expirar_reservas', '*/10 * * * *', 'select public.pro_expirar_reservas()');
  exception when others then raise notice 'pg_cron no disponible: las reservas se liberan al consultar disponibilidad'; end;
end $$;
