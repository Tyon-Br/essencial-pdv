import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { erroTexto } from '../lib/format'
import Logo from '../components/Logo'

export default function Login() {
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [modo, setModo] = useState<'senha' | 'link'>('link')
  const [msg, setMsg] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    setEnviando(true); setMsg('')
    try {
      if (modo === 'senha') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        setMsg('Pronto. Abra o e-mail neste aparelho e toque no link para entrar.')
      }
    } catch (err) {
      const t = erroTexto(err)
      setMsg(t.includes('Signups not allowed') || t.includes('not found')
        ? 'Este e-mail não está cadastrado no PDV.'
        : t.includes('Invalid login') ? 'E-mail ou senha incorretos.' : t)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="tela-login">
      <form className="card estreito" onSubmit={entrar}>
        <Logo tamanho="grande" />
        <label>E-mail
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {modo === 'senha' && (
          <label>Senha
            <input type="password" required value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" />
          </label>
        )}
        <button className="primario" disabled={enviando}>
          {enviando ? 'Enviando…' : modo === 'senha' ? 'Entrar' : 'Receber link de acesso'}
        </button>
        <button type="button" className="link" onClick={() => setModo(modo === 'senha' ? 'link' : 'senha')}>
          {modo === 'senha' ? 'Entrar com link no e-mail' : 'Entrar com senha'}
        </button>
        {msg && <p className="aviso">{msg}</p>}
      </form>
    </div>
  )
}
