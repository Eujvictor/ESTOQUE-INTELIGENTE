-- =============================================================================
-- 0017 — Visor (lista de produtos por seção, com a validade mais próxima)
-- Qualquer pessoa da empresa (dono, gerente, funcionário) pode ver. Não traz
-- preços nem valores: só nome, marca, foto, seção, saldo e validades.
-- Pode ser executada mais de uma vez sem erro.
-- =============================================================================

create or replace function public.visor_produtos(p_empresa uuid)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_itens jsonb;
begin
  if p_empresa is null or p_empresa not in (select public.empresas_do_usuario()) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(x order by x ->> 'categoria', x ->> 'nome'), '[]'::jsonb)
    into v_itens
    from (
      select jsonb_build_object(
               'produto_id', p.id,
               'nome', p.nome,
               'marca', p.marca,
               'codigo_barras', p.codigo_barras,
               'imagem_path', p.imagem_path,
               'categoria', coalesce(c.nome, 'Sem seção'),
               'saldo', coalesce(sum(l.quantidade_disponivel) filter (where l.quantidade_disponivel > 0), 0),
               'lotes', count(l.id) filter (where l.quantidade_disponivel > 0),
               'proxima_validade', min(l.data_validade) filter (where l.quantidade_disponivel > 0),
               'dias_para_vencer', (min(l.data_validade) filter (where l.quantidade_disponivel > 0)) - v_hoje,
               'validades', coalesce(
                 jsonb_agg(distinct l.data_validade) filter (where l.quantidade_disponivel > 0 and l.data_validade is not null),
                 '[]'::jsonb)
             ) as x
        from public.produtos p
        left join public.categorias c on c.id = p.categoria_id and c.empresa_id = p.empresa_id
        left join public.lotes l on l.produto_id = p.id and l.empresa_id = p.empresa_id
       where p.empresa_id = p_empresa
         and p.ativo
       group by p.id, c.nome
    ) t;

  return jsonb_build_object('hoje', v_hoje, 'itens', v_itens);
end;
$$;

revoke all on function public.visor_produtos(uuid) from public, anon;
grant execute on function public.visor_produtos(uuid) to authenticated;
