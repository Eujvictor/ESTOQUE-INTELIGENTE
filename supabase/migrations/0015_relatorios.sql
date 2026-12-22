-- =============================================================================
-- 0015 — Relatórios (somente leitura)
-- Só dono e gerente. Todas as funções conferem o papel no servidor.
-- Datas no fuso de Brasília. Cada lista traz no máximo 5000 linhas.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

-- Confere papel e período; devolve (de, ate) já ajustados.
create or replace function public.relatorio_periodo(p_empresa uuid, p_de date, p_ate date)
returns date[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate date := coalesce(p_ate, v_hoje);
  v_de date := coalesce(p_de, coalesce(p_ate, v_hoje) - 29);
begin
  if (select auth.uid()) is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or not public.tem_papel(p_empresa, array['dono', 'gerente']::public.papel_membro[]) then
    raise exception 'Somente dono ou gerente pode ver relatórios.' using errcode = '42501';
  end if;
  if v_ate < v_de then
    raise exception 'A data final deve ser igual ou depois da inicial.' using errcode = '22023';
  end if;
  if v_ate - v_de > 366 then
    raise exception 'Escolha um período de no máximo 1 ano.' using errcode = '22023';
  end if;
  return array[v_de, v_ate];
end $$;
-- Só confere permissão e devolve datas (não lê dados): pode ser chamada por quem está logado.
revoke all on function public.relatorio_periodo(uuid, date, date) from public, anon;
grant execute on function public.relatorio_periodo(uuid, date, date) to authenticated;

-- ---- Estoque atual -------------------------------------------------------------
create or replace function public.relatorio_estoque(p_empresa uuid, p_categoria uuid default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform public.relatorio_periodo(p_empresa, null, null);
  return (
    select jsonb_build_object(
      'total', count(*),
      'valor_total', coalesce(sum(x.valor), 0),
      'itens', coalesce(jsonb_agg(to_jsonb(x) order by x.nome, x.produto_id), '[]'::jsonb))
    from (
      select p.id as produto_id, p.nome, p.marca, p.codigo_barras, c.nome as categoria, u.sigla as unidade,
             lo.nome as local, p.estoque_minimo as minimo, p.estoque_maximo as maximo,
             coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as saldo,
             coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade < v_hoje), 0) as vencido,
             min(l.data_validade) filter (where l.quantidade_disponivel > 0 and l.data_validade >= v_hoje) as proxima_validade,
             coalesce(sum(l.quantidade_disponivel * pc.preco_compra) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0) as valor
        from public.produtos p
        left join public.categorias c on c.id = p.categoria_id and c.empresa_id = p.empresa_id
        left join public.unidades_medida u on u.id = p.unidade_id and u.empresa_id = p.empresa_id
        left join public.localizacoes lo on lo.id = p.localizacao_id and lo.empresa_id = p.empresa_id
        left join public.lotes l on l.produto_id = p.id and l.empresa_id = p.empresa_id and l.quantidade_disponivel > 0
        left join lateral (
          select ie.preco_compra from public.itens_entrada ie
           where ie.lote_id = l.id and ie.empresa_id = l.empresa_id and ie.preco_compra is not null limit 1
        ) pc on true
       where p.empresa_id = p_empresa and p.ativo and (p_categoria is null or p.categoria_id = p_categoria)
       group by p.id, c.nome, u.sigla, lo.nome
       order by p.nome, p.id
       limit 5000
    ) x
  );
end $$;

-- ---- Validades: lotes vencidos e que vencem em até p_dias -------------------------
create or replace function public.relatorio_validades(p_empresa uuid, p_dias integer default 60)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_dias integer := least(greatest(coalesce(p_dias, 60), 1), 3650);
begin
  perform public.relatorio_periodo(p_empresa, null, null);
  return (
    select jsonb_build_object(
      'total', count(*),
      'vencidos', count(*) filter (where x.dias < 0),
      'a_vencer', count(*) filter (where x.dias >= 0),
      'quantidade_vencida', coalesce(sum(x.quantidade) filter (where x.dias < 0), 0),
      'valor_vencido', coalesce(sum(x.valor) filter (where x.dias < 0), 0),
      'valor_em_risco', coalesce(sum(x.valor) filter (where x.dias >= 0), 0),
      'itens', coalesce(jsonb_agg(to_jsonb(x) order by x.data_validade, x.produto_nome, x.lote_id), '[]'::jsonb))
    from (
      select l.id as lote_id, p.nome as produto_nome, l.numero_lote, l.data_validade, (l.data_validade - v_hoje) as dias,
             l.quantidade_disponivel as quantidade, lo.nome as local,
             coalesce(l.quantidade_disponivel * pc.preco_compra, 0) as valor
        from public.lotes l
        join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
        left join public.localizacoes lo on lo.id = l.localizacao_id and lo.empresa_id = l.empresa_id
        left join lateral (
          select ie.preco_compra from public.itens_entrada ie
           where ie.lote_id = l.id and ie.empresa_id = l.empresa_id and ie.preco_compra is not null limit 1
        ) pc on true
       where l.empresa_id = p_empresa and l.quantidade_disponivel > 0
         and l.data_validade is not null and l.data_validade <= v_hoje + v_dias
       order by l.data_validade, p.nome, l.id
       limit 5000
    ) x
  );
end $$;

-- ---- Perdas no período -------------------------------------------------------------
create or replace function public.relatorio_perdas(p_empresa uuid, p_de date default null, p_ate date default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_per date[] := public.relatorio_periodo(p_empresa, p_de, p_ate);
begin
  return (
    with f as (
      select pd.*, p.nome as produto_nome, l.numero_lote, pf.nome as usuario
        from public.perdas pd
        join public.produtos p on p.id = pd.produto_id and p.empresa_id = pd.empresa_id
        join public.lotes l on l.id = pd.lote_id and l.empresa_id = pd.empresa_id
        left join public.perfis pf on pf.id = pd.usuario_id
       where pd.empresa_id = p_empresa
         and (pd.ocorreu_em at time zone 'America/Sao_Paulo')::date between v_per[1] and v_per[2]
    )
    select jsonb_build_object(
      'de', v_per[1], 'ate', v_per[2],
      'total', (select count(*) from f),
      'quantidade_total', coalesce((select sum(quantidade) from f), 0),
      'valor_total', coalesce((select sum(valor_estimado) from f), 0),
      'por_motivo', coalesce((
        select jsonb_agg(jsonb_build_object('motivo', m.motivo, 'registros', m.registros, 'quantidade', m.quantidade, 'valor', m.valor) order by m.valor desc, m.registros desc)
          from (select motivo, count(*) as registros, sum(quantidade) as quantidade, coalesce(sum(valor_estimado), 0) as valor from f group by motivo) m
      ), '[]'::jsonb),
      'por_produto', coalesce((
        select jsonb_agg(jsonb_build_object('produto', t.produto_nome, 'registros', t.registros, 'quantidade', t.quantidade, 'valor', t.valor) order by t.valor desc, t.quantidade desc)
          from (select produto_nome, count(*) as registros, sum(quantidade) as quantidade, coalesce(sum(valor_estimado), 0) as valor
                  from f group by produto_nome order by coalesce(sum(valor_estimado), 0) desc, sum(quantidade) desc limit 10) t
      ), '[]'::jsonb),
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'ocorreu_em', i.ocorreu_em, 'produto_nome', i.produto_nome, 'numero_lote', i.numero_lote,
                 'quantidade', i.quantidade, 'motivo', i.motivo, 'valor_estimado', i.valor_estimado,
                 'observacoes', i.observacoes, 'usuario', i.usuario) order by i.ocorreu_em desc, i.id)
          from (select * from f order by ocorreu_em desc, id limit 5000) i
      ), '[]'::jsonb)
    )
  );
end $$;

-- ---- Movimentações no período ----------------------------------------------------------
create or replace function public.relatorio_movimentacoes(p_empresa uuid, p_de date default null, p_ate date default null)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_per date[] := public.relatorio_periodo(p_empresa, p_de, p_ate);
begin
  return (
    with f as (
      select m.*, (m.criado_em at time zone 'America/Sao_Paulo')::date as dia
        from public.movimentacoes m
       where m.empresa_id = p_empresa
         and (m.criado_em at time zone 'America/Sao_Paulo')::date between v_per[1] and v_per[2]
    )
    select jsonb_build_object(
      'de', v_per[1], 'ate', v_per[2],
      'total', (select count(*) from f),
      'por_tipo', coalesce((
        select jsonb_agg(jsonb_build_object('tipo', t.tipo, 'movimentos', t.movimentos, 'quantidade', t.quantidade) order by t.tipo)
          from (select tipo, count(*) as movimentos, sum(quantidade) as quantidade from f group by tipo) t
      ), '[]'::jsonb),
      'por_dia', coalesce((
        select jsonb_agg(jsonb_build_object('dia', d.dia, 'entrada', d.entrada, 'saida', d.saida, 'perda', d.perda) order by d.dia)
          from (select dia,
                       coalesce(sum(quantidade) filter (where tipo = 'entrada'), 0) as entrada,
                       coalesce(sum(quantidade) filter (where tipo = 'saida'), 0) as saida,
                       coalesce(sum(quantidade) filter (where tipo = 'perda'), 0) as perda
                  from f group by dia) d
      ), '[]'::jsonb),
      'top_saidas', coalesce((
        select jsonb_agg(jsonb_build_object('produto', s.nome, 'quantidade', s.quantidade) order by s.quantidade desc, s.nome)
          from (select p.nome, sum(f.quantidade) as quantidade
                  from f join public.produtos p on p.id = f.produto_id and p.empresa_id = f.empresa_id
                 where f.tipo = 'saida' group by p.nome order by sum(f.quantidade) desc, p.nome limit 10) s
      ), '[]'::jsonb),
      'itens', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'criado_em', i.criado_em, 'tipo', i.tipo, 'produto_nome', i.nome, 'numero_lote', i.numero_lote,
                 'quantidade', i.quantidade, 'usuario', i.usuario, 'observacao', i.observacao) order by i.criado_em desc, i.id)
          from (
            select f.id, f.criado_em, f.tipo, p.nome, l.numero_lote, f.quantidade, pf.nome as usuario, f.observacao
              from f
              join public.produtos p on p.id = f.produto_id and p.empresa_id = f.empresa_id
              join public.lotes l on l.id = f.lote_id and l.empresa_id = f.empresa_id
              left join public.perfis pf on pf.id = f.usuario_id
             order by f.criado_em desc, f.id limit 5000
          ) i
      ), '[]'::jsonb)
    )
  );
end $$;

revoke all on function public.relatorio_estoque(uuid, uuid) from public, anon;
revoke all on function public.relatorio_validades(uuid, integer) from public, anon;
revoke all on function public.relatorio_perdas(uuid, date, date) from public, anon;
revoke all on function public.relatorio_movimentacoes(uuid, date, date) from public, anon;
grant execute on function public.relatorio_estoque(uuid, uuid) to authenticated;
grant execute on function public.relatorio_validades(uuid, integer) to authenticated;
grant execute on function public.relatorio_perdas(uuid, date, date) to authenticated;
grant execute on function public.relatorio_movimentacoes(uuid, date, date) to authenticated;
