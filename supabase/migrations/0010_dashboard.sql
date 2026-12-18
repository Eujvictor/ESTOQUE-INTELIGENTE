-- =============================================================================
-- 0010 — Indicadores do Dashboard
-- Uma única chamada calcula tudo com a data de hoje (fuso de Brasília).
-- SECURITY INVOKER: roda com as permissões de quem chama, então o RLS continua
-- valendo; além disso, exigimos que o usuário seja membro da empresa pedida.
--
-- Regras (aprovadas):
--  * vencido ........ lote com saldo > 0 e validade anterior a hoje
--  * a vencer ....... lote com saldo > 0 e validade entre hoje e hoje + N dias
--                     (N = prazos configurados da empresa, ex.: 7, 15, 30, 60)
--  * estoque baixo .. produto ativo, saldo total > 0 e <= estoque mínimo
--  * sem estoque .... produto ativo com saldo total = 0
--  * perdas ......... últimos 30 dias
--  * tarefa atrasada. pendente/em andamento com prazo já vencido
-- =============================================================================

create function public.dashboard_resumo(p_empresa uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer[];
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select coalesce(
           (select array(select distinct d from unnest(c.alerta_validade_dias) d order by d)
              from public.configuracoes c where c.empresa_id = p_empresa),
           '{7,15,30,60}')
    into v_dias;

  with saldo as (
    select p.id, p.estoque_minimo,
           coalesce((select sum(l.quantidade_disponivel) from public.lotes l
                      where l.produto_id = p.id and l.empresa_id = p.empresa_id), 0) as total
      from public.produtos p
     where p.empresa_id = p_empresa and p.ativo
  )
  select jsonb_build_object(
    'hoje', v_hoje,
    'total_produtos', (select count(*) from saldo),
    'em_estoque',     (select count(*) from saldo where total > 0),
    'sem_estoque',    (select count(*) from saldo where total = 0),
    'estoque_baixo',  (select count(*) from saldo where total > 0 and total <= estoque_minimo),
    'vencidos', (select count(*) from public.lotes l
                  where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
                    and l.data_validade < v_hoje),
    'a_vencer', (select coalesce(jsonb_agg(jsonb_build_object(
                    'dias', d,
                    'lotes', (select count(*) from public.lotes l
                               where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
                                 and l.data_validade >= v_hoje and l.data_validade <= v_hoje + d)
                  ) order by d), '[]'::jsonb) from unnest(v_dias) d),
    'perdas_30d', (select jsonb_build_object(
                      'registros', count(*),
                      'valor', coalesce(sum(valor_estimado), 0))
                    from public.perdas
                   where empresa_id = p_empresa and ocorreu_em >= now() - interval '30 days'),
    'tarefas_pendentes', (select count(*) from public.tarefas
                           where empresa_id = p_empresa and status in ('pendente', 'em_andamento')),
    'tarefas_atrasadas', (select count(*) from public.tarefas
                           where empresa_id = p_empresa and status in ('pendente', 'em_andamento')
                             and prazo < now()),
    'movimentacoes_recentes', (select coalesce(jsonb_agg(m order by m.criado_em desc), '[]'::jsonb)
                                from (select mv.id, mv.tipo, mv.quantidade, mv.criado_em,
                                             pr.nome as produto, pf.nome as usuario
                                        from public.movimentacoes mv
                                        join public.produtos pr
                                          on pr.id = mv.produto_id and pr.empresa_id = mv.empresa_id
                                        left join public.perfis pf on pf.id = mv.usuario_id
                                       where mv.empresa_id = p_empresa
                                       order by mv.criado_em desc
                                       limit 8) m)
  ) into v_resultado;

  return v_resultado;
end $$;

revoke all on function public.dashboard_resumo(uuid) from public, anon;
grant execute on function public.dashboard_resumo(uuid) to authenticated;
