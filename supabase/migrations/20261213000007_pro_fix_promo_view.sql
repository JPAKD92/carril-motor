-- promo_aplicada debe ser falso si la compra fue anulada
create or replace view pro_mis_alquileres as
select a.id, a.modelo_id, m.nombre as modelo, u.codigo as unidad, a.retirado_at, a.devolucion_prevista, a.devuelto_at, a.estado,
       a.tarifa_24h, a.garantia->>'monto' as garantia_monto, a.periodos_facturables, a.importe_devengado,
       (select e.estado from pro_extensiones e where e.alquiler_id = a.id and e.estado = 'pendiente' limit 1) as extension_pendiente,
       s.bonificado, s.cobrado, s.garantia_retenida,
       (s.devengado + s.cargos - s.bonificado - s.bonif_manual - s.cobrado) as saldo,
       a.condiciones->'promocion_pendiente'->>'nombre' as promo_pendiente,
       coalesce((select c.estado = 'vigente' from pro_compras c where c.id = a.compra_id), false) as promo_aplicada
from pro_alquileres a join pro_modelos m on m.id = a.modelo_id join pro_unidades u on u.id = a.unidad_id
join pro_saldos s on s.alquiler_id = a.id
where a.taller_id = pro_mi_taller();
