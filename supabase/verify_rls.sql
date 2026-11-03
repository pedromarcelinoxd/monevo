-- Teste de isolamento (RLS). Rode no SQL Editor DEPOIS de criar duas contas de teste.
-- Troque os dois UUIDs (Authentication → Users). Tudo roda numa transação e é desfeito no final.
begin;
  set local role authenticated;
  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000A', 'role', 'authenticated')::text, true);
  insert into public.records (user_id, kind, id, data) values ('00000000-0000-0000-0000-00000000000A', 'notes', 'teste', '{"title":"só do A"}');
  select count(*) as "A enxerga (esperado 1)" from public.records;

  select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000B', 'role', 'authenticated')::text, true);
  select count(*) as "B enxerga (esperado 0)" from public.records;
  -- Esta linha DEVE falhar com "new row violates row-level security policy":
  insert into public.records (user_id, kind, id, data) values ('00000000-0000-0000-0000-00000000000A', 'notes', 'invasao', '{}');
rollback;
