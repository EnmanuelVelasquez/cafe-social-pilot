-- ============================================================================
-- AutoSocial AI · Migración Multiempresa (Forma A: empresa_id + RLS + Línea Blanca)
-- Rama: feat/multiempresa-saas · Base diseñada en TALLER_MULTIEMPRESA_AUTOSOCIAL_AI.pdf
-- ============================================================================

-- 1. Tabla maestra de inquilinos (empresas)
create table if not exists public.empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  nit text,
  slug text not null unique,
  logo_url text,
  color_principal text not null default '#1E3A8A',
  plan text not null default 'emprendedor' check (plan in ('emprendedor', 'negocio')),
  estado text not null default 'en_prueba' check (estado in ('en_prueba', 'activa', 'suspendida')),
  configuracion jsonb not null default '{
    "umbral_stock_bajo": 5,
    "modo_autonomo_defecto": false,
    "tono_defecto": "Cercano",
    "intervalo_horas_post": 6,
    "pilares_defecto": {"Educativo": 40, "Venta": 30, "Estilo de vida": 30},
    "cantidad_piezas_defecto": 3,
    "ratio_imagen_defecto": "4:5",
    "max_sucursales": 1,
    "modulo_meta_activo": false,
    "cuota_mensual_ia": 200
  }'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_empresas_slug on public.empresas(slug);
create index if not exists idx_empresas_estado on public.empresas(estado);

-- 2. Evolución de perfiles y agregado de empresa_id en todas las tablas operativas
alter table public.perfiles
  add column if not exists empresa_id uuid references public.empresas(id),
  add column if not exists rol text not null default 'admin' check (rol in ('superadmin', 'admin', 'usuario')),
  add column if not exists activo boolean not null default true,
  add column if not exists email text;

alter table public.sucursales
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.activos
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.publicaciones
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.integraciones_sociales
  add column if not exists empresa_id uuid references public.empresas(id);

-- 3. Backfill seguro para datos heredados previos a multiempresa
do $$
declare
  v_default_empresa_id uuid;
begin
  -- Si ya hay sucursales o perfiles sin empresa asignada, crea una empresa base para preservar los datos del piloto
  if exists (select 1 from public.sucursales where empresa_id is null)
     or exists (select 1 from public.perfiles where empresa_id is null and rol <> 'superadmin') then

    select id into v_default_empresa_id
    from public.empresas
    where slug = 'cafe-don-juan'
    limit 1;

    if v_default_empresa_id is null then
      insert into public.empresas (nombre, slug, color_principal, plan, estado)
      values ('Café Don Juan', 'cafe-don-juan', '#1E3A8A', 'negocio', 'activa')
      returning id into v_default_empresa_id;
    end if;

    update public.perfiles
    set empresa_id = v_default_empresa_id
    where empresa_id is null and rol <> 'superadmin';

    update public.sucursales s
    set empresa_id = coalesce(
      (select p.empresa_id from public.perfiles p where p.id = s.perfil_id limit 1),
      v_default_empresa_id
    )
    where s.empresa_id is null;
  end if;

  update public.activos a
  set empresa_id = s.empresa_id
  from public.sucursales s
  where a.sucursal_id = s.id and a.empresa_id is null;

  update public.publicaciones pub
  set empresa_id = s.empresa_id
  from public.sucursales s
  where pub.sucursal_id = s.id and pub.empresa_id is null;

  update public.integraciones_sociales i
  set empresa_id = s.empresa_id
  from public.sucursales s
  where i.sucursal_id = s.id and i.empresa_id is null;
end $$;

-- Fijar NOT NULL tras el backfill para garantizar integridad multi-tenant
alter table public.sucursales alter column empresa_id set not null;
alter table public.activos alter column empresa_id set not null;
alter table public.publicaciones alter column empresa_id set not null;
alter table public.integraciones_sociales alter column empresa_id set not null;

-- Índices compuestos por inquilino y sucursal
create index if not exists idx_perf_empresa on public.perfiles(empresa_id);
create index if not exists idx_suc_empresa on public.sucursales(empresa_id);
create index if not exists idx_pub_emp_suc on public.publicaciones(empresa_id, sucursal_id);
create index if not exists idx_act_emp_suc on public.activos(empresa_id, sucursal_id);
create index if not exists idx_int_emp_suc on public.integraciones_sociales(empresa_id, sucursal_id);

-- 4. Funciones auxiliares seguras para políticas RLS (SECURITY DEFINER evita recursión sobre perfiles)
create or replace function public.auth_empresa_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select empresa_id
  from public.perfiles
  where user_id = auth.uid() and activo = true
  limit 1;
$$;

create or replace function public.auth_rol()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol
  from public.perfiles
  where user_id = auth.uid() and activo = true
  limit 1;
$$;

create or replace function public.is_empresa_habilitada()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.empresas e
    join public.perfiles p on p.empresa_id = e.id
    where p.user_id = auth.uid()
      and p.activo = true
      and e.estado <> 'suspendida'
  );
$$;

-- Trigger de protección anti-escalado: impide que un usuario no-superadmin cambie su propio rol/empresa o cree otro superadmin
create or replace function public.guard_perfil_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_rol text;
  v_caller_emp uuid;
begin
  -- Permitir ejecuciones internas de service_role o SQL editor (auth.uid() is null)
  if auth.uid() is null then
    return new;
  end if;

  v_caller_rol := public.auth_rol();
  v_caller_emp := public.auth_empresa_id();

  if v_caller_rol = 'superadmin' then
    return new;
  end if;

  if new.rol = 'superadmin' then
    raise exception 'Prohibido: solo un superadmin puede asignar el rol superadmin.';
  end if;

  if tg_op = 'UPDATE' then
    if old.user_id = auth.uid() and (new.rol is distinct from old.rol or new.empresa_id is distinct from old.empresa_id) then
      raise exception 'Prohibido: no puedes modificar tu propio rol ni tu empresa asignada.';
    end if;
    if new.empresa_id is distinct from v_caller_emp then
      raise exception 'Prohibido: no puedes mover usuarios fuera de tu empresa.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_perfil_escalation on public.perfiles;
create trigger trg_guard_perfil_escalation
  before insert or update on public.perfiles
  for each row execute function public.guard_perfil_privilege_escalation();

-- 5. RPC atómico de auto-alta (Autoservicio Parte 10: crea empresa en_prueba + vincula admin + sede inicial)
create or replace function public.bootstrap_tenant_for_current_user(
  p_empresa_nombre text,
  p_nit text default null,
  p_slug text default null,
  p_plan text default 'emprendedor',
  p_color text default '#1E3A8A',
  p_admin_nombre text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_perfil record;
  v_empresa_id uuid;
  v_slug text;
  v_plan text;
  v_max_sucursales int;
  v_cuota_ia int;
  v_config jsonb;
  v_sucursal_id uuid;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select * into v_perfil from public.perfiles where user_id = v_uid limit 1;
  if found and v_perfil.empresa_id is not null then
    return jsonb_build_object('empresa_id', v_perfil.empresa_id, 'created', false);
  end if;
  if found and v_perfil.rol = 'superadmin' then
    return jsonb_build_object('empresa_id', null, 'created', false);
  end if;

  v_plan := case when p_plan = 'negocio' then 'negocio' else 'emprendedor' end;
  v_max_sucursales := case when v_plan = 'negocio' then 3 else 1 end;
  v_cuota_ia := case when v_plan = 'negocio' then 450 else 200 end;

  v_slug := regexp_replace(lower(coalesce(nullif(trim(p_slug), ''), trim(p_empresa_nombre), 'empresa')), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  if v_slug = '' then
    v_slug := 'empresa';
  end if;
  if exists (select 1 from public.empresas where slug = v_slug) then
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  end if;

  v_config := jsonb_build_object(
    'umbral_stock_bajo', 5,
    'modo_autonomo_defecto', false,
    'tono_defecto', 'Cercano',
    'intervalo_horas_post', 6,
    'pilares_defecto', jsonb_build_object('Educativo', 40, 'Venta', 30, 'Estilo de vida', 30),
    'cantidad_piezas_defecto', 3,
    'ratio_imagen_defecto', '4:5',
    'max_sucursales', v_max_sucursales,
    'modulo_meta_activo', v_plan = 'negocio',
    'cuota_mensual_ia', v_cuota_ia
  );

  insert into public.empresas (nombre, nit, slug, color_principal, plan, estado, configuracion)
  values (
    coalesce(nullif(trim(p_empresa_nombre), ''), 'Mi Negocio'),
    nullif(trim(coalesce(p_nit, '')), ''),
    v_slug,
    coalesce(nullif(trim(p_color), ''), '#1E3A8A'),
    v_plan,
    'en_prueba',
    v_config
  )
  returning id into v_empresa_id;

  if not found or v_perfil.id is null then
    insert into public.perfiles (user_id, empresa_id, nombre, rol, activo)
    values (v_uid, v_empresa_id, coalesce(nullif(trim(p_admin_nombre), ''), 'Administrador'), 'admin', true)
    returning id into v_perfil;
  else
    update public.perfiles
    set empresa_id = v_empresa_id, rol = 'admin', activo = true
    where id = v_perfil.id;
  end if;

  insert into public.sucursales (empresa_id, perfil_id, nombre, tono, reglas_negativas)
  values (
    v_empresa_id,
    v_perfil.id,
    coalesce(nullif(trim(p_empresa_nombre), ''), 'Sede Principal'),
    'Cercano',
    'Nunca mencionar a la competencia. No usar palabras exageradas.'
  )
  returning id into v_sucursal_id;

  return jsonb_build_object(
    'empresa_id', v_empresa_id,
    'sucursal_id', v_sucursal_id,
    'slug', v_slug,
    'created', true
  );
end;
$$;

-- 5b. RPC público mínimo para línea blanca (/e/<slug>) sin exponer el listado completo de empresas
create or replace function public.get_empresa_branding_by_slug(p_slug text)
returns table (
  id uuid,
  nombre text,
  slug text,
  logo_url text,
  color_principal text,
  plan text,
  estado text
)
language sql
stable
security definer
set search_path = public
as $$
  select e.id, e.nombre, e.slug, e.logo_url, e.color_principal, e.plan, e.estado
  from public.empresas e
  where e.slug = lower(trim(coalesce(p_slug, '')))
  limit 1;
$$;

-- 6. Habilitación de RLS y políticas por inquilino, rol y estado activo en las 6 tablas
alter table public.empresas enable row level security;
alter table public.perfiles enable row level security;
alter table public.sucursales enable row level security;
alter table public.activos enable row level security;
alter table public.publicaciones enable row level security;
alter table public.integraciones_sociales enable row level security;

-- Limpieza segura de políticas previas para permitir re-ejecución
drop policy if exists "superadmin_empresas" on public.empresas;
drop policy if exists "ver_mi_empresa_activa" on public.empresas;
drop policy if exists "ver_empresa_publica_slug" on public.empresas;
drop policy if exists "admin_edita_su_empresa" on public.empresas;

create policy "superadmin_empresas" on public.empresas for all
  using (public.auth_rol() = 'superadmin')
  with check (public.auth_rol() = 'superadmin');

-- Cada usuario ve únicamente su propia empresa (o todas si es superadmin); cero fuga entre inquilinos
create policy "ver_mi_empresa_activa" on public.empresas for select
  using (id = public.auth_empresa_id() or public.auth_rol() = 'superadmin');

create policy "admin_edita_su_empresa" on public.empresas for update
  using (id = public.auth_empresa_id() and public.auth_rol() = 'admin' and estado <> 'suspendida')
  with check (id = public.auth_empresa_id() and estado <> 'suspendida');

-- Políticas de perfiles
drop policy if exists "lectura_perfiles" on public.perfiles;
drop policy if exists "admin_gestiona_equipo" on public.perfiles;
drop policy if exists "perfiles_self_insert" on public.perfiles;

create policy "lectura_perfiles" on public.perfiles for select
  using (
    public.auth_rol() = 'superadmin'
    or user_id = auth.uid()
    or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada())
  );

create policy "perfiles_self_insert" on public.perfiles for insert
  with check (user_id = auth.uid() and rol <> 'superadmin');

create policy "admin_gestiona_equipo" on public.perfiles for all
  using (
    public.auth_rol() = 'superadmin'
    or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada())
  )
  with check (
    public.auth_rol() = 'superadmin'
    or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada() and rol in ('admin', 'usuario'))
  );

-- Políticas de tablas operativas filtradas por empresa_id e is_empresa_habilitada()
drop policy if exists "tenant_sucursales" on public.sucursales;
create policy "tenant_sucursales" on public.sucursales for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()));

drop policy if exists "tenant_activos" on public.activos;
create policy "tenant_activos" on public.activos for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()));

drop policy if exists "tenant_publicaciones" on public.publicaciones;
create policy "tenant_publicaciones" on public.publicaciones for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()));

drop policy if exists "tenant_integraciones" on public.integraciones_sociales;
create policy "tenant_integraciones" on public.integraciones_sociales for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()));

-- 7. Aislamiento del bucket Storage galeria por prefijo <empresa_id>/
drop policy if exists "storage_galeria_tenant" on storage.objects;
create policy "storage_galeria_tenant" on storage.objects for all
  using (
    bucket_id = 'galeria'
    and (
      public.auth_rol() = 'superadmin'
      or (
        (storage.foldername(name))[1] = public.auth_empresa_id()::text
        and public.is_empresa_habilitada()
      )
    )
  )
  with check (
    bucket_id = 'galeria'
    and (
      public.auth_rol() = 'superadmin'
      or (
        (storage.foldername(name))[1] = public.auth_empresa_id()::text
        and public.is_empresa_habilitada()
      )
    )
  );
