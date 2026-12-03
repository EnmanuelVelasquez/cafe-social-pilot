-- ============================================================================
-- AutoSocial AI · Migración Multiempresa (Forma A: empresa_id + RLS + Línea Blanca)
-- Rama: feat/multiempresa-saas · Base diseñada en TALLER_MULTIEMPRESA_AUTOSOCIAL_AI.pdf
-- Idempotente y segura para ejecutar en Supabase SQL Editor sobre el MVP existente.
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

-- Permitir invitar empleados por correo desde /settings antes de que inicien sesión (user_id null hasta vincular),
-- quitar default auth.uid() heredado en user_id, liberar NOT NULL heredado de perfiles.tono
-- y permitir crear sedes desde /superadmin sin perfil de creador obligatorio
do $$
begin
  alter table public.perfiles alter column user_id drop not null;
  alter table public.perfiles alter column user_id drop default;
exception
  when undefined_column then null;
end $$;

do $$
begin
  alter table public.perfiles alter column tono drop not null;
exception
  when undefined_column then null;
end $$;

do $$
begin
  alter table public.sucursales alter column perfil_id drop not null;
exception
  when undefined_column then null;
end $$;

alter table public.sucursales
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.activos
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.publicaciones
  add column if not exists empresa_id uuid references public.empresas(id);

alter table public.integraciones_sociales
  add column if not exists empresa_id uuid references public.empresas(id);

-- 3. Backfill seguro para datos heredados previos a multiempresa (incluye filas huérfanas)
do $$
declare
  v_default_empresa_id uuid;
begin
  if exists (select 1 from public.sucursales where empresa_id is null)
     or exists (select 1 from public.activos where empresa_id is null)
     or exists (select 1 from public.publicaciones where empresa_id is null)
     or exists (select 1 from public.integraciones_sociales where empresa_id is null)
     or exists (select 1 from public.perfiles where empresa_id is null and rol <> 'superadmin') then

    select id into v_default_empresa_id
    from public.empresas
    where slug = 'cafe-don-juan'
    limit 1;

    if v_default_empresa_id is null then
      insert into public.empresas (nombre, slug, color_principal, plan, estado, configuracion)
      values (
        'Café Don Juan',
        'cafe-don-juan',
        '#1E3A8A',
        'negocio',
        'activa',
        '{
          "umbral_stock_bajo": 5,
          "modo_autonomo_defecto": false,
          "tono_defecto": "Cercano",
          "intervalo_horas_post": 6,
          "pilares_defecto": {"Educativo": 40, "Venta": 30, "Estilo de vida": 30},
          "cantidad_piezas_defecto": 3,
          "ratio_imagen_defecto": "4:5",
          "max_sucursales": 3,
          "modulo_meta_activo": true,
          "cuota_mensual_ia": 450
        }'::jsonb
      )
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
  set empresa_id = coalesce(
    (select s.empresa_id from public.sucursales s where s.id = a.sucursal_id limit 1),
    v_default_empresa_id
  )
  where a.empresa_id is null;

  update public.publicaciones pub
  set empresa_id = coalesce(
    (select s.empresa_id from public.sucursales s where s.id = pub.sucursal_id limit 1),
    v_default_empresa_id
  )
  where pub.empresa_id is null;

  update public.integraciones_sociales i
  set empresa_id = coalesce(
    (select s.empresa_id from public.sucursales s where s.id = i.sucursal_id limit 1),
    v_default_empresa_id
  )
  where i.empresa_id is null;
end $$;

-- Fijar NOT NULL tras el backfill para garantizar integridad multi-tenant
alter table public.sucursales alter column empresa_id set not null;
alter table public.activos alter column empresa_id set not null;
alter table public.publicaciones alter column empresa_id set not null;
alter table public.integraciones_sociales alter column empresa_id set not null;

-- Consolidar y deduplicar filas repetidas en perfiles antes de crear índices únicos (preservando FKs como sucursales.perfil_id)
do $$
declare
  r record;
  v_keep_id uuid;
  v_dup record;
  v_fk record;
begin
  for r in
    select user_id
    from public.perfiles
    where user_id is not null
    group by user_id
    having count(*) > 1
  loop
    select id into v_keep_id
    from public.perfiles
    where user_id = r.user_id
    order by
      (case when rol = 'superadmin' then 0 else 1 end),
      (case when empresa_id is not null then 0 else 1 end),
      created_at asc nulls last,
      id asc
    limit 1;

    update public.perfiles k
    set email = coalesce(k.email, (select d.email from public.perfiles d where d.user_id = r.user_id and d.email is not null order by d.created_at asc nulls last limit 1)),
        empresa_id = case
          when k.rol = 'superadmin' then null
          else coalesce(k.empresa_id, (select d.empresa_id from public.perfiles d where d.user_id = r.user_id and d.empresa_id is not null order by d.created_at asc nulls last limit 1))
        end
    where k.id = v_keep_id;

    for v_dup in
      select id
      from public.perfiles
      where user_id = r.user_id and id <> v_keep_id
    loop
      for v_fk in
        select
          ns.nspname as schema_name,
          cls.relname as table_name,
          att.attname as column_name
        from pg_constraint c
        join pg_class cls on cls.oid = c.conrelid
        join pg_namespace ns on ns.oid = cls.relnamespace
        join pg_attribute att on att.attrelid = cls.oid and att.attnum = any(c.conkey)
        where c.contype = 'f'
          and c.confrelid = 'public.perfiles'::regclass
          and array_length(c.conkey, 1) = 1
      loop
        execute format(
          'update %I.%I set %I = $1 where %I = $2',
          v_fk.schema_name, v_fk.table_name, v_fk.column_name, v_fk.column_name
        ) using v_keep_id, v_dup.id;
      end loop;

      delete from public.perfiles where id = v_dup.id;
    end loop;
  end loop;

  for r in
    select empresa_id, lower(email) as norm_email
    from public.perfiles
    where email is not null and trim(email) <> ''
    group by empresa_id, lower(email)
    having count(*) > 1
  loop
    select id into v_keep_id
    from public.perfiles
    where empresa_id is not distinct from r.empresa_id
      and lower(email) = r.norm_email
    order by
      (case when user_id is not null then 0 else 1 end),
      created_at asc nulls last,
      id asc
    limit 1;

    for v_dup in
      select id
      from public.perfiles
      where empresa_id is not distinct from r.empresa_id
        and lower(email) = r.norm_email
        and id <> v_keep_id
    loop
      for v_fk in
        select
          ns.nspname as schema_name,
          cls.relname as table_name,
          att.attname as column_name
        from pg_constraint c
        join pg_class cls on cls.oid = c.conrelid
        join pg_namespace ns on ns.oid = cls.relnamespace
        join pg_attribute att on att.attrelid = cls.oid and att.attnum = any(c.conkey)
        where c.contype = 'f'
          and c.confrelid = 'public.perfiles'::regclass
          and array_length(c.conkey, 1) = 1
      loop
        execute format(
          'update %I.%I set %I = $1 where %I = $2',
          v_fk.schema_name, v_fk.table_name, v_fk.column_name, v_fk.column_name
        ) using v_keep_id, v_dup.id;
      end loop;

      delete from public.perfiles where id = v_dup.id;
    end loop;
  end loop;
end $$;

-- Índices compuestos por inquilino y restricciones de unicidad por usuario / invitación
create index if not exists idx_perf_empresa on public.perfiles(empresa_id);
create unique index if not exists idx_perfiles_user_id_unique on public.perfiles(user_id) where user_id is not null;
create unique index if not exists idx_perfiles_empresa_email_unique on public.perfiles(empresa_id, lower(email)) where email is not null;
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

-- Trigger de protección anti-escalado en perfiles: impide crear o mover perfiles a otras empresas y bloquea auto-promoción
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
  -- Permitir ejecuciones internas de service_role, SQL Editor o RPC autorizado bootstrap_tenant_for_current_user
  if auth.uid() is null or current_setting('app.allow_tenant_bootstrap', true) = '1' then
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

  if tg_op = 'INSERT' then
    if new.user_id = auth.uid() and new.empresa_id is null and new.rol = 'admin' then
      return new;
    end if;
    if v_caller_rol = 'admin'
       and public.is_empresa_habilitada()
       and new.empresa_id is not null
       and new.empresa_id = v_caller_emp
       and new.rol in ('admin', 'usuario') then
      return new;
    end if;
    raise exception 'Prohibido: no puedes registrar usuarios en una empresa ajena.';
  end if;

  if tg_op = 'UPDATE' then
    if old.rol = 'superadmin' then
      raise exception 'Prohibido: no puedes modificar un perfil superadmin.';
    end if;
    if old.user_id = auth.uid() and (new.rol is distinct from old.rol or new.empresa_id is distinct from old.empresa_id) then
      raise exception 'Prohibido: no puedes modificar tu propio rol ni tu empresa asignada.';
    end if;
    if old.empresa_id is distinct from v_caller_emp or new.empresa_id is distinct from v_caller_emp then
      raise exception 'Prohibido: no puedes gestionar ni mover usuarios fuera de tu empresa.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_perfil_escalation on public.perfiles;
create trigger trg_guard_perfil_escalation
  before insert or update on public.perfiles
  for each row execute function public.guard_perfil_privilege_escalation();

-- Trigger de protección de plan, estado y cupos en empresas: impide que un admin cliente se suba de plan o reactive su empresa
create or replace function public.guard_empresa_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.auth_rol() = 'superadmin' then
    return new;
  end if;

  if new.plan is distinct from old.plan or new.estado is distinct from old.estado then
    raise exception 'Prohibido: solo el superadmin puede cambiar el plan o estado de la empresa.';
  end if;

  -- Preservar topes comerciales bloqueados dentro de configuracion
  if new.configuracion is distinct from old.configuracion then
    new.configuracion := coalesce(new.configuracion, '{}'::jsonb)
      || jsonb_build_object(
        'max_sucursales', coalesce(old.configuracion->'max_sucursales', to_jsonb(case when old.plan = 'negocio' then 3 else 1 end)),
        'modulo_meta_activo', coalesce(old.configuracion->'modulo_meta_activo', to_jsonb(old.plan = 'negocio')),
        'cuota_mensual_ia', coalesce(old.configuracion->'cuota_mensual_ia', to_jsonb(case when old.plan = 'negocio' then 450 else 200 end))
      );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_empresa_plan_limits on public.empresas;
create trigger trg_guard_empresa_plan_limits
  before update on public.empresas
  for each row execute function public.guard_empresa_plan_limits();

-- 5. RPC atómico de auto-alta (vincula invitación pendiente por correo o crea empresa en_prueba + admin + sede)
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
  v_user_email text;
  v_perfil record;
  v_invited record;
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

  perform set_config('app.allow_tenant_bootstrap', '1', true);

  select * into v_perfil from public.perfiles where user_id = v_uid limit 1;
  if found and v_perfil.empresa_id is not null then
    return jsonb_build_object('empresa_id', v_perfil.empresa_id, 'created', false);
  end if;
  if found and v_perfil.rol = 'superadmin' then
    return jsonb_build_object('empresa_id', null, 'created', false);
  end if;

  -- Si el admin de una empresa ya invitó este correo (fila en perfiles con user_id null), vincularlo automáticamente
  select lower(trim(email)) into v_user_email from auth.users where id = v_uid limit 1;
  if v_user_email is not null and v_user_email <> '' then
    select * into v_invited
    from public.perfiles
    where user_id is null
      and lower(trim(email)) = v_user_email
      and rol in ('admin', 'usuario')
    order by created_at asc
    limit 1;

    if found and v_invited.empresa_id is not null then
      if v_perfil.id is not null then
        delete from public.perfiles where id = v_perfil.id and empresa_id is null;
      end if;
      update public.perfiles
      set user_id = v_uid,
          nombre = coalesce(nullif(trim(p_admin_nombre), ''), nombre, 'Integrante')
      where id = v_invited.id;

      return jsonb_build_object(
        'empresa_id', v_invited.empresa_id,
        'created', false,
        'linked_invitation', true
      );
    end if;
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

  if v_perfil.id is null then
    insert into public.perfiles (user_id, empresa_id, nombre, email, rol, activo)
    values (v_uid, v_empresa_id, coalesce(nullif(trim(p_admin_nombre), ''), 'Administrador'), v_user_email, 'admin', true)
    returning id into v_perfil;
  else
    update public.perfiles
    set empresa_id = v_empresa_id,
        email = coalesce(email, v_user_email),
        rol = 'admin',
        activo = true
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

-- 6. Habilitación de RLS y limpieza dinámica de políticas previas (evita fugas por políticas permisivas heredadas)
alter table public.empresas enable row level security;
alter table public.perfiles enable row level security;
alter table public.sucursales enable row level security;
alter table public.activos enable row level security;
alter table public.publicaciones enable row level security;
alter table public.integraciones_sociales enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('empresas', 'perfiles', 'sucursales', 'activos', 'publicaciones', 'integraciones_sociales')
  loop
    execute format('drop policy if exists %I on public.%I', pol.policyname, pol.tablename);
  end loop;

  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and (
        policyname ilike '%galeria%'
        or coalesce(qual, '') ilike '%galeria%'
        or coalesce(with_check, '') ilike '%galeria%'
      )
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

create policy "superadmin_empresas" on public.empresas for all
  using (public.auth_rol() = 'superadmin')
  with check (public.auth_rol() = 'superadmin');

-- Cada usuario ve únicamente su propia empresa (o todas si es superadmin); cero fuga entre inquilinos
create policy "ver_mi_empresa_activa" on public.empresas for select
  using (id = public.auth_empresa_id() or public.auth_rol() = 'superadmin');

create policy "admin_edita_su_empresa" on public.empresas for update
  using (id = public.auth_empresa_id() and public.auth_rol() = 'admin' and estado <> 'suspendida')
  with check (id = public.auth_empresa_id() and estado <> 'suspendida');

create policy "lectura_perfiles" on public.perfiles for select
  using (
    public.auth_rol() = 'superadmin'
    or user_id = auth.uid()
    or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada())
  );

create policy "perfiles_self_insert" on public.perfiles for insert
  with check (user_id = auth.uid() and empresa_id is null and rol <> 'superadmin');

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
create policy "tenant_sucursales" on public.sucursales for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()));

create policy "tenant_activos" on public.activos for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()));

create policy "tenant_publicaciones" on public.publicaciones for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.is_empresa_habilitada()));

create policy "tenant_integraciones" on public.integraciones_sociales for all
  using (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()))
  with check (public.auth_rol() = 'superadmin' or (empresa_id = public.auth_empresa_id() and public.auth_rol() = 'admin' and public.is_empresa_habilitada()));

-- 7. Aislamiento del bucket Storage galeria por prefijo <empresa_id>/ (y sedes heredadas de la misma empresa al leer/borrar)
create policy "storage_galeria_tenant" on storage.objects for all
  using (
    bucket_id = 'galeria'
    and (
      public.auth_rol() = 'superadmin'
      or (
        public.is_empresa_habilitada()
        and (
          (storage.foldername(storage.objects.name))[1] = public.auth_empresa_id()::text
          or exists (
            select 1
            from public.sucursales s
            where s.id::text = (storage.foldername(storage.objects.name))[1]
              and s.empresa_id = public.auth_empresa_id()
          )
        )
      )
    )
  )
  with check (
    bucket_id = 'galeria'
    and (
      public.auth_rol() = 'superadmin'
      or (
        public.is_empresa_habilitada()
        and (storage.foldername(storage.objects.name))[1] = public.auth_empresa_id()::text
      )
    )
  );
