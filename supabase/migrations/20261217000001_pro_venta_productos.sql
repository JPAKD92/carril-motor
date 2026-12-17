-- Herramientas que se venden (no se alquilan): catálogo simple que el negocio carga a mano o desde una lista.
create table if not exists pro_venta (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  nombre text not null,
  marca text,
  categoria text,
  descripcion text,
  precio numeric,                               -- vacío = "consultar precio"
  foto text,                                    -- ruta dentro de pro-publico
  con_stock boolean not null default true,
  publicado boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists pro_venta_codigo_key on pro_venta (lower(codigo));

alter table pro_venta enable row level security;
drop policy if exists staff_read on pro_venta;
drop policy if exists admin_write on pro_venta;
create policy staff_read on pro_venta for select to authenticated using ((select is_staff()));
create policy admin_write on pro_venta for all to authenticated using ((select is_admin())) with check ((select is_admin()));
revoke all on pro_venta from anon;

-- Lo que ve el cliente en la app
create or replace view pro_venta_catalogo as
  select id, codigo, nombre, marca, categoria, descripcion, precio, foto, con_stock
    from pro_venta
   where publicado and is_cliente();
revoke all on pro_venta_catalogo from anon, public;
grant select on pro_venta_catalogo to authenticated;
