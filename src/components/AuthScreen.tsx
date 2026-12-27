import React, { useState } from 'react';
import { Eye, EyeOff, Globe, ShieldCheck, Video, Users, Gift } from 'lucide-react';
import { EDITORIAL_IMAGES } from '../lib/catalog';
import { useApp } from '../contexts/AppContext';
import type { LanguageCode } from '../lib/types';

export function AuthScreen() {
  const { signInGoogle, signInEmail, signUpEmail, resetPassword, language, setLanguage, t } =
    useApp();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInEmail(email.trim(), password);
      } else if (mode === 'register') {
        await signUpEmail(email.trim(), password);
      } else {
        await resetPassword(email.trim());
        setMode('login');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top 3-zone bar */}
      <header className="w-full max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-2xl font-bold tracking-tight bg-gradient-to-r from-blue-800 via-purple-700 to-pink-600 bg-clip-text text-transparent whitespace-nowrap shrink-0">
          HUMSAFAR
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Video Calls
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Live Rooms
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Matching
          </a>
          <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
            Creator Earnings
          </a>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <Globe className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <select
            aria-label="Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value as LanguageCode)}
            className="text-sm font-medium bg-transparent text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="en">English</option>
            <option value="ur">اردو</option>
            <option value="ur-Latn">Roman Urdu</option>
          </select>
        </div>
      </header>

      {/* Main Split Hero */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Visual Showcase */}
        <section className="lg:col-span-7 relative rounded-3xl overflow-hidden min-h-[380px] lg:min-h-[580px] bg-slate-950 flex flex-col justify-end">
          <img
            src={EDITORIAL_IMAGES.hero}
            alt="Global friends connecting on HUMSAFAR"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/15" />

          <div className="relative z-10 p-8 lg:p-10 text-white max-w-2xl">
            <h1
              className="font-display text-3xl sm:text-5xl font-bold leading-tight tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Meaningful connections across borders, live in real time.
            </h1>
            <p className="mt-4 text-base text-slate-200 max-w-xl leading-relaxed">
              {t.tagline}. Meet verified adults worldwide through two-way video calls, multi-seat
              live audio lounges, real-time messaging, and animated virtual gifts.
            </p>

            {/* Editorial host portrait row */}
            <div className="mt-6 flex items-center gap-3">
              <div className="flex -space-x-2.5">
                {EDITORIAL_IMAGES.portraits.map((src, idx) => (
                  <img
                    key={src}
                    src={src}
                    alt={`Community member ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover ring-2 ring-slate-950/80"
                  />
                ))}
              </div>
              <span className="text-xs text-slate-200">
                18+ verified community · English, Urdu &amp; Roman Urdu
              </span>
            </div>
          </div>
        </section>

        {/* Right Sign-In Card */}
        <section className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 p-8 lg:p-10 flex flex-col justify-center">
          <h2 className="font-display text-2xl font-semibold text-slate-900">
            {mode === 'login'
              ? 'Welcome to HUMSAFAR'
              : mode === 'register'
              ? t.createAccount
              : t.forgotPassword}
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            {mode === 'login'
              ? 'Sign in securely to access live rooms, matches, and video calls.'
              : mode === 'register'
              ? 'Create your account with email or continue instantly with Google.'
              : 'Enter your email address and we will send a password reset link.'}
          </p>

          {/* Real Google OAuth Button */}
          <button
            type="button"
            onClick={() => signInGoogle()}
            className="mt-6 w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.99] transition-all flex items-center justify-center gap-3 text-sm font-semibold text-slate-800 cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            {t.signInGoogle}
          </button>

          <div className="my-6 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-200" />
            <span>or use email</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="auth-email">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5" htmlFor="auth-pwd">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-pwd"
                    type={showPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full h-11 px-3.5 pr-11 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                  />
                  <button
                    type="button"
                    aria-label={showPwd ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-blue-700 via-purple-700 to-pink-600 text-white text-sm font-semibold hover:opacity-95 active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
            >
              {busy
                ? 'Please wait...'
                : mode === 'login'
                ? t.signInEmail
                : mode === 'register'
                ? t.createAccount
                : 'Send Reset Link'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            {mode === 'login' ? (
              <>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Create an account
                </button>
                <button
                  type="button"
                  onClick={() => setMode('reset')}
                  className="text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {t.forgotPassword}?
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="font-medium text-blue-700 hover:underline cursor-pointer"
              >
                Back to sign in
              </button>
            )}
          </div>

          <p className="mt-6 pt-5 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {t.ageRestrictionNotice} Email/Password sign-in requires enabling the Email provider
              in Firebase Console; Google Sign-In works immediately.
            </span>
          </p>
        </section>
      </main>

      {/* Feature Summary Strip */}
      <section
        id="features"
        className="w-full max-w-7xl mx-auto px-6 py-8 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-3 gap-6"
      >
        <div className="flex items-start gap-3">
          <Video className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Real WebRTC Video Calls</h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Two-way peer-to-peer audio and video calling with camera switch, mute controls, call
              duration tracking, and call history.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Users className="w-5 h-5 text-purple-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Multi-Seat Live Rooms</h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Public and password-protected live lounges with speaker seats, moderation tools,
              live chat, and floating emoji reactions.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Gift className="w-5 h-5 text-pink-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Virtual Gifts &amp; Earnings</h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Animated 3D-style gifts with synthesized sound effects, atomic wallet transfers,
              commission-aware host ledgers, and payout review.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
