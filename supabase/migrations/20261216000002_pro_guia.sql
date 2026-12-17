-- Instructivo de puesta a punto por herramienta: pasos escritos por el negocio y/o un enlace o archivo
-- (PDF o foto) con el procedimiento. El cliente lo ve en la ficha de la herramienta.
alter table pro_modelos add column if not exists guia_texto text;
alter table pro_modelos add column if not exists guia_url text;

create or replace view pro_catalogo as
 select id, codigo, nombre, marca, categoria, descripcion,
    pro_tarifa(m.*) as tarifa_24h,
    (select f.path from pro_modelo_fotos f where f.modelo_id = m.id order by f.portada desc, f.orden limit 1) as foto_portada,
    pro_precio_venta(m.*) as precio_venta,
    guia_texto, guia_url
   from pro_modelos m
  where publicado and deleted_at is null and is_cliente();
