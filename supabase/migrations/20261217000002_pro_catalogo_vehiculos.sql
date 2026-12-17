-- El listado de la app trae también los vehículos y motores de cada herramienta, para poder buscar por auto.
create or replace view pro_catalogo as
 select id, codigo, nombre, marca, categoria, descripcion,
    pro_tarifa(m.*) as tarifa_24h,
    (select f.path from pro_modelo_fotos f where f.modelo_id = m.id order by f.portada desc, f.orden limit 1) as foto_portada,
    pro_precio_venta(m.*) as precio_venta,
    guia_texto, guia_url,
    (select string_agg(concat_ws(' ', a.marca_vehiculo, a.modelo_vehiculo, a.motor), ' · ') from pro_modelo_aplicaciones a where a.modelo_id = m.id) as vehiculos
   from pro_modelos m
  where publicado and deleted_at is null and is_cliente();
