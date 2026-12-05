-- Catálogo e vendas (seção 3 de docs/regras-do-produto.md).
-- previsoes e previsao_itens entram em migrações futuras.

create table produtos (
  id              serial primary key,
  nome            text not null,
  custo_unitario  numeric(8,2) not null check (custo_unitario >= 0),
  preco_venda     numeric(8,2) not null check (preco_venda >= 0),
  criado_em       timestamptz not null default now()
);

create unique index produtos_nome_uq on produtos (lower(nome));

create table vendas (
  id          serial primary key,
  produto_id  int not null references produtos(id),
  data        date not null,
  quantidade  int not null check (quantidade >= 0),
  unique (produto_id, data)
);
