import { createClient } from '@supabase/supabase-js'

// A chave "publishable" é feita para ficar no navegador: quem protege os dados
// é o login + as regras de acesso (RLS) do banco.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://qpovocmzlcnsoopetkcv.supabase.co'
const key = import.meta.env.VITE_SUPABASE_KEY || 'sb_publishable_2I1heHF349uAPasHguVouQ_-fwTTSnZ'

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
})

export const LOJA_NOME: string = import.meta.env.VITE_LOJA_NOME || 'Essencial Make e Acessórios'
