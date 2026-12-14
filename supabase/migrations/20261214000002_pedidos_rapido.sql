-- Anotador de pedidos más rápido.
-- 1) Búsqueda del catálogo por función: con las reglas de acceso por fila el planificador elegía recorrer
--    las 71.000 filas; acá se valida el acceso una vez y la consulta usa los índices.
create or replace function pedido_buscar(p_term text, p_proveedor text default null) returns setof pedido_catalogo
language plpgsql stable security definer set search_path = public, extensions as $$
declare w text; cond text := ''; cod text; sql text;
begin
  if not is_staff() then raise exception 'Sin acceso'; end if;
  p_term := trim(regexp_replace(coalesce(p_term, ''), '[,()%_\\]', ' ', 'g'));
  foreach w in array regexp_split_to_array(p_term, '\s+') loop
    if w <> '' then cond := cond || case when cond = '' then '' else ' and ' end || format('descripcion ilike %L', '%' || w || '%'); end if;
  end loop;
  cod := regexp_replace(p_term, '\s+', '', 'g');
  sql := 'select * from pedido_catalogo where true';
  if cond <> '' then sql := sql || format(' and (codigo ilike %L or (%s))', '%' || cod || '%', cond); end if;
  if nullif(p_proveedor, '') is not null then sql := sql || format(' and proveedor = %L', p_proveedor); end if;
  return query execute sql || ' order by codigo limit 100';
end $$;
revoke all on function pedido_buscar(text, text) from public, anon;
grant execute on function pedido_buscar(text, text) to authenticated;

-- 2) Lista de proveedores: antes recorría todo el catálogo cada vez que se abría la pantalla.
create or replace view pedido_proveedores as
with recursive t as (
  (select proveedor from pedido_catalogo where proveedor > '' order by proveedor limit 1)
  union all
  select (select c.proveedor from pedido_catalogo c where c.proveedor > t.proveedor order by c.proveedor limit 1) from t where t.proveedor is not null
)
select proveedor from t where proveedor is not null
union
select distinct proveedor from pedido_items where proveedor <> '';

-- 3) "Última actualización del catálogo" (Inicio e Importar) sin recorrer toda la tabla.
create index if not exists idx_catalogo_updated_at on pedido_catalogo (updated_at desc);
