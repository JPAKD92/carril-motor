-- Carril Motor PRO · Etapa 0 · Blindaje de la suite interna
-- Objetivo: que un usuario autenticado SIN perfil de personal (futuro cliente de PRO)
-- no pueda leer ni escribir nada de la suite. Migración aditiva: no reescribe policies
-- existentes ni toca datos. Las Edge Functions (service role) y triggers SECURITY DEFINER no se afectan.
--
-- ROLLBACK: ver el final del archivo.

-- 1) Quién es personal: tiene fila en profiles con rol admin u operator.
create or replace function public.is_staff()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin','operator')
  );
$$;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

-- 2) Cierra una vía de escalada: cualquier autenticado podía insertarse un perfil
--    con role='admin'. Los perfiles los crea la Edge Function create-user (service role).
drop policy if exists "Insert own profile" on public.profiles;

-- 3) Policy RESTRICTIVE "solo personal" en cada tabla interna (se combina con AND
--    con las policies existentes, así que solo puede quitar acceso, nunca darlo).
do $$
declare t text;
begin
  foreach t in array array[
    'cashflow','facturas_proveedor','logistica','muni_facturacion','oraculo_paginas',
    'pedido_catalogo','pedido_historial','pedido_items','pedido_proveedor_config',
    'presupuestos_iribarren','profiles','proveedor_descuentos','provider_costs','providers',
    'received_components','tareas','template_items','templates','work_order_images',
    'work_order_items','work_order_templates','work_orders'
  ] loop
    execute format('drop policy if exists staff_only on public.%I', t);
    execute format(
      'create policy staff_only on public.%I as restrictive for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;
-- Excluidas a propósito: sitio_carrusel (lectura pública para la web) y rita_ranking (juego público).

-- 4) Storage: el bucket interno de fotos de órdenes queda solo para personal (usuarios logueados).
--    Los buckets de PRO y 'sitio' no se ven afectados.
drop policy if exists staff_only_order_images on storage.objects;
create policy staff_only_order_images on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'order-images' or public.is_staff())
  with check (bucket_id <> 'order-images' or public.is_staff());

-- ROLLBACK:
--   do $$ declare t text; begin
--     for t in select tablename from pg_policies where schemaname='public' and policyname='staff_only' loop
--       execute format('drop policy staff_only on public.%I', t); end loop; end $$;
--   drop policy staff_only_order_images on storage.objects;
--   create policy "Insert own profile" on public.profiles for insert to authenticated with check (id = auth.uid());
--   drop function public.is_staff();
