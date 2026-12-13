-- Carril Motor PRO · Etapa 4 · Fidelización: programa "Alquilá y equipate", adquisiciones, avisos, recomendaciones de categoría.
-- Reglas: progreso ligado a una herramienta concreta; un alquiler solo acredita una vez; extensiones no suman;
-- un logro alcanzado no se pierde si después cambian las condiciones del programa.
set search_path = public, extensions;

insert into pro_config(clave, valor, descripcion) values
 ('reco_min_alquileres', '5', 'Recomendación de categoría: alquileres completados mínimos'),
 ('reco_min_puntualidad_pct', '90', 'Recomendación de categoría: % mínimo de devoluciones en fecha'),
 ('reco_min_antiguedad_dias', '30', 'Recomendación de categoría: antigüedad mínima del cliente (días)')
on conflict do nothing;

create table pro_notificaciones (
  id uuid primary key default gen_random_uuid(),
  taller_id uuid not null references pro_talleres(id),
  tipo text not null, titulo text not null, mensaje text,
  leida_at timestamptz,
  dedupe_key text unique,                    -- evita avisos duplicados
  created_at timestamptz not null default now());
create index on pro_notificaciones(taller_id, created_at desc);

create table pro_programas (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null unique references pro_modelos(id),   -- un solo programa por herramienta
  activo boolean not null default true,
  modalidad text not null default 'contador' check (modalidad in ('contador','continuo')),
  alquileres_requeridos int check (alquileres_requeridos > 0),
  vigencia_meses int check (vigencia_meses > 0),               -- null = sin vencimiento; ventana móvil
  categorias uuid[],
  duracion_min_periodos int not null default 1,
  cuenta_gratis boolean not null default false,                -- ¿un alquiler totalmente bonificado cuenta?
  separacion_min_horas int not null default 0,                 -- anti-fragmentación
  tipo_entrega text not null default 'nueva' check (tipo_entrega in ('nueva','usada')),
  importe_adicional numeric(14,2) not null default 0,
  valor_adquisicion numeric(14,2),                             -- modalidad continuo
  periodos_para_opcion int check (periodos_para_opcion > 0),   -- modalidad continuo
  condiciones text,
  created_at timestamptz not null default now(),
  check ((modalidad = 'contador' and alquileres_requeridos is not null) or (modalidad = 'continuo' and valor_adquisicion is not null and periodos_para_opcion is not null))
);

create table pro_acreditaciones (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references pro_programas(id),
  taller_id uuid not null references pro_talleres(id),
  alquiler_id uuid not null references pro_alquileres(id),
  estado text not null default 'vigente' check (estado in ('vigente','anulada')),
  origen text not null default 'auto' check (origen in ('auto','manual')),
  motivo text,
  consumida_adq uuid,
  created_at timestamptz not null default now(),
  unique (programa_id, alquiler_id)                            -- un alquiler no se acredita dos veces
);
create index on pro_acreditaciones(programa_id, taller_id);

create table pro_logros (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references pro_programas(id),
  taller_id uuid not null references pro_talleres(id),
  requeridos int not null,                                     -- condición vigente cuando se alcanzó
  consumido boolean not null default false,
  created_at timestamptz not null default now());
create unique index on pro_logros(programa_id, taller_id) where not consumido;

create table pro_adquisiciones (
  id uuid primary key default gen_random_uuid(),
  programa_id uuid not null references pro_programas(id),
  taller_id uuid not null references pro_talleres(id),
  modelo_id uuid not null references pro_modelos(id),
  alquiler_id uuid references pro_alquileres(id),
  estado text not null default 'solicitada' check (estado in ('solicitada','aprobada','entregada','rechazada')),
  tipo_entrega text not null,
  unidad_id uuid references pro_unidades(id),
  importe_adicional numeric(14,2) not null default 0,
  importe_cobrado numeric(14,2), medio text,
  nota text, snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), resuelta_at timestamptz, resuelta_por uuid);
create unique index on pro_adquisiciones(programa_id, taller_id) where estado in ('solicitada','aprobada');

do $$ declare t text; begin
  foreach t in array array['pro_notificaciones','pro_programas','pro_acreditaciones','pro_logros','pro_adquisiciones'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
  end loop;
  foreach t in array array['pro_programas','pro_acreditaciones','pro_adquisiciones'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.pro_audit()', t);
  end loop;
end $$;
create policy admin_write on pro_programas for all to authenticated using (is_admin()) with check (is_admin());

-- ───────── avisos ─────────
create or replace function pro__avisar(p_taller uuid, p_tipo text, p_titulo text, p_msg text, p_key text) returns void
language sql security definer set search_path = public as $$
  insert into pro_notificaciones(taller_id, tipo, titulo, mensaje, dedupe_key) values (p_taller, p_tipo, p_titulo, p_msg, p_key) on conflict (dedupe_key) do nothing $$;

-- ───────── logro ─────────
create or replace function pro__chequear_logro(p_programa uuid, p_taller uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p pro_programas; cnt int; n int; nombre text;
begin
  select * into p from pro_programas where id = p_programa;
  if p.id is null or p.modalidad <> 'contador' then return; end if;
  if exists (select 1 from pro_logros where programa_id = p.id and taller_id = p_taller and not consumido) then return; end if;
  select count(*) into cnt from pro_acreditaciones a where a.programa_id = p.id and a.taller_id = p_taller and a.estado = 'vigente' and a.consumida_adq is null
     and (p.vigencia_meses is null or a.created_at > now() - make_interval(months => p.vigencia_meses));
  if cnt >= p.alquileres_requeridos then
    insert into pro_logros(programa_id, taller_id, requeridos) values (p.id, p_taller, p.alquileres_requeridos);
    select m.nombre into nombre from pro_modelos m where m.id = p.modelo_id;
    select count(*) into n from pro_logros where programa_id = p.id and taller_id = p_taller;
    perform pro__avisar(p_taller, 'logro', '¡Conseguiste tu herramienta!', format('Completaste %s alquileres de %s. Ya podés pedirla desde Beneficios.', p.alquileres_requeridos, nombre), 'logro:' || p.id || ':' || p_taller || ':' || n);
  end if;
end $$;

-- ───────── acreditación automática (idempotente; se re-evalúa ante cualquier cambio económico o de inspección) ─────────
create or replace function pro__sync_acreditacion(p_alquiler uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; p pro_programas; t pro_talleres; ok boolean; saldo numeric; ult text; c pro_acreditaciones; nombre text; cnt int;
begin
  select * into a from pro_alquileres where id = p_alquiler;
  if a.id is null then return; end if;
  select * into p from pro_programas where modelo_id = a.modelo_id and activo and modalidad = 'contador';
  if p.id is null then return; end if;
  select * into t from pro_talleres where id = a.taller_id;
  select * into c from pro_acreditaciones where programa_id = p.id and alquiler_id = a.id;
  if c.id is not null and c.origen = 'manual' then return; end if;
  select coalesce(a.importe_devengado,0)
       + coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo = 'cargo'),0)
       - a.importe_bonificado
       - coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo in ('bonificacion','cobro','aplicacion_garantia')),0) into saldo;
  select resultado into ult from pro_inspecciones where alquiler_id = a.id order by at desc limit 1;
  ok := a.estado = 'devuelto'
    and coalesce(a.periodos_facturables, 0) >= p.duracion_min_periodos
    and (p.categorias is null or t.categoria_id = any(p.categorias))
    and ult = 'ok'                                                             -- una incidencia pendiente bloquea
    and saldo <= 0                                                             -- un alquiler impago no computa
    and (p.cuenta_gratis or (coalesce(a.importe_devengado,0) - a.importe_bonificado) > 0)   -- totalmente gratis no computa
    and not exists (                                                           -- anti-fragmentación
      select 1 from pro_acreditaciones x join pro_alquileres b on b.id = x.alquiler_id
      where p.separacion_min_horas > 0 and x.programa_id = p.id and x.taller_id = a.taller_id and x.estado = 'vigente' and x.alquiler_id <> a.id
        and ((b.devuelto_at > a.retirado_at - make_interval(hours => p.separacion_min_horas) and b.devuelto_at <= a.retirado_at)
          or (b.retirado_at >= a.devuelto_at and b.retirado_at < a.devuelto_at + make_interval(hours => p.separacion_min_horas))));
  if ok then
    if c.id is null then
      insert into pro_acreditaciones(programa_id, taller_id, alquiler_id) values (p.id, a.taller_id, a.id);
    elsif c.estado = 'anulada' then
      update pro_acreditaciones set estado = 'vigente', motivo = null where id = c.id;
    else return; end if;
    select m.nombre into nombre from pro_modelos m where m.id = p.modelo_id;
    select count(*) into cnt from pro_acreditaciones x where x.programa_id = p.id and x.taller_id = a.taller_id and x.estado = 'vigente' and x.consumida_adq is null
       and (p.vigencia_meses is null or x.created_at > now() - make_interval(months => p.vigencia_meses));
    perform pro__avisar(a.taller_id, 'acreditacion', 'Alquiler acreditado', format('%s de %s alquileres de %s. %s', least(cnt, p.alquileres_requeridos), p.alquileres_requeridos, nombre,
      case when cnt >= p.alquileres_requeridos then '¡Ya llegaste a la meta!' else format('Te faltan %s.', p.alquileres_requeridos - cnt) end), 'acred:' || a.id);
    perform pro__chequear_logro(p.id, a.taller_id);
  elsif c.id is not null and c.estado = 'vigente' and c.consumida_adq is null then
    update pro_acreditaciones set estado = 'anulada', motivo = 'Las condiciones de elegibilidad dejaron de cumplirse' where id = c.id;
  end if;
end $$;

create or replace function pro__trg_sync_alquiler() returns trigger language plpgsql security definer set search_path = public as $$
begin perform pro__sync_acreditacion(new.id); return new; end $$;
create or replace function pro__trg_sync_hijo() returns trigger language plpgsql security definer set search_path = public as $$
begin perform pro__sync_acreditacion(new.alquiler_id); return new; end $$;

create trigger sync_acred_alquiler after update of estado, importe_devengado, importe_bonificado, periodos_facturables on pro_alquileres for each row execute function pro__trg_sync_alquiler();
create trigger sync_acred_mov after insert or update of anulado_at on pro_movimientos for each row execute function pro__trg_sync_hijo();
create trigger sync_acred_insp after insert on pro_inspecciones for each row execute function pro__trg_sync_hijo();

-- ───────── acciones del cliente ─────────
create or replace function pro_solicitar_adquisicion(p_programa uuid, p_alquiler uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tid uuid := pro_mi_taller(); p pro_programas; t pro_talleres; l pro_logros; q uuid; per int; al pro_alquileres; ids uuid[]; ex pro_adquisiciones;
begin
  if not is_cliente() or tid is null then raise exception 'Sin acceso'; end if;
  select * into p from pro_programas where id = p_programa and activo;
  select * into t from pro_talleres where id = tid;
  if p.id is null or (p.categorias is not null and not t.categoria_id = any(p.categorias)) then raise exception 'Este programa no está disponible para tu cuenta'; end if;
  select * into ex from pro_adquisiciones where programa_id = p.id and taller_id = tid and estado in ('solicitada','aprobada');
  if ex.id is not null then return jsonb_build_object('id', ex.id, 'repetida', true); end if;
  if p.modalidad = 'contador' then
    perform pro__chequear_logro(p.id, tid);
    select * into l from pro_logros where programa_id = p.id and taller_id = tid and not consumido for update;
    if l.id is null then raise exception 'Todavía no completaste los alquileres necesarios'; end if;
    select array_agg(id) into ids from (select id from pro_acreditaciones where programa_id = p.id and taller_id = tid and estado = 'vigente' and consumida_adq is null
       and (p.vigencia_meses is null or created_at > now() - make_interval(months => p.vigencia_meses)) order by created_at limit l.requeridos) s;
    if coalesce(cardinality(ids),0) < l.requeridos then raise exception 'Se venció parte del progreso: revisá tus alquileres acreditados'; end if;
    insert into pro_adquisiciones(programa_id, taller_id, modelo_id, tipo_entrega, importe_adicional, snapshot)
    values (p.id, tid, p.modelo_id, p.tipo_entrega, p.importe_adicional, jsonb_build_object('modalidad','contador','requeridos', l.requeridos, 'importe_adicional', p.importe_adicional, 'tipo_entrega', p.tipo_entrega)) returning id into q;
    update pro_acreditaciones set consumida_adq = q where id = any(ids);
    update pro_logros set consumido = true where id = l.id;
  else
    select * into al from pro_alquileres where id = p_alquiler and taller_id = tid and modelo_id = p.modelo_id;
    if al.id is null then raise exception 'Elegí un alquiler de esta herramienta'; end if;
    per := case when al.estado = 'activo' then pro_periodos(al.retirado_at, now()) else coalesce(al.periodos_facturables, 0) end;
    if per < p.periodos_para_opcion then raise exception 'Necesitás al menos % períodos facturables (llevás %)', p.periodos_para_opcion, per; end if;
    insert into pro_adquisiciones(programa_id, taller_id, modelo_id, alquiler_id, tipo_entrega, importe_adicional, snapshot)
    values (p.id, tid, p.modelo_id, al.id, p.tipo_entrega, p.valor_adquisicion, jsonb_build_object('modalidad','continuo','periodos', per, 'valor_adquisicion', p.valor_adquisicion, 'tipo_entrega', p.tipo_entrega)) returning id into q;
  end if;
  return jsonb_build_object('id', q);
end $$;

create or replace function pro_mis_opciones() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not is_cliente() then raise exception 'Sin acceso'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('alquiler_id', a.id, 'programa_id', p.id, 'modelo', m.nombre, 'periodos', pro_periodos(a.retirado_at, now()),
      'requeridos', p.periodos_para_opcion, 'valor', p.valor_adquisicion, 'alcanzada', pro_periodos(a.retirado_at, now()) >= p.periodos_para_opcion,
      'solicitada', exists (select 1 from pro_adquisiciones q where q.programa_id = p.id and q.taller_id = a.taller_id and q.estado in ('solicitada','aprobada')))), '[]'::jsonb) into r
  from pro_alquileres a join pro_programas p on p.modelo_id = a.modelo_id and p.activo and p.modalidad = 'continuo' join pro_modelos m on m.id = a.modelo_id
  where a.taller_id = pro_mi_taller() and a.estado = 'activo';
  return r;
end $$;

create or replace function pro_marcar_avisos_leidos() returns void language sql security definer set search_path = public as $$
  update pro_notificaciones set leida_at = now() where taller_id = pro_mi_taller() and leida_at is null $$;

-- ───────── acciones del personal ─────────
create or replace function pro_resolver_adquisicion(p_id uuid, p_accion text, p_unidad uuid default null, p_nota text default null, p_cobrado numeric default null, p_medio text default null) returns void
language plpgsql security definer set search_path = public as $$
declare q pro_adquisiciones; u pro_unidades; cap jsonb; v_nombre text;
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  select * into q from pro_adquisiciones where id = p_id for update;
  if q.id is null or q.estado in ('entregada','rechazada') then raise exception 'La solicitud ya fue resuelta'; end if;
  select m.nombre into v_nombre from pro_modelos m where m.id = q.modelo_id;
  if p_accion = 'rechazar' then
    if nullif(trim(coalesce(p_nota,'')),'') is null then raise exception 'Indicá el motivo'; end if;
    update pro_adquisiciones set estado = 'rechazada', nota = p_nota, resuelta_at = now(), resuelta_por = auth.uid() where id = q.id;
    update pro_acreditaciones set consumida_adq = null where consumida_adq = q.id;      -- el progreso se devuelve al cliente
    update pro_logros set consumido = false where programa_id = q.programa_id and taller_id = q.taller_id and consumido and not exists (select 1 from pro_logros z where z.programa_id = q.programa_id and z.taller_id = q.taller_id and not z.consumido) and id = (select id from pro_logros where programa_id = q.programa_id and taller_id = q.taller_id and consumido order by created_at desc limit 1);
    perform pro__avisar(q.taller_id, 'adquisicion', 'Solicitud de herramienta', 'No pudimos aprobar tu solicitud. ' || p_nota, 'adq:' || q.id || ':rech');
  elsif p_accion = 'aprobar' then
    update pro_adquisiciones set estado = 'aprobada', nota = coalesce(p_nota, nota) where id = q.id;
    perform pro__avisar(q.taller_id, 'adquisicion', 'Solicitud aprobada', format('Aprobamos tu %s. Te avisamos cuando esté lista para retirar.', v_nombre), 'adq:' || q.id || ':apr');
  elsif p_accion = 'entregar' then
    if q.tipo_entrega = 'usada' then
      select * into u from pro_unidades where id = p_unidad and modelo_id = q.modelo_id and deleted_at is null for update;
      if u.id is null then raise exception 'Elegí una unidad de este modelo'; end if;
      if u.estado_fisico in ('vendida','retirada','extraviada') then raise exception 'La unidad no está disponible para vender'; end if;
      if exists (select 1 from pro_alquileres where unidad_id = u.id and estado = 'activo') then raise exception 'La unidad está alquilada ahora'; end if;
      perform pg_advisory_xact_lock(hashtext('pro_modelo:' || q.modelo_id::text));
      cap := pro__capacidad(q.modelo_id, now(), now() + interval '60 days');
      if u.estado_fisico = 'operativa' and (cap->>'proyectadas')::int - 1 < 0 then raise exception 'Vender esta unidad dejaría reservas futuras sin herramienta. Reasigná o cancelá esas reservas primero.'; end if;
      update pro_unidades set estado_fisico = 'vendida' where id = u.id;               -- sale del inventario; el historial se conserva
    end if;
    update pro_adquisiciones set estado = 'entregada', unidad_id = u.id, importe_cobrado = p_cobrado, medio = p_medio, nota = coalesce(p_nota, nota), resuelta_at = now(), resuelta_por = auth.uid() where id = q.id;
    perform pro__avisar(q.taller_id, 'adquisicion', '¡Herramienta entregada!', format('Ya tenés tu %s.', v_nombre), 'adq:' || q.id || ':ent');
  else raise exception 'Acción inválida'; end if;
end $$;

create or replace function pro_acreditar_manual(p_alquiler uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a pro_alquileres; p pro_programas;
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  if nullif(trim(coalesce(p_motivo,'')),'') is null then raise exception 'Indicá el motivo'; end if;
  select * into a from pro_alquileres where id = p_alquiler;
  select * into p from pro_programas where modelo_id = a.modelo_id and activo and modalidad = 'contador';
  if a.id is null or a.estado <> 'devuelto' or p.id is null then raise exception 'El alquiler no está devuelto o la herramienta no tiene programa'; end if;
  insert into pro_acreditaciones(programa_id, taller_id, alquiler_id, origen, motivo) values (p.id, a.taller_id, a.id, 'manual', p_motivo)
  on conflict (programa_id, alquiler_id) do update set estado = 'vigente', origen = 'manual', motivo = excluded.motivo;
  perform pro__chequear_logro(p.id, a.taller_id);
end $$;

create or replace function pro_anular_acreditacion(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  if nullif(trim(coalesce(p_motivo,'')),'') is null then raise exception 'Indicá el motivo'; end if;
  update pro_acreditaciones set estado = 'anulada', origen = 'manual', motivo = p_motivo where id = p_id and consumida_adq is null and estado = 'vigente';
  if not found then raise exception 'No existe, ya está anulada o ya se usó en una adquisición'; end if;
end $$;

-- ───────── recomendaciones de categoría (reglas simples y explicables, la decisión es manual) ─────────
create or replace function pro_recomendaciones() returns table (taller_id uuid, taller text, categoria_actual text, categoria_sugerida text, categoria_sugerida_id uuid, motivos text[], alertas text[])
language plpgsql security definer set search_path = public as $$
declare t record; k pro_categorias; nxt pro_categorias; n int; punt numeric; inc int; saldo numeric; ant int; tol interval := make_interval(mins => pro_cfg_num('tolerancia_periodo_min', 60)::int); n_tard int; mot text[]; ale text[];
begin
  if not is_staff() then raise exception 'Solo personal'; end if;
  for t in select * from pro_talleres where estado = 'activo' loop
    select * into k from pro_categorias where id = t.categoria_id;
    select count(*), count(*) filter (where devuelto_at <= devolucion_prevista + tol) into n, n_tard from pro_alquileres where pro_alquileres.taller_id = t.id and estado = 'devuelto';
    n_tard := n - n_tard;
    punt := case when n = 0 then null else round((n - n_tard) * 100.0 / n, 0) end;
    select count(*) into inc from pro_inspecciones i join pro_alquileres a on a.id = i.alquiler_id where a.taller_id = t.id and i.resultado <> 'ok';
    select coalesce(sum(greatest(0, coalesce(a.importe_devengado,0) - a.importe_bonificado + coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo = 'cargo'),0)
        - coalesce((select sum(monto) from pro_movimientos x where x.alquiler_id = a.id and x.anulado_at is null and x.tipo in ('cobro','bonificacion','aplicacion_garantia')),0))),0) into saldo from pro_alquileres a where a.taller_id = t.id and a.estado = 'devuelto';
    ant := (current_date - t.created_at::date);
    mot := '{}'; ale := '{}';
    if inc > 0 then ale := ale || format('%s devolución(es) con faltantes o daños', inc); end if;
    if saldo > 0 then ale := ale || format('Saldo pendiente de $%s', saldo); end if;
    if n_tard > 0 then ale := ale || format('%s devolución(es) fuera de fecha', n_tard); end if;
    select * into nxt from pro_categorias where activa and orden > coalesce(k.orden, 0) order by orden limit 1;
    if nxt.id is not null and n >= pro_cfg_num('reco_min_alquileres', 5) and coalesce(punt,0) >= pro_cfg_num('reco_min_puntualidad_pct', 90) and inc = 0 and saldo = 0 and ant >= pro_cfg_num('reco_min_antiguedad_dias', 30) then
      mot := array[format('%s alquileres completados', n), format('%s%% de devoluciones en fecha', punt), 'Sin faltantes ni daños', 'Sin saldos pendientes', format('Cliente hace %s días', ant)];
      return query select t.id, t.nombre, k.nombre, nxt.nombre, nxt.id, mot, ale;
    elsif cardinality(ale) > 0 then
      return query select t.id, t.nombre, k.nombre, null::text, null::uuid, mot, ale;
    end if;
  end loop;
end $$;

-- ───────── vistas del cliente ─────────
create view pro_mi_progreso as
select p.id as programa_id, p.modelo_id, m.nombre as modelo, p.modalidad, p.alquileres_requeridos as requeridos, p.vigencia_meses, p.tipo_entrega, p.importe_adicional,
  p.valor_adquisicion, p.periodos_para_opcion, p.condiciones, p.duracion_min_periodos,
  (select count(*) from pro_acreditaciones a where a.programa_id = p.id and a.taller_id = pro_mi_taller() and a.estado = 'vigente' and a.consumida_adq is null
     and (p.vigencia_meses is null or a.created_at > now() - make_interval(months => p.vigencia_meses))) as completados,
  (select min(a.created_at) + make_interval(months => p.vigencia_meses) from pro_acreditaciones a where a.programa_id = p.id and a.taller_id = pro_mi_taller() and a.estado = 'vigente' and a.consumida_adq is null
     and p.vigencia_meses is not null and a.created_at > now() - make_interval(months => p.vigencia_meses)) as vence,
  exists (select 1 from pro_logros l where l.programa_id = p.id and l.taller_id = pro_mi_taller() and not l.consumido) as alcanzado,
  (select q.estado from pro_adquisiciones q where q.programa_id = p.id and q.taller_id = pro_mi_taller() order by q.created_at desc limit 1) as adquisicion_estado
from pro_programas p join pro_modelos m on m.id = p.modelo_id
where p.activo and m.publicado and m.deleted_at is null and is_cliente()
  and (p.categorias is null or (select categoria_id from pro_talleres where id = pro_mi_taller()) = any(p.categorias));

create view pro_mis_avisos as
select id, tipo, titulo, mensaje, leida_at, created_at from pro_notificaciones where taller_id = pro_mi_taller();

revoke all on pro_mi_progreso, pro_mis_avisos from anon, public;
grant select on pro_mi_progreso, pro_mis_avisos to authenticated;
do $$ declare f text; begin
  foreach f in array array['pro__avisar(uuid,text,text,text,text)','pro__chequear_logro(uuid,uuid)','pro__sync_acreditacion(uuid)','pro__trg_sync_alquiler()','pro__trg_sync_hijo()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['pro_solicitar_adquisicion(uuid,uuid)','pro_mis_opciones()','pro_marcar_avisos_leidos()','pro_resolver_adquisicion(uuid,text,uuid,text,numeric,text)',
    'pro_acreditar_manual(uuid,text)','pro_anular_acreditacion(uuid,text)','pro_recomendaciones()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
