-- =============================================================================
-- 0011 — Lotes e validades (FEFO)
-- O cliente NÃO altera "lotes" nem "movimentacoes" diretamente. Toda mudança de
-- saldo passa por funções do servidor, que gravam lote + movimentação juntos.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- registrar_lote: cadastra um lote com saldo inicial e registra a entrada.
-- Qualquer membro da empresa pode registrar. p_chave evita registro duplicado
-- (duplo clique / reenvio): repetir a mesma chave devolve o lote já criado.
-- -----------------------------------------------------------------------------
create or replace function public.registrar_lote(
  p_empresa uuid,
  p_produto uuid,
  p_numero_lote text,
  p_quantidade numeric,
  p_validade date default null,
  p_fabricacao date default null,
  p_recebimento date default null,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_produto record;
  v_lote uuid;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  -- Reenvio da mesma operação: devolve o resultado anterior.
  if p_chave is not null then
    select m.lote_id into v_lote from public.movimentacoes m
     where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave;
    if found then
      return jsonb_build_object('lote_id', v_lote, 'repetido', true);
    end if;
  end if;

  select id, ativo, controla_validade into v_produto
    from public.produtos where id = p_produto and empresa_id = p_empresa;
  if not found then
    raise exception 'Produto não encontrado.' using errcode = '23503';
  end if;
  if not v_produto.ativo then
    raise exception 'Este produto está inativo. Reative-o para registrar lotes.' using errcode = '22023';
  end if;
  if p_numero_lote is null or char_length(btrim(p_numero_lote)) not between 1 and 60 then
    raise exception 'Informe o número do lote (até 60 caracteres).' using errcode = '22023';
  end if;
  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 99999999 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if v_produto.controla_validade and p_validade is null then
    raise exception 'Informe a data de validade: este produto controla validade.' using errcode = '22023';
  end if;
  if p_fabricacao is not null and p_validade is not null and p_validade < p_fabricacao then
    raise exception 'A validade não pode ser anterior à fabricação.' using errcode = '22023';
  end if;
  if p_fabricacao is not null and p_fabricacao > v_hoje then
    raise exception 'A data de fabricação não pode estar no futuro.' using errcode = '22023';
  end if;

  begin
    insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida,
                              quantidade_disponivel, data_recebimento, data_fabricacao, data_validade)
    values (p_empresa, p_produto, btrim(p_numero_lote), p_quantidade, p_quantidade,
            coalesce(p_recebimento, v_hoje), p_fabricacao, p_validade)
    returning id into v_lote;

    insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                      usuario_id, observacao, chave_idempotencia)
    values (p_empresa, 'entrada', p_produto, v_lote, p_quantidade, v_user,
            'Cadastro de lote', p_chave);
  exception when unique_violation then
    -- Outra requisição com a mesma chave chegou primeiro.
    select m.lote_id into v_lote from public.movimentacoes m
     where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave;
    if v_lote is null then raise; end if;
    return jsonb_build_object('lote_id', v_lote, 'repetido', true);
  end;

  return jsonb_build_object('lote_id', v_lote, 'repetido', false);
end $$;

-- -----------------------------------------------------------------------------
-- listar_lotes: consulta com filtros e a ordem FEFO (vence primeiro, sai primeiro).
--   p_situacao: todos (com saldo) | vencidos | a_vencer (usa p_dias) | sem_validade | esgotados
--   fefo_posicao: 1 = o lote que deve sair primeiro daquele produto.
-- -----------------------------------------------------------------------------
create or replace function public.listar_lotes(
  p_empresa uuid,
  p_produto uuid default null,
  p_situacao text default 'todos',
  p_dias integer default null,
  p_busca text default null,
  p_limite integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_situacao not in ('todos', 'vencidos', 'a_vencer', 'sem_validade', 'esgotados') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_situacao = 'a_vencer' and (p_dias is null or p_dias < 0) then
    raise exception 'Informe o prazo em dias.' using errcode = '22023';
  end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(v_busca, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with base as (
    select l.id, l.produto_id, l.numero_lote, l.quantidade_recebida, l.quantidade_disponivel,
           l.data_recebimento, l.data_fabricacao, l.data_validade, l.status, l.criado_em,
           p.nome as produto_nome, p.marca as produto_marca, p.codigo_barras as produto_codigo,
           case when l.quantidade_disponivel > 0 then
             row_number() over (
               partition by l.produto_id, (l.quantidade_disponivel > 0)
               order by l.data_validade nulls last, l.data_recebimento, l.criado_em)
           end as fefo_posicao
      from public.lotes l
      join public.produtos p on p.id = l.produto_id and p.empresa_id = l.empresa_id
     where l.empresa_id = p_empresa
       and (p_produto is null or l.produto_id = p_produto)
  ),
  filtrado as (
    select b.*, (b.data_validade - v_hoje) as dias_para_vencer
      from base b
     where (
            (p_situacao = 'todos' and b.quantidade_disponivel > 0)
         or (p_situacao = 'vencidos' and b.quantidade_disponivel > 0 and b.data_validade < v_hoje)
         or (p_situacao = 'a_vencer' and b.quantidade_disponivel > 0
             and b.data_validade >= v_hoje and b.data_validade <= v_hoje + p_dias)
         or (p_situacao = 'sem_validade' and b.quantidade_disponivel > 0 and b.data_validade is null)
         or (p_situacao = 'esgotados' and b.quantidade_disponivel = 0)
       )
       and (v_busca is null
            or b.produto_nome ilike v_busca escape '\'
            or b.produto_marca ilike v_busca escape '\'
            or b.produto_codigo ilike v_busca escape '\'
            or b.numero_lote ilike v_busca escape '\')
  )
  select jsonb_build_object(
    'hoje', v_hoje,
    'total', (select count(*) from filtrado),
    'itens', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ordem)
        from (
          select f.id, f.produto_id, f.produto_nome, f.produto_marca, f.produto_codigo,
                 f.numero_lote, f.quantidade_recebida, f.quantidade_disponivel,
                 f.data_recebimento, f.data_fabricacao, f.data_validade, f.dias_para_vencer,
                 f.status, f.fefo_posicao,
                 row_number() over (order by
                   case when p_situacao = 'esgotados' then null else f.data_validade end nulls last,
                   case when p_situacao = 'esgotados' then f.criado_em end desc,
                   f.data_recebimento, f.produto_nome, f.id) as ordem
            from filtrado f
           order by ordem
           limit v_limite offset v_offset
        ) x
    ), '[]'::jsonb)
  ) into v_resultado;

  return v_resultado;
end $$;

-- -----------------------------------------------------------------------------
-- historico_lote: todas as movimentações de um lote, da mais recente à mais antiga.
-- -----------------------------------------------------------------------------
create or replace function public.historico_lote(p_empresa uuid, p_lote uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', m.id, 'tipo', m.tipo, 'quantidade', m.quantidade,
             'observacao', m.observacao, 'criado_em', m.criado_em,
             'usuario', pf.nome) order by m.criado_em desc, m.id)
      from public.movimentacoes m
      left join public.perfis pf on pf.id = m.usuario_id
     where m.empresa_id = p_empresa and m.lote_id = p_lote
  ), '[]'::jsonb);
end $$;

revoke all on function public.registrar_lote(uuid, uuid, text, numeric, date, date, date, text) from public, anon;
revoke all on function public.listar_lotes(uuid, uuid, text, integer, text, integer, integer) from public, anon;
revoke all on function public.historico_lote(uuid, uuid) from public, anon;
grant execute on function public.registrar_lote(uuid, uuid, text, numeric, date, date, date, text) to authenticated;
grant execute on function public.listar_lotes(uuid, uuid, text, integer, text, integer, integer) to authenticated;
grant execute on function public.historico_lote(uuid, uuid) to authenticated;
