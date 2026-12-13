-- Carril Motor PRO · Etapa 1 · Base: clientes, categorías, configuración, catálogo, unidades.
-- Tablas en public con prefijo pro_ (evita exponer un esquema nuevo en la API).
-- Reglas: RLS en todo; el personal lee, el admin escribe; el cliente SOLO accede por vistas/policies acotadas.

-- ───────── configuración general (clave/valor, con defaults) ─────────
create table public.pro_config (
  clave text primary key,
  valor jsonb not null,
  descripcion text,
  updated_at timestamptz not null default now()
);

-- ───────── categorías comerciales (Básico / Plus / PRO) ─────────
create table public.pro_categorias (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  orden int not null default 0,
  acceso_alquiler boolean not null default true,
  garantia_tipo text not null default 'general' check (garantia_tipo in ('general','fija','porcentaje','exenta')),
  garantia_valor numeric(14,2),
  max_simultaneos int,            -- null = sin límite
  max_reservas int,
  limite_exposicion numeric(14,2),
  descuento_pct numeric(5,2) not null default 0,
  activa boolean not null default true,
  created_at timestamptz not null default now()
);

-- ───────── talleres y cuentas ─────────
create table public.pro_talleres (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  contacto text,
  telefono text,
  whatsapp text,
  email text,
  domicilio text,
  localidad text,
  doc_fiscal text,
  categoria_id uuid references public.pro_categorias(id),
  estado text not null default 'activo' check (estado in ('activo','suspendido')),
  observaciones_internas text,
  excepciones jsonb not null default '{}'::jsonb,  -- ej: {"garantia_tipo":"exenta","motivo":"lo conozco"}
  created_at timestamptz not null default now()
);

create table public.pro_cuentas (
  user_id uuid primary key references auth.users(id) on delete cascade,
  taller_id uuid not null references public.pro_talleres(id),
  nombre text not null,
  rol text not null default 'titular' check (rol in ('titular','empleado')),
  estado text not null default 'activa' check (estado in ('activa','suspendida')),
  created_at timestamptz not null default now()
);
create index on public.pro_cuentas(taller_id);

-- helper (definida tras las tablas que referencia)
create or replace function public.is_cliente()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pro_cuentas c join public.pro_talleres t on t.id = c.taller_id
                 where c.user_id = auth.uid() and c.estado = 'activa' and t.estado = 'activo');
$$;
revoke all on function public.is_cliente() from public;
grant execute on function public.is_cliente() to authenticated;


-- ───────── catálogo: modelo de herramienta ─────────
create table public.pro_modelos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  codigo_proveedor text,
  codigo_fabricante text,
  nombre text not null,
  marca text,
  categoria text,
  descripcion text,
  costo_reposicion numeric(14,2) not null default 0,   -- PRIVADO
  precio_venta numeric(14,2),                          -- PRIVADO hasta definir exhibición
  tarifa_estrategia text not null default 'general' check (tarifa_estrategia in ('general','pct_costo','manual')),
  tarifa_valor numeric(14,2),
  garantia_tipo text not null default 'general' check (garantia_tipo in ('general','fija','porcentaje','exenta')),
  garantia_valor numeric(14,2),
  garantia_obligatoria boolean not null default false, -- si true, la exención del cliente no la anula
  publicado boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.pro_modelo_aplicaciones (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null references public.pro_modelos(id) on delete cascade,
  marca_vehiculo text, modelo_vehiculo text, motor text, anios text, observaciones text
);
create index on public.pro_modelo_aplicaciones(modelo_id);

create table public.pro_componentes (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null references public.pro_modelos(id) on delete cascade,
  nombre text not null, codigo text, cantidad int not null default 1,
  valor_reposicion numeric(14,2), foto_path text, orden int not null default 0
);
create index on public.pro_componentes(modelo_id);

create table public.pro_modelo_fotos (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null references public.pro_modelos(id) on delete cascade,
  path text not null, orden int not null default 0, portada boolean not null default false
);
create index on public.pro_modelo_fotos(modelo_id);

-- ───────── unidades físicas ─────────
create table public.pro_unidades (
  id uuid primary key default gen_random_uuid(),
  modelo_id uuid not null references public.pro_modelos(id),
  codigo text not null unique,
  qr_token uuid not null default gen_random_uuid() unique,
  estado_fisico text not null default 'operativa'
    check (estado_fisico in ('operativa','pendiente_inspeccion','mantenimiento','incompleta','danada','extraviada','vendida','retirada')),
  ubicacion text,
  costo_adquisicion numeric(14,2),
  fecha_alta date not null default current_date,
  observaciones text,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.pro_unidades(modelo_id);

-- ───────── auditoría ─────────
create table public.pro_auditoria (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  accion text not null,
  entidad text not null,
  entidad_id text,
  anterior jsonb,
  nuevo jsonb
);
create index on public.pro_auditoria(entidad, at desc);

create or replace function public.pro_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.pro_auditoria(user_id, accion, entidad, entidad_id, anterior, nuevo)
  values (auth.uid(), tg_op, tg_table_name,
          coalesce((case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'id',
                   (case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'clave',
                   (case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end)->>'user_id'),
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['pro_config','pro_categorias','pro_talleres','pro_cuentas','pro_modelos','pro_unidades'] loop
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$s for each row execute function public.pro_audit()', t);
  end loop;
end $$;

-- ───────── RLS ─────────
do $$ declare t text; begin
  foreach t in array array['pro_config','pro_categorias','pro_talleres','pro_cuentas','pro_modelos',
    'pro_modelo_aplicaciones','pro_componentes','pro_modelo_fotos','pro_unidades','pro_auditoria'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- personal: lee todo; admin escribe (la auditoría solo la leen admins y solo la escriben los triggers)
do $$ declare t text; begin
  foreach t in array array['pro_config','pro_categorias','pro_talleres','pro_cuentas','pro_modelos',
    'pro_modelo_aplicaciones','pro_componentes','pro_modelo_fotos','pro_unidades'] loop
    execute format('create policy staff_read on public.%I for select to authenticated using (public.is_staff())', t);
    execute format('create policy admin_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
create policy admin_read on public.pro_auditoria for select to authenticated using (public.is_admin());

-- clientes: solo filas hijas de modelos publicados (sin costos: esas columnas viven solo en pro_modelos, que NO tiene policy de cliente)
create policy cliente_read on public.pro_modelo_aplicaciones for select to authenticated
  using (public.is_cliente() and exists (select 1 from public.pro_modelos m where m.id = modelo_id and m.publicado and m.deleted_at is null));
create policy cliente_read on public.pro_modelo_fotos for select to authenticated
  using (public.is_cliente() and exists (select 1 from public.pro_modelos m where m.id = modelo_id and m.publicado and m.deleted_at is null));
-- componentes: se exponen vía vista (para ocultar valor_reposicion)

-- ───────── tarifa efectiva ─────────
create or replace function public.pro_cfg_num(k text, def numeric) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select (valor #>> '{}')::numeric from public.pro_config where clave = k), def);
$$;

create or replace function public.pro_tarifa(m public.pro_modelos) returns numeric
language sql stable security definer set search_path = public as $$
  select case m.tarifa_estrategia
    when 'manual' then m.tarifa_valor
    else round( (m.costo_reposicion * (case m.tarifa_estrategia when 'pct_costo' then coalesce(m.tarifa_valor, 0)
                                       else public.pro_cfg_num('tarifa_pct', 12) end) / 100)
                / public.pro_cfg_num('redondeo_multiplo', 500) ) * public.pro_cfg_num('redondeo_multiplo', 500)
  end;
$$;
revoke all on function public.pro_tarifa(public.pro_modelos) from public, anon;
grant execute on function public.pro_tarifa(public.pro_modelos) to authenticated;

-- ───────── vistas para el cliente (sin costos ni notas internas) ─────────
create view public.pro_catalogo as
select m.id, m.codigo, m.nombre, m.marca, m.categoria, m.descripcion,
       public.pro_tarifa(m) as tarifa_24h,
       (select f.path from public.pro_modelo_fotos f where f.modelo_id = m.id order by f.portada desc, f.orden limit 1) as foto_portada
from public.pro_modelos m
where m.publicado and m.deleted_at is null and public.is_cliente();

create view public.pro_catalogo_componentes as
select c.id, c.modelo_id, c.nombre, c.codigo, c.cantidad, c.foto_path, c.orden
from public.pro_componentes c join public.pro_modelos m on m.id = c.modelo_id
where m.publicado and m.deleted_at is null and public.is_cliente();

create view public.pro_mi_cuenta as
select c.user_id, c.nombre, c.rol, t.id as taller_id, t.nombre as taller, t.telefono, t.whatsapp, t.email,
       t.domicilio, t.localidad, k.nombre as categoria
from public.pro_cuentas c join public.pro_talleres t on t.id = c.taller_id
left join public.pro_categorias k on k.id = t.categoria_id
where c.user_id = auth.uid();

revoke all on public.pro_catalogo, public.pro_catalogo_componentes, public.pro_mi_cuenta from anon, public;
grant select on public.pro_catalogo, public.pro_catalogo_componentes, public.pro_mi_cuenta to authenticated;
-- las vistas corren con permisos del dueño (bypass RLS) pero filtran por auth.uid()/is_cliente()

-- ───────── storage: fotos comerciales públicas, escritura solo admin ─────────
insert into storage.buckets (id, name, public) values ('pro-publico', 'pro-publico', true) on conflict do nothing;
create policy pro_publico_read on storage.objects for select to anon, authenticated using (bucket_id = 'pro-publico');
create policy pro_publico_write on storage.objects for insert to authenticated with check (bucket_id = 'pro-publico' and public.is_admin());
create policy pro_publico_update on storage.objects for update to authenticated using (bucket_id = 'pro-publico' and public.is_admin());
create policy pro_publico_delete on storage.objects for delete to authenticated using (bucket_id = 'pro-publico' and public.is_admin());

-- ───────── datos iniciales ─────────
insert into public.pro_config(clave, valor, descripcion) values
 ('tarifa_pct', '12', 'Tarifa de alquiler por 24 h como % del costo de reposición (se hereda salvo excepción en el modelo)'),
 ('redondeo_multiplo', '500', 'Las tarifas se redondean al múltiplo más cercano de este importe ($)'),
 ('garantia_tipo', '"porcentaje"', 'Garantía general: fija | porcentaje | exenta'),
 ('garantia_valor', '50', 'Garantía general: importe ($) o % del costo de reposición')
on conflict do nothing;

insert into public.pro_categorias(nombre, orden, garantia_tipo, max_simultaneos, max_reservas) values
 ('Básico', 1, 'general', 1, 2),
 ('Plus',   2, 'general', 2, 3),
 ('PRO',    3, 'exenta',  3, 5)
on conflict do nothing;
