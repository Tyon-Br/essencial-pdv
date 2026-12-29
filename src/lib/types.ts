export type Produto = {
  id: string
  codigo: string
  codigo_barras: string | null
  nome: string
  nome_cupom: string
  categoria: string | null
  fornecedor: string | null
  custo: number
  preco: number
  estoque: number
  estoque_minimo: number
  ativo: boolean
  foto_url?: string | null
  grupo_id?: string | null
  modelo?: string | null
}

export type FormaPagamento = { codigo: string; nome: string; taxa_percent: number; ordem: number; ativo: boolean }

export type ItemCarrinho = { produto: Produto; quantidade: number; preco_unit: number }

export type Venda = {
  id: string
  numero: number
  criado_em: string
  vendedor_email: string | null
  forma_pagamento: string
  parcelas: number
  subtotal: number
  desconto: number
  total: number
  custo_total: number
  status: 'concluida' | 'cancelada'
  observacao: string | null
  clientes: { nome: string | null; telefone: string } | null
  valor_recebido?: number | null
  troco?: number | null
  venda_itens: { id: string; produto_id: string; nome_cupom: string; quantidade: number; preco_unit: number; total: number; produtos?: { codigo: string } | null }[]
  devolucoes?: DevolucaoResumo[]
}

export type DevolucaoResumo = {
  id: string
  numero: number
  criado_em: string
  tipo: 'reembolso' | 'troca'
  valor_credito: number
  valor_troca: number
  valor_reembolso: number
  forma_reembolso: string | null
  motivo: string | null
  devolucao_itens: { nome_cupom: string; quantidade: number; volta_estoque: boolean }[]
}

export type ProdutoGrupo = { id: string; nome: string }
