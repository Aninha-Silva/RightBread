-- Previsões geradas pelo agente (seção 3 de docs/regras-do-produto.md).
create table previsoes (
  id                  serial primary key,
  semana_alvo         text not null,                -- 'AAAA-Www'
  evento_descricao    text,
  evento_efeito       text not null check (evento_efeito in ('nenhum','aumenta','reduz')),
  evento_percentual   int,
  confianca_geral     text check (confianca_geral in ('baixa','media','alta')),
  status              text not null default 'pendente' check (status in ('pendente','aprovado')),
  criado_em           timestamptz not null default now()
);

create table previsao_itens (
  id                  serial primary key,
  previsao_id         int not null references previsoes(id) on delete cascade,
  produto_id          int not null references produtos(id),
  base_semana         int not null,
  quantidade_sugerida int not null check (quantidade_sugerida > 0),
  justificativa       text,
  custo_unitario      numeric(8,2) not null,        -- valor no momento da previsão
  preco_venda         numeric(8,2) not null         -- valor no momento da previsão
);
