-- =============================================================================
-- WorkDesk — Esquema PostgreSQL + RLS + Realtime para Supabase
-- Moneda por defecto: CLP (enteros) | IVA por defecto: 19%
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Tablas principales
-- -----------------------------------------------------------------------------

create table if not exists public.company_settings (
  id uuid primary key default gen_random_uuid(),
  company_name text not null default 'Mi Empresa SpA',
  rut text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  default_tax_percent integer not null default 19 check (default_tax_percent between 0 and 100),
  default_quote_notes text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text not null unique,
  role text not null default 'employee' check (role in ('admin', 'employee')),
  job_title text not null default 'Técnico',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  client_type text not null default 'empresa'
    check (client_type in ('persona_natural', 'empresa')),
  name text not null,
  company text not null default '',
  rut text not null default '',
  email text not null default '',
  phone text not null default '',
  address text not null default '',
  branch_address text not null default '',
  contact_name text not null default '',
  contact_rut text not null default '',
  contact_email text not null default '',
  contact_phone text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null unique,
  client_id uuid not null references public.clients (id) on delete restrict,
  title text not null,
  description text not null default '',
  status text not null default 'borrador'
    check (status in ('borrador', 'en_revision', 'enviado', 'aprobado', 'rechazado')),
  valid_until date,
  currency text not null default 'CLP',
  subtotal bigint not null default 0,
  profit_margin_percent numeric(6,2) not null default 0,
  profit_amount bigint not null default 0,
  discount_percent numeric(5,2) not null default 0,
  discount_amount bigint not null default 0,
  net_total bigint not null default 0,
  tax_percent numeric(5,2) not null default 19,
  tax_amount bigint not null default 0,
  total bigint not null default 0,
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  approved_by uuid references public.profiles (id),
  converted_project_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.apus (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit text not null default 'Unid',
  category text not null default 'General',
  description text not null default '',
  materials_total bigint not null default 0,
  labor_total bigint not null default 0,
  equipment_total bigint not null default 0,
  other_total bigint not null default 0,
  unit_price bigint not null default 0,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit text not null default 'Unid',
  default_yield numeric(12,3) not null default 1,
  unit_price bigint not null default 0,
  category text not null default 'General',
  supplier text not null default '',
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.labor_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  unit text not null default 'hr',
  category text not null default 'mano_obra' check (category in ('mano_obra', 'servicios')),
  default_yield numeric(12,3) not null default 1,
  unit_price bigint not null default 0,
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.apu_resources (
  id uuid primary key default gen_random_uuid(),
  apu_id uuid not null references public.apus (id) on delete cascade,
  category text not null check (category in ('materiales', 'mano_obra', 'equipos', 'otros')),
  description text not null,
  unit text not null default 'Unid',
  quantity numeric(12,3) not null default 1,
  unit_price bigint not null default 0,
  subtotal bigint not null default 0,
  material_id uuid references public.materials (id) on delete set null,
  labor_item_id uuid references public.labor_items (id) on delete set null,
  position integer not null default 0
);

create table if not exists public.quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.quotes (id) on delete cascade,
  description text not null,
  quantity numeric(12,2) not null default 1,
  unit_price bigint not null default 0,
  subtotal bigint not null default 0,
  apu_id uuid references public.apus (id) on delete set null,
  apu_code text,
  unit text,
  position integer not null default 0
);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  project_number text not null unique,
  client_id uuid not null references public.clients (id) on delete restrict,
  quote_id uuid references public.quotes (id) on delete set null,
  title text not null,
  description text not null default '',
  address text not null default '',
  status text not null default 'pendiente'
    check (status in ('pendiente', 'en_curso', 'en_revision', 'completado', 'pausado')),
  priority text not null default 'media'
    check (priority in ('baja', 'media', 'alta', 'urgente')),
  start_date date,
  due_date date,
  budget_amount bigint,
  est_mano_obra bigint not null default 0,
  est_materiales bigint not null default 0,
  est_maquinarias_herramientas bigint not null default 0,
  est_servicios bigint not null default 0,
  progress integer not null default 0 check (progress between 0 and 100),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_assignments (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table if not exists public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null,
  completed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.project_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  author_name text not null,
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.project_expenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  category text not null check (category in ('mano_obra', 'materiales', 'maquinarias_herramientas', 'servicios')),
  description text not null,
  amount bigint not null default 0,
  expense_date date not null default current_date,
  document_ref text not null default '',
  document_type text not null default 'boleta' check (document_type in ('boleta', 'factura')),
  vendor text not null default '',
  quantity numeric(12,3) not null default 1,
  unit text not null default 'Unid',
  unit_price bigint not null default 0,
  discount_percent numeric(5,2) not null default 0,
  net_amount bigint not null default 0,
  tax_amount bigint not null default 0,
  receipt_path text not null default '',
  source_app text not null default 'workdesk',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.project_advances (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  amount bigint not null default 0 check (amount >= 0),
  advance_date date not null default current_date,
  description text not null default 'Abono',
  method text not null default 'efectivo' check (method in ('efectivo', 'transferencia')),
  bank text not null default '',
  sender_name text not null default '',
  operation_number text not null default '',
  receipt_path text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

-- Índices recomendados
create index if not exists idx_quotes_client on public.quotes (client_id);
create index if not exists idx_quotes_created_by on public.quotes (created_by);
create index if not exists idx_quotes_approved_by on public.quotes (approved_by);
create index if not exists idx_quote_items_quote on public.quote_items (quote_id);
create index if not exists idx_quote_items_apu on public.quote_items (apu_id);
create index if not exists idx_apu_resources_apu on public.apu_resources (apu_id);
create index if not exists idx_apu_resources_material on public.apu_resources (material_id);
create index if not exists idx_apus_created_by on public.apus (created_by);
create index if not exists idx_materials_created_by on public.materials (created_by);
create index if not exists idx_labor_items_created_by on public.labor_items (created_by);
create index if not exists idx_labor_items_category on public.labor_items (category);
create index if not exists idx_apu_resources_labor_item on public.apu_resources (labor_item_id);
create index if not exists idx_projects_client on public.projects (client_id);
create index if not exists idx_projects_quote on public.projects (quote_id);
create index if not exists idx_projects_created_by on public.projects (created_by);
create index if not exists idx_assignments_user on public.project_assignments (user_id);
create index if not exists idx_project_tasks_project on public.project_tasks (project_id);
create index if not exists idx_project_notes_project on public.project_notes (project_id);
create index if not exists idx_project_notes_author on public.project_notes (author_id);
create index if not exists idx_project_expenses_project on public.project_expenses (project_id);
create index if not exists idx_project_expenses_created_by on public.project_expenses (created_by);
create index if not exists idx_project_advances_project on public.project_advances (project_id);
create index if not exists idx_project_advances_created_by on public.project_advances (created_by);

-- -----------------------------------------------------------------------------
-- 2. Funciones auxiliares y Triggers
-- -----------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and active = true
  );
$$;

revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.is_assigned_to_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.project_assignments
    where project_id = target_project_id and user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_assigned_to_project(uuid) from public, anon;
grant execute on function public.is_assigned_to_project(uuid) to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_clients_updated_at on public.clients;
create trigger trg_clients_updated_at before update on public.clients
for each row execute function public.set_updated_at();

drop trigger if exists trg_quotes_updated_at on public.quotes;
create trigger trg_quotes_updated_at before update on public.quotes
for each row execute function public.set_updated_at();

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at before update on public.projects
for each row execute function public.set_updated_at();

drop trigger if exists trg_apus_updated_at on public.apus;
create trigger trg_apus_updated_at before update on public.apus
for each row execute function public.set_updated_at();

drop trigger if exists trg_materials_updated_at on public.materials;
create trigger trg_materials_updated_at before update on public.materials
for each row execute function public.set_updated_at();

drop trigger if exists trg_labor_items_updated_at on public.labor_items;
create trigger trg_labor_items_updated_at before update on public.labor_items
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
begin
  if not exists (select 1 from public.profiles) then
    assigned_role := 'admin';
  else
    assigned_role := coalesce(new.raw_app_meta_data ->> 'role', 'employee');
  end if;

  insert into public.profiles (id, full_name, email, role, job_title)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    assigned_role,
    case
      when assigned_role = 'admin' then 'Administrador General'
      else coalesce(new.raw_user_meta_data ->> 'job_title', 'Técnico')
    end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Row Level Security (RLS)
-- -----------------------------------------------------------------------------

alter table public.company_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.projects enable row level security;
alter table public.project_assignments enable row level security;
alter table public.project_tasks enable row level security;
alter table public.project_notes enable row level security;
alter table public.project_expenses enable row level security;
alter table public.project_advances enable row level security;
alter table public.apus enable row level security;
alter table public.apu_resources enable row level security;
alter table public.materials enable row level security;
alter table public.labor_items enable row level security;

-- company_settings: todos leen (para PDF), solo admin edita
create policy "company_read_all" on public.company_settings
  for select to authenticated using (true);
create policy "company_admin_insert" on public.company_settings
  for insert to authenticated with check (public.is_admin());
create policy "company_admin_update" on public.company_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "company_admin_delete" on public.company_settings
  for delete to authenticated using (public.is_admin());

-- profiles: usuarios activos pueden leer equipo; solo admin gestiona roles
create policy "profiles_read_all" on public.profiles
  for select to authenticated using (true);
create policy "profiles_admin_update" on public.profiles
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- clients: todos ven y crean; solo admin edita o elimina
create policy "clients_read_all" on public.clients
  for select to authenticated using (true);
create policy "clients_insert_all" on public.clients
  for insert to authenticated with check ((select auth.uid()) is not null);
create policy "clients_admin_update" on public.clients
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "clients_admin_delete" on public.clients
  for delete to authenticated using (public.is_admin());

-- quotes: admin ve/gestiona todo; empleado solo sus propios presupuestos y edita borradores
create policy "quotes_select" on public.quotes
  for select to authenticated
  using (public.is_admin() or created_by = (select auth.uid()));

create policy "quotes_insert" on public.quotes
  for insert to authenticated
  with check (
    public.is_admin()
    or (created_by = (select auth.uid()) and status in ('borrador', 'en_revision'))
  );

create policy "quotes_update" on public.quotes
  for update to authenticated
  using (public.is_admin() or (created_by = (select auth.uid()) and status = 'borrador'))
  with check (
    public.is_admin()
    or (created_by = (select auth.uid()) and status in ('borrador', 'en_revision'))
  );

create policy "quotes_delete_admin" on public.quotes
  for delete to authenticated using (public.is_admin());

-- quote_items: heredan acceso del presupuesto
create policy "quote_items_select" on public.quote_items
  for select to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (public.is_admin() or q.created_by = (select auth.uid()))
    )
  );

create policy "quote_items_insert" on public.quote_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (public.is_admin() or (q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

create policy "quote_items_update" on public.quote_items
  for update to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (public.is_admin() or (q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  )
  with check (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (public.is_admin() or (q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

create policy "quote_items_delete" on public.quote_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (public.is_admin() or (q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

-- projects: admin ve y edita todo; empleado solo proyectos donde está asignado
create policy "projects_select" on public.projects
  for select to authenticated
  using (public.is_admin() or public.is_assigned_to_project(id));

create policy "projects_insert_admin" on public.projects
  for insert to authenticated with check (public.is_admin());

create policy "projects_update" on public.projects
  for update to authenticated
  using (public.is_admin() or public.is_assigned_to_project(id))
  with check (public.is_admin() or public.is_assigned_to_project(id));

create policy "projects_delete_admin" on public.projects
  for delete to authenticated using (public.is_admin());

-- project_assignments: lectura para involucrados/admin; escritura solo admin
create policy "assignments_select" on public.project_assignments
  for select to authenticated
  using (public.is_admin() or user_id = (select auth.uid()) or public.is_assigned_to_project(project_id));

create policy "assignments_admin_insert" on public.project_assignments
  for insert to authenticated with check (public.is_admin());
create policy "assignments_admin_update" on public.project_assignments
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "assignments_admin_delete" on public.project_assignments
  for delete to authenticated using (public.is_admin());

-- project_tasks y project_notes: admin o empleados asignados al proyecto
create policy "tasks_select" on public.project_tasks
  for select to authenticated
  using (public.is_admin() or public.is_assigned_to_project(project_id));

create policy "tasks_insert" on public.project_tasks
  for insert to authenticated
  with check (public.is_admin() or public.is_assigned_to_project(project_id));

create policy "tasks_update" on public.project_tasks
  for update to authenticated
  using (public.is_admin() or public.is_assigned_to_project(project_id))
  with check (public.is_admin() or public.is_assigned_to_project(project_id));

create policy "tasks_delete" on public.project_tasks
  for delete to authenticated
  using (public.is_admin() or public.is_assigned_to_project(project_id));

create policy "notes_select" on public.project_notes
  for select to authenticated
  using (public.is_admin() or public.is_assigned_to_project(project_id));

create policy "notes_insert" on public.project_notes
  for insert to authenticated
  with check (public.is_admin() or public.is_assigned_to_project(project_id));

-- project_expenses: admin todo; empleado asignado solo materiales y maq. y herram.
create policy "expenses_select" on public.project_expenses
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
    )
  );
create policy "expenses_insert" on public.project_expenses
  for insert to authenticated
  with check (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );
create policy "expenses_update" on public.project_expenses
  for update to authenticated
  using (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  )
  with check (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );
create policy "expenses_delete" on public.project_expenses
  for delete to authenticated
  using (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );

-- project_advances: abonos de proyecto
create policy "advances_select" on public.project_advances
  for select to authenticated
  using (public.is_admin() or public.is_assigned_to_project(project_id));
create policy "advances_insert" on public.project_advances
  for insert to authenticated
  with check (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and created_by = (select auth.uid())
    )
  );
create policy "advances_update" on public.project_advances
  for update to authenticated
  using (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and created_by = (select auth.uid())
    )
  )
  with check (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and created_by = (select auth.uid())
    )
  );
create policy "advances_delete" on public.project_advances
  for delete to authenticated
  using (
    public.is_admin()
    or (
      public.is_assigned_to_project(project_id)
      and created_by = (select auth.uid())
    )
  );

-- apus y apu_resources: todos leen; solo admin crea, edita y elimina
create policy "apus_read_all" on public.apus
  for select to authenticated using (true);
create policy "apus_admin_insert" on public.apus
  for insert to authenticated with check (public.is_admin());
create policy "apus_admin_update" on public.apus
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "apus_admin_delete" on public.apus
  for delete to authenticated using (public.is_admin());

create policy "apu_resources_read_all" on public.apu_resources
  for select to authenticated using (true);
create policy "apu_resources_admin_insert" on public.apu_resources
  for insert to authenticated with check (public.is_admin());
create policy "apu_resources_admin_update" on public.apu_resources
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "apu_resources_admin_delete" on public.apu_resources
  for delete to authenticated using (public.is_admin());

-- materials: todos leen; solo admin crea, edita y elimina
create policy "materials_read_all" on public.materials
  for select to authenticated using (true);
create policy "materials_admin_insert" on public.materials
  for insert to authenticated with check (public.is_admin());
create policy "materials_admin_update" on public.materials
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "materials_admin_delete" on public.materials
  for delete to authenticated using (public.is_admin());

-- labor_items: todos leen; solo admin crea, edita y elimina
create policy "labor_items_read_all" on public.labor_items
  for select to authenticated using (true);
create policy "labor_items_admin_insert" on public.labor_items
  for insert to authenticated with check (public.is_admin());
create policy "labor_items_admin_update" on public.labor_items
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "labor_items_admin_delete" on public.labor_items
  for delete to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. Publicación Realtime
-- -----------------------------------------------------------------------------
alter publication supabase_realtime add table
  public.company_settings,
  public.profiles,
  public.clients,
  public.quotes,
  public.quote_items,
  public.projects,
  public.project_assignments,
  public.project_tasks,
  public.project_notes,
  public.project_expenses,
  public.project_advances,
  public.apus,
  public.apu_resources,
  public.materials,
  public.labor_items;

alter table public.project_expenses replica identity full;
alter table public.project_advances replica identity full;

-- Empresa inicial por defecto (limpia para producción)
insert into public.company_settings (company_name, default_tax_percent)
select 'Mi Empresa', 19
where not exists (select 1 from public.company_settings);
