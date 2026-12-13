-- Fix: las policies de cliente en aplicaciones/fotos consultaban pro_modelos (sin acceso para el cliente) y devolvían vacío.
create or replace function public.pro_modelo_visible(mid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_cliente() and exists (select 1 from public.pro_modelos m where m.id = mid and m.publicado and m.deleted_at is null);
$$;
revoke all on function public.pro_modelo_visible(uuid) from public, anon;
grant execute on function public.pro_modelo_visible(uuid) to authenticated;

drop policy cliente_read on public.pro_modelo_aplicaciones;
drop policy cliente_read on public.pro_modelo_fotos;
create policy cliente_read on public.pro_modelo_aplicaciones for select to authenticated using (public.pro_modelo_visible(modelo_id));
create policy cliente_read on public.pro_modelo_fotos for select to authenticated using (public.pro_modelo_visible(modelo_id));
