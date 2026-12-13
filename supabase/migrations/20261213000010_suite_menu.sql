-- Suite: mostrar/ocultar secciones del menú lateral (global) y por usuario.
-- Es organización de la interfaz, no seguridad: los permisos de datos siguen siendo los de RLS (admin/operador).
create table suite_menu_global (id int primary key default 1 check (id = 1), ocultas text[] not null default '{}', updated_at timestamptz not null default now());
insert into suite_menu_global(id) values (1);
create table suite_menu_usuario (user_id uuid primary key references profiles(id) on delete cascade, ocultas text[] not null default '{}', updated_at timestamptz not null default now());
alter table suite_menu_global enable row level security;
alter table suite_menu_usuario enable row level security;
create policy staff_read on suite_menu_global for select to authenticated using (is_staff());
create policy admin_write on suite_menu_global for all to authenticated using (is_admin()) with check (is_admin());
create policy staff_read on suite_menu_usuario for select to authenticated using (is_admin() or user_id = auth.uid());
create policy admin_write on suite_menu_usuario for all to authenticated using (is_admin()) with check (is_admin());
