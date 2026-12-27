import { useState } from 'react'
import { supabase } from './supabase.js'
import { weakFlag } from './weakFlag.js'
import { passwordProblem } from './passwordRules.js'
import FridoNavigatorLogo from './shell/FridoNavigatorLogo.jsx'

const BackLink = ({ onClick }) => (
  <button onClick={onClick} style={{ background: 'none', border: 'none', color: '#6E6858', fontSize: 13, cursor: 'pointer', fontWeight: 600, marginBottom: 24, padding: 0 }}>← Back to sign in</button>
)

async function callAuthAdmin(body) {
  const r = await fetch(`${import.meta.env.VITE_API_URL || ''}/api/auth-admin`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (r.status === 429) throw new Error(j.error || 'Too many attempts. Try again in a minute.')
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Try again.')
  return j
}

// ── Forgot Password: email → OTP → new password (x2) ─────────────────────────
function ForgotPassword({ prefillEmail, onBack }) {
  const [step, setStep] = useState('email') // 'email' | 'otp' | 'newpass'
  const [email, setEmail] = useState(prefillEmail || '')
  const [otp, setOtp] = useState('')
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)

  async function requestOtp(e) {
    e.preventDefault()
    if (!email.trim()) { setErr('Enter your email.'); return }
    setLoading(true); setErr('')
    try {
      await callAuthAdmin({ action: 'request_otp', email: email.trim().toLowerCase() })
      setStep('otp')
    } catch (e2) { setErr(e2.message) }
    setLoading(false)
  }

  async function verifyOtp(e) {
    e.preventDefault()
    if (!/^\d{6}$/.test(otp.trim())) { setErr('Enter the 6-digit code.'); return }
    setLoading(true); setErr('')
    try {
      await callAuthAdmin({ action: 'verify_otp', email: email.trim().toLowerCase(), otp: otp.trim() })
      setStep('newpass')
    } catch (e2) { setErr(e2.message) }
    setLoading(false)
  }

  async function setNewPassword(e) {
    e.preventDefault()
    if (pw1 !== pw2) { setErr('The two passwords do not match.'); return }
    const bad = passwordProblem(pw1)
    if (bad) { setErr(bad); return }
    setLoading(true); setErr('')
    try {
      await callAuthAdmin({ action: 'reset_with_otp', email: email.trim().toLowerCase(), otp: otp.trim(), new_password: pw1 })
      setDone(true)
    } catch (e2) { setErr(e2.message) }
    setLoading(false)
  }

  if (done) return (
    <div>
      <BackLink onClick={onBack} />
      <div className="eyebrow">Reset password</div>
      <h2>Password updated!</h2>
      <p className="sub">You can now sign in with your new password.</p>
      <button type="button" className="btn-signin" onClick={onBack}>Back to sign in</button>
    </div>
  )

  if (step === 'otp') return (
    <div>
      <BackLink onClick={() => { setStep('email'); setErr('') }} />
      <div className="eyebrow">Reset password</div>
      <h2>Enter the code</h2>
      <p className="sub">We sent a 6-digit code to <strong>{email.trim().toLowerCase()}</strong>. It expires in 10 minutes.</p>
      {err && <div className="alert-error">{err}</div>}
      <form onSubmit={verifyOtp}>
        <div className="field">
          <label>6-digit code</label>
          <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder="123456" value={otp}
            onChange={e => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setErr('') }} autoFocus
            style={{ letterSpacing: '6px', fontSize: 18, textAlign: 'center' }} />
        </div>
        <button type="submit" className="btn-signin" style={{ opacity: loading ? 0.7 : 1 }} disabled={loading}>{loading ? 'Checking…' : 'Verify code'}</button>
      </form>
      <p className="footer-note">
        <a href="#" onClick={e => { e.preventDefault(); setOtp(''); requestOtp(e) }}>Resend code</a>
      </p>
    </div>
  )

  if (step === 'newpass') return (
    <div>
      <BackLink onClick={() => { setStep('otp'); setErr('') }} />
      <div className="eyebrow">Reset password</div>
      <h2>Set a new password</h2>
      <p className="sub">Enter your new password twice to confirm it.</p>
      {err && <div className="alert-error">{err}</div>}
      <form onSubmit={setNewPassword}>
        <div className="field">
          <label>New password</label>
          <input type="password" placeholder="••••••••" value={pw1} onChange={e => { setPw1(e.target.value); setErr('') }} autoFocus autoComplete="new-password" />
        </div>
        <div className="field">
          <label>Confirm new password</label>
          <input type="password" placeholder="••••••••" value={pw2} onChange={e => { setPw2(e.target.value); setErr('') }} autoComplete="new-password" />
        </div>
        <button type="submit" className="btn-signin" style={{ opacity: loading ? 0.7 : 1 }} disabled={loading}>{loading ? 'Saving…' : 'Update password'}</button>
      </form>
    </div>
  )

  return (
    <div>
      <BackLink onClick={onBack} />
      <div className="eyebrow">Reset password</div>
      <h2>Forgot your password?</h2>
      <p className="sub">Enter your work email and we'll send you a one-time code.</p>
      {err && <div className="alert-error">{err}</div>}
      <form onSubmit={requestOtp}>
        <div className="field">
          <label>Work email</label>
          <input type="email" placeholder="you@myfrido.com" value={email} onChange={e => { setEmail(e.target.value); setErr('') }} autoFocus />
        </div>
        <button type="submit" className="btn-signin" style={{ opacity: loading ? 0.7 : 1 }} disabled={loading}>{loading ? 'Sending…' : 'Send code'}</button>
      </form>
    </div>
  )
}

// ── Main Login Page ───────────────────────────────────────────────────────────
// Phones: when a field gets focus (keyboard opening), bring the Sign in button into view.
const keepSignInVisible = () => { if (window.innerWidth < 1024) setTimeout(() => document.querySelector('.btn-signin')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 350) }

export default function LoginPage({ onLogin, kickedOut }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [emailErr, setEmailErr] = useState('')
  const [passErr, setPassErr] = useState('')
  const [globalErr, setGlobalErr] = useState('')
  const [forgotMode, setForgotMode] = useState(false)

  async function handleLogin(e) {
    e.preventDefault()
    const eOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    const pOk = password.length >= 1
    setEmailErr(eOk ? '' : 'Enter a valid email address.')
    setPassErr(pOk ? '' : 'Enter your password.')
    if (!eOk || !pOk) return

    setLoading(true)
    setGlobalErr('')

    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (error) {
      // Same call; only the message differs when the server can't be reached at all.
      const offline = !error.status || /fetch|network|load failed/i.test(error.message || '')
      setGlobalErr(offline ? "Can't reach the server. Check your connection and try again." : 'Incorrect email or password.')
      setLoading(false)
      return
    }

    // Check if user is active
    const { data: profile } = await supabase.from('user_profiles').select('is_active').eq('user_id', data.user.id).single()
    if (profile && !profile.is_active) {
      await supabase.auth.signOut()
      setGlobalErr('Your account has been revoked. Contact your admin.')
      setLoading(false)
      return
    }

    // Supabase says so in the sign-in response when the password no longer meets the current rules. Flag the
    // profile (the admin's Users list shows it, the app shows the "set a stronger password" screen). If the
    // flag columns are not there yet the update fails quietly and nothing changes.
    if (data.weakPassword) await weakFlag('flag', undefined, data.session.access_token)

    // Log login activity
    await supabase.from('login_activity').insert({ user_id: data.user.id, action: 'login' })

    // Single-session enforcement: stamp this session as the only valid one.
    // Any other device already logged in as this user will be kicked out on their next check.
    const sessionId = data.session.access_token.slice(-16)
    await supabase.from('user_profiles').update({ active_session_id: sessionId }).eq('user_id', data.user.id)

    setLoading(false)
    onLogin(data.session)
  }

  return (
    <div className="login-page">
      <div className="login-card">
      {/* Left brand panel */}
      <div className="panel-brand">
        <svg className="chart-deco" viewBox="0 0 720 900" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="terrainBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#081210" />
              <stop offset="45%" stopColor="#102419" />
              <stop offset="100%" stopColor="#1C3D28" />
            </linearGradient>
            <radialGradient id="terrainGlow" cx="50%" cy="94%" r="60%">
              <stop offset="0%" stopColor="#4FDB9B" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#2E9C6B" stopOpacity="0.09" />
              <stop offset="100%" stopColor="#2E9C6B" stopOpacity="0" />
            </radialGradient>
            <filter id="starGlow" x="-300%" y="-300%" width="700%" height="700%">
              <feGaussianBlur stdDeviation="1.6" />
            </filter>
          </defs>
          <rect x="0" y="0" width="720" height="900" fill="url(#terrainBg)" />
          <rect x="0" y="0" width="720" height="900" fill="url(#terrainGlow)" />
          <g>
            <path d="M -20.0 629.7 Q 9.2 632.2 23.8 634.9 Q 38.5 637.5 53.1 641.3 Q 67.7 645.1 82.3 649.2 Q 96.9 653.2 111.5 656.2 Q 126.2 659.3 140.8 660.5 Q 155.4 661.6 170.0 660.5 Q 184.6 659.4 199.2 656.3 Q 213.8 653.2 228.5 649.2 Q 243.1 645.1 257.7 641.3 Q 272.3 637.5 286.9 634.7 Q 301.5 632.0 316.2 630.7 Q 330.8 629.5 345.4 629.3 Q 360.0 629.2 374.6 629.6 Q 389.2 630.0 403.8 630.2 Q 418.5 630.4 433.1 630.2 Q 447.7 629.9 462.3 629.4 Q 476.9 628.9 491.5 628.7 Q 506.2 628.6 520.8 629.6 Q 535.4 630.5 550.0 633.0 Q 564.6 635.5 579.2 639.2 Q 593.8 643.0 608.5 647.1 Q 623.1 651.3 637.7 654.7 Q 652.3 658.2 666.9 659.8 Q 681.5 661.5 696.2 660.9 Q 710.8 660.2 725.4 657.6 L 740.0 654.9" fill="none" stroke="#3E8A61" strokeOpacity="0.30" strokeWidth="1.00" />
            <path d="M -20.0 679.8 Q 9.2 677.6 23.8 675.9 Q 38.5 674.2 53.1 672.6 Q 67.7 671.1 82.3 670.4 Q 96.9 669.7 111.5 670.4 Q 126.2 671.2 140.8 673.5 Q 155.4 675.8 170.0 679.3 Q 184.6 682.8 199.2 686.6 Q 213.8 690.5 228.5 693.8 Q 243.1 697.0 257.7 699.0 Q 272.3 700.9 286.9 701.1 Q 301.5 701.3 316.2 700.0 Q 330.8 698.7 345.4 696.4 Q 360.0 694.1 374.6 691.7 Q 389.2 689.3 403.8 687.6 Q 418.5 685.8 433.1 685.0 Q 447.7 684.3 462.3 684.4 Q 476.9 684.6 491.5 685.2 Q 506.2 685.8 520.8 686.2 Q 535.4 686.6 550.0 686.1 Q 564.6 685.6 579.2 683.9 Q 593.8 682.3 608.5 679.8 Q 623.1 677.2 637.7 674.4 Q 652.3 671.6 666.9 669.3 Q 681.5 667.1 696.2 666.2 Q 710.8 665.3 725.4 666.1 L 740.0 666.9" fill="none" stroke="#0E2118" strokeOpacity="0.35" strokeWidth="1.00" />
            <path d="M -20.0 725.0 Q 9.2 729.8 23.8 733.6 Q 38.5 737.4 53.1 741.5 Q 67.7 745.6 82.3 748.2 Q 96.9 750.8 111.5 750.7 Q 126.2 750.6 140.8 747.6 Q 155.4 744.5 170.0 739.5 Q 184.6 734.6 199.2 729.5 Q 213.8 724.5 228.5 721.0 Q 243.1 717.5 257.7 716.1 Q 272.3 714.8 286.9 715.1 Q 301.5 715.3 316.2 716.1 Q 330.8 716.8 345.4 716.9 Q 360.0 717.0 374.6 716.4 Q 389.2 715.7 403.8 715.1 Q 418.5 714.5 433.1 715.2 Q 447.7 716.0 462.3 718.8 Q 476.9 721.6 491.5 726.3 Q 506.2 731.1 520.8 736.3 Q 535.4 741.5 550.0 745.3 Q 564.6 749.2 579.2 750.3 Q 593.8 751.4 608.5 749.6 Q 623.1 747.7 637.7 744.0 Q 652.3 740.2 666.9 736.2 Q 681.5 732.2 696.2 729.3 Q 710.8 726.4 725.4 725.0 L 740.0 723.6" fill="none" stroke="#3E8A61" strokeOpacity="0.30" strokeWidth="1.00" />
            <path d="M -20.0 778.7 Q 9.2 776.8 23.8 775.9 Q 38.5 774.9 53.1 773.9 Q 67.7 772.9 82.3 771.8 Q 96.9 770.7 111.5 769.4 Q 126.2 768.1 140.8 766.7 Q 155.4 765.3 170.0 764.0 Q 184.6 762.7 199.2 761.8 Q 213.8 761.0 228.5 760.9 Q 243.1 760.9 257.7 762.0 Q 272.3 763.0 286.9 765.2 Q 301.5 767.3 316.2 770.2 Q 330.8 773.2 345.4 776.4 Q 360.0 779.5 374.6 782.3 Q 389.2 785.0 403.8 786.6 Q 418.5 788.1 433.1 788.1 Q 447.7 788.1 462.3 786.4 Q 476.9 784.7 491.5 781.6 Q 506.2 778.5 520.8 774.7 Q 535.4 770.9 550.0 767.2 Q 564.6 763.6 579.2 760.8 Q 593.8 758.1 608.5 756.8 Q 623.1 755.6 637.7 756.1 Q 652.3 756.5 666.9 758.5 Q 681.5 760.4 696.2 763.3 Q 710.8 766.2 725.4 769.4 L 740.0 772.5" fill="none" stroke="#0E2118" strokeOpacity="0.35" strokeWidth="1.00" />
            <path d="M -20.0 819.2 Q 9.2 812.9 23.8 808.9 Q 38.5 804.9 53.1 801.3 Q 67.7 797.7 82.3 795.9 Q 96.9 794.2 111.5 795.2 Q 126.2 796.3 140.8 799.9 Q 155.4 803.5 170.0 808.4 Q 184.6 813.3 199.2 817.9 Q 213.8 822.6 228.5 825.5 Q 243.1 828.5 257.7 829.4 Q 272.3 830.3 286.9 829.7 Q 301.5 829.1 316.2 828.0 Q 330.8 826.9 345.4 826.1 Q 360.0 825.4 374.6 825.2 Q 389.2 824.9 403.8 824.6 Q 418.5 824.3 433.1 823.0 Q 447.7 821.7 462.3 818.9 Q 476.9 816.0 491.5 812.0 Q 506.2 807.9 520.8 803.9 Q 535.4 799.8 550.0 797.2 Q 564.6 794.6 579.2 794.7 Q 593.8 794.7 608.5 797.5 Q 623.1 800.3 637.7 804.9 Q 652.3 809.5 666.9 814.3 Q 681.5 819.1 696.2 822.6 Q 710.8 826.1 725.4 827.6 L 740.0 829.1" fill="none" stroke="#3E8A61" strokeOpacity="0.30" strokeWidth="1.00" />
            <path d="M -20.0 846.4 Q 9.2 847.7 23.8 848.8 Q 38.5 849.8 53.1 851.0 Q 67.7 852.1 82.3 853.5 Q 96.9 854.8 111.5 856.6 Q 126.2 858.4 140.8 860.8 Q 155.4 863.1 170.0 866.0 Q 184.6 868.9 199.2 871.8 Q 213.8 874.6 228.5 876.6 Q 243.1 878.5 257.7 878.6 Q 272.3 878.7 286.9 876.6 Q 301.5 874.4 316.2 870.1 Q 330.8 865.9 345.4 860.4 Q 360.0 855.0 374.6 849.8 Q 389.2 844.6 403.8 841.1 Q 418.5 837.6 433.1 836.8 Q 447.7 836.0 462.3 838.1 Q 476.9 840.3 491.5 844.7 Q 506.2 849.2 520.8 854.6 Q 535.4 860.1 550.0 865.1 Q 564.6 870.0 579.2 873.3 Q 593.8 876.6 608.5 877.7 Q 623.1 878.7 637.7 877.7 Q 652.3 876.7 666.9 874.4 Q 681.5 872.0 696.2 869.2 Q 710.8 866.4 725.4 863.8 L 740.0 861.2" fill="none" stroke="#0E2118" strokeOpacity="0.35" strokeWidth="1.00" />
          </g>
          <g>
            <circle cx="446.0" cy="470.2" r="3.5" fill="#CFFFE6" opacity="0.25" filter="url(#starGlow)" /><circle cx="446.0" cy="470.2" r="1.60" fill="#EFFFF6" opacity="0.82" />
            <circle cx="527.9" cy="574.9" r="1.8" fill="#CFFFE6" opacity="0.17" filter="url(#starGlow)" /><circle cx="527.9" cy="574.9" r="0.83" fill="#EFFFF6" opacity="0.58" />
            <circle cx="670.3" cy="416.4" r="3.7" fill="#CFFFE6" opacity="0.12" filter="url(#starGlow)" /><circle cx="670.3" cy="416.4" r="1.70" fill="#EFFFF6" opacity="0.41" />
            <circle cx="338.3" cy="183.0" r="3.0" fill="#CFFFE6" opacity="0.19" filter="url(#starGlow)" /><circle cx="338.3" cy="183.0" r="1.34" fill="#EFFFF6" opacity="0.64" />
            <circle cx="19.2" cy="165.7" r="2.4" fill="#CFFFE6" opacity="0.24" filter="url(#starGlow)" /><circle cx="19.2" cy="165.7" r="1.08" fill="#EFFFF6" opacity="0.81" />
            <circle cx="546.0" cy="132.6" r="3.5" fill="#CFFFE6" opacity="0.13" filter="url(#starGlow)" /><circle cx="546.0" cy="132.6" r="1.60" fill="#EFFFF6" opacity="0.42" />
            <circle cx="442.2" cy="113.5" r="1.8" fill="#CFFFE6" opacity="0.24" filter="url(#starGlow)" /><circle cx="442.2" cy="113.5" r="0.80" fill="#EFFFF6" opacity="0.79" />
            <circle cx="156.6" cy="165.0" r="3.9" fill="#CFFFE6" opacity="0.24" filter="url(#starGlow)" /><circle cx="156.6" cy="165.0" r="1.78" fill="#EFFFF6" opacity="0.79" />
            <circle cx="212.5" cy="597.7" r="2.9" fill="#CFFFE6" opacity="0.21" filter="url(#starGlow)" /><circle cx="212.5" cy="597.7" r="1.34" fill="#EFFFF6" opacity="0.69" />
            <circle cx="153.3" cy="585.8" r="3.3" fill="#CFFFE6" opacity="0.25" filter="url(#starGlow)" /><circle cx="153.3" cy="585.8" r="1.49" fill="#EFFFF6" opacity="0.83" />
            <circle cx="635.6" cy="213.3" r="2.6" fill="#CFFFE6" opacity="0.13" filter="url(#starGlow)" /><circle cx="635.6" cy="213.3" r="1.16" fill="#EFFFF6" opacity="0.43" />
            <circle cx="112.0" cy="77.8" r="2.4" fill="#CFFFE6" opacity="0.20" filter="url(#starGlow)" /><circle cx="112.0" cy="77.8" r="1.10" fill="#EFFFF6" opacity="0.65" />
            <circle cx="12.4" cy="433.2" r="2.5" fill="#CFFFE6" opacity="0.15" filter="url(#starGlow)" /><circle cx="12.4" cy="433.2" r="1.14" fill="#EFFFF6" opacity="0.50" />
            <circle cx="583.0" cy="318.8" r="2.5" fill="#CFFFE6" opacity="0.18" filter="url(#starGlow)" /><circle cx="583.0" cy="318.8" r="1.12" fill="#EFFFF6" opacity="0.59" />
            <circle cx="503.3" cy="73.1" r="3.9" fill="#CFFFE6" opacity="0.11" filter="url(#starGlow)" /><circle cx="503.3" cy="73.1" r="1.78" fill="#EFFFF6" opacity="0.36" />
            <circle cx="534.9" cy="530.0" r="1.8" fill="#CFFFE6" opacity="0.22" filter="url(#starGlow)" /><circle cx="534.9" cy="530.0" r="0.82" fill="#EFFFF6" opacity="0.74" />
          </g>
        </svg>

        <div className="brand-hero">
          <div className="brand-mark">
            <FridoNavigatorLogo variant="dark" height={160 / (162 / 64)} />
          </div>
          <div className="brand-copy">
            <h1>Navigate through&nbsp;the&nbsp;insights.</h1>
            <p>Bringing data together to uncover insights and drive smarter decisions.</p>
          </div>
        </div>
        <div className="brand-footer">© 2026 Frido Navigator</div>
      </div>

      {/* Right form panel */}
      <div className="panel-form">
        <div className="form-card">
          {forgotMode ? (
            <ForgotPassword prefillEmail={email} onBack={() => setForgotMode(false)} />
          ) : (
            <>
              <div className="mobile-logo">
                <FridoNavigatorLogo height={160 / (162 / 64)} />
              </div>
              <div className="eyebrow">Welcome back</div>
              <h2>Sign in to Navigator</h2>
              <p className="sub">Enter your credentials to access the dashboard.</p>

              {kickedOut && (
                <div className="alert-error err-top" role="alert" style={{ background: '#FFF5E6', borderColor: '#F5A623', color: '#7A4F00' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                  You were signed out because your account was opened on another device.
                </div>
              )}

              {globalErr && (
                <div className="alert-error err-top" role="alert">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
                  {globalErr}
                </div>
              )}

              <form onSubmit={handleLogin} noValidate>
                <div className="field">
                  <label htmlFor="email">Email address</label>
                  <input type="email" id="email" name="email" placeholder="you@myfrido.com" inputMode="email" autoCapitalize="none" spellCheck={false}
                    className={emailErr ? 'has-error' : ''} onFocus={keepSignInVisible}
                    value={email} onChange={e => { setEmail(e.target.value); setEmailErr('') }} autoComplete="email" />
                  {emailErr && <span style={{ fontSize: 12, color: '#C85C4A', marginTop: 4, display: 'block' }}>{emailErr}</span>}
                </div>

                <div className="field">
                  <label htmlFor="password">Password</label>
                  <div className="password-wrap">
                    <input type={showPass ? 'text' : 'password'} id="password" name="password" placeholder="••••••••"
                      className={passErr ? 'has-error' : ''} onFocus={keepSignInVisible}
                      value={password} onChange={e => { setPassword(e.target.value); setPassErr('') }}
                      autoComplete="current-password" />
                    <span className="toggle-eye" onClick={() => setShowPass(v => !v)}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" /><circle cx="12" cy="12" r="3" /></svg>
                    </span>
                  </div>
                  {passErr && <span style={{ fontSize: 12, color: '#C85C4A', marginTop: 4, display: 'block' }}>{passErr}</span>}
                </div>

                <div className="row-between">
                  <label className="remember">
                    <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember me
                  </label>
                  <a className="forgot" href="#" onClick={e => { e.preventDefault(); setGlobalErr(''); setForgotMode(true) }}>Forgot password?</a>
                </div>

                <button type="submit" className="btn-signin" style={{ opacity: loading ? 0.7 : 1 }} disabled={loading}>
                  {loading ? 'Signing in…' : 'Sign in'}
                </button>
                {/* Phones: the same message under the form, next to the button */}
                {globalErr && <div className="alert-error err-bottom" role="alert">{globalErr}</div>}
              </form>
              <p className="footer-note">Need access? <a href="mailto:suraj.s@myfrido.com?subject=Request%20access%20to%20Navigator">Contact the team</a></p>
            </>
          )}
        </div>
      </div>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap');
        * { box-sizing: border-box; }
        .login-page {
          display: flex; min-height: var(--app-h); width: 100%;
          font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          background: #F0EDE6; align-items: center; justify-content: center; padding: 32px 16px;
        }
        .login-card {
          display: flex; width: 100%; max-width: 900px; min-height: 560px;
          border-radius: 20px; overflow: hidden;
          box-shadow: 0 8px 48px rgba(0,0,0,0.18);
        }
        .panel-brand {
          flex: 0 0 50%; position: relative; overflow: hidden;
          background: #0A1712; padding: 48px 52px;
          display: flex; flex-direction: column;
        }
        .chart-deco { position: absolute; inset: 0; z-index: 0; pointer-events: none; }
        .brand-hero {
          position: relative; z-index: 1; flex: 1;
          display: flex; flex-direction: column; justify-content: center; gap: 20px; max-width: 420px;
        }
        .brand-mark { position: relative; z-index: 1; }
        .brand-mark svg { width: 160px !important; height: auto; display: block; }
        .brand-copy { position: relative; z-index: 1; }
        .brand-copy h1 {
          font-size: 28px; font-weight: 600; color: #F5F1E8;
          line-height: 1.2; letter-spacing: -0.01em; margin: 0 0 10px;
        }
        .brand-copy p { font-size: 13px; color: rgba(245,241,232,0.72); line-height: 1.6; margin: 0; }
        .brand-footer { position: relative; z-index: 1; font-size: 12px; color: rgba(245,241,232,0.42); letter-spacing: 0.02em; }
        .panel-form {
          flex: 1; display: flex; align-items: center; justify-content: center;
          background: #FFFFFF; padding: 48px 40px;
        }
        .form-card { width: 100%; max-width: 388px; }
        .eyebrow {
          font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
          text-transform: uppercase; color: #C97F00; margin: 0 0 12px;
        }
        .form-card h2 { font-size: 24px; font-weight: 600; color: #2B2A22; margin: 0 0 7px; letter-spacing: -0.01em; }
        .form-card .sub { font-size: 13px; color: #6E6858; line-height: 1.55; margin: 0 0 28px; }
        .field { margin-bottom: 16px; }
        .field label { display: block; font-size: 12px; font-weight: 600; color: #4A473C; margin-bottom: 6px; }
        .field input {
          width: 100%; padding: 10px 13px; font-size: 13px; color: #2B2A22;
          background: #FBF9F3; border: 1px solid #E4DFCE; border-radius: 8px; font-family: inherit;
        }
        .field input::placeholder { color: #A9A28C; }
        .field input:focus { outline: none; border-color: #C97F00; box-shadow: 0 0 0 3px rgba(201,127,0,0.12); }
        .password-wrap { position: relative; }
        .password-wrap input { padding-right: 42px; }
        .toggle-eye {
          position: absolute; right: 12px; top: 50%; transform: translateY(-50%);
          display: flex; color: #948E7B; cursor: pointer;
        }
        .field input.has-error { border-color: #C85C4A; background: #FDF6F4; }
        .alert-error {
          display: flex; align-items: flex-start; gap: 10px;
          background: #FBEEEC; border: 1px solid #F0D2CC; border-radius: 8px;
          padding: 12px 14px; margin: 0 0 22px; font-size: 13.5px; color: #A6412F; line-height: 1.5;
        }
        .alert-error svg { flex-shrink: 0; margin-top: 1px; color: #C85C4A; }
        .row-between {
          display: flex; align-items: center; justify-content: space-between;
          margin: 4px 0 22px; font-size: 12px;
        }
        .remember { display: flex; align-items: center; gap: 7px; color: #6E6858; }
        .remember input { accent-color: #2F6A45; width: 13px; height: 13px; }
        .forgot { color: #2F6A45; font-weight: 600; text-decoration: none; }
        .btn-signin {
          width: 100%; padding: 11px 0; background: #1C3D28; color: #FFFFFF;
          font-size: 13.5px; font-weight: 600; letter-spacing: 0.01em;
          border: none; border-radius: 8px; font-family: inherit; cursor: pointer;
        }
        .btn-signin:hover { background: #142E1E; }
        .footer-note { margin: 20px 0 0; text-align: center; font-size: 12px; color: #948E7B; }
        .footer-note a { color: #2F6A45; font-weight: 600; text-decoration: none; }
        .mobile-logo { display: none; }
        .err-bottom { display: none; }
        /* Phones and tablets (< 1024px): full screen, no floating card. A short dark-green band (the
           MobilePageHeader gradient) with the light logo, the form on white below. Laptop unchanged. */
        @media (max-width: 1023px) {
          .login-page { padding: 0; align-items: stretch; background: #fff; }
          .login-card { flex-direction: column; max-width: none; min-height: var(--app-h); border-radius: 0; box-shadow: none; }
          .panel-brand { flex: 0 0 auto; padding: calc(18px + env(safe-area-inset-top)) 20px 18px; background: linear-gradient(180deg,#0f2a1d,#1c4630); }
          .chart-deco, .brand-copy, .brand-footer { display: none; }
          .brand-hero { gap: 0; }
          .brand-mark svg { width: 132px !important; }
          .panel-form { flex: 1; align-items: flex-start; padding: 28px 20px calc(24px + env(safe-area-inset-bottom)); }
          .form-card { max-width: 440px; margin: 0 auto; }
          .mobile-logo { display: none; }
          .eyebrow { color: #5f8f75; }
          .form-card .sub { margin-bottom: 22px; }
          .field input { font-size: 16px; min-height: 46px; }
          .btn-signin { min-height: 48px; font-size: 15px; }
          .remember input { width: 16px; height: 16px; }
          .row-between { font-size: 13px; }
          .footer-note { font-size: 13px; }
          .err-top { display: none; }
          .err-bottom { display: block; margin: 14px 0 0; }
        }
      `}</style>
    </div>
  )
}

const s = {
  errorBox: {},
  backBtn: { background: 'none', border: 'none', color: '#6E6858', fontSize: 13, cursor: 'pointer', fontWeight: 600, marginBottom: 24, padding: 0 },
  eyebrow: {},
  h2: {},
  sub: {},
  form: { display: 'flex', flexDirection: 'column' },
  field: {},
  label: {},
  input: {},
  inputErr: {},
  err: { fontSize: 12, color: '#C85C4A', marginTop: 4, display: 'block' },
  btn: { width: '100%', padding: '13px 0', background: '#1C3D28', color: '#FFFFFF', fontSize: 15, fontWeight: 600, border: 'none', borderRadius: 8, fontFamily: 'inherit', cursor: 'pointer' },
}
