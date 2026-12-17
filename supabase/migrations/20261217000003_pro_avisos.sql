-- Avisos: al negocio cuando un cliente hace algo, y al cliente con recordatorios.
-- Llegan como notificación al celular o la PC que haya activado los avisos, y quedan listados en pantalla.
create extension if not exists pg_net;

-- Dispositivos que activaron los avisos
create table if not exists pro_push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
alter table pro_push_subs enable row level security;
drop policy if exists propio on pro_push_subs;
create policy propio on pro_push_subs for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on pro_push_subs from anon;

-- Novedades para el personal
create table if not exists pro_avisos_staff (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  titulo text not null,
  mensaje text,
  visto_at timestamptz,
  created_at timestamptz not null default now()
);
alter table pro_avisos_staff enable row level security;
drop policy if exists staff_all on pro_avisos_staff;
create policy staff_all on pro_avisos_staff for all to authenticated using ((select is_staff())) with check ((select is_staff()));
revoke all on pro_avisos_staff from anon;

-- Datos privados para llamar al servicio que envía las notificaciones (nadie los lee desde afuera)
create table if not exists pro_privado (clave text primary key, valor text not null);
alter table pro_privado enable row level security;
revoke all on pro_privado from anon, authenticated;

-- Pide el envío. Si falla o no está configurado, no rompe la operación que lo disparó.
create or replace function pro__push(p_users uuid[], p_staff boolean, p_titulo text, p_msg text, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare v_url text; v_sec text;
begin
  select valor into v_url from pro_privado where clave = 'push_url';
  select valor into v_sec from pro_privado where clave = 'push_secret';
  if v_url is null or v_sec is null then return; end if;
  perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_sec),
    body := jsonb_build_object('users', to_jsonb(coalesce(p_users, '{}')), 'staff', coalesce(p_staff, false), 'title', p_titulo, 'body', coalesce(p_msg, ''), 'url', coalesce(p_url, '/')));
exception when others then null;
end $$;
revoke all on function pro__push(uuid[], boolean, text, text, text) from public, anon, authenticated;

-- Aviso al cliente: queda en su lista y además se le notifica
create or replace function pro__avisar(p_taller uuid, p_tipo text, p_titulo text, p_msg text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  insert into pro_notificaciones(taller_id, tipo, titulo, mensaje, dedupe_key) values (p_taller, p_tipo, p_titulo, p_msg, p_key) on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform pro__push((select array_agg(user_id) from pro_cuentas where taller_id = p_taller), false, p_titulo, p_msg, '/beneficios');
  end if;
end $$;

create or replace function pro__avisar_staff(p_tipo text, p_titulo text, p_msg text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into pro_avisos_staff(tipo, titulo, mensaje) values (p_tipo, p_titulo, p_msg);
  perform pro__push(null, true, p_titulo, p_msg, '/pro/operaciones');
end $$;
revoke all on function pro__avisar_staff(text, text, text) from public, anon, authenticated;

-- Qué le avisa al negocio
create or replace function pro__tg_avisos() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_taller text; v_modelo text;
begin
  select nombre into v_taller from pro_talleres where id = new.taller_id;
  if tg_table_name = 'pro_reservas' then
    select nombre into v_modelo from pro_modelos where id = new.modelo_id;
    if tg_op = 'INSERT' and new.estado in ('confirmada', 'condicionada') then
      perform pro__avisar_staff('reserva', 'Nueva reserva', v_taller || ' reservó ' || v_modelo || ' para el ' || to_char(new.retiro_desde at time zone 'America/Argentina/Buenos_Aires', 'DD/MM'));
    elsif tg_op = 'UPDATE' and new.estado = 'cancelada' and old.estado <> 'cancelada' then
      perform pro__avisar_staff('cancelacion', 'Reserva cancelada', v_taller || ' canceló la reserva de ' || v_modelo);
    end if;
  elsif tg_table_name = 'pro_canjes' then
    perform pro__avisar_staff('remera', 'Pidieron una remera', v_taller || ' pidió la remera, talle ' || coalesce(new.talle, '?'));
  elsif tg_table_name = 'pro_lista_espera' then
    select nombre into v_modelo from pro_modelos where id = new.modelo_id;
    perform pro__avisar_staff('interes', 'Le interesa una herramienta', v_taller || ' pidió que le avisen cuando haya ' || v_modelo);
  end if;
  return new;
exception when others then return new;      -- un aviso nunca debe impedir la operación
end $$;

drop trigger if exists avisos_reserva on pro_reservas;
create trigger avisos_reserva after insert or update of estado on pro_reservas for each row execute function pro__tg_avisos();
drop trigger if exists avisos_canje on pro_canjes;
create trigger avisos_canje after insert on pro_canjes for each row execute function pro__tg_avisos();
drop trigger if exists avisos_espera on pro_lista_espera;
create trigger avisos_espera after insert on pro_lista_espera for each row execute function pro__tg_avisos();

-- Recordatorios diarios al cliente: retiro de mañana y devolución de hoy o mañana
create or replace function pro_recordatorios() returns void
language plpgsql security definer set search_path = public as $$
declare r record; hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  for r in select x.id, x.taller_id, m.nombre, (x.retiro_desde at time zone 'America/Argentina/Buenos_Aires')::date d
             from pro_reservas x join pro_modelos m on m.id = x.modelo_id
            where x.estado in ('confirmada', 'condicionada') and (x.retiro_desde at time zone 'America/Argentina/Buenos_Aires')::date = hoy + 1 loop
    perform pro__avisar(r.taller_id, 'recordatorio', 'Mañana retirás tu herramienta', 'Tenés reservada ' || r.nombre || ' para mañana. Te esperamos en el local.', 'retiro:' || r.id);
  end loop;
  for r in select a.id, a.taller_id, m.nombre, (a.devolucion_prevista at time zone 'America/Argentina/Buenos_Aires')::date d
             from pro_alquileres a join pro_modelos m on m.id = a.modelo_id
            where a.estado = 'activo' and (a.devolucion_prevista at time zone 'America/Argentina/Buenos_Aires')::date in (hoy, hoy + 1) loop
    perform pro__avisar(r.taller_id, 'recordatorio', case when r.d = hoy then 'Hoy devolvés la herramienta' else 'Mañana devolvés la herramienta' end,
      r.nombre || ': la devolución es ' || case when r.d = hoy then 'hoy' else 'mañana' end || '. Si necesitás más días, avisanos antes.', 'devolucion:' || r.id || ':' || r.d);
  end loop;
end $$;
revoke all on function pro_recordatorios() from public, anon, authenticated;

select cron.unschedule('pro_recordatorios') where exists (select 1 from cron.job where jobname = 'pro_recordatorios');
select cron.schedule('pro_recordatorios', '0 12 * * *', 'select public.pro_recordatorios()');   -- 9:00 de Argentina
