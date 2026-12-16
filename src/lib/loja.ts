/** Dados da loja que saem no cabeçalho do comprovante. */
export const LOJA = {
  nome: import.meta.env.VITE_LOJA_NOME || 'Essencial Make e Acessórios',
  endereco: import.meta.env.VITE_LOJA_ENDERECO || 'Av. Brasil, 756 - Uraí - PR',
  telefone: import.meta.env.VITE_LOJA_TELEFONE || '',
  cnpj: import.meta.env.VITE_LOJA_CNPJ || '',
}
