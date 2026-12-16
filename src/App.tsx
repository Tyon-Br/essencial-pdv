import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Venda from './pages/Venda'
import Estoque from './pages/Estoque'
import Vendas from './pages/Vendas'
import Caixa from './pages/Caixa'
import Painel from './pages/Painel'

const ABAS = [
  { id: 'venda', nome: 'Vender' },
  { id: 'estoque', nome: 'Estoque' },
  { id: 'vendas', nome: 'Vendas' },
  { id: 'caixa', nome: 'Caixa' },
  { id: 'painel', nome: 'Painel' },
] as const
type Aba = (typeof ABAS)[number]['id']

function abaDaUrl(): Aba {
  const h = window.location.hash.replace('#', '')
  return (ABAS.find((a) => a.id === h)?.id ?? 'venda') as Aba
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [membro, setMembro] = useState<boolean | null>(null)
  const [aba, setAba] = useState<Aba>(abaDaUrl())

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    const onHash = () => setAba(abaDaUrl())
    window.addEventListener('hashchange', onHash)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('hashchange', onHash)
    }
  }, [])

  useEffect(() => {
    if (!session) { setMembro(null); return }
    supabase.rpc('is_membro').then(({ data }) => setMembro(Boolean(data)))
  }, [session])

  if (carregando) return <div className="centro">Carregando…</div>
  if (!session) return <Login />
  if (membro === null) return <div className="centro">Conferindo acesso…</div>
  if (!membro)
    return (
      <div className="centro">
        <div className="card estreito">
          <h2>Sem acesso</h2>
          <p>O e-mail <b>{session.user.email}</b> entrou, mas ainda não está liberado no PDV.</p>
          <p className="mudo">Peça ao dono da loja para incluir este e-mail na lista de membros.</p>
          <button onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </div>
    )

  return (
    <div className="app">
      <header className="topo">
        <div className="marca">Essencial <span>PDV</span></div>
        <nav>
          {ABAS.map((a) => (
            <a key={a.id} href={`#${a.id}`} className={aba === a.id ? 'ativa' : ''}>{a.nome}</a>
          ))}
        </nav>
        <button className="link" onClick={() => supabase.auth.signOut()} title={session.user.email ?? ''}>Sair</button>
      </header>
      <main>
        {aba === 'venda' && <Venda />}
        {aba === 'estoque' && <Estoque />}
        {aba === 'vendas' && <Vendas />}
        {aba === 'caixa' && <Caixa />}
        {aba === 'painel' && <Painel />}
      </main>
    </div>
  )
}
