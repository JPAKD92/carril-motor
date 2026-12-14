-- Rendimiento: las reglas de acceso llamaban a is_staff()/is_admin() una vez POR FILA
-- (71.000 veces al buscar en el catálogo). Envueltas en (select ...) se evalúan una sola vez por consulta.
-- No cambia quién puede ver o modificar qué.
do $$ declare p record; u text; c text; begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (qual in ('is_staff()','is_admin()') or with_check in ('is_staff()','is_admin()')) loop
    u := case when p.qual in ('is_staff()','is_admin()') then format(' using ((select %s))', p.qual) else '' end;
    c := case when p.with_check in ('is_staff()','is_admin()') then format(' with check ((select %s))', p.with_check) else '' end;
    execute format('alter policy %I on %I.%I%s%s', p.policyname, p.schemaname, p.tablename, u, c);
  end loop;
end $$;
