import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './pages/Login'
import Venda from './pages/Venda'
import Estoque from './pages/Estoque'
import Vendas from './pages/Vendas'
import Caixa from './pages/Caixa'
import Painel from './pages/Painel'
import Clientes from './pages/Clientes'
import Site from './pages/Site'
import Pedidos from './pages/Pedidos'
import Logo from './components/Logo'
import { PedirSenha, bloquear, useLiberado } from './components/Senha'

const ABAS = [
  { id: 'venda', nome: 'Vender' },
  { id: 'pedidos', nome: 'Pedidos' },
  { id: 'estoque', nome: 'Estoque' },
  { id: 'vendas', nome: 'Vendas' },
  { id: 'clientes', nome: 'Clientes' },
  { id: 'caixa', nome: 'Caixa' },
  { id: 'painel', nome: 'Painel' },
  { id: 'site', nome: 'Site' },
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
  const liberado = useLiberado()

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

  if (carregando) return <div className="tela-login"><Logo tamanho="grande" /></div>
  if (!session) return <Login />
  if (membro === null) return <div className="tela-login"><Logo tamanho="grande" /></div>
  if (!membro)
    return (
      <div className="tela-login">
        <div className="card estreito">
          <Logo />
          <h2 style={{ marginTop: '1rem' }}>Sem acesso</h2>
          <p>O e-mail <b>{session.user.email}</b> entrou, mas ainda não está liberado no PDV.</p>
          <p className="mudo">Peça ao dono da loja para incluir este e-mail na lista de membros.</p>
          <button onClick={() => supabase.auth.signOut()}>Sair</button>
        </div>
      </div>
    )

  const email = session.user.email ?? ''
  function sair() {
    if (window.confirm('Deseja sair do PDV?\n\nIsso desconecta este computador. Para fechar só o comprovante, use "Nova venda".')) supabase.auth.signOut()
  }
  return (
    <div className="app">
      <header className="topo">
        <Logo />
        <nav>
          {ABAS.map((a) => (
            <a key={a.id} href={`#${a.id}`} className={aba === a.id ? 'ativa' : ''}>{a.nome}</a>
          ))}
        </nav>
        <div className="usuario">
          {aba === 'venda' && <span className="atalhos"><kbd>F2</kbd> buscar · <kbd>F9</kbd> finalizar</span>}
          <span className="quem" title={email}>{email.split('@')[0]}</span>
          {liberado && (
            <button className="botao-sair" onClick={() => { bloquear(); window.location.hash = 'venda' }} title="Bloquear as áreas restritas">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
              Bloquear
            </button>
          )}
          <button className="botao-sair" onClick={sair} title="Sair do PDV (logout)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5" /><path d="M5 12h11" /></svg>
            Sair do PDV
          </button>
        </div>
      </header>
      <main className={aba === 'venda' ? 'modo-venda' : ''}>
        {aba === 'venda' && <Venda />}
        {aba === 'pedidos' && <Pedidos />}
        {aba !== 'venda' && aba !== 'pedidos' && !liberado && (
          <PedirSenha area={ABAS.find((a) => a.id === aba)?.nome ?? ''} onVoltar={() => { window.location.hash = 'venda' }} />
        )}
        {aba !== 'venda' && aba !== 'pedidos' && liberado && <>
        {aba === 'estoque' && <Estoque />}
        {aba === 'vendas' && <Vendas />}
        {aba === 'clientes' && <Clientes />}
        {aba === 'caixa' && <Caixa />}
        {aba === 'painel' && <Painel />}
        {aba === 'site' && <Site />}
        </>}
      </main>
    </div>
  )
}
