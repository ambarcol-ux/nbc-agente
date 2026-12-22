-- Recordatorios de pago: lo que cada cliente debe, cuándo vence y los avisos por WhatsApp.
-- Necesita la 0004. No agrega columnas a negocios.

create table public.cobranza_config (
  negocio_id uuid primary key references public.negocios(id) on delete cascade,
  plantilla text,                             -- plantilla de WhatsApp aprobada en Meta (5 variables)
  como_pagar text,                            -- cuenta o medio de pago, si no hay enlace
  dias_antes int not null default 3 check (dias_antes between 0 and 15),
  cada_dias int not null default 7 check (cada_dias between 1 and 30),       -- cada cuánto se repite el aviso ya vencido
  max_vencidos int not null default 4 check (max_vencidos between 0 and 12), -- después de estos avisos lo sigue una persona
  updated_at timestamptz not null default now()
);

create table public.pagos_pendientes (
  id uuid primary key default gen_random_uuid(),
  negocio_id uuid not null references public.negocios(id) on delete cascade,
  contacto_id uuid not null references public.contactos(id) on delete cascade,
  concepto text not null,
  valor numeric not null check (valor > 0),
  vence date not null,
  estado text not null default 'pendiente' check (estado in ('pendiente','pagado','anulado')),
  autorizado_at timestamptz not null,         -- el negocio confirma que el cliente aceptó recibir avisos
  aviso_previo_at timestamptz,
  aviso_vencido_at timestamptz,
  avisos_vencido int not null default 0,
  pagado_at timestamptz,
  user_id uuid,
  created_at timestamptz not null default now()
);
create index pagos_pendientes_negocio on public.pagos_pendientes (negocio_id, estado, vence);

-- El enlace de pago de un recordatorio: al confirmarse, el pendiente queda pagado
alter table public.cobros_chat add column pago_pendiente_id uuid references public.pagos_pendientes(id) on delete set null;

do $$ declare t text; begin
  foreach t in array array['cobranza_config','pagos_pendientes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %1$s_rw on public.%1$I for all using (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, ''cobranza'')) with check (public.puede_ver_negocio(negocio_id) and public.modulo_activo(negocio_id, ''cobranza''))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
