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
  logo_data_url text not null default '',
  transfer_holder text not null default '',
  transfer_rut text not null default '',
  transfer_bank text not null default '',
  transfer_account_type text not null default '',
  transfer_account_number text not null default '',
  transfer_email text not null default '',
  default_advance_percent numeric(5,2) not null default 40 check (default_advance_percent between 0 and 100),
  default_estimated_duration text not null default '2 días hábiles',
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
  advance_percent numeric(5,2) not null default 40 check (advance_percent between 0 and 100),
  estimated_duration text not null default '',
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  approved_by uuid references public.profiles (id),
  converted_project_id uuid,
  version_group_id uuid,
  version_number integer not null default 1 check (version_number >= 1),
  parent_quote_id uuid references public.quotes (id) on delete set null,
  attachments jsonb not null default '[]'::jsonb,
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

create table if not exists public.equipment_items (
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
  waste_percent numeric(6,2) not null default 0 check (waste_percent >= 0),
  unit_price bigint not null default 0,
  subtotal bigint not null default 0,
  material_id uuid references public.materials (id) on delete set null,
  labor_item_id uuid references public.labor_items (id) on delete set null,
  equipment_item_id uuid references public.equipment_items (id) on delete set null,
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
  section_title text not null default '',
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
  attachments jsonb not null default '[]'::jsonb,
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
  unit text not null default 'Unid',
  planned_quantity numeric(12,3) not null default 1 check (planned_quantity > 0),
  executed_quantity numeric(12,3) not null default 0 check (executed_quantity >= 0),
  position integer not null default 0,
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

create table if not exists public.stock_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  category text not null default 'materiales'
    check (category in ('materiales', 'epp', 'herramientas')),
  unit text not null default 'Unid',
  quantity numeric(12,3) not null default 0 check (quantity >= 0),
  min_stock numeric(12,3) not null default 0 check (min_stock >= 0),
  location text not null default '',
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  stock_item_id uuid not null references public.stock_items (id) on delete restrict,
  movement_type text not null default 'retiro'
    check (movement_type in ('retiro', 'devolucion', 'ingreso')),
  quantity numeric(12,3) not null check (quantity > 0),
  project_id uuid references public.projects (id) on delete set null,
  withdrawn_by_user_id uuid not null references public.profiles (id),
  movement_date date not null default current_date,
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.logistics_purchases (
  id uuid primary key default gen_random_uuid(),
  stock_item_id uuid references public.stock_items (id) on delete set null,
  stock_movement_id uuid references public.stock_movements (id) on delete set null,
  category text not null default 'materiales'
    check (category in ('materiales', 'epp', 'herramientas')),
  description text not null,
  amount bigint not null default 0 check (amount >= 0),
  purchase_date date not null default current_date,
  document_ref text not null default '',
  document_type text not null default 'boleta' check (document_type in ('boleta', 'factura')),
  vendor text not null default '',
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text not null default 'Unid',
  unit_price bigint not null default 0 check (unit_price >= 0),
  discount_percent numeric(5,2) not null default 0,
  net_amount bigint not null default 0,
  tax_amount bigint not null default 0,
  receipt_path text not null default '',
  source_app text not null default 'workdesk_gastos',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists public.finance_transactions (
  id uuid primary key default gen_random_uuid(),
  tx_type text not null check (tx_type in ('ingreso', 'egreso', 'retiro_socio')),
  category text not null default 'otros_gastos',
  description text not null,
  amount bigint not null check (amount > 0),
  tx_date date not null default current_date,
  payment_method text not null default 'transferencia'
    check (payment_method in ('transferencia', 'efectivo', 'tarjeta')),
  document_type text not null default 'sin_documento'
    check (document_type in ('sin_documento', 'boleta', 'factura', 'boleta_honorarios')),
  document_ref text not null default '',
  net_amount bigint not null default 0 check (net_amount >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  counterparty text not null default '',
  project_id uuid references public.projects (id) on delete set null,
  obligation_id uuid,
  recurring_id uuid,
  receipt_path text not null default '',
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_obligations (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('por_cobrar', 'por_pagar')),
  title text not null,
  counterparty text not null default '',
  client_id uuid references public.clients (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  category text not null default 'pago_cliente',
  document_type text not null default 'factura'
    check (document_type in ('sin_documento', 'boleta', 'factura', 'boleta_honorarios')),
  document_ref text not null default '',
  total_amount bigint not null check (total_amount > 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  net_amount bigint not null default 0 check (net_amount >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  issue_date date not null default current_date,
  due_date date not null,
  status text not null default 'pendiente'
    check (status in ('pendiente', 'parcial', 'pagada', 'anulada')),
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.finance_recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'arriendo',
  amount bigint not null check (amount > 0),
  day_of_month integer not null default 5 check (day_of_month between 1 and 28),
  payment_method text not null default 'transferencia'
    check (payment_method in ('transferencia', 'efectivo', 'tarjeta')),
  document_type text not null default 'factura'
    check (document_type in ('sin_documento', 'boleta', 'factura', 'boleta_honorarios')),
  counterparty text not null default '',
  active boolean not null default true,
  notes text not null default '',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fk_finance_transactions_obligation'
  ) then
    alter table public.finance_transactions
      add constraint fk_finance_transactions_obligation
      foreign key (obligation_id)
      references public.finance_obligations (id)
      on delete set null;
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'fk_finance_transactions_recurring'
  ) then
    alter table public.finance_transactions
      add constraint fk_finance_transactions_recurring
      foreign key (recurring_id)
      references public.finance_recurring_expenses (id)
      on delete set null;
  end if;
end;
$$;

-- Índices recomendados
create index if not exists idx_quotes_client on public.quotes (client_id);
create index if not exists idx_quotes_created_by on public.quotes (created_by);
create index if not exists idx_quotes_approved_by on public.quotes (approved_by);
create index if not exists idx_quotes_version_group on public.quotes (version_group_id, version_number);
create index if not exists idx_quotes_parent_quote on public.quotes (parent_quote_id);
create index if not exists idx_quote_items_quote on public.quote_items (quote_id);
create index if not exists idx_quote_items_apu on public.quote_items (apu_id);
create index if not exists idx_apu_resources_apu on public.apu_resources (apu_id);
create index if not exists idx_apu_resources_material on public.apu_resources (material_id);
create index if not exists idx_apus_created_by on public.apus (created_by);
create index if not exists idx_materials_created_by on public.materials (created_by);
create index if not exists idx_equipment_items_created_by on public.equipment_items (created_by);
create index if not exists idx_apu_resources_equipment_item_id on public.apu_resources (equipment_item_id);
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
create index if not exists idx_stock_items_category on public.stock_items (category);
create index if not exists idx_stock_items_created_by on public.stock_items (created_by);
create index if not exists idx_stock_movements_item on public.stock_movements (stock_item_id);
create index if not exists idx_stock_movements_project on public.stock_movements (project_id);
create index if not exists idx_stock_movements_withdrawn_by on public.stock_movements (withdrawn_by_user_id);
create index if not exists idx_stock_movements_created_by on public.stock_movements (created_by);
create index if not exists idx_stock_movements_date on public.stock_movements (movement_date desc, created_at desc);
create index if not exists idx_logistics_purchases_stock_item on public.logistics_purchases (stock_item_id);
create index if not exists idx_logistics_purchases_movement on public.logistics_purchases (stock_movement_id);
create index if not exists idx_logistics_purchases_category on public.logistics_purchases (category);
create index if not exists idx_logistics_purchases_created_by on public.logistics_purchases (created_by);
create index if not exists idx_logistics_purchases_date on public.logistics_purchases (purchase_date desc, created_at desc);
create index if not exists idx_finance_tx_date on public.finance_transactions (tx_date desc, created_at desc);
create index if not exists idx_finance_tx_type on public.finance_transactions (tx_type);
create index if not exists idx_finance_tx_project on public.finance_transactions (project_id);
create index if not exists idx_finance_tx_created_by on public.finance_transactions (created_by);
create index if not exists idx_finance_tx_obligation on public.finance_transactions (obligation_id);
create index if not exists idx_finance_tx_recurring on public.finance_transactions (recurring_id);
create index if not exists idx_finance_tx_project_advances
  on public.finance_transactions (project_id, tx_date desc, created_at desc)
  where tx_type = 'ingreso' and project_id is not null and category <> 'aporte_capital';
create index if not exists idx_finance_obl_direction on public.finance_obligations (direction);
create index if not exists idx_finance_obl_due_date on public.finance_obligations (due_date);
create index if not exists idx_finance_obl_client on public.finance_obligations (client_id);
create index if not exists idx_finance_obl_project on public.finance_obligations (project_id);
create index if not exists idx_finance_obl_status on public.finance_obligations (status);
create index if not exists idx_finance_obl_created_by on public.finance_obligations (created_by);
create index if not exists idx_finance_rec_active on public.finance_recurring_expenses (active);
create index if not exists idx_finance_rec_created_by on public.finance_recurring_expenses (created_by);

-- -----------------------------------------------------------------------------
-- 2. Funciones auxiliares y Triggers
-- -----------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and active = true
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and active = true
  );
$$;

revoke all on function private.is_active_user() from public, anon;
grant execute on function private.is_active_user() to authenticated;

create or replace function private.is_assigned_to_project(target_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.project_assignments pa
    join public.profiles pr on pr.id = pa.user_id
    where pa.project_id = target_project_id
      and pa.user_id = (select auth.uid())
      and pr.active = true
  );
$$;

revoke all on function private.is_assigned_to_project(uuid) from public, anon;
grant execute on function private.is_assigned_to_project(uuid) to authenticated;

create or replace function private.guard_project_employee_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or private.is_admin() then
    return new;
  end if;

  if not private.is_active_user() then
    raise exception 'Tu cuenta se encuentra desactivada.' using errcode = '42501';
  end if;

  if (
    new.id is distinct from old.id
    or new.project_number is distinct from old.project_number
    or new.client_id is distinct from old.client_id
    or new.quote_id is distinct from old.quote_id
    or new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.address is distinct from old.address
    or new.priority is distinct from old.priority
    or new.start_date is distinct from old.start_date
    or new.due_date is distinct from old.due_date
    or new.budget_amount is distinct from old.budget_amount
    or new.est_mano_obra is distinct from old.est_mano_obra
    or new.est_materiales is distinct from old.est_materiales
    or new.est_maquinarias_herramientas is distinct from old.est_maquinarias_herramientas
    or new.est_servicios is distinct from old.est_servicios
    or new.attachments is distinct from old.attachments
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Solo el Administrador puede modificar los detalles, presupuesto o adjuntos del proyecto.' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.guard_project_employee_update() from public, anon;
grant execute on function private.guard_project_employee_update() to authenticated;

drop trigger if exists trg_projects_guard_employee_update on public.projects;
create trigger trg_projects_guard_employee_update
before update on public.projects
for each row execute function private.guard_project_employee_update();

create or replace function private.assign_quote_number_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_input text := btrim(coalesce(new.quote_number, ''));
  v_is_auto boolean := (v_clean_input = '' or upper(v_clean_input) ~ '^AUTO(?:-[0-9]{4})?$');
  v_parent record;
  v_group_id uuid;
  v_base text;
  v_year integer;
  v_year_match text[];
  v_max_seq integer := 0;
  v_next_seq integer;
  v_max_ver integer := 0;
  v_next_ver integer;
  v_candidate text;
begin
  -- En UPSERT (ON CONFLICT (id) DO UPDATE) sobre una cotización ya existente, conservar el folio actual
  if new.id is not null and exists (select 1 from public.quotes where id = new.id) then
    return new;
  end if;

  -- En cargas administrativas sin sesión de usuario (service_role / migraciones), solo autogenerar si es vacío o AUTO
  if v_uid is null and not v_is_auto then
    return new;
  end if;

  -- Caso 1: Nueva versión de una cotización existente
  if new.parent_quote_id is not null then
    select id, quote_number, version_group_id, version_number, created_by, status
      into v_parent
    from public.quotes
    where id = new.parent_quote_id;

    if not found or (v_uid is not null and not private.is_admin() and v_parent.created_by <> v_uid) then
      raise exception 'Cotización de origen no encontrada o sin permisos.' using errcode = '42501';
    end if;

    if v_uid is not null and v_parent.status <> 'rechazado' then
      raise exception 'Solo se puede crear una nueva versión a partir de una cotización rechazada.' using errcode = '42501';
    end if;

    v_group_id := coalesce(v_parent.version_group_id, v_parent.id);
    v_base := regexp_replace(
      regexp_replace(btrim(v_parent.quote_number), '^PRES-', 'COT-', 'i'),
      '-V[0-9]+$',
      '',
      'i'
    );

    perform pg_advisory_xact_lock(hashtext('workdesk:quote_version:' || v_group_id::text));

    select coalesce(max(
      greatest(
        coalesce(q.version_number, 1),
        coalesce(
          nullif((regexp_match(btrim(q.quote_number), '-V([0-9]+)$', 'i'))[1], '')::integer,
          1
        )
      )
    ), 1)
      into v_max_ver
    from public.quotes q
    where coalesce(q.version_group_id, q.id) = v_group_id
       or lower(
            regexp_replace(
              regexp_replace(btrim(q.quote_number), '^PRES-', 'COT-', 'i'),
              '-V[0-9]+$',
              '',
              'i'
            )
          ) = lower(v_base);

    v_next_ver := v_max_ver + 1;
    v_candidate := v_base || '-V' || lpad(v_next_ver::text, 2, '0');
    while exists (select 1 from public.quotes where upper(quote_number) = upper(v_candidate)) loop
      v_next_ver := v_next_ver + 1;
      v_candidate := v_base || '-V' || lpad(v_next_ver::text, 2, '0');
    end loop;

    new.version_group_id := v_group_id;
    new.version_number := v_next_ver;
    new.quote_number := v_candidate;
    return new;
  end if;

  -- Caso 2: Nueva cotización independiente (COT-YYYY-NNN-V01)
  v_year_match := regexp_match(upper(v_clean_input), '^(?:AUTO|COT|PRES)-([0-9]{4})(?:-|$)');
  if v_year_match is not null and v_year_match[1] is not null then
    v_year := v_year_match[1]::integer;
  else
    v_year := extract(year from timezone('America/Santiago', now()))::integer;
  end if;

  perform pg_advisory_xact_lock(hashtext('workdesk:quote_seq:' || v_year::text));

  select coalesce(max(
    (regexp_match(upper(btrim(q.quote_number)), '^(?:COT|PRES)-' || v_year::text || '-([0-9]+)(?:-V[0-9]+)?$'))[1]::integer
  ), 0)
    into v_max_seq
  from public.quotes q
  where upper(btrim(q.quote_number)) ~ ('^(?:COT|PRES)-' || v_year::text || '-[0-9]+(?:-V[0-9]+)?$');

  v_next_seq := v_max_seq + 1;
  v_candidate := 'COT-' || v_year::text || '-' || lpad(v_next_seq::text, 3, '0') || '-V01';
  while exists (select 1 from public.quotes where upper(quote_number) = upper(v_candidate)) loop
    v_next_seq := v_next_seq + 1;
    v_candidate := 'COT-' || v_year::text || '-' || lpad(v_next_seq::text, 3, '0') || '-V01';
  end loop;

  new.quote_number := v_candidate;
  new.version_number := 1;
  new.version_group_id := coalesce(new.version_group_id, new.id);
  return new;
end;
$$;

revoke all on function private.assign_quote_number_on_insert() from public, anon, authenticated;

drop trigger if exists trg_quotes_assign_number on public.quotes;
create trigger trg_quotes_assign_number
before insert on public.quotes
for each row execute function private.assign_quote_number_on_insert();

create or replace function private.assign_project_number_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_input text := btrim(coalesce(new.project_number, ''));
  v_is_auto boolean := (v_clean_input = '' or upper(v_clean_input) ~ '^AUTO(?:-[0-9]{4})?$');
  v_year integer;
  v_year_match text[];
  v_max_seq integer := 0;
  v_next_seq integer;
  v_candidate text;
begin
  if new.id is not null and exists (select 1 from public.projects where id = new.id) then
    return new;
  end if;

  if v_uid is null and not v_is_auto then
    return new;
  end if;

  v_year_match := regexp_match(upper(v_clean_input), '^(?:AUTO|PROY)-([0-9]{4})(?:-|$)');
  if v_year_match is not null and v_year_match[1] is not null then
    v_year := v_year_match[1]::integer;
  else
    v_year := extract(year from timezone('America/Santiago', now()))::integer;
  end if;

  perform pg_advisory_xact_lock(hashtext('workdesk:project_seq:' || v_year::text));

  select coalesce(max(
    (regexp_match(upper(btrim(p.project_number)), '^PROY-' || v_year::text || '-([0-9]+)$'))[1]::integer
  ), 0)
    into v_max_seq
  from public.projects p
  where upper(btrim(p.project_number)) ~ ('^PROY-' || v_year::text || '-[0-9]+$');

  v_next_seq := v_max_seq + 1;
  v_candidate := 'PROY-' || v_year::text || '-' || lpad(v_next_seq::text, 3, '0');
  while exists (select 1 from public.projects where upper(project_number) = upper(v_candidate)) loop
    v_next_seq := v_next_seq + 1;
    v_candidate := 'PROY-' || v_year::text || '-' || lpad(v_next_seq::text, 3, '0');
  end loop;

  new.project_number := v_candidate;
  return new;
end;
$$;

revoke all on function private.assign_project_number_on_insert() from public, anon, authenticated;

drop trigger if exists trg_projects_assign_number on public.projects;
create trigger trg_projects_assign_number
before insert on public.projects
for each row execute function private.assign_project_number_on_insert();

create or replace function public.save_quote_with_items(
  p_quote jsonb,
  p_items jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_quote_id uuid := coalesce(nullif(p_quote ->> 'id', '')::uuid, gen_random_uuid());
  v_target_status text := coalesce(nullif(btrim(p_quote ->> 'status'), ''), 'borrador');
  v_insert_status text;
  v_existing_status text;
  v_saved_number text;
  v_saved_group_id uuid;
  v_saved_version integer;
  v_updated_at timestamptz := coalesce(nullif(p_quote ->> 'updated_at', '')::timestamptz, now());
begin
  if p_quote is null or jsonb_typeof(p_quote) <> 'object' then
    raise exception 'Datos de cotización inválidos.' using errcode = '22023';
  end if;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'Lista de ítems inválida.' using errcode = '22023';
  end if;

  -- Usar SELECT sin FOR UPDATE para que RLS (quotes_select) encuentre cotizaciones visibles
  -- en estado 'en_revision'/'enviado'/'aprobado' y el bloque UPDATE posterior rechace con 42501
  -- en lugar de caer al INSERT y producir duplicate key (23505).
  select q.status
    into v_existing_status
  from public.quotes q
  where q.id = v_quote_id;

  if not found then
    -- Si se crea directamente en 'en_revision', insertar primero como 'borrador' dentro de esta
    -- transacción para que quote_items_insert cumpla RLS (q.status = 'borrador') y luego transicionar.
    v_insert_status := case when v_target_status = 'en_revision' then 'borrador' else v_target_status end;

    insert into public.quotes (
      id,
      quote_number,
      client_id,
      title,
      description,
      status,
      valid_until,
      currency,
      subtotal,
      profit_margin_percent,
      profit_amount,
      discount_percent,
      discount_amount,
      net_total,
      tax_percent,
      tax_amount,
      total,
      advance_percent,
      estimated_duration,
      notes,
      created_by,
      approved_by,
      converted_project_id,
      version_group_id,
      version_number,
      parent_quote_id,
      attachments,
      updated_at
    )
    values (
      v_quote_id,
      coalesce(nullif(btrim(p_quote ->> 'quote_number'), ''), 'AUTO'),
      (p_quote ->> 'client_id')::uuid,
      coalesce(p_quote ->> 'title', ''),
      coalesce(p_quote ->> 'description', ''),
      v_insert_status,
      nullif(p_quote ->> 'valid_until', '')::date,
      coalesce(nullif(p_quote ->> 'currency', ''), 'CLP'),
      coalesce((p_quote ->> 'subtotal')::bigint, 0),
      coalesce((p_quote ->> 'profit_margin_percent')::numeric(6,2), 0),
      coalesce((p_quote ->> 'profit_amount')::bigint, 0),
      coalesce((p_quote ->> 'discount_percent')::numeric(5,2), 0),
      coalesce((p_quote ->> 'discount_amount')::bigint, 0),
      coalesce((p_quote ->> 'net_total')::bigint, 0),
      coalesce((p_quote ->> 'tax_percent')::numeric(5,2), 19),
      coalesce((p_quote ->> 'tax_amount')::bigint, 0),
      coalesce((p_quote ->> 'total')::bigint, 0),
      coalesce((p_quote ->> 'advance_percent')::numeric(5,2), 40),
      coalesce(p_quote ->> 'estimated_duration', ''),
      coalesce(p_quote ->> 'notes', ''),
      (p_quote ->> 'created_by')::uuid,
      nullif(p_quote ->> 'approved_by', '')::uuid,
      nullif(p_quote ->> 'converted_project_id', '')::uuid,
      nullif(p_quote ->> 'version_group_id', '')::uuid,
      coalesce((p_quote ->> 'version_number')::integer, 1),
      nullif(p_quote ->> 'parent_quote_id', '')::uuid,
      coalesce(p_quote -> 'attachments', '[]'::jsonb),
      v_updated_at
    )
    returning quote_number, version_group_id, version_number
      into v_saved_number, v_saved_group_id, v_saved_version;

    if p_items is not null and jsonb_array_length(p_items) > 0 then
      insert into public.quote_items (
        id,
        quote_id,
        description,
        quantity,
        unit_price,
        subtotal,
        apu_id,
        apu_code,
        unit,
        section_title,
        position
      )
      select
        coalesce(nullif(item ->> 'id', '')::uuid, gen_random_uuid()),
        v_quote_id,
        coalesce(item ->> 'description', ''),
        coalesce((item ->> 'quantity')::numeric(12,2), 1),
        coalesce((item ->> 'unit_price')::bigint, 0),
        coalesce((item ->> 'subtotal')::bigint, 0),
        nullif(item ->> 'apu_id', '')::uuid,
        nullif(item ->> 'apu_code', ''),
        nullif(item ->> 'unit', ''),
        coalesce(item ->> 'section_title', ''),
        coalesce((item ->> 'position')::integer, (ord - 1)::integer)
      from jsonb_array_elements(p_items) with ordinality as elem(item, ord);
    end if;

    if v_insert_status <> v_target_status then
      update public.quotes
      set status = v_target_status,
          updated_at = v_updated_at
      where id = v_quote_id;

      if not found then
        raise exception 'No tienes permisos para enviar esta cotización a revisión.' using errcode = '42501';
      end if;
    end if;
  else
    -- Actualización de cotización existente: primero reemplazar ítems mientras aún conserva el estado actual
    -- (permite a empleados pasar de 'borrador' a 'en_revision' sin fallar quote_items_insert/delete)
    -- y luego actualizar la cabecera y el estado dentro de la misma transacción.
    if p_items is not null then
      delete from public.quote_items
      where quote_id = v_quote_id;

      if jsonb_array_length(p_items) > 0 then
        insert into public.quote_items (
          id,
          quote_id,
          description,
          quantity,
          unit_price,
          subtotal,
          apu_id,
          apu_code,
          unit,
          section_title,
          position
        )
        select
          coalesce(nullif(item ->> 'id', '')::uuid, gen_random_uuid()),
          v_quote_id,
          coalesce(item ->> 'description', ''),
          coalesce((item ->> 'quantity')::numeric(12,2), 1),
          coalesce((item ->> 'unit_price')::bigint, 0),
          coalesce((item ->> 'subtotal')::bigint, 0),
          nullif(item ->> 'apu_id', '')::uuid,
          nullif(item ->> 'apu_code', ''),
          nullif(item ->> 'unit', ''),
          coalesce(item ->> 'section_title', ''),
          coalesce((item ->> 'position')::integer, (ord - 1)::integer)
        from jsonb_array_elements(p_items) with ordinality as elem(item, ord);
      end if;
    end if;

    update public.quotes
    set client_id = (p_quote ->> 'client_id')::uuid,
        title = coalesce(p_quote ->> 'title', ''),
        description = coalesce(p_quote ->> 'description', ''),
        status = v_target_status,
        valid_until = nullif(p_quote ->> 'valid_until', '')::date,
        currency = coalesce(nullif(p_quote ->> 'currency', ''), 'CLP'),
        subtotal = coalesce((p_quote ->> 'subtotal')::bigint, 0),
        profit_margin_percent = coalesce((p_quote ->> 'profit_margin_percent')::numeric(6,2), 0),
        profit_amount = coalesce((p_quote ->> 'profit_amount')::bigint, 0),
        discount_percent = coalesce((p_quote ->> 'discount_percent')::numeric(5,2), 0),
        discount_amount = coalesce((p_quote ->> 'discount_amount')::bigint, 0),
        net_total = coalesce((p_quote ->> 'net_total')::bigint, 0),
        tax_percent = coalesce((p_quote ->> 'tax_percent')::numeric(5,2), 19),
        tax_amount = coalesce((p_quote ->> 'tax_amount')::bigint, 0),
        total = coalesce((p_quote ->> 'total')::bigint, 0),
        advance_percent = coalesce((p_quote ->> 'advance_percent')::numeric(5,2), 40),
        estimated_duration = coalesce(p_quote ->> 'estimated_duration', ''),
        notes = coalesce(p_quote ->> 'notes', ''),
        approved_by = nullif(p_quote ->> 'approved_by', '')::uuid,
        converted_project_id = nullif(p_quote ->> 'converted_project_id', '')::uuid,
        attachments = coalesce(p_quote -> 'attachments', '[]'::jsonb),
        updated_at = v_updated_at
    where id = v_quote_id
    returning quote_number, version_group_id, version_number
      into v_saved_number, v_saved_group_id, v_saved_version;

    if not found then
      raise exception 'No tienes permisos para modificar esta cotización en su estado actual.' using errcode = '42501';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_quote_id,
    'quote_number', v_saved_number,
    'version_group_id', v_saved_group_id,
    'version_number', v_saved_version,
    'status', v_target_status
  );
end;
$$;

revoke all on function public.save_quote_with_items(jsonb, jsonb) from public, anon;
grant execute on function public.save_quote_with_items(jsonb, jsonb) to authenticated;

create or replace function public.save_apu_with_resources(
  p_apu jsonb,
  p_resources jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_apu_id uuid := coalesce(nullif(p_apu ->> 'id', '')::uuid, gen_random_uuid());
  v_updated_at timestamptz := coalesce(nullif(p_apu ->> 'updated_at', '')::timestamptz, now());
begin
  if p_apu is null or jsonb_typeof(p_apu) <> 'object' then
    raise exception 'Datos de APU inválidos.' using errcode = '22023';
  end if;

  if p_resources is not null and jsonb_typeof(p_resources) <> 'array' then
    raise exception 'Lista de recursos de APU inválida.' using errcode = '22023';
  end if;

  insert into public.apus (
    id,
    code,
    name,
    unit,
    category,
    description,
    materials_total,
    labor_total,
    equipment_total,
    other_total,
    unit_price,
    created_by,
    updated_at
  )
  values (
    v_apu_id,
    coalesce(btrim(p_apu ->> 'code'), ''),
    coalesce(p_apu ->> 'name', ''),
    coalesce(nullif(btrim(p_apu ->> 'unit'), ''), 'Unid'),
    coalesce(nullif(btrim(p_apu ->> 'category'), ''), 'General'),
    coalesce(p_apu ->> 'description', ''),
    coalesce((p_apu ->> 'materials_total')::bigint, 0),
    coalesce((p_apu ->> 'labor_total')::bigint, 0),
    coalesce((p_apu ->> 'equipment_total')::bigint, 0),
    coalesce((p_apu ->> 'other_total')::bigint, 0),
    coalesce((p_apu ->> 'unit_price')::bigint, 0),
    (p_apu ->> 'created_by')::uuid,
    v_updated_at
  )
  on conflict (id) do update set
    code = excluded.code,
    name = excluded.name,
    unit = excluded.unit,
    category = excluded.category,
    description = excluded.description,
    materials_total = excluded.materials_total,
    labor_total = excluded.labor_total,
    equipment_total = excluded.equipment_total,
    other_total = excluded.other_total,
    unit_price = excluded.unit_price,
    updated_at = excluded.updated_at;

  delete from public.apu_resources
  where apu_id = v_apu_id;

  if p_resources is not null and jsonb_array_length(p_resources) > 0 then
    insert into public.apu_resources (
      id,
      apu_id,
      category,
      description,
      unit,
      quantity,
      waste_percent,
      unit_price,
      subtotal,
      material_id,
      labor_item_id,
      equipment_item_id,
      position
    )
    select
      coalesce(nullif(res ->> 'id', '')::uuid, gen_random_uuid()),
      v_apu_id,
      coalesce(res ->> 'category', 'materiales'),
      coalesce(res ->> 'description', ''),
      coalesce(nullif(btrim(res ->> 'unit'), ''), 'Unid'),
      coalesce((res ->> 'quantity')::numeric(12,3), 1),
      greatest(0, coalesce((res ->> 'waste_percent')::numeric(6,2), 0)),
      coalesce((res ->> 'unit_price')::bigint, 0),
      coalesce((res ->> 'subtotal')::bigint, 0),
      nullif(res ->> 'material_id', '')::uuid,
      nullif(res ->> 'labor_item_id', '')::uuid,
      nullif(res ->> 'equipment_item_id', '')::uuid,
      coalesce((res ->> 'position')::integer, (ord - 1)::integer)
    from jsonb_array_elements(p_resources) with ordinality as elem(res, ord);
  end if;

  return v_apu_id;
end;
$$;

revoke all on function public.save_apu_with_resources(jsonb, jsonb) from public, anon;
grant execute on function public.save_apu_with_resources(jsonb, jsonb) to authenticated;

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

drop trigger if exists trg_equipment_items_updated_at on public.equipment_items;
create trigger trg_equipment_items_updated_at before update on public.equipment_items
for each row execute function public.set_updated_at();

drop trigger if exists trg_labor_items_updated_at on public.labor_items;
create trigger trg_labor_items_updated_at before update on public.labor_items
for each row execute function public.set_updated_at();

drop trigger if exists trg_stock_items_updated_at on public.stock_items;
create trigger trg_stock_items_updated_at before update on public.stock_items
for each row execute function public.set_updated_at();

drop trigger if exists trg_finance_transactions_updated_at on public.finance_transactions;
create trigger trg_finance_transactions_updated_at before update on public.finance_transactions
for each row execute function public.set_updated_at();

drop trigger if exists trg_finance_obligations_updated_at on public.finance_obligations;
create trigger trg_finance_obligations_updated_at before update on public.finance_obligations
for each row execute function public.set_updated_at();

drop trigger if exists trg_finance_recurring_updated_at on public.finance_recurring_expenses;
create trigger trg_finance_recurring_updated_at before update on public.finance_recurring_expenses
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
  assigned_active boolean;
begin
  if not exists (select 1 from public.profiles) then
    assigned_role := 'admin';
    assigned_active := true;
  else
    assigned_role := case
      when coalesce(new.raw_app_meta_data ->> 'role', '') = 'admin' then 'admin'
      else 'employee'
    end;
    assigned_active := coalesce((new.raw_app_meta_data ->> 'active')::boolean, false);
  end if;

  insert into public.profiles (id, full_name, email, role, job_title, active)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    lower(trim(new.email)),
    assigned_role,
    case
      when assigned_role = 'admin' then coalesce(nullif(trim(new.raw_user_meta_data ->> 'job_title'), ''), 'Administrador General')
      else coalesce(nullif(trim(new.raw_user_meta_data ->> 'job_title'), ''), 'Técnico')
    end,
    assigned_active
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
alter table public.equipment_items enable row level security;
alter table public.labor_items enable row level security;
alter table public.stock_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.logistics_purchases enable row level security;
alter table public.finance_transactions enable row level security;
alter table public.finance_obligations enable row level security;
alter table public.finance_recurring_expenses enable row level security;

-- company_settings: todos leen (para PDF), solo admin edita
create policy "company_read_all" on public.company_settings
  for select to authenticated using (private.is_active_user());
create policy "company_admin_insert" on public.company_settings
  for insert to authenticated with check (private.is_admin());
create policy "company_admin_update" on public.company_settings
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "company_admin_delete" on public.company_settings
  for delete to authenticated using (private.is_admin());

-- profiles: usuarios activos pueden leer equipo; usuario desactivado solo lee su propio perfil
create policy "profiles_read_all" on public.profiles
  for select to authenticated using (private.is_active_user() or id = (select auth.uid()));
create policy "profiles_admin_update" on public.profiles
  for update to authenticated using (private.is_admin()) with check (private.is_admin());

-- clients: todos los activos ven y crean; solo admin edita o elimina
create policy "clients_read_all" on public.clients
  for select to authenticated using (private.is_active_user());
create policy "clients_insert_all" on public.clients
  for insert to authenticated with check (private.is_active_user());
create policy "clients_admin_update" on public.clients
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "clients_admin_delete" on public.clients
  for delete to authenticated using (private.is_admin());

-- quotes: admin ve/gestiona todo; empleado activo solo sus propios presupuestos y edita borradores
create policy "quotes_select" on public.quotes
  for select to authenticated
  using (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid())));

create policy "quotes_insert" on public.quotes
  for insert to authenticated
  with check (
    private.is_admin()
    or (private.is_active_user() and created_by = (select auth.uid()) and status in ('borrador', 'en_revision'))
  );

create policy "quotes_update" on public.quotes
  for update to authenticated
  using (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid()) and status = 'borrador'))
  with check (
    private.is_admin()
    or (private.is_active_user() and created_by = (select auth.uid()) and status in ('borrador', 'en_revision'))
  );

create policy "quotes_delete_admin" on public.quotes
  for delete to authenticated using (private.is_admin());

-- quote_items: heredan acceso del presupuesto
create policy "quote_items_select" on public.quote_items
  for select to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (private.is_admin() or (private.is_active_user() and q.created_by = (select auth.uid())))
    )
  );

create policy "quote_items_insert" on public.quote_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (private.is_admin() or (private.is_active_user() and q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

create policy "quote_items_update" on public.quote_items
  for update to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (private.is_admin() or (private.is_active_user() and q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  )
  with check (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (private.is_admin() or (private.is_active_user() and q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

create policy "quote_items_delete" on public.quote_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.quotes q
      where q.id = quote_id and (private.is_admin() or (private.is_active_user() and q.created_by = (select auth.uid()) and q.status = 'borrador'))
    )
  );

-- projects: admin ve y edita todo; empleado solo proyectos donde está asignado
create policy "projects_select" on public.projects
  for select to authenticated
  using (private.is_admin() or private.is_assigned_to_project(id));

create policy "projects_insert_admin" on public.projects
  for insert to authenticated with check (private.is_admin());

create policy "projects_update" on public.projects
  for update to authenticated
  using (private.is_admin() or private.is_assigned_to_project(id))
  with check (private.is_admin() or private.is_assigned_to_project(id));

create policy "projects_delete_admin" on public.projects
  for delete to authenticated using (private.is_admin());

-- project_assignments: lectura para involucrados activos/admin; escritura solo admin
create policy "assignments_select" on public.project_assignments
  for select to authenticated
  using (
    private.is_admin()
    or (private.is_active_user() and (user_id = (select auth.uid()) or private.is_assigned_to_project(project_id)))
  );

create policy "assignments_admin_insert" on public.project_assignments
  for insert to authenticated with check (private.is_admin());
create policy "assignments_admin_update" on public.project_assignments
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "assignments_admin_delete" on public.project_assignments
  for delete to authenticated using (private.is_admin());

-- project_tasks y project_notes: admin o empleados asignados activos (delete tareas solo admin)
create policy "tasks_select" on public.project_tasks
  for select to authenticated
  using (private.is_admin() or private.is_assigned_to_project(project_id));

create policy "tasks_insert" on public.project_tasks
  for insert to authenticated
  with check (private.is_admin() or private.is_assigned_to_project(project_id));

create policy "tasks_update" on public.project_tasks
  for update to authenticated
  using (private.is_admin() or private.is_assigned_to_project(project_id))
  with check (private.is_admin() or private.is_assigned_to_project(project_id));

create policy "tasks_delete" on public.project_tasks
  for delete to authenticated
  using (private.is_admin());

create policy "notes_select" on public.project_notes
  for select to authenticated
  using (private.is_admin() or private.is_assigned_to_project(project_id));

create policy "notes_insert" on public.project_notes
  for insert to authenticated
  with check (
    private.is_admin()
    or (private.is_assigned_to_project(project_id) and author_id = (select auth.uid()))
  );

-- project_expenses: admin todo; empleado asignado solo materiales y maq. y herram.
create policy "expenses_select" on public.project_expenses
  for select to authenticated
  using (
    private.is_admin()
    or (
      private.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
    )
  );
create policy "expenses_insert" on public.project_expenses
  for insert to authenticated
  with check (
    private.is_admin()
    or (
      private.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );
create policy "expenses_update" on public.project_expenses
  for update to authenticated
  using (
    private.is_admin()
    or (
      private.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  )
  with check (
    private.is_admin()
    or (
      private.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );
create policy "expenses_delete" on public.project_expenses
  for delete to authenticated
  using (
    private.is_admin()
    or (
      private.is_assigned_to_project(project_id)
      and category in ('materiales', 'maquinarias_herramientas')
      and created_by = (select auth.uid())
    )
  );

-- project_advances: histórico de abonos (solo admin modifica; nuevos abonos se ingresan en Finanzas)
create policy "advances_select" on public.project_advances
  for select to authenticated
  using (private.is_admin() or private.is_assigned_to_project(project_id));
create policy "advances_insert" on public.project_advances
  for insert to authenticated with check (private.is_admin());
create policy "advances_update" on public.project_advances
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "advances_delete" on public.project_advances
  for delete to authenticated using (private.is_admin());

-- apus y apu_resources: todos los activos leen; solo admin crea, edita y elimina
create policy "apus_read_all" on public.apus
  for select to authenticated using (private.is_active_user());
create policy "apus_admin_insert" on public.apus
  for insert to authenticated with check (private.is_admin());
create policy "apus_admin_update" on public.apus
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "apus_admin_delete" on public.apus
  for delete to authenticated using (private.is_admin());

create policy "apu_resources_read_all" on public.apu_resources
  for select to authenticated using (private.is_active_user());
create policy "apu_resources_admin_insert" on public.apu_resources
  for insert to authenticated with check (private.is_admin());
create policy "apu_resources_admin_update" on public.apu_resources
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "apu_resources_admin_delete" on public.apu_resources
  for delete to authenticated using (private.is_admin());

-- materials: todos los activos leen; solo admin crea, edita y elimina
create policy "materials_read_all" on public.materials
  for select to authenticated using (private.is_active_user());
create policy "materials_admin_insert" on public.materials
  for insert to authenticated with check (private.is_admin());
create policy "materials_admin_update" on public.materials
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "materials_admin_delete" on public.materials
  for delete to authenticated using (private.is_admin());

-- equipment_items: todos los activos leen; solo admin crea, edita y elimina
create policy "equipment_items_read_all" on public.equipment_items
  for select to authenticated using (private.is_active_user());
create policy "equipment_items_admin_insert" on public.equipment_items
  for insert to authenticated with check (private.is_admin());
create policy "equipment_items_admin_update" on public.equipment_items
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "equipment_items_admin_delete" on public.equipment_items
  for delete to authenticated using (private.is_admin());

-- labor_items: todos los activos leen; solo admin crea, edita y elimina
create policy "labor_items_read_all" on public.labor_items
  for select to authenticated using (private.is_active_user());
create policy "labor_items_admin_insert" on public.labor_items
  for insert to authenticated with check (private.is_admin());
create policy "labor_items_admin_update" on public.labor_items
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "labor_items_admin_delete" on public.labor_items
  for delete to authenticated using (private.is_admin());

-- stock_items: todos los activos leen; solo admin crea, edita y elimina
create policy "stock_items_read_all" on public.stock_items
  for select to authenticated using (private.is_active_user());
create policy "stock_items_admin_insert" on public.stock_items
  for insert to authenticated with check (private.is_admin());
create policy "stock_items_admin_update" on public.stock_items
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "stock_items_admin_delete" on public.stock_items
  for delete to authenticated using (private.is_admin());

-- stock_movements: admin ve todo; empleado activo ve los suyos o los de proyectos asignados
create policy "stock_movements_select" on public.stock_movements
  for select to authenticated
  using (
    private.is_admin()
    or (
      private.is_active_user()
      and (
        withdrawn_by_user_id = (select auth.uid())
        or created_by = (select auth.uid())
        or (project_id is not null and private.is_assigned_to_project(project_id))
      )
    )
  );
create policy "stock_movements_admin_insert" on public.stock_movements
  for insert to authenticated with check (private.is_admin());
create policy "stock_movements_admin_update" on public.stock_movements
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "stock_movements_admin_delete" on public.stock_movements
  for delete to authenticated using (private.is_admin());

grant select, insert, update, delete on public.stock_items, public.stock_movements to authenticated;

create or replace function public.record_stock_movement(
  p_id uuid,
  p_stock_item_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_project_id uuid,
  p_withdrawn_by_user_id uuid,
  p_movement_date date,
  p_notes text default ''
)
returns public.stock_movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_item public.stock_items%rowtype;
  v_new_qty numeric(12,3);
  v_movement public.stock_movements%rowtype;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para registrar movimientos.';
  end if;

  if not private.is_active_user() then
    raise exception 'Tu cuenta se encuentra desactivada.';
  end if;

  if p_movement_type not in ('retiro', 'devolucion', 'ingreso') then
    raise exception 'Tipo de movimiento no válido.';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor a 0.';
  end if;

  if p_movement_type = 'ingreso' and not private.is_admin() then
    raise exception 'Solo el Administrador puede registrar ingresos directos a bodega.';
  end if;

  if p_movement_type in ('retiro', 'devolucion') then
    if p_project_id is null then
      raise exception 'Debes seleccionar el proyecto asociado.';
    end if;
    if not private.is_admin() then
      if not private.is_assigned_to_project(p_project_id) then
        raise exception 'No tienes permisos para registrar movimientos en este proyecto.';
      end if;
      if p_withdrawn_by_user_id is distinct from v_uid then
        raise exception 'Solo puedes registrar movimientos a tu propio nombre.';
      end if;
    end if;
  end if;

  select * into v_item
  from public.stock_items
  where id = p_stock_item_id
  for update;

  if not found then
    raise exception 'Insumo no encontrado en el stock.';
  end if;

  if p_movement_type = 'retiro' then
    if v_item.quantity < p_quantity then
      raise exception 'Stock insuficiente para realizar el retiro.';
    end if;
    v_new_qty := round((v_item.quantity - p_quantity)::numeric, 3);
  else
    v_new_qty := round((v_item.quantity + p_quantity)::numeric, 3);
  end if;

  update public.stock_items
  set quantity = greatest(0, v_new_qty),
      updated_at = now()
  where id = p_stock_item_id;

  insert into public.stock_movements (
    id,
    stock_item_id,
    movement_type,
    quantity,
    project_id,
    withdrawn_by_user_id,
    movement_date,
    notes,
    created_by
  )
  values (
    coalesce(p_id, gen_random_uuid()),
    p_stock_item_id,
    p_movement_type,
    round(p_quantity::numeric, 3),
    case when p_movement_type = 'ingreso' then null else p_project_id end,
    coalesce(p_withdrawn_by_user_id, v_uid),
    coalesce(p_movement_date, current_date),
    coalesce(trim(p_notes), ''),
    v_uid
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

create or replace function public.delete_stock_movement(p_movement_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mov public.stock_movements%rowtype;
  v_item public.stock_items%rowtype;
  v_reverted_qty numeric(12,3);
begin
  if not private.is_admin() then
    raise exception 'Solo el Administrador puede anular movimientos de stock.';
  end if;

  select * into v_mov
  from public.stock_movements
  where id = p_movement_id
  for update;

  if not found then
    raise exception 'Movimiento no encontrado.';
  end if;

  select * into v_item
  from public.stock_items
  where id = v_mov.stock_item_id
  for update;

  if found then
    if v_mov.movement_type = 'retiro' then
      v_reverted_qty := round((v_item.quantity + v_mov.quantity)::numeric, 3);
    else
      v_reverted_qty := greatest(0, round((v_item.quantity - v_mov.quantity)::numeric, 3));
    end if;

    update public.stock_items
    set quantity = v_reverted_qty,
        updated_at = now()
    where id = v_mov.stock_item_id;
  end if;

  delete from public.stock_movements
  where id = p_movement_id;
end;
$$;

revoke all on function public.record_stock_movement(uuid, uuid, text, numeric, uuid, uuid, date, text) from public, anon;
grant execute on function public.record_stock_movement(uuid, uuid, text, numeric, uuid, uuid, date, text) to authenticated;

revoke all on function public.delete_stock_movement(uuid) from public, anon;
grant execute on function public.delete_stock_movement(uuid) to authenticated;

-- logistics_purchases: bodega compartida; todos los activos ven, crean sus compras; admin o autor edita/elimina
create policy "logistics_purchases_read_all" on public.logistics_purchases
  for select to authenticated using (private.is_active_user());
create policy "logistics_purchases_insert" on public.logistics_purchases
  for insert to authenticated
  with check (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid())));
create policy "logistics_purchases_update" on public.logistics_purchases
  for update to authenticated
  using (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid())))
  with check (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid())));
create policy "logistics_purchases_delete" on public.logistics_purchases
  for delete to authenticated
  using (private.is_admin() or (private.is_active_user() and created_by = (select auth.uid())));

grant select, insert, update, delete on public.logistics_purchases to authenticated;

create or replace function public.record_logistics_purchases(p_items jsonb)
returns setof public.logistics_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile_active boolean;
  v_el jsonb;
  v_category text;
  v_desc text;
  v_qty numeric(12,3);
  v_unit text;
  v_amount bigint;
  v_unit_price bigint;
  v_discount numeric(5,2);
  v_net bigint;
  v_tax bigint;
  v_doc_type text;
  v_doc_ref text;
  v_vendor text;
  v_date date;
  v_receipt_path text;
  v_req_stock_id uuid;
  v_item public.stock_items%rowtype;
  v_prefix text;
  v_max_seq integer;
  v_new_code text;
  v_mov_notes text;
  v_movement public.stock_movements%rowtype;
  v_purchase public.logistics_purchases%rowtype;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para registrar compras de logística.';
  end if;

  select active into v_profile_active
  from public.profiles
  where id = v_uid;

  if not found or not v_profile_active then
    raise exception 'Tu cuenta no está activa.';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Debes enviar al menos un ítem de compra.';
  end if;

  perform pg_advisory_xact_lock(hashtext('stock_items_code_gen'));

  for v_el in select * from jsonb_array_elements(p_items)
  loop
    v_category := coalesce(v_el ->> 'category', 'materiales');
    if v_category not in ('materiales', 'epp', 'herramientas') then
      v_category := 'materiales';
    end if;

    v_desc := trim(coalesce(v_el ->> 'description', ''));
    if v_desc = '' then
      raise exception 'La descripción de cada ítem es obligatoria.';
    end if;

    v_qty := greatest(0.001, round(coalesce((v_el ->> 'quantity')::numeric, 1), 3));
    v_unit := coalesce(nullif(trim(coalesce(v_el ->> 'unit', '')), ''), 'Unid');
    v_amount := greatest(0, round(coalesce((v_el ->> 'amount')::numeric, 0))::bigint);
    v_unit_price := greatest(0, round(coalesce((v_el ->> 'unit_price')::numeric, 0))::bigint);
    v_discount := least(100, greatest(0, round(coalesce((v_el ->> 'discount_percent')::numeric, 0), 2)));
    v_net := greatest(0, round(coalesce((v_el ->> 'net_amount')::numeric, 0))::bigint);
    v_tax := greatest(0, round(coalesce((v_el ->> 'tax_amount')::numeric, 0))::bigint);
    v_doc_type := case when (v_el ->> 'document_type') = 'factura' then 'factura' else 'boleta' end;
    v_doc_ref := trim(coalesce(v_el ->> 'document_ref', ''));
    v_vendor := trim(coalesce(v_el ->> 'vendor', ''));
    v_date := coalesce(nullif(v_el ->> 'purchase_date', '')::date, current_date);
    v_receipt_path := coalesce(v_el ->> 'receipt_path', '');
    v_req_stock_id := nullif(trim(coalesce(v_el ->> 'stock_item_id', '')), '')::uuid;

    v_item.id := null;

    if v_req_stock_id is not null then
      select * into v_item
      from public.stock_items
      where id = v_req_stock_id
      for update;
    end if;

    if v_item.id is null then
      select * into v_item
      from public.stock_items
      where category = v_category
        and lower(trim(name)) = lower(v_desc)
      limit 1
      for update;
    end if;

    if v_item.id is not null then
      update public.stock_items
      set quantity = round((quantity + v_qty)::numeric, 3),
          updated_at = now()
      where id = v_item.id
      returning * into v_item;
    else
      v_prefix := case v_category
        when 'epp' then 'STK-EPP'
        when 'herramientas' then 'STK-HER'
        else 'STK-MAT'
      end;

      select coalesce(max(substring(code from '^' || v_prefix || '-(\d+)$')::integer), 0)
      into v_max_seq
      from public.stock_items
      where code ~ ('^' || v_prefix || '-[0-9]+$');

      v_new_code := v_prefix || '-' || lpad((v_max_seq + 1)::text, 3, '0');

      insert into public.stock_items (
        code,
        name,
        category,
        unit,
        quantity,
        min_stock,
        location,
        notes,
        created_by
      )
      values (
        v_new_code,
        v_desc,
        v_category,
        v_unit,
        v_qty,
        0,
        'Bodega',
        case when v_vendor <> '' then 'Último proveedor: ' || v_vendor else '' end,
        v_uid
      )
      returning * into v_item;
    end if;

    v_mov_notes := trim(
      'Compra logística'
      || case when v_vendor <> '' then ' · ' || v_vendor else '' end
      || case when v_doc_ref <> '' then ' · ' || (case when v_doc_type = 'factura' then 'Fact. ' else 'Bol. ' end) || v_doc_ref else '' end
    );

    insert into public.stock_movements (
      stock_item_id,
      movement_type,
      quantity,
      project_id,
      withdrawn_by_user_id,
      movement_date,
      notes,
      created_by
    )
    values (
      v_item.id,
      'ingreso',
      v_qty,
      null,
      v_uid,
      v_date,
      v_mov_notes,
      v_uid
    )
    returning * into v_movement;

    insert into public.logistics_purchases (
      stock_item_id,
      stock_movement_id,
      category,
      description,
      amount,
      purchase_date,
      document_ref,
      document_type,
      vendor,
      quantity,
      unit,
      unit_price,
      discount_percent,
      net_amount,
      tax_amount,
      receipt_path,
      source_app,
      created_by
    )
    values (
      v_item.id,
      v_movement.id,
      v_category,
      v_desc,
      v_amount,
      v_date,
      v_doc_ref,
      v_doc_type,
      v_vendor,
      v_qty,
      v_unit,
      v_unit_price,
      v_discount,
      v_net,
      v_tax,
      v_receipt_path,
      'workdesk_gastos',
      v_uid
    )
    returning * into v_purchase;

    return next v_purchase;
  end loop;
end;
$$;

create or replace function public.delete_logistics_purchase(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_purchase public.logistics_purchases%rowtype;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;

  if not private.is_active_user() then
    raise exception 'Tu cuenta se encuentra desactivada.';
  end if;

  select * into v_purchase
  from public.logistics_purchases
  where id = p_purchase_id
  for update;

  if not found then
    raise exception 'Compra de logística no encontrada.';
  end if;

  if not (private.is_admin() or v_purchase.created_by = v_uid) then
    raise exception 'No tienes permisos para eliminar esta compra.';
  end if;

  if v_purchase.stock_item_id is not null then
    perform 1 from public.stock_items where id = v_purchase.stock_item_id for update;
    update public.stock_items
    set quantity = greatest(0, round((quantity - v_purchase.quantity)::numeric, 3)),
        updated_at = now()
    where id = v_purchase.stock_item_id;
  end if;

  delete from public.logistics_purchases
  where id = p_purchase_id;

  if v_purchase.stock_movement_id is not null then
    delete from public.stock_movements
    where id = v_purchase.stock_movement_id;
  end if;
end;
$$;

revoke all on function public.record_logistics_purchases(jsonb) from public, anon;
grant execute on function public.record_logistics_purchases(jsonb) to authenticated;

revoke all on function public.delete_logistics_purchase(uuid) from public, anon;
grant execute on function public.delete_logistics_purchase(uuid) to authenticated;

-- finance_*: exclusivo para Administrador (salvo lectura de abonos de proyecto para asignados)
create policy "finance_tx_select" on public.finance_transactions
  for select to authenticated
  using (
    private.is_admin()
    or (
      tx_type = 'ingreso'
      and project_id is not null
      and category in ('abono_proyecto', 'anticipo')
      and private.is_assigned_to_project(project_id)
    )
  );
create policy "finance_tx_admin_insert" on public.finance_transactions
  for insert to authenticated with check (private.is_admin());
create policy "finance_tx_admin_update" on public.finance_transactions
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "finance_tx_admin_delete" on public.finance_transactions
  for delete to authenticated using (private.is_admin());

create policy "finance_obl_admin_select" on public.finance_obligations
  for select to authenticated using (private.is_admin());
create policy "finance_obl_admin_insert" on public.finance_obligations
  for insert to authenticated with check (private.is_admin());
create policy "finance_obl_admin_update" on public.finance_obligations
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "finance_obl_admin_delete" on public.finance_obligations
  for delete to authenticated using (private.is_admin());

create policy "finance_rec_admin_select" on public.finance_recurring_expenses
  for select to authenticated using (private.is_admin());
create policy "finance_rec_admin_insert" on public.finance_recurring_expenses
  for insert to authenticated with check (private.is_admin());
create policy "finance_rec_admin_update" on public.finance_recurring_expenses
  for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy "finance_rec_admin_delete" on public.finance_recurring_expenses
  for delete to authenticated using (private.is_admin());

grant select, insert, update, delete on
  public.finance_transactions,
  public.finance_obligations,
  public.finance_recurring_expenses
to authenticated;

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
  public.equipment_items,
  public.labor_items,
  public.stock_items,
  public.stock_movements,
  public.logistics_purchases,
  public.finance_transactions,
  public.finance_obligations,
  public.finance_recurring_expenses;

alter table public.project_expenses replica identity full;
alter table public.project_advances replica identity full;
alter table public.stock_items replica identity full;
alter table public.stock_movements replica identity full;
alter table public.logistics_purchases replica identity full;
alter table public.finance_transactions replica identity full;
alter table public.finance_obligations replica identity full;
alter table public.finance_recurring_expenses replica identity full;

-- Empresa inicial por defecto (limpia para producción)
insert into public.company_settings (company_name, default_tax_percent)
select 'Mi Empresa', 19
where not exists (select 1 from public.company_settings);

-- -----------------------------------------------------------------------------
-- 5. Control de sesión única por aplicación (WorkDesk / WorkDesk Gastos)
-- -----------------------------------------------------------------------------
create table if not exists public.user_active_sessions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  app_name text not null check (app_name in ('workdesk', 'workdesk_gastos')),
  device_id text not null,
  session_token text not null,
  device_label text not null default '',
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, app_name)
);

alter table public.user_active_sessions enable row level security;

drop policy if exists "user_active_sessions_select" on public.user_active_sessions;
create policy "user_active_sessions_select" on public.user_active_sessions
  for select to authenticated
  using (private.is_admin() or (private.is_active_user() and user_id = (select auth.uid())));

revoke all on table public.user_active_sessions from public, anon;
grant select on table public.user_active_sessions to authenticated;

create or replace function public.claim_active_session(
  p_app_name text,
  p_device_id text,
  p_session_token text,
  p_device_label text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_existing public.user_active_sessions%rowtype;
  v_clean_label text := left(coalesce(nullif(trim(p_device_label), ''), 'Otro dispositivo'), 120);
  v_inactivity_limit interval := interval '10 hours';
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.';
  end if;
  if p_app_name not in ('workdesk', 'workdesk_gastos') then
    raise exception 'Aplicación inválida.';
  end if;
  if nullif(trim(coalesce(p_device_id, '')), '') is null or nullif(trim(coalesce(p_session_token, '')), '') is null then
    raise exception 'Identificador de dispositivo o sesión inválido.';
  end if;

  if not private.is_active_user() then
    raise exception 'Tu cuenta se encuentra desactivada.';
  end if;

  perform 1 from public.profiles where id = v_uid for update;

  select * into v_existing
  from public.user_active_sessions
  where user_id = v_uid and app_name = p_app_name
  for update;

  if not found then
    insert into public.user_active_sessions (
      user_id, app_name, device_id, session_token, device_label, started_at, last_seen_at
    )
    values (
      v_uid, p_app_name, p_device_id, p_session_token, v_clean_label, now(), now()
    );
    return jsonb_build_object('allowed', true);
  end if;

  if v_existing.device_id = p_device_id then
    update public.user_active_sessions
    set session_token = p_session_token,
        device_label = v_clean_label,
        started_at = case
          when v_existing.last_seen_at < now() - v_inactivity_limit then now()
          else v_existing.started_at
        end,
        last_seen_at = now()
    where user_id = v_uid and app_name = p_app_name;
    return jsonb_build_object('allowed', true);
  end if;

  if v_existing.last_seen_at < now() - v_inactivity_limit then
    update public.user_active_sessions
    set device_id = p_device_id,
        session_token = p_session_token,
        device_label = v_clean_label,
        started_at = now(),
        last_seen_at = now()
    where user_id = v_uid and app_name = p_app_name;
    return jsonb_build_object('allowed', true, 'expired_previous', true);
  end if;

  return jsonb_build_object(
    'allowed', false,
    'device_label', v_existing.device_label,
    'started_at', v_existing.started_at
  );
end;
$$;

drop function if exists public.verify_active_session(text, text, text);

create or replace function public.verify_active_session(
  p_app_name text,
  p_device_id text,
  p_session_token text,
  p_touch boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_existing public.user_active_sessions%rowtype;
  v_inactivity_limit interval := interval '10 hours';
begin
  if v_uid is null then
    return jsonb_build_object('valid', false, 'reason', 'unauthenticated');
  end if;

  if not private.is_active_user() then
    return jsonb_build_object('valid', false, 'reason', 'inactive');
  end if;

  select * into v_existing
  from public.user_active_sessions
  where user_id = v_uid and app_name = p_app_name
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'revoked');
  end if;

  if v_existing.device_id <> p_device_id or v_existing.session_token <> p_session_token then
    return jsonb_build_object(
      'valid', false,
      'reason', 'replaced',
      'device_label', v_existing.device_label
    );
  end if;

  if v_existing.last_seen_at < now() - v_inactivity_limit then
    delete from public.user_active_sessions
    where user_id = v_uid and app_name = p_app_name;
    return jsonb_build_object('valid', false, 'reason', 'expired');
  end if;

  if coalesce(p_touch, true) and v_existing.last_seen_at < now() - interval '5 minutes' then
    update public.user_active_sessions
    set last_seen_at = now()
    where user_id = v_uid and app_name = p_app_name;
  end if;

  return jsonb_build_object('valid', true);
end;
$$;

revoke all on function public.claim_active_session(text, text, text, text) from public, anon;
grant execute on function public.claim_active_session(text, text, text, text) to authenticated;

revoke all on function public.verify_active_session(text, text, text, boolean) from public, anon;
grant execute on function public.verify_active_session(text, text, text, boolean) to authenticated;

create or replace function public.release_active_session(
  p_app_name text,
  p_device_id text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    return;
  end if;

  delete from public.user_active_sessions
  where user_id = v_uid
    and app_name = p_app_name
    and device_id = p_device_id;
end;
$$;

create or replace function public.admin_release_user_session(
  p_target_user_id uuid,
  p_app_name text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  if not private.is_admin() then
    raise exception 'Solo el Administrador puede cerrar sesiones remotas.';
  end if;

  if p_app_name is not null and p_app_name not in ('workdesk', 'workdesk_gastos') then
    raise exception 'Aplicación inválida.';
  end if;

  delete from public.user_active_sessions
  where user_id = p_target_user_id
    and (p_app_name is null or app_name = p_app_name);

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.release_active_session(text, text) from public, anon;
grant execute on function public.release_active_session(text, text) to authenticated;

revoke all on function public.admin_release_user_session(uuid, text) from public, anon;
grant execute on function public.admin_release_user_session(uuid, text) to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'user_active_sessions'
  ) then
    alter publication supabase_realtime add table public.user_active_sessions;
  end if;
end;
$$;

alter table public.user_active_sessions replica identity full;

-- -----------------------------------------------------------------------------
-- 6. Supabase Storage (buckets documents y receipts + políticas RLS)
-- -----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  26214400,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text',
    'application/rtf',
    'text/rtf',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/csv',
    'text/comma-separated-values',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.spreadsheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/vnd.dwg',
    'image/vnd.dxf',
    'application/acad',
    'application/x-acad',
    'application/autocad_dwg',
    'application/dwg',
    'application/x-dwg',
    'application/dxf',
    'application/x-dxf',
    'application/zip',
    'application/x-zip-compressed',
    'application/vnd.rar',
    'application/x-rar-compressed',
    'application/x-rar',
    'application/x-7z-compressed',
    'application/octet-stream'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  8388608,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
  ]
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.is_allowed_document_name(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    object_name is not null
    and trim(object_name) <> ''
    and left(object_name, 1) <> '/'
    and position('..' in object_name) = 0
    and position(E'\\' in object_name) = 0
    and array_length(storage.foldername(object_name), 1) = 2
    and (storage.foldername(object_name))[1] = (select auth.uid())::text
    and (
      (storage.foldername(object_name))[2] = 'quotes'
      or (
        (storage.foldername(object_name))[2] = 'projects'
        and private.is_admin()
      )
    )
    and lower(coalesce(storage.extension(object_name), '')) in (
      'pdf', 'doc', 'docx', 'odt', 'rtf', 'txt', 'md',
      'xls', 'xlsx', 'ods', 'csv',
      'ppt', 'pptx',
      'dwg', 'dxf',
      'jpg', 'jpeg', 'png', 'webp', 'gif',
      'zip', 'rar', '7z'
    );
$$;

create or replace function private.can_read_document_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when object_name is null or trim(object_name) = '' then false
    when private.is_admin() then true
    when not private.is_active_user() then false
    else (
      (storage.foldername(object_name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.quotes q
        where q.created_by = (select auth.uid())
          and jsonb_typeof(q.attachments) = 'array'
          and q.attachments @> jsonb_build_array(jsonb_build_object('storagePath', object_name))
      )
      or exists (
        select 1
        from public.project_assignments pa
        join public.projects p on p.id = pa.project_id
        where pa.user_id = (select auth.uid())
          and (
            (
              jsonb_typeof(p.attachments) = 'array'
              and p.attachments @> jsonb_build_array(jsonb_build_object('storagePath', object_name))
            )
            or exists (
              select 1
              from public.quotes q
              where q.id = p.quote_id
                and jsonb_typeof(q.attachments) = 'array'
                and q.attachments @> jsonb_build_array(jsonb_build_object('storagePath', object_name))
            )
          )
      )
    )
  end;
$$;

create or replace function private.can_delete_document_object(object_name text, object_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when object_name is null or trim(object_name) = '' then false
    when private.is_admin() then true
    when not private.is_active_user() then false
    else (
      (storage.foldername(object_name))[1] = (select auth.uid())::text
      and (object_owner = (select auth.uid()) or object_owner is null)
      and not exists (
        select 1
        from public.projects p
        where jsonb_typeof(p.attachments) = 'array'
          and p.attachments @> jsonb_build_array(jsonb_build_object('storagePath', object_name))
      )
      and not exists (
        select 1
        from public.quotes q
        where jsonb_typeof(q.attachments) = 'array'
          and q.attachments @> jsonb_build_array(jsonb_build_object('storagePath', object_name))
          and (
            q.created_by is distinct from (select auth.uid())
            or q.status <> 'borrador'
          )
      )
    )
  end;
$$;

create or replace function private.is_allowed_receipt_name(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    object_name is not null
    and trim(object_name) <> ''
    and left(object_name, 1) <> '/'
    and position('..' in object_name) = 0
    and position(E'\\' in object_name) = 0
    and array_length(storage.foldername(object_name), 1) = 1
    and (storage.foldername(object_name))[1] = (select auth.uid())::text
    and lower(coalesce(storage.extension(object_name), '')) in ('jpg', 'jpeg', 'png', 'webp', 'pdf')
    and (
      private.is_admin()
      or split_part(storage.filename(object_name), '-', 1) in ('exp', 'adv')
    );
$$;

create or replace function private.can_read_receipt_object(object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when object_name is null or trim(object_name) = '' then false
    when private.is_admin() then true
    when not private.is_active_user() then false
    else (
      (storage.foldername(object_name))[1] = (select auth.uid())::text
      or exists (
        select 1
        from public.project_expenses pe
        where pe.receipt_path = object_name
          and private.is_assigned_to_project(pe.project_id)
      )
      or exists (
        select 1
        from public.project_advances pa
        where pa.receipt_path = object_name
          and private.is_assigned_to_project(pa.project_id)
      )
      or exists (
        select 1
        from public.finance_transactions ft
        where ft.receipt_path = object_name
          and ft.tx_type = 'ingreso'
          and ft.project_id is not null
          and ft.category in ('abono_proyecto', 'anticipo')
          and private.is_assigned_to_project(ft.project_id)
      )
      or exists (
        select 1
        from public.logistics_purchases lp
        where lp.receipt_path = object_name
      )
    )
  end;
$$;

create or replace function private.can_delete_receipt_object(object_name text, object_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when object_name is null or trim(object_name) = '' then false
    when private.is_admin() then true
    when not private.is_active_user() then false
    else (
      (storage.foldername(object_name))[1] = (select auth.uid())::text
      and (object_owner = (select auth.uid()) or object_owner is null)
      and not exists (
        select 1
        from public.finance_transactions ft
        where ft.receipt_path = object_name
      )
      and not exists (
        select 1
        from public.project_advances pa
        where pa.receipt_path = object_name
      )
      and not exists (
        select 1
        from public.project_expenses pe
        where pe.receipt_path = object_name
          and pe.created_by is distinct from (select auth.uid())
      )
      and not exists (
        select 1
        from public.logistics_purchases lp
        where lp.receipt_path = object_name
          and lp.created_by is distinct from (select auth.uid())
      )
    )
  end;
$$;

revoke all on function private.is_allowed_document_name(text) from public, anon;
grant execute on function private.is_allowed_document_name(text) to authenticated;

revoke all on function private.can_read_document_object(text) from public, anon;
grant execute on function private.can_read_document_object(text) to authenticated;

revoke all on function private.can_delete_document_object(text, uuid) from public, anon;
grant execute on function private.can_delete_document_object(text, uuid) to authenticated;

revoke all on function private.is_allowed_receipt_name(text) from public, anon;
grant execute on function private.is_allowed_receipt_name(text) to authenticated;

revoke all on function private.can_read_receipt_object(text) from public, anon;
grant execute on function private.can_read_receipt_object(text) to authenticated;

revoke all on function private.can_delete_receipt_object(text, uuid) from public, anon;
grant execute on function private.can_delete_receipt_object(text, uuid) to authenticated;

drop policy if exists "documents_select" on storage.objects;
create policy "documents_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and private.can_read_document_object(name));

drop policy if exists "documents_insert" on storage.objects;
create policy "documents_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and private.is_active_user()
    and private.is_allowed_document_name(name)
  );

drop policy if exists "documents_update" on storage.objects;
create policy "documents_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'documents' and private.is_admin())
  with check (bucket_id = 'documents' and private.is_admin());

drop policy if exists "documents_delete" on storage.objects;
create policy "documents_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and private.can_delete_document_object(name, owner));

drop policy if exists "receipts_select" on storage.objects;
create policy "receipts_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and private.can_read_receipt_object(name));

drop policy if exists "receipts_insert" on storage.objects;
create policy "receipts_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'receipts'
    and private.is_active_user()
    and private.is_allowed_receipt_name(name)
  );

drop policy if exists "receipts_update" on storage.objects;
create policy "receipts_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'receipts' and private.is_admin())
  with check (bucket_id = 'receipts' and private.is_admin());

drop policy if exists "receipts_delete" on storage.objects;
create policy "receipts_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'receipts' and private.can_delete_receipt_object(name, owner));

-- -----------------------------------------------------------------------------
-- 7. Endurecimiento de funciones de sistema (S-03)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;
