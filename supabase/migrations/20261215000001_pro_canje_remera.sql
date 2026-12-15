-- Regalo de bienvenida: una remera por persona, que se pide desde el portal y se entrega en el local.
insert into pro_config(clave, valor, descripcion) values ('premio_remera', 'true'::jsonb, 'Regalo de bienvenida: ofrecer la remera para canjear en el portal')
on conflict (clave) do nothing;

create table if not exists pro_canjes (
  id uuid primary key default gen_random_uuid(),
  premio text not null default 'remera',
  taller_id uuid not null references pro_talleres(id),
  cuenta_id uuid not null,
  talle text,
  estado text not null default 'pedido' check (estado in ('pedido', 'entregado', 'anulado')),
  created_at timestamptz not null default now(),
  entregado_at timestamptz,
  unique (cuenta_id, premio)                       -- una sola por persona
);
alter table pro_canjes enable row level security;
drop policy if exists staff_all on pro_canjes;
create policy staff_all on pro_canjes for all to authenticated using ((select is_staff())) with check ((select is_staff()));
revoke all on pro_canjes from anon;

-- Qué ve el cliente: si el regalo está activo y, si ya lo pidió, en qué estado está.
create or replace function pro_mi_premio() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c pro_canjes;
begin
  if not is_cliente() then raise exception 'Sin acceso'; end if;
  select * into c from pro_canjes where cuenta_id = auth.uid() and premio = 'remera' and estado <> 'anulado';
  return jsonb_build_object(
    'activo', coalesce((select valor from pro_config where clave = 'premio_remera') = 'true'::jsonb, false),
    'estado', c.estado, 'talle', c.talle);
end $$;

create or replace function pro_canjear_remera(p_talle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_taller uuid := pro_mi_taller();
begin
  if not is_cliente() or v_taller is null then raise exception 'Sin acceso'; end if;
  if coalesce((select valor from pro_config where clave = 'premio_remera') = 'true'::jsonb, false) is not true then raise exception 'Este regalo ya no está disponible'; end if;
  if p_talle is null or upper(trim(p_talle)) not in ('S', 'M', 'L', 'XL', 'XXL', 'XXXL') then raise exception 'Elegí un talle'; end if;
  insert into pro_canjes(taller_id, cuenta_id, talle) values (v_taller, auth.uid(), upper(trim(p_talle)))
  on conflict (cuenta_id, premio) do update set talle = excluded.talle, estado = 'pedido', created_at = now()
    where pro_canjes.estado = 'anulado';
  return pro_mi_premio();
end $$;

revoke all on function pro_mi_premio(), pro_canjear_remera(text) from public, anon;
grant execute on function pro_mi_premio(), pro_canjear_remera(text) to authenticated;
