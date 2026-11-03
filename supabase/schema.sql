  -- =====================================================================
  -- Caderno de Contas – esquema do banco (Supabase / PostgreSQL)
  -- Cole no SQL Editor do Supabase e execute. Pode rodar de novo sem problemas.
  -- Modelo: uma tabela "records" (um registro = uma linha JSONB) isolada por usuário via RLS.
  --   kind: transactions (receitas e despesas), goals, investments, debts, recurring,
  --         tasks, events, notes, projects, areas e os objetos únicos budgets (orçamentos) e debtPlan.
  -- =====================================================================
  create table if not exists public.records (
    user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
    kind       text        not null check (kind in ('transactions','goals','investments','debts','recurring','tasks','events','notes','projects','areas','budgets','debtPlan')),
    id         text        not null check (char_length(id) between 1 and 100),
    data       jsonb       not null default '{}'::jsonb check (pg_column_size(data) <= 262144),
    deleted    boolean     not null default false,          -- "lixeira": avisa os outros aparelhos que o item foi apagado
    updated_at timestamptz not null default clock_timestamp(),
    primary key (user_id, kind, id)
  );
  create index if not exists records_user_updated_idx on public.records (user_id, updated_at);

  -- updated_at é sempre definido pelo servidor, e a linha nunca muda de dono.
  create or replace function public.records_touch() returns trigger
  language plpgsql set search_path = public as $$
  begin
    new.updated_at := clock_timestamp();
    if tg_op = 'UPDATE' then new.user_id := old.user_id; end if;
    return new;
  end $$;
  drop trigger if exists records_touch on public.records;
  create trigger records_touch before insert or update on public.records for each row execute function public.records_touch();

  -- ---------- Segurança: RLS (cada usuário só enxerga e altera as próprias linhas) ----------
  alter table public.records enable row level security;
  alter table public.records force row level security;
  drop policy if exists records_select on public.records;
  drop policy if exists records_insert on public.records;
  drop policy if exists records_update on public.records;
  drop policy if exists records_delete on public.records;
  create policy records_select on public.records for select to authenticated using (user_id = (select auth.uid()));
  create policy records_insert on public.records for insert to authenticated with check (user_id = (select auth.uid()));
  create policy records_update on public.records for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
  create policy records_delete on public.records for delete to authenticated using (user_id = (select auth.uid()));
  revoke all on public.records from anon, public;                      -- visitantes sem login não acessam nada
  grant select, insert, update, delete on public.records to authenticated;

  -- ---------- Sincronização em tempo real entre aparelhos ----------
  do $$ begin
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records') then
      alter publication supabase_realtime add table public.records;
    end if;
  end $$;

  -- (Opcional) limpeza de itens apagados há mais de 90 dias:
  --   delete from public.records where deleted and updated_at < now() - interval '90 days';
