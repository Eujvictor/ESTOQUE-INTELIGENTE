-- =============================================================================
-- 0012 — Entradas (recebimento), saídas (FEFO) e histórico de movimentações
-- Toda alteração de saldo é feita aqui, no servidor, numa única transação:
-- lote + movimentação (+ entrada) ou falham juntos. Nunca há saldo sem histórico.
-- =============================================================================

-- Liga cada movimentação de entrada ao recebimento que a originou.
alter table public.movimentacoes add column if not exists entrada_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimentacoes_entrada_fk') then
    alter table public.movimentacoes
      add constraint movimentacoes_entrada_fk
      foreign key (entrada_id, empresa_id) references public.entradas (id, empresa_id);
  end if;
end $$;
create index if not exists movimentacoes_entrada_idx on public.movimentacoes (entrada_id) where entrada_id is not null;

-- -----------------------------------------------------------------------------
-- registrar_entrada: confirma um recebimento com vários itens.
--   p_itens: [{produto_id, numero_lote, quantidade, data_validade, data_fabricacao, preco_compra}, ...]
--   Se já existir lote do mesmo produto, mesmo número e mesma validade, o saldo é SOMADO
--   a ele (mesmo lote recebido de novo) em vez de criar um lote repetido.
--   p_chave: repetir a mesma chave devolve a entrada já registrada (sem duplicar).
-- -----------------------------------------------------------------------------
create or replace function public.registrar_entrada(
  p_empresa uuid,
  p_fornecedor uuid,
  p_data date,
  p_observacoes text,
  p_itens jsonb,
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_data date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_entrada uuid;
  v_item jsonb;
  v_n integer := 0;
  v_produto record;
  v_lote uuid;
  v_numero text;
  v_qtd numeric;
  v_validade date;
  v_fabricacao date;
  v_preco numeric;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_chave is not null then
    select e.id into v_entrada from public.entradas e
     where e.empresa_id = p_empresa and e.chave_idempotencia = p_chave;
    if found then
      return jsonb_build_object('entrada_id', v_entrada, 'repetido', true);
    end if;
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione pelo menos um produto ao recebimento.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_itens) > 100 then
    raise exception 'Um recebimento pode ter no máximo 100 itens.' using errcode = '22023';
  end if;
  if v_data > v_hoje then
    raise exception 'A data de entrada não pode estar no futuro.' using errcode = '22023';
  end if;
  if p_observacoes is not null and char_length(p_observacoes) > 1000 then
    raise exception 'As observações podem ter no máximo 1000 caracteres.' using errcode = '22023';
  end if;
  if p_fornecedor is not null and not exists (
       select 1 from public.fornecedores f where f.id = p_fornecedor and f.empresa_id = p_empresa) then
    raise exception 'Fornecedor não encontrado.' using errcode = '23503';
  end if;

  begin
    insert into public.entradas (empresa_id, fornecedor_id, data_entrada, status, observacoes,
                                 chave_idempotencia, criado_por, confirmada_por, confirmada_em)
    values (p_empresa, p_fornecedor, v_data, 'confirmada', nullif(btrim(coalesce(p_observacoes, '')), ''),
            p_chave, v_user, v_user, now())
    returning id into v_entrada;

    for v_item in select value from jsonb_array_elements(p_itens) loop
      v_n := v_n + 1;
      begin
        v_numero := btrim(coalesce(v_item ->> 'numero_lote', ''));
        v_qtd := (v_item ->> 'quantidade')::numeric;
        v_validade := nullif(v_item ->> 'data_validade', '')::date;
        v_fabricacao := nullif(v_item ->> 'data_fabricacao', '')::date;
        v_preco := nullif(v_item ->> 'preco_compra', '')::numeric;
        select id, ativo, controla_validade into v_produto
          from public.produtos where id = (v_item ->> 'produto_id')::uuid and empresa_id = p_empresa;
      exception when invalid_text_representation or invalid_datetime_format
                     or datetime_field_overflow or numeric_value_out_of_range or null_value_not_allowed then
        raise exception 'Item %: algum valor informado é inválido.', v_n using errcode = '22023';
      end;

      if v_produto.id is null then
        raise exception 'Item %: produto não encontrado.', v_n using errcode = '22023';
      end if;
      if not v_produto.ativo then
        raise exception 'Item %: o produto está inativo.', v_n using errcode = '22023';
      end if;
      if char_length(v_numero) not between 1 and 60 then
        raise exception 'Item %: informe o número do lote (até 60 caracteres).', v_n using errcode = '22023';
      end if;
      if v_qtd is null or v_qtd <= 0 or v_qtd > 99999999 then
        raise exception 'Item %: a quantidade deve ser maior que zero.', v_n using errcode = '22023';
      end if;
      if v_preco is not null and (v_preco < 0 or v_preco > 99999999) then
        raise exception 'Item %: preço de compra inválido.', v_n using errcode = '22023';
      end if;
      if v_produto.controla_validade and v_validade is null then
        raise exception 'Item %: informe a validade (o produto controla validade).', v_n using errcode = '22023';
      end if;
      if v_fabricacao is not null and v_validade is not null and v_validade < v_fabricacao then
        raise exception 'Item %: a validade não pode ser anterior à fabricação.', v_n using errcode = '22023';
      end if;
      if v_fabricacao is not null and v_fabricacao > v_hoje then
        raise exception 'Item %: a fabricação não pode estar no futuro.', v_n using errcode = '22023';
      end if;

      -- Mesmo produto + mesmo lote + mesma validade: soma no lote existente.
      select l.id into v_lote from public.lotes l
       where l.empresa_id = p_empresa and l.produto_id = v_produto.id
         and l.numero_lote = v_numero and l.data_validade is not distinct from v_validade
       for update;
      if found then
        update public.lotes
           set quantidade_recebida = quantidade_recebida + v_qtd,
               quantidade_disponivel = quantidade_disponivel + v_qtd,
               status = 'ativo',
               data_fabricacao = coalesce(data_fabricacao, v_fabricacao)
         where id = v_lote;
      else
        insert into public.lotes (empresa_id, produto_id, numero_lote, quantidade_recebida,
                                  quantidade_disponivel, data_recebimento, data_fabricacao, data_validade)
        values (p_empresa, v_produto.id, v_numero, v_qtd, v_qtd, v_data, v_fabricacao, v_validade)
        returning id into v_lote;
      end if;

      insert into public.itens_entrada (empresa_id, entrada_id, produto_id, lote_id, numero_lote,
                                        quantidade, data_fabricacao, data_validade, preco_compra)
      values (p_empresa, v_entrada, v_produto.id, v_lote, v_numero, v_qtd, v_fabricacao, v_validade, v_preco);

      insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                        usuario_id, observacao, entrada_id)
      values (p_empresa, 'entrada', v_produto.id, v_lote, v_qtd, v_user, 'Recebimento', v_entrada);
    end loop;
  exception when unique_violation then
    -- Outra requisição com a mesma chave chegou primeiro.
    select e.id into v_entrada from public.entradas e
     where e.empresa_id = p_empresa and e.chave_idempotencia = p_chave;
    if v_entrada is null then raise; end if;
    return jsonb_build_object('entrada_id', v_entrada, 'repetido', true);
  end;

  return jsonb_build_object('entrada_id', v_entrada, 'repetido', false, 'itens', v_n);
end $$;

-- -----------------------------------------------------------------------------
-- registrar_saida: baixa de estoque.
--   Sem p_lote: usa FEFO (lotes que vencem primeiro), pulando lotes vencidos.
--   Com p_lote: baixa nesse lote (não pode estar vencido).
--   Se faltar saldo, NADA é alterado.
-- -----------------------------------------------------------------------------
create or replace function public.registrar_saida(
  p_empresa uuid,
  p_produto uuid,
  p_quantidade numeric,
  p_lote uuid default null,
  p_motivo text default 'Saída',
  p_chave text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_motivo text := left(btrim(coalesce(nullif(btrim(coalesce(p_motivo, '')), ''), 'Saída')), 500);
  v_restante numeric := p_quantidade;
  v_take numeric;
  v_lote record;
  v_i integer := 0;
  v_usados jsonb := '[]'::jsonb;
  v_disponivel numeric;
  v_vencido numeric;
begin
  if v_user is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  if p_chave is not null and exists (
       select 1 from public.movimentacoes m
        where m.empresa_id = p_empresa and m.chave_idempotencia = p_chave || '#1') then
    return jsonb_build_object('repetido', true);
  end if;

  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 99999999 then
    raise exception 'A quantidade deve ser maior que zero.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.produtos where id = p_produto and empresa_id = p_empresa) then
    raise exception 'Produto não encontrado.' using errcode = '23503';
  end if;

  -- Confere o saldo ANTES de mexer em qualquer lote (e explica o motivo se faltar).
  select coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade is null or l.data_validade >= v_hoje), 0),
         coalesce(sum(l.quantidade_disponivel) filter (where l.data_validade < v_hoje), 0)
    into v_disponivel, v_vencido
    from public.lotes l
   where l.empresa_id = p_empresa and l.produto_id = p_produto and (p_lote is null or l.id = p_lote);
  if v_disponivel < p_quantidade then
    raise exception 'Saldo insuficiente. Disponível para saída: %.%', trim_scale(v_disponivel),
      case when v_vencido > 0 then format(' Há também %s vencido, que não pode sair: registre como perda.', trim_scale(v_vencido)) else '' end
      using errcode = '22023';
  end if;

  begin
    for v_lote in
      select l.id, l.numero_lote, l.quantidade_disponivel, l.data_validade
        from public.lotes l
       where l.empresa_id = p_empresa and l.produto_id = p_produto
         and l.quantidade_disponivel > 0
         and (p_lote is null or l.id = p_lote)
         and (l.data_validade is null or l.data_validade >= v_hoje)
       order by l.data_validade nulls last, l.data_recebimento, l.criado_em
       for update
    loop
      exit when v_restante <= 0;
      v_take := least(v_restante, v_lote.quantidade_disponivel);
      v_i := v_i + 1;

      update public.lotes
         set quantidade_disponivel = quantidade_disponivel - v_take,
             status = case when quantidade_disponivel - v_take = 0 then 'esgotado' else status end
       where id = v_lote.id;

      insert into public.movimentacoes (empresa_id, tipo, produto_id, lote_id, quantidade,
                                        usuario_id, observacao, chave_idempotencia)
      values (p_empresa, 'saida', p_produto, v_lote.id, v_take, v_user, v_motivo,
              case when p_chave is null then null else p_chave || '#' || v_i end);

      v_usados := v_usados || jsonb_build_object('lote_id', v_lote.id, 'numero_lote', v_lote.numero_lote, 'quantidade', v_take);
      v_restante := v_restante - v_take;
    end loop;
  exception when unique_violation then
    return jsonb_build_object('repetido', true);
  end;

  if v_restante > 0 then
    -- Só ocorreria se outro usuário baixasse o mesmo lote ao mesmo tempo; tudo é desfeito.
    raise exception 'O saldo mudou durante a operação. Tente novamente.' using errcode = '22023';
  end if;

  return jsonb_build_object('repetido', false, 'total', p_quantidade, 'lotes', v_usados);
end $$;

-- -----------------------------------------------------------------------------
-- Consultas de histórico
-- -----------------------------------------------------------------------------
create or replace function public.listar_movimentacoes(
  p_empresa uuid,
  p_tipo text default null,
  p_de date default null,
  p_ate date default null,
  p_busca text default null,
  p_limite integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_resultado jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if p_tipo is not null and p_tipo not in ('entrada', 'saida', 'perda', 'transferencia', 'ajuste') then
    raise exception 'Tipo inválido.' using errcode = '22023';
  end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(v_busca, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with f as (
    select m.id, m.tipo, m.quantidade, m.observacao, m.criado_em, m.entrada_id,
           p.nome as produto_nome, l.numero_lote, pf.nome as usuario
      from public.movimentacoes m
      join public.produtos p on p.id = m.produto_id and p.empresa_id = m.empresa_id
      join public.lotes l on l.id = m.lote_id and l.empresa_id = m.empresa_id
      left join public.perfis pf on pf.id = m.usuario_id
     where m.empresa_id = p_empresa
       and (p_tipo is null or m.tipo::text = p_tipo)
       and (p_de is null or (m.criado_em at time zone 'America/Sao_Paulo')::date >= p_de)
       and (p_ate is null or (m.criado_em at time zone 'America/Sao_Paulo')::date <= p_ate)
       and (v_busca is null or p.nome ilike v_busca escape '\' or l.numero_lote ilike v_busca escape '\'
            or coalesce(p.codigo_barras, '') ilike v_busca escape '\')
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'itens', coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc, x.id)
                         from (select * from f order by criado_em desc, id limit v_limite offset v_offset) x),
                      '[]'::jsonb)
  ) into v_resultado;
  return v_resultado;
end $$;

create or replace function public.listar_entradas(p_empresa uuid, p_limite integer default 25, p_offset integer default 0)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_limite integer := least(greatest(coalesce(p_limite, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.entradas where empresa_id = p_empresa),
    'itens', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.data_entrada desc, x.criado_em desc, x.id)
        from (
          select e.id, e.data_entrada, e.criado_em, e.observacoes, f.nome as fornecedor, pf.nome as usuario,
                 (select count(*) from public.itens_entrada i where i.entrada_id = e.id) as qtd_itens,
                 (select sum(i.quantidade * i.preco_compra) from public.itens_entrada i where i.entrada_id = e.id) as valor_total
            from public.entradas e
            left join public.fornecedores f on f.id = e.fornecedor_id and f.empresa_id = e.empresa_id
            left join public.perfis pf on pf.id = e.criado_por
           where e.empresa_id = p_empresa
           order by e.data_entrada desc, e.criado_em desc, e.id
           limit v_limite offset v_offset
        ) x), '[]'::jsonb));
end $$;

create or replace function public.detalhe_entrada(p_empresa uuid, p_entrada uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'produto', p.nome, 'numero_lote', i.numero_lote, 'quantidade', i.quantidade,
             'data_validade', i.data_validade, 'preco_compra', i.preco_compra) order by p.nome, i.numero_lote)
      from public.itens_entrada i
      join public.produtos p on p.id = i.produto_id and p.empresa_id = i.empresa_id
     where i.empresa_id = p_empresa and i.entrada_id = p_entrada
  ), '[]'::jsonb);
end $$;

revoke all on function public.registrar_entrada(uuid, uuid, date, text, jsonb, text) from public, anon;
revoke all on function public.registrar_saida(uuid, uuid, numeric, uuid, text, text) from public, anon;
revoke all on function public.listar_movimentacoes(uuid, text, date, date, text, integer, integer) from public, anon;
revoke all on function public.listar_entradas(uuid, integer, integer) from public, anon;
revoke all on function public.detalhe_entrada(uuid, uuid) from public, anon;
grant execute on function public.registrar_entrada(uuid, uuid, date, text, jsonb, text) to authenticated;
grant execute on function public.registrar_saida(uuid, uuid, numeric, uuid, text, text) to authenticated;
grant execute on function public.listar_movimentacoes(uuid, text, date, date, text, integer, integer) to authenticated;
grant execute on function public.listar_entradas(uuid, integer, integer) to authenticated;
grant execute on function public.detalhe_entrada(uuid, uuid) to authenticated;
