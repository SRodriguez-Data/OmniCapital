'use client';

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ChevronRight, Loader2 } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { useLanguage } from '../context/LanguageContext';
import { LogoMarca, LogoNombre } from '../components/Logo';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const router = useRouter();
  const { refreshPortfolio, resetPortfolio } = usePortfolio();
  const { t, language, toggleLanguage } = useLanguage();
  const [mostrar, setMostrar] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      if (localStorage.getItem('isDemo') === 'true' || localStorage.getItem('isCartolaMode') === 'true') {
        router.push('/');
        return;
      }
      // "Crear cuenta" en la portada llega con ?registro: el formulario abre en modo registro
      // eslint-disable-next-line react-hooks/set-state-in-effect -- la URL solo se lee en el cliente, tras hidratar
      if (new URLSearchParams(window.location.search).has('registro')) setIsSignUp(true);
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        router.push('/');
      }
    });
  }, [router]);

  const handleDemoLogin = async () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('isCartolaMode');
      localStorage.setItem('isDemo', 'true');
      resetPortfolio();
      await refreshPortfolio();
      router.push('/');
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg('');

    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setErrorMsg(t('login.email_confirmation'));
        setIsSignUp(false);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (typeof window !== 'undefined') {
          localStorage.removeItem('isDemo');
          localStorage.removeItem('isCartolaMode');
          localStorage.removeItem('cartolaItems');
        }

        resetPortfolio();
        await refreshPortfolio();

        router.push('/');
      }
    } catch (error: unknown) {
      setErrorMsg((error instanceof Error && error.message) || t('login.error_auth'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="acceso bg-zinc-100 dark:bg-[#09090b] text-zinc-950 dark:text-zinc-50 font-sans">
      <nav className="flex w-full max-w-md items-center justify-between text-sm font-medium" aria-label={language === 'es' ? 'Acceso' : 'Access'}>
        <Link href="/" className="inline-flex items-center gap-2 min-h-11">
          <ArrowLeft size={18} />
          {language === 'es' ? 'Volver al inicio' : 'Back to home'}
        </Link>
        <button onClick={toggleLanguage} className="min-h-11 min-w-11 font-bold" aria-label={language === 'es' ? 'Cambiar a inglés' : 'Switch to Spanish'}>
          {language.toUpperCase()}
        </button>
      </nav>
      <section className="my-auto w-full max-w-md rounded-3xl bg-white dark:bg-[#18181b] border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <header className="px-5 pt-6 sm:px-8 sm:pt-8">
          <div className="flex items-center gap-2">
            <LogoMarca className="h-9 w-9" />
            <LogoNombre className="text-2xl" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">
            {isSignUp ? (language === 'es' ? 'Crear cuenta' : 'Create account') : (language === 'es' ? 'Iniciar sesión' : 'Sign in')}
          </h1>
        </header>
        <form onSubmit={handleAuth} className="p-5 sm:p-8 space-y-4">
          <AnimatePresence initial={false}>
            {errorMsg && (
              <motion.div
                key="error"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto', x: [0, -8, 8, -4, 4, 0] }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.35 }}
                role="alert" className="overflow-hidden"
              >
                <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 p-3 rounded-lg text-sm font-mono border border-red-200 dark:border-red-900/50">
                  {errorMsg}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-4">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-zinc-700 dark:text-zinc-200 mb-1.5">
                {t('auth.email')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Mail className="h-4 w-4 text-zinc-400 dark:text-[#71717a]" />
                </div>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2.5 bg-zinc-50 dark:bg-[#09090b] border border-zinc-200 dark:border-[#27272a] rounded-xl text-zinc-900 dark:text-[#e4e4e7] placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 text-base min-h-12 transition-colors"
                  placeholder="nombre@ejemplo.com"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-zinc-700 dark:text-zinc-200 mb-1.5">
                {t('auth.password')}
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <Lock className="h-4 w-4 text-zinc-400 dark:text-[#71717a]" />
                </div>
                <input
                  id="password"
                  type={mostrar ? 'text' : 'password'}
                  required
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full pl-10 pr-3 py-2.5 bg-zinc-50 dark:bg-[#09090b] border border-zinc-200 dark:border-[#27272a] rounded-xl text-zinc-900 dark:text-[#e4e4e7] placeholder-zinc-500 dark:placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 text-base min-h-12 transition-colors"
                  placeholder="••••••••"
                  style={{ paddingRight: 48 }}
                />
                <button type="button" className="absolute right-0 inset-y-0 w-12 grid place-items-center"
                  aria-label={language === 'es' ? (mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña') : (mostrar ? 'Hide password' : 'Show password')}
                  onClick={() => setMostrar(!mostrar)}>
                  {mostrar ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="min-h-12 w-full flex items-center justify-center gap-2 py-3 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-[#e4e4e7] dark:hover:bg-white text-white dark:text-zinc-900 rounded-xl text-sm font-semibold shadow-lg shadow-zinc-200 dark:shadow-none transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? t('auth.logging_in') : isSignUp ? t('login.register_button') : t('login.button')}
              {!loading && <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />}
            </button>
          </div>

          <button type="button"
            onClick={() => { setIsSignUp(!isSignUp); setMostrar(false); setErrorMsg(''); }}
            className="w-full min-h-11 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            {language === 'es'
              ? (isSignUp ? '¿Ya tienes cuenta? Inicia sesión' : '¿No tienes cuenta? Regístrate')
              : (isSignUp ? 'Already registered? Sign in' : 'New here? Create an account')}
          </button>
          <button type="button" onClick={handleDemoLogin}
            className="w-full min-h-11 text-sm font-medium rounded-xl bg-zinc-100 dark:bg-zinc-800">
            {language === 'es' ? 'Explorar el demo' : 'Explore the demo'}
          </button>
        </form>
      </section>
    </main>
  );
}
