import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck, Zap, PackageCheck, Mail, Lock, Eye, EyeOff, Gamepad2 } from 'lucide-react'

export default function Auth({ onAuth, onSteamLogin, user }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('')
  const [mode, setMode] = useState('login')
  const [message, setMessage] = useState(''), [ok, setOk] = useState(false)
  const [show, setShow] = useState(false), [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const login = mode === 'login'

  useEffect(() => { if (user) navigate('/', { replace: true }) }, [user, navigate])

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMessage('')
    try {
      await onAuth(mode, email, password)
      setOk(true)
      setMessage(login ? 'Амжилттай нэвтэрлээ.' : 'Бүртгэл үүслээ. Имэйл баталгаажуулалт шаардлагатай бол имэйлээ шалгана уу.')
    } catch (err) { setOk(false); setMessage(err.message) } finally { setBusy(false) }
  }

  function steam() {
    try { onSteamLogin() } catch (err) { setOk(false); setMessage(err.message) }
  }

  const switchMode = (m) => { setMode(m); setMessage('') }

  return (
    <main className="container auth-wrap">
      <section className="auth-card">
        <aside className="auth-side">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <b className="logo">SkinsMN<span>.</span>shop</b>
          <div>
            <h2>CS2 skin-ээ<br /><em>төгрөгөөр</em> аваарай.</h2>
            <ul>
              <li><ShieldCheck size={16} /> Карт, QPay-ээр аюулгүй төлбөр</li>
              <li><PackageCheck size={16} /> Захиалга, түүхээ профайлаас хянах</li>
              <li><Zap size={16} /> Шуурхай захиалга</li>
            </ul>
          </div>
          <small>© 2026 SkinsMN</small>
        </aside>

        <div className="auth-main">
          <div className="auth-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={login} className={login ? 'active' : ''} onClick={() => switchMode('login')}>Нэвтрэх</button>
            <button type="button" role="tab" aria-selected={!login} className={!login ? 'active' : ''} onClick={() => switchMode('signup')}>Бүртгүүлэх</button>
          </div>
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h1>{login ? 'Тавтай морил' : 'Шинэ бүртгэл'}</h1>
          <p className="auth-sub">{login ? 'Бүртгэлээрээ нэвтэрч захиалгаа хянаарай.' : 'Хэдхэн секундэд бүртгэл үүсгээд skin-ээ захиалаарай.'}</p>

          <button type="button" className="btn steam-btn full" onClick={steam}><Gamepad2 size={18} /> Steam-ээр {login ? 'нэвтрэх' : 'бүртгүүлэх'}</button>
          <div className="divider"><span>ЭСВЭЛ ИМЭЙЛЭЭР</span></div>

          <form onSubmit={submit}>
            <label>Имэйл<span className="field"><Mail size={16} /><input type="email" required autoComplete="email" placeholder="name@email.com" value={email} onChange={e => setEmail(e.target.value)} /></span></label>
            <label>Нууц үг<span className="field"><Lock size={16} /><input type={show ? 'text' : 'password'} minLength="6" required autoComplete={login ? 'current-password' : 'new-password'} placeholder="Хамгийн багадаа 6 тэмдэгт" value={password} onChange={e => setPassword(e.target.value)} />
              <button type="button" className="eye" aria-label={show ? 'Нууц үг нуух' : 'Нууц үг харах'} onClick={() => setShow(v => !v)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></label>
            <button className="btn primary full" disabled={busy}>{busy ? 'Түр хүлээнэ үү...' : login ? 'Нэвтрэх' : 'Бүртгэл үүсгэх'}</button>
          </form>
          {message && <p className={ok ? 'form-message' : 'error auth-error'} role="status">{message}</p>}
          <button type="button" className="text-button" onClick={() => switchMode(login ? 'signup' : 'login')}>{login ? 'Шинэ хэрэглэгч үү? Бүртгүүлэх' : 'Бүртгэлтэй юу? Нэвтрэх'}</button>
        </div>
      </section>
    </main>
  )
}
