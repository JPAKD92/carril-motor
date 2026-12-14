-- Opción de compra: precio de venta visible en el portal (secundario respecto del alquiler).
-- Sale del precio propio de la herramienta o, si no tiene, del costo + un margen general. Con margen 0 no se muestra.
insert into pro_config(clave, valor, descripcion) values ('venta_pct', '0'::jsonb, 'Precio de venta: % que se suma al costo de reposición (0 = no ofrecer la venta)')
on conflict (clave) do nothing;

create or replace function pro_precio_venta(m pro_modelos) returns numeric
language sql stable security definer set search_path = public as $$
  select case
    when m.precio_venta > 0 then m.precio_venta
    when public.pro_cfg_num('venta_pct', 0) > 0 and m.costo_reposicion > 0 then
      round(m.costo_reposicion * (1 + public.pro_cfg_num('venta_pct', 0) / 100) / public.pro_cfg_num('redondeo_multiplo', 500)) * public.pro_cfg_num('redondeo_multiplo', 500)
    else null end;
$$;
revoke all on function pro_precio_venta(pro_modelos) from public, anon;
grant execute on function pro_precio_venta(pro_modelos) to authenticated;   -- la vista del catálogo la llama con el usuario del cliente

create or replace view pro_catalogo as
select id, codigo, nombre, marca, categoria, descripcion, pro_tarifa(m.*) as tarifa_24h,
  (select f.path from pro_modelo_fotos f where f.modelo_id = m.id order by f.portada desc, f.orden limit 1) as foto_portada,
  pro_precio_venta(m.*) as precio_venta
from pro_modelos m
where publicado and deleted_at is null and is_cliente();
