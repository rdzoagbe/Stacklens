import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  BarChart3, Boxes, Check, ChevronDown, ChevronRight, FileSearch, GitMerge, LayoutDashboard, Laptop, Lock, Mail, Play,
  Shield, UserMinus, Users,
} from 'lucide-react';
import { sendMagicLink, signInWithMicrosoft, signInWithEmail, resetPassword, registerWithEmail, authErrorMessage } from '../firebase-config';
import { saveDb, seedDbIfEmpty } from '../lib/db';
import { track } from '../lib/analytics';
import { useAuth } from '../hooks/useAuth';
import { useLang } from '../contexts/LangContext';
import { useTranslation } from '../translations';
import { RDLogo, ScrollToTop } from '../components/ui';
import { _openCookieBanner } from '../components/AppShell';
import { usePlanPricing } from '../contexts/CurrencyContext';
import { PLAN_CARDS, planFeatures, planText } from '../lib/planCards';
import { CLIENT_WORKSPACE_LIMIT } from '../lib/plan';

const CABINET = PLAN_CARDS.find((c) => c.id === 'cabinet');
import { EARLY_ACCESS } from '../lib/earlyAccess';
import { Testimonials } from '../components/Testimonials';
import { PublicMenu } from '../components/PublicMenu';
import { AuditExampleCard } from '../components/AuditExampleCard';
import { passwordProblem, suggestPassword } from '../lib/password';
import { goToDashboard } from '../lib/goToDashboard';

// Signup consent copy. Authored in all five languages rather than routed
// through the translation hook: this is the LCEN/GDPR proof-of-consent control,
// so it must never fall back to English or wait on an async translation.
const SIGNUP_CONSENT = {
  en: { pre: 'I agree to the ', terms: 'Terms of Service', and: ' and the ', privacy: 'Privacy Policy' },
  fr: { pre: "J'accepte les ", terms: 'CGU', and: ' et la ', privacy: 'Politique de confidentialité' },
  de: { pre: 'Ich akzeptiere die ', terms: 'Nutzungsbedingungen', and: ' und die ', privacy: 'Datenschutzerklärung' },
  es: { pre: 'Acepto los ', terms: 'Términos del servicio', and: ' y la ', privacy: 'Política de privacidad' },
  pt: { pre: 'Aceito os ', terms: 'Termos de Serviço', and: ' e a ', privacy: 'Política de Privacidade' },
};

// The parts of the app the "What's inside" section names, in the sidebar's
// order and under the sidebar's own labels (`name`), so the page and the app
// never call one screen two things. `${key}_body` is the line in translations.js.
const LANDING_MODULES = [
  { key: 'lp_mod_dashboard', name: 'nav_dashboard', icon: LayoutDashboard },
  { key: 'lp_mod_tools', name: 'nav_tools', icon: Boxes },
  { key: 'lp_mod_people', name: 'nav_employees', icon: Users },
  { key: 'lp_mod_devices', name: 'nav_devices', icon: Laptop },
  { key: 'lp_mod_access', name: 'nav_access', icon: GitMerge },
  { key: 'lp_mod_offboarding', name: 'nav_offboarding', icon: UserMinus },
  { key: 'lp_mod_security', name: 'nav_security', icon: Shield },
  { key: 'lp_mod_finance', name: 'nav_finance', icon: BarChart3 },
  { key: 'lp_mod_audit', name: 'pm_audit', icon: FileSearch },
];

export function TrialPage() {
  const navigate = useNavigate();
  const { language } = useLang();
  const t = useTranslation(language);
  const pricing = usePlanPricing();
  const CONSENT_COPY = SIGNUP_CONSENT[language] || SIGNUP_CONSENT.en;

  const { login, startDemo, isAuthed, firebaseUser } = useAuth();

  // If already authenticated on mount, redirect away from landing page
  useEffect(() => {
    // Use a small delay so Firebase auth state settles before we check
    const timer = setTimeout(() => {
      if (isAuthed || firebaseUser) {
        navigate('/dashboard', { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  // Only run once on mount — intentionally omitting deps to prevent loop
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Links from the free audit, the accountants page and the demo banner end
  // in ?signup=true: they mean "open the account form", so it opens, on the
  // create-account tab.
  // The menu on the other public pages (PublicMenu) sends ?signin=true to open
  // the sign-in form and ?demo=true to start the demo.
  const arrival = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const wantsSignup = arrival.get('signup') === 'true';
  const wantsSignin = arrival.get('signin') === 'true';
  const [showAuth, setShowAuth] = useState(wantsSignup || wantsSignin);
  // Pricing grid: monthly by default; Yearly shows the per-month figure of the
  // yearly price and the yearly total under it, as Settings → Billing sells it.
  const [billing, setBilling] = useState('monthly');
  useEffect(() => {
    if (arrival.get('demo') !== 'true') return;
    track('cta_click', { location: 'menu_demo' });
    startDemo();
    navigate('/dashboard', { replace: true });
  // Only on arrival.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [, setShowEmailForm] = useState(false);
  const [authTab, setAuthTab] = useState(wantsSignup ? 'create' : 'signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirm, setAuthConfirm] = useState('');
  const [authName, setAuthName] = useState('');
  const [magicSent, setMagicSent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Separate from showPassword, which belongs to the sign-IN field. Reusing it
  // would reveal the sign-in password when someone peeked at their new one.
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [suggested, setSuggested] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loading, setLoading] = useState(false);

  // Handle SSO provider click
  const handleSSOClick = async (provider) => {
    setLoading(true);
    track('sso_clicked', { provider: provider.id });

    try {
      if (provider.id === 'google') {
        // setLoading(false) is the other half of the bug. login() catches its
        // own failure and returns, so nothing threw, the catch below never
        // ran, and this branch never cleared the flag — the button sat
        // spinning for ever with no way back but a page reload. The Microsoft
        // branch below always cleared it. On success login() navigates to
        // /dashboard, so there is nothing to clear.
        const { error } = await login();
        if (error) {
          const msg = authErrorMessage(error, t, { sso: true });
          if (msg) toast.error(msg); // '' = user closed the popup → stay silent
          setLoading(false);
        }
      } else if (provider.id === 'microsoft') {
        const { user, error } = await signInWithMicrosoft();
        if (error) {
          const msg = authErrorMessage(error, t, { sso: true });
          if (msg) toast.error(msg); // '' = user closed the popup → stay silent
          setLoading(false);
        } else if (user) {
          // The comment here used to say "onAuthChange handles the rest", and
          // nothing did: onAuthChange loads the workspace but never leaves this
          // page, so a Microsoft sign-in sat on the landing page until a
          // manual reload. Same ending as the Google path (useAuth.login): a
          // full load of /dashboard, which onAuthChange hydrates.
          goToDashboard();
        }
      } else if (provider.id === 'magic') {
        setShowEmailForm(true);
        setLoading(false);
      } else {
        toast(`${provider.name} SSO coming soon.`, { icon: 'ℹ️' });
        setLoading(false);
      }
    } catch (error) {
      console.error('Auth error:', error);
      const msg = authErrorMessage(error, t);
      if (msg) toast.error(msg);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* ── NAV ── */}
      <nav className="relative z-50 border-b border-slate-800/60 bg-slate-950/80 backdrop-blur-xl sticky top-0">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-3 shrink-0">
              <RDLogo size="md" onClick={() => window.location.href = "/"} />
              <div className="text-xl font-bold text-white">Stacklens</div>
            </div>
            <PublicMenu t={t} landing
              onSignIn={() => { setAuthTab('signin'); setShowAuth(true); }}
              onStart={() => { track('cta_click', { location: 'nav' }); setAuthTab('create'); setShowAuth(true); }}
              onDemo={() => { track('cta_click', { location: 'nav_demo' }); startDemo(); navigate('/dashboard'); }} />
          </div>
        </div>
      </nav>

      {/* ── HERO ── */}
      {/* One promise, one primary action. The free audit leads: it costs the
          visitor nothing (no account, nothing uploaded) and it IS the product's
          core claim, demonstrated. The headline is the audit page's own; the
          previous one quoted "80 tools" with no source. Beside it, an example of
          what the audit returns, labelled as an example.
          Since December 2026 it speaks to the business owner first (the
          accountant-only pitch brought no one), and the first button shows the
          sample result, so nobody has to hand over a bank file to see what
          they would get. */}
      <section className="relative z-10 pt-16 pb-20 px-6">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-text mb-4">{t('lp_hero_badge')}</p>
            <h1 className="text-4xl md:text-5xl lg:text-[56px] font-extrabold tracking-tight text-white leading-[1.07]">
              {t('audit_title_1')} {t('audit_title_2')}
            </h1>
            <p className="mt-5 text-lg text-slate-400 leading-relaxed max-w-xl">
              {t('lp_hero_body')}
            </p>
            <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-4">
              <Link to="/audit-saas?sample=1"
                onClick={() => track('cta_click', { location: 'hero_primary', target: 'audit_sample' })}
                className="px-6 py-3.5 bg-blue-600 hover:bg-blue-700 rounded-xl text-base font-semibold text-white text-center sm:whitespace-nowrap transition-colors focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring">
                {t('lp_cta_sample')}
              </Link>
              <Link to="/audit-saas"
                onClick={() => track('cta_click', { location: 'hero_own_file', target: 'audit' })}
                className="px-2 py-3.5 text-base font-semibold text-brand-text hover:text-white text-center sm:text-left transition-colors">
                {t('lp_cta_own_file')}
              </Link>
              <button
                onClick={() => { track('cta_click', { location: 'hero_demo' }); startDemo(); navigate('/dashboard'); }}
                className="px-2 py-3.5 text-base font-semibold text-brand-text hover:text-white whitespace-nowrap transition-colors text-center sm:text-left">
                {t('lp_cta_demo')}
              </button>
            </div>
            <p className="mt-4 text-xs text-slate-500">{t('lp_hero_fine_print')}</p>
            {EARLY_ACCESS.OPEN && (
              <Link to="/experts-comptables#acces-anticipe" onClick={() => track('cta_click', { location: 'hero', target: 'early_access' })}
                className="inline-flex items-center gap-2 mt-5 px-3 py-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-sm text-amber-200 hover:bg-amber-500/20 transition-colors">
                {t('ea_hero_link').replace('{n}', EARLY_ACCESS.SPOTS).replace('{months}', EARLY_ACCESS.MONTHS)}
              </Link>
            )}
          </div>
          <AuditExampleCard t={t} language={language} />
        </div>
      </section>

      {/* ── WHO IT'S FOR ── two buyers, named. The homepage used to speak only
          to the second; the first is where one conversation is fifty.
          It is also "where do you want to start": one card per reason to be
          here, so nobody has to scroll to the footer to find their page. The
          SMB card stays last (homepage-pitch.test.js reads from it on). */}
      <section className="relative z-10 px-6 pb-16" id="start" data-testid="lp-start">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-center text-2xl md:text-3xl font-bold text-white mb-2">{t('lp_start_title')}</h2>
          <p className="text-center text-sm text-slate-500 mb-8">{t('lp_start_sub')}</p>
          <div className="grid md:grid-cols-2 gap-4">
            <Link to="/audit-saas" onClick={() => track('cta_click', { location: 'start_audit' })}
              className="group rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-6 hover:border-emerald-400/50 transition-colors">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-2">{t('lp_start_audit_eyebrow')}</div>
              <div className="text-xl font-bold text-white mb-2">{t('lp_start_audit_title')}</div>
              <p className="text-sm text-slate-400 leading-relaxed mb-4">{t('lp_start_audit_body')}</p>
              <span className="text-sm font-semibold text-emerald-300 group-hover:text-emerald-200">{t('lp_start_audit_cta')} →</span>
            </Link>
            <Link to="/direction-financiere" onClick={() => track('cta_click', { location: 'start_finance' })}
              className="group rounded-2xl border border-slate-800 bg-slate-900/40 p-6 hover:border-slate-700 transition-colors">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">{t('lp_start_fin_eyebrow')}</div>
              <div className="text-xl font-bold text-white mb-2">{t('lp_start_fin_title')}</div>
              <p className="text-sm text-slate-400 leading-relaxed mb-4">{t('lp_start_fin_body')}</p>
              <span className="text-sm font-semibold text-slate-300 group-hover:text-white">{t('lp_start_fin_cta')} →</span>
            </Link>
            <Link to="/experts-comptables" onClick={() => track('cta_click', { location: 'who_accountants' })}
              className="group rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-500/10 to-indigo-500/10 p-6 hover:border-blue-400/50 transition-colors">
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-400 mb-2">{t('lp_who_acct_eyebrow')}</div>
              <div className="text-xl font-bold text-white mb-2">{t('lp_who_acct_title')}</div>
              <p className="text-sm text-slate-400 leading-relaxed mb-4">{t('lp_who_acct_body')}</p>
              <span className="text-sm font-semibold text-blue-300 group-hover:text-blue-200">{t('lp_who_acct_cta')} →</span>
            </Link>
            <button onClick={() => { track('cta_click', { location: 'who_smb' }); setShowAuth(true); }}
              className="group text-left rounded-2xl border border-slate-800 bg-slate-900/40 p-6 hover:border-slate-700 transition-colors">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">{t('lp_who_smb_eyebrow')}</div>
              <div className="text-xl font-bold text-white mb-2">{t('lp_who_smb_title')}</div>
              <p className="text-sm text-slate-400 leading-relaxed mb-4">{t('lp_who_smb_body')}</p>
              <span className="text-sm font-semibold text-slate-300 group-hover:text-white">{t('lp_who_smb_cta')} →</span>
            </button>
          </div>
          <p className="text-center text-sm text-slate-500 mt-6">
            {t('lp_start_demo_q')}{' '}
            <button onClick={() => { track('cta_click', { location: 'start_demo' }); startDemo(); navigate('/dashboard'); }}
              className="font-semibold text-blue-300 hover:text-blue-200">{t('lp_start_demo_cta')} →</button>
          </p>
        </div>
      </section>

      {/* ── TRUST SIGNALS ── */}
      <section className="relative z-10 px-6 pb-8">
        <div className="max-w-5xl mx-auto">
          <p className="text-center text-xs font-semibold uppercase tracking-wider text-slate-500 mb-6">{t('lp_trust_heading')}</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { icon: '🇪🇺', label: t('lp_trust_1'), sub: t('lp_trust_1_sub') },
              { icon: '🔒', label: t('lp_trust_2'), sub: t('lp_trust_2_sub') },
              { icon: '💳', label: t('lp_trust_3'), sub: t('lp_trust_3_sub') },
              { icon: '✅', label: t('lp_trust_4'), sub: t('lp_trust_4_sub') },
            ].map((b) => (
              <div key={b.label} className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4 text-center hover:border-slate-700 transition-colors">
                <div className="text-2xl mb-1.5">{b.icon}</div>
                <div className="text-sm font-bold text-white">{b.label}</div>
                <div className="text-xs text-slate-500 mt-0.5 leading-snug">{b.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS — 3-step visual flow ── */}
      <section className="relative z-10 py-20 px-6 border-t border-slate-900">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('lp_hiw_title')}</h2>
            <p className="text-slate-500">{t('hero_no_integrations')}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                step: '01',
                title: t('lp_step1_title'),
                desc: t('lp_step1_desc'),
                detail: t('lp_step1_detail'),
                color: 'from-blue-500/20 to-blue-600/10',
                border: 'border-blue-500/30',
                icon: '📤',
              },
              {
                step: '02',
                title: t('lp_step2_title'),
                desc: t('lp_step2_desc'),
                detail: t('lp_step2_detail'),
                color: 'from-amber-500/20 to-amber-600/10',
                border: 'border-amber-500/30',
                icon: '🔍',
              },
              {
                step: '03',
                title: t('lp_step3_title'),
                desc: t('lp_step3_desc'),
                detail: t('lp_step3_detail'),
                color: 'from-emerald-500/20 to-emerald-600/10',
                border: 'border-emerald-500/30',
                icon: '✅',
              },
            ].map((s, i) => (
              <div key={i} className={`rounded-2xl border ${s.border} bg-gradient-to-br ${s.color} p-6`}>
                <div className="text-3xl mb-4">{s.icon}</div>
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{t('lp_step_label')} {s.step}</div>
                <h3 className="text-xl font-bold text-white mb-2">{s.title}</h3>
                <p className="text-sm text-slate-400 mb-4 leading-relaxed">{s.desc}</p>
                <p className="text-xs text-slate-500 italic">{s.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── WHAT'S INSIDE ── one line per part of the app, named as the menu
          names it, so a visitor knows where each thing lives before signing
          up. Every line describes a screen that exists (CLAUDE.md). */}
      <section className="relative z-10 py-20 px-6 border-t border-slate-900" id="inside" data-testid="lp-inside">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('lp_inside_title')}</h2>
            <p className="text-slate-500 max-w-2xl mx-auto">{t('lp_inside_sub')}</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {LANDING_MODULES.map((m) => (
              <div key={m.key} className="rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
                <div className="flex items-center gap-2 mb-2">
                  <m.icon className="h-4 w-4 text-blue-400" />
                  <h3 className="text-base font-semibold text-white">{t(m.name)}</h3>
                </div>
                <p className="text-sm text-slate-400 leading-relaxed">{t(`${m.key}_body`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── WHAT STACKLENS FINDS — concrete outcomes ── */}
      <section className="relative z-10 py-24 px-6 border-t border-slate-900">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-blue-500/20 bg-blue-500/5 mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-400">{t('lp_problems_section_label')}</span>
            </div>
            <h2 className="text-3xl md:text-5xl font-bold text-white leading-tight max-w-3xl mx-auto">
              {t('lp_problems_title')} <span className="text-blue-400">{t('lp_problems_title2')}</span>
            </h2>
            <p className="text-slate-500 mt-4 max-w-xl mx-auto">{t('lp_problems_sub')}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[
              {
                icon: '💸',
                title: t('lp_p1_title'),
                sub: t('lp_p1_sub'),
                action: t('lp_p1_action'),
                color: 'border-amber-500/30',
                bg: 'bg-amber-500/5',
              },
              {
                icon: '🔴',
                title: t('lp_p2_title'),
                sub: t('lp_p2_sub'),
                action: t('lp_p2_action'),
                color: 'border-red-500/30',
                bg: 'bg-red-500/5',
              },
              {
                icon: '📅',
                title: t('lp_p3_title'),
                sub: t('lp_p3_sub'),
                action: t('lp_p3_action'),
                color: 'border-blue-500/30',
                bg: 'bg-blue-500/5',
              },
              {
                icon: '👻',
                title: t('lp_p4_title'),
                sub: t('lp_p4_sub'),
                action: t('lp_p4_action'),
                color: 'border-purple-500/30',
                bg: 'bg-purple-500/5',
              },
              {
                icon: '🔓',
                title: t('lp_p5_title'),
                sub: t('lp_p5_sub'),
                action: t('lp_p5_action'),
                color: 'border-red-500/30',
                bg: 'bg-red-500/5',
              },
              {
                icon: '🏚️',
                title: t('lp_p6_title'),
                sub: t('lp_p6_sub'),
                action: t('lp_p6_action'),
                color: 'border-amber-500/30',
                bg: 'bg-amber-500/5',
              },
            ].map((item, i) => (
              <div key={i} className={`rounded-2xl border ${item.color} ${item.bg} p-5 hover:border-opacity-60 transition-colors`}>
                <div className="flex items-start gap-4">
                  <span className="text-2xl flex-shrink-0">{item.icon}</span>
                  <div className="flex-1">
                    <h3 className="text-base font-bold text-white mb-1">{item.title}</h3>
                    <p className="text-sm text-slate-400 mb-3">{item.sub}</p>
                    <span className="text-xs text-blue-400 font-semibold">{item.action}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="text-center mt-10">
            <button
              onClick={() => { track('cta_click', { location: 'outcomes' }); setShowAuth(true); }}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-700 rounded-xl text-sm font-semibold text-white transition-all">
              {t('lp_find_hiding')}
            </button>
          </div>
        </div>
      </section>

      {/* ── WHO IT'S FOR ── */}
      <section className="relative z-10 py-20 px-6 border-t border-slate-900">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">{t('accidental_saas_owner')}</h2>
          <p className="text-slate-400 max-w-2xl mx-auto mb-10">
            {t('lp_who_body')}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { role: t('lp_persona1_role'), pain: t('lp_persona1_pain') },
              { role: t('lp_persona2_role'), pain: t('lp_persona2_pain') },
              { role: t('lp_persona3_role'), pain: t('lp_persona3_pain') },
            ].map((p, i) => (
              <div key={i} className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6 text-left">
                <div className="text-sm font-bold text-blue-400 mb-2">{p.role}</div>
                <p className="text-sm text-slate-400 leading-relaxed">{p.pain}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Real customers' words with their written agreement, or nothing: the
          section is absent until src/lib/testimonials.js has an entry. The
          empty list used to drive a timer that re-rendered this page every
          five seconds to rotate through nothing. */}
      <Testimonials t={t} language={language} />

      {/* ── PRICING ── */}
      <section id="pricing" className="relative z-10 py-20 px-6 border-t border-slate-900">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('transparent_pricing')}</h2>
            <p className="text-slate-500">{t('public_pricing')}</p>
            <div className="mt-6 inline-flex items-center gap-1 p-1 bg-slate-900 rounded-xl border border-slate-800" role="group" data-testid="lp-billing-toggle">
              {['monthly', 'annual'].map((c) => (
                <button key={c} type="button" onClick={() => setBilling(c)} aria-pressed={billing === c}
                  className={"px-4 py-2 rounded-lg text-sm font-semibold transition-colors " + (billing === c ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white')}>
                  {c === 'monthly' ? t('monthly') : t('annual')}
                  {c === 'annual' && <span className="ml-1.5 text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded-full">{t('lp_two_months_free')}</span>}
                </button>
              ))}
            </div>
          </div>
          {/* Company plans only. Cabinet (the accounting firms' plan) sat
              beside Pro at the same price and read as the same card twice;
              it is offered on the accountants page and in Settings → Billing,
              and the line under this grid points there. */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {PLAN_CARDS.filter((c) => c.id !== 'cabinet').map((c) => ({
              // Words, prices and every number come from src/lib/planCards.js,
              // shared with Settings → Billing, and each number from the limits
              // the app and server enforce. (See plan-claims.test.js.)
              // Yearly: the price for the year, as a director reads a
              // contract (ten months for twelve, "2 months free"), never a
              // per-month figure divided out of it. Enterprise is agreed by
              // conversation, so it keeps its starting price either way.
              ...(billing === 'annual' && c.annual > 0 && !c.contact
                ? {
                  eur: c.annual,
                  sub: t('lp_per_year'),
                  yearly: t('lp_billed_yearly').replace('{full}', pricing.format(c.monthly * 12)).replace('{monthly}', pricing.format(c.monthly)),
                }
                : { eur: c.monthly, sub: c.monthly === 0 ? t('forever') : t('per_month'), yearly: null }),
              id: c.id, name: planText(language, 'plan_' + c.id),
              features: planFeatures(c.id, language),
              // Enterprise is above 1,500 people: a published starting price,
              // then a conversation (annual contract by headcount).
              contact: !!c.contact,
              cta: c.contact ? planText(language, 'plan_enterprise_cta') : c.id === 'free' ? t('start_free') : t('start_trial'),
              highlight: c.id === 'pro', badge: null,
            })).map((p, i) => (
              <div
                key={i}
                className={"rounded-2xl border p-6 transition-all relative " + (
                  p.highlight
                    ? 'border-blue-500/60 bg-gradient-to-b from-blue-500/10 to-slate-900/40'
                    : 'border-slate-800 bg-slate-900/40 hover:border-slate-700'
                )}>
                {p.highlight && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-0.5 rounded-full bg-blue-500 text-[10px] font-bold text-white uppercase tracking-wider">
                    {t('lp_pricing_badge_popular')}
                  </div>
                )}
                {p.badge && !p.highlight && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap px-3 py-0.5 rounded-full bg-teal-500 text-[10px] font-bold text-white uppercase tracking-wider">
                    {p.badge}
                  </div>
                )}
                <div className="text-sm font-semibold text-slate-400 mb-2">{p.name}</div>
                <div className="mb-5">
                  {p.contact && <div className="text-xs text-slate-400">{planText(language, 'plan_enterprise_from')}</div>}
                  <div className="flex flex-wrap items-baseline gap-1">
                    <span className="text-4xl font-black text-white">{pricing.format(p.eur)}</span>
                    <span className="text-sm text-slate-500">{p.sub}</span>
                  </div>
                  {/* Euros are the contract price; this is what it costs a
                      visitor who does not think in euros. Explicitly
                      approximate, so it stays true whether Stripe converts at
                      checkout or the customer's bank converts afterwards. */}
                  {p.yearly && <div className="text-xs text-emerald-400 mt-1" data-testid={'lp-yearly-' + p.id}>{p.yearly}</div>}
                  {pricing.approx(p.eur) && (
                    <div className="text-xs text-slate-500 mt-0.5">{pricing.approx(p.eur)}</div>
                  )}
                </div>
                <ul className="space-y-2 mb-6">
                  {p.features.map((f, j) => (
                    <li key={j} className="flex items-start gap-2 text-xs text-slate-300">
                      <Check className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => {
                    track('cta_click', { location: 'pricing_' + p.id });
                    // Up to Business, every plan sells through the same
                    // sign-up and card checkout. Enterprise (over 1,500
                    // people, annual, by headcount) opens the contact form.
                    if (p.contact) { navigate('/contact?subject=enterprise'); return; }
                    setShowAuth(true);
                  }}
                  className={"w-full py-2.5 rounded-lg text-sm font-semibold transition-colors " + (
                    p.highlight
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-white'
                  )}>
                  {p.cta}
                </button>
              </div>
            ))}
          </div>
          <p className="text-center mt-8" data-testid="lp-cabinet-link">
            <Link to="/experts-comptables#cabinet" onClick={() => track('cta_click', { location: 'pricing_cabinet_link' })}
              className="text-sm font-semibold text-teal-300 hover:text-teal-200 underline">
              {t('lp_cabinet_link').replace('{price}', pricing.format(CABINET.monthly)).replace('{n}', CLIENT_WORKSPACE_LIMIT)}
            </Link>
          </p>
          <p className="text-center text-xs text-slate-500 mt-4">
            {t('lp_pricing_fine_print')}
          </p>
          {/* Beside the EU-storage line, where it is read: what runs outside
              the EU, worded as the sub-processors page words it. */}
          <p className="text-center text-xs text-slate-500 mt-2 max-w-3xl mx-auto" data-testid="lp-data-location">
            {t('lp_data_location_note')}{' '}
            <Link to="/sub-processors" className="text-slate-400 hover:text-white underline">{t('lp_sub_processors_link')}</Link>
          </p>
          {pricing.isLocal && (
            <p className="text-center text-xs text-slate-500 mt-2">
              {t('lp_pricing_local_note').replace('{code}', pricing.code)}
            </p>
          )}
        </div>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="relative z-10 py-20 px-6 border-t border-slate-900">
        <div className="max-w-3xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">{t('faq_title')}</h2>
            <p className="text-slate-500">{t('faq_subtitle')}</p>
          </div>
          <div className="space-y-3">
            {[
              { q: t('lp_faq2_q'), a: t('lp_faq2_a') },
              { q: t('lp_faq3_q'), a: t('lp_faq3_a') },
              { q: t('lp_faq4_q'), a: t('lp_faq4_a') },
              { q: t('lp_faq5_q'), a: t('lp_faq5_a') },
              { q: t('lp_faq6_q'), a: t('lp_faq6_a') },
              { q: t('lp_faq7_q'), a: t('lp_faq7_a') },
              { q: t('lp_faq8_q'), a: t('lp_faq8_a') },
            ].map((f, i) => (
              <details
                key={i}
                className="group rounded-xl border border-slate-800 bg-slate-900/40 overflow-hidden">
                <summary className="flex items-center justify-between p-5 cursor-pointer hover:bg-slate-900/60 transition-colors list-none">
                  <span className="text-sm font-semibold text-white pr-4">{f.q}</span>
                  <ChevronDown className="h-4 w-4 text-slate-500 flex-shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <div className="px-5 pb-5 text-sm text-slate-400 leading-relaxed">{f.a}</div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section className="relative z-10 py-24 px-6 border-t border-slate-900">
        <div className="max-w-2xl mx-auto text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">{t('get_started_in_minutes')}</h2>
          <p className="text-slate-400 mb-8">
            {t('lp_final_cta_body')}
          </p>
          <button
            onClick={() => { track('cta_click', { location: 'final' }); setShowAuth(true); }}
            className="px-10 py-4 bg-blue-600 hover:bg-blue-700 rounded-xl text-base font-semibold text-white transition-all hover:scale-[1.02] shadow-lg shadow-blue-900/40">
            {t('lp_final_cta_btn')}
          </button>
          <p className="mt-4 text-xs text-slate-500">{t('lp_final_cta_note')}</p>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="relative z-10 border-t border-slate-800 bg-slate-950/60 backdrop-blur-sm mt-16">
        <div className="max-w-6xl mx-auto px-6 py-14">
          {/* Main footer grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-12 md:pr-20">
            {/* Brand column */}
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-3 mb-4">
                <RDLogo size="sm" onClick={() => window.location.href = "/"} />
                <div className="text-base font-bold text-white">Stacklens</div>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed mb-4">
                {t('lp_footer_tagline')}
              </p>
              <div className="text-xs text-slate-500">🇪🇺 {t('lp_footer_built')}</div>
            </div>

            {/* Product */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">{t('lp_footer_product')}</div>
              <ul className="space-y-3 text-sm">
                <li><a href="#pricing" onClick={(e) => { e.preventDefault(); document.getElementById('pricing')?.scrollIntoView({behavior:'smooth'}); }} className="text-slate-300 hover:text-white transition-colors">{t('lp_nav_pricing')}</a></li>
                <li><a href="#faq" onClick={(e) => { e.preventDefault(); document.getElementById('faq')?.scrollIntoView({behavior:'smooth'}); }} className="text-slate-300 hover:text-white transition-colors">{t('lp_nav_faq')}</a></li>
                <li><Link to="/experts-comptables" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_accountants')}</Link></li>
                <li><Link to="/direction-financiere" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_finance')}</Link></li>
                <li><Link to="/audit-saas" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_audit')}</Link></li>
                <li><button onClick={() => { startDemo(); navigate('/dashboard'); }} className="text-slate-300 hover:text-white transition-colors text-left">{t('lp_live_demo')}</button></li>
                <li><button onClick={() => setShowAuth(true)} className="text-slate-300 hover:text-white transition-colors text-left">{t('lp_nav_sign_in')}</button></li>
              </ul>
            </div>

            {/* Company */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">{t('lp_footer_company')}</div>
              <ul className="space-y-3 text-sm">
                <li><Link to="/about" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_about')}</Link></li>
                <li><Link to="/contact" className="text-slate-300 hover:text-white transition-colors">{t('footer_contact')}</Link></li>
                <li><Link to="/contact?subject=sales" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_sales')}</Link></li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-4">{t('lp_footer_legal')}</div>
              <ul className="space-y-3 text-sm">
                <li><Link to="/privacy" className="text-slate-300 hover:text-white transition-colors">{t('footer_privacy_policy')}</Link></li>
                <li><Link to="/terms" className="text-slate-300 hover:text-white transition-colors">{t('footer_terms_of_service')}</Link></li>
                <li><Link to="/legal" className="text-slate-300 hover:text-white transition-colors">{t('footer_legal_mentions')}</Link></li>
                <li><Link to="/dpa" className="text-slate-300 hover:text-white transition-colors">{t('lp_dpa_link')}</Link></li>
                <li><Link to="/sub-processors" className="text-slate-300 hover:text-white transition-colors">{t('lp_sub_processors_link')}</Link></li>
                <li><Link to="/security-info" className="text-slate-300 hover:text-white transition-colors">{t('lp_footer_security')}</Link></li>
                <li>
                  <button
                    type="button"
                    onClick={() => { if (_openCookieBanner) _openCookieBanner(); }}
                    className="text-slate-300 hover:text-white transition-colors text-sm text-left"
                  >
                    {t('lp_footer_cookies')}
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom bar */}
          <div className="pt-8 border-t border-slate-800/60 flex flex-col md:flex-row items-center justify-between gap-4 md:pr-20">
            <div className="text-xs text-slate-500">
              {t('lp_footer_copyright')}
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span>{t('lp_footer_made_in')}</span>
              <span className="text-slate-500">·</span>
              <Link to="/contact" className="hover:text-white transition-colors">hello@stacklens.fr</Link>
            </div>
          </div>
        </div>
      </footer>

      {/* ══════════════════════════════════════════════════════
           UNIFIED AUTH MODAL — Create Account / Sign In / SSO
          ══════════════════════════════════════════════════════ */}
      {showAuth && (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
          style={{background:'rgba(2,6,23,0.85)', backdropFilter:'blur(12px)'}}>
          <div className="relative w-full max-w-md bg-slate-900 border border-slate-700/60 rounded-3xl shadow-2xl overflow-hidden"
            style={{boxShadow:'0 0 80px rgba(59,130,246,0.15)'}}>

            {/* Subtle top glow bar */}
            <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-blue-500/60 to-transparent" />

            {/* Close button */}
            <button onClick={() => { setShowAuth(false); setAuthError(''); setMagicSent(false); }}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-all z-10">
              ✕
            </button>

            {/* Header */}
            <div className="px-4 md:px-8 pt-8 pb-0">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-lg font-black text-white">Stacklens</div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">{t('hc_saas_intelligence_platform')}</div>
                </div>
              </div>

              {/* Tab switcher */}
              <div className="flex gap-1 p-1 bg-slate-800/80 rounded-2xl border border-slate-700/50 mb-6">
                {[
                  { id: 'signin',  label: t('lp_auth_signin_tab') },
                  { id: 'create',  label: t('lp_auth_create_tab') },
                  { id: 'sso',     label: t('lp_auth_sso_tab') },
                ].map(tab => (
                  <button key={tab.id} onClick={() => { setAuthTab(tab.id); setAuthError(''); setMagicSent(false); }}
                    className={"flex-1 py-2 rounded-xl text-sm font-semibold transition-all duration-200 " +
                      (authTab === tab.id
                        ? "bg-blue-600 text-white shadow-md"
                        : "text-slate-400 hover:text-slate-200")}>
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab content */}
            <div className="px-4 md:px-8 pb-8">

              {/* ── SIGN IN TAB ── */}
              {authTab === 'signin' && (
                <div className="space-y-4">
                  {!magicSent ? (
                    <>
                      <div>
                        <label htmlFor="signin-email" className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wide">{t("hc_work_email")}</label>
                        <input id="signin-email" type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)}
                          placeholder={t('lp_email_ph')}
                          className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" />
                      </div>
                      <div>
                        <label htmlFor="signin-password" className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wide">{t('lp_password_label')}</label>
                        <div className="relative">
                          <input id="signin-password" autoComplete="current-password" type={showPassword ? 'text' : 'password'} value={authPassword} onChange={e => setAuthPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all pr-12" />
                          <button type="button" onClick={() => setShowPassword(v => !v)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs">
                            {showPassword ? t('lp_hide_password') : t('lp_show_password')}
                          </button>
                        </div>
                      </div>
                      {authError && <div className="text-red-400 text-xs px-1">{authError}</div>}
                      <button onClick={async () => {
                          setLoading(true); setAuthError('');
                          // Email/password sign-in via Google (same account) or magic link fallback
                          if (!authEmail) { setAuthError(t('lp_enter_email')); setLoading(false); return; }
                          if (!authPassword) { setAuthError(t('lp_enter_password')); setLoading(false); return; }
                          const { user, error } = await signInWithEmail(authEmail, authPassword);
                          if (error) {
                            setAuthError(authErrorMessage(error, t) || t('err_auth_generic'));
                            setLoading(false); return;
                          }
                          if (user) {
                            track('login', { method: 'password' });
                            const cur = seedDbIfEmpty();
                            cur.user = { ...cur.user, is_authenticated: true, is_demo: false, email: user.email, displayName: user.displayName || authEmail.split('@')[0], uid: user.uid };
                            saveDb(cur);
                            window.location.replace('/dashboard');
                          }
                          setLoading(false);
                        }}
                        disabled={loading || !authEmail || !authPassword}
                        className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl text-white font-bold text-sm transition-all shadow-lg shadow-blue-500/20">
                        {loading ? t('lp_signing_in') : t('lp_sign_in_btn')}
                      </button>
                      <button onClick={async()=>{if(!authEmail){setAuthError(t('lp_enter_email_first'));return;}const{error}=await resetPassword(authEmail);if(!error)toast.success(t('password_reset_sent'));else setAuthError(authErrorMessage(error, t) || t('err_auth_generic'));}} className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors mt-1 text-center block">{t('forgot_password')}</button>

                      {/* Divider */}
                      <div className="flex items-center gap-3 my-1">
                        <div className="flex-1 h-px bg-slate-700" />
                        <span className="text-xs text-slate-500">{t('lp_or')}</span>
                        <div className="flex-1 h-px bg-slate-700" />
                      </div>

                      {/* Magic link */}
                      <button onClick={async () => {
                          if (!authEmail) { setAuthError(t('lp_enter_email_first')); return; }
                          setLoading(true); setAuthError('');
                          const { error } = await sendMagicLink(authEmail);
                          if (!error) { setMagicSent(true); track('magic_link_sent'); }
                          else { setAuthError(authErrorMessage(error, t) || t('err_auth_generic')); }
                          setLoading(false);
                        }}
                        disabled={loading}
                        className="w-full py-3 bg-slate-800 hover:bg-slate-700 border border-slate-600 hover:border-blue-500/50 rounded-xl text-slate-300 hover:text-white font-semibold text-sm transition-all flex items-center justify-center gap-2">
                        <Mail className="w-4 h-4" />
                        {t('lp_magic_link_btn')}
                      </button>

                      {/* Google */}
                      <button onClick={() => handleSSOClick({ id: 'google', live: true })}
                        disabled={loading}
                        className="w-full py-3 bg-white hover:bg-slate-100 rounded-xl text-slate-900 font-bold text-sm transition-all flex items-center justify-center gap-3 shadow-sm">
                        <svg className="w-4 h-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                        {t('lp_continue_google')}
                      </button>

                      {/* Microsoft */}
                      <button onClick={() => handleSSOClick({ id: 'microsoft', live: true })}
                        disabled={loading}
                        className="w-full py-3 bg-white hover:bg-slate-100 rounded-xl text-slate-900 font-bold text-sm transition-all flex items-center justify-center gap-3 shadow-sm">
                        <span className="w-4 h-4 grid grid-cols-2 gap-0.5"><span className="bg-[#F25022] rounded-sm"/><span className="bg-[#7FBA00] rounded-sm"/><span className="bg-[#00A4EF] rounded-sm"/><span className="bg-[#FFB900] rounded-sm"/></span>
                        {t('lp_continue_microsoft')}
                      </button>
                    </>
                  ) : (
                    /* Magic link sent state */
                    <div className="text-center py-6 space-y-4">
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center">
                        <Mail className="w-8 h-8 text-blue-400" />
                      </div>
                      <div>
                        <div className="text-white font-bold text-lg mb-1">{t("hc_check_your_inbox")}</div>
                        <div className="text-slate-400 text-sm">{t("hc_we_sent_a_magic_link_to")}</div>
                        <div className="text-blue-400 font-semibold text-sm mt-1">{authEmail}</div>
                      </div>
                      <div className="text-slate-500 text-xs">{t('lp_magic_link_note')}</div>

                      {/* Same warning as the verification wall, same two keys.
                          This screen matters more than it looks: the
                          popup-blocked message now tells anyone in an iOS
                          in-app browser to "use the magic link below", so this
                          is where that person lands — and the mail goes to
                          Junk. Sending them here without saying so would have
                          put a hole straight through the fix. */}
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-left">
                        <p className="text-amber-200 text-sm font-medium">
                          {t('verify_check_spam_title')}
                        </p>
                        <p className="text-amber-200/70 text-xs mt-1">
                          {t('verify_check_spam_body')}
                        </p>
                      </div>

                      <button onClick={() => setMagicSent(false)} className="text-sm text-slate-400 hover:text-white transition-colors underline underline-offset-2">
                        {t('lp_use_different_email')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ── CREATE ACCOUNT TAB ── */}
              {authTab === 'create' && (
                <div className="space-y-4">
                  {!magicSent ? (
                    <>
                      <div>
                        <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wide">{t("hc_full_name")}</label>
                        <input id="signup-name" type="text" autoComplete="name" value={authName} onChange={e => setAuthName(e.target.value)}
                          placeholder={t('lp_name_ph')}
                          className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" />
                      </div>
                      <div>
                        <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wide">{t("hc_work_email")}</label>
                        <input id="signup-email" type="email" autoComplete="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)}
                          placeholder={t('lp_email_ph')}
                          className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all" />
                      </div>

                      {authError && <div className="text-red-400 text-xs px-1">{authError}</div>}

                      {/* Password field for registration.
                          Revealable, and it has to be: this is a password
                          being INVENTED rather than recalled, typed once into
                          a masked box and once into a second masked box, and
                          the only feedback on a typo was a mismatch warning
                          that does not say which of the two was wrong. */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label htmlFor="signup-password" className="block text-xs font-semibold text-slate-400 uppercase tracking-wide">{t('lp_password_label')}</label>
                          {/* Hidden when the browser has no CSPRNG — see
                              suggestPassword: a weak password behind a "strong"
                              label is worse than no button at all. */}
                          {suggestPassword() && (
                            <button type="button"
                              onClick={() => {
                                const pw = suggestPassword();
                                if (!pw) return;
                                setAuthPassword(pw);
                                setAuthConfirm(pw);
                                setShowNewPassword(true);   // useless if they cannot read it
                                setSuggested(true);
                                setAuthError('');
                              }}
                              className="text-xs text-blue-400 hover:text-blue-300 transition-colors">
                              {t('lp_suggest_password')}
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input id="signup-password" autoComplete="new-password" type={showNewPassword ? 'text' : 'password'} value={authPassword}
                            onChange={e => { setAuthPassword(e.target.value); setSuggested(false); }}
                            placeholder={t('lp_min_chars')}
                            className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all pr-16" />
                          <button type="button" onClick={() => setShowNewPassword(v => !v)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs">
                            {showNewPassword ? t('lp_hide_password') : t('lp_show_password')}
                          </button>
                        </div>
                        {/* Say what is wrong while they type, not after they
                            press the button. The key comes from
                            passwordProblem so the form and the submit handler
                            can never disagree about what is acceptable. */}
                        {authPassword && passwordProblem(authPassword, { email: authEmail, name: authName }) && (
                          <div className="text-amber-400 text-xs px-1 mt-1">
                            {t(passwordProblem(authPassword, { email: authEmail, name: authName }))}
                          </div>
                        )}
                        {suggested && (
                          <div className="text-emerald-400 text-xs px-1 mt-1">{t('lp_password_suggested')}</div>
                        )}
                      </div>
                      {/* Confirm password */}
                      <div>
                        <label htmlFor="signup-confirm" className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wide">{t('lp_confirm_password_label')}</label>
                        <div className="relative">
                          <input id="signup-confirm" autoComplete="new-password" type={showNewPassword ? 'text' : 'password'} value={authConfirm} onChange={e => setAuthConfirm(e.target.value)}
                            placeholder={t('lp_confirm_password_ph')}
                            className="w-full px-4 py-3 bg-slate-800 border border-line-control rounded-xl text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all pr-16" />
                          <button type="button" onClick={() => setShowNewPassword(v => !v)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 text-xs">
                            {showNewPassword ? t('lp_hide_password') : t('lp_show_password')}
                          </button>
                        </div>
                        {authConfirm && authPassword !== authConfirm && (
                          <div className="text-red-400 text-xs px-1 mt-1">{t('lp_password_mismatch')}</div>
                        )}
                      </div>
                      {/* Terms acceptance — required at signup, proof of consent (LCEN + RGPD) */}
                      <label className="flex items-start gap-2 cursor-pointer group mt-1">
                        <input type="checkbox" id="signup-terms"
                          className="mt-0.5 w-4 h-4 rounded border-slate-600 bg-slate-800 text-blue-500 flex-shrink-0"
                          onChange={e => { const btn = document.getElementById('signup-btn'); if (btn) btn.disabled = !e.target.checked; }} />
                        <span className="text-xs text-slate-400 leading-relaxed">
                          {CONSENT_COPY.pre}
                          <Link to="/terms" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline">{CONSENT_COPY.terms}</Link>
                          {CONSENT_COPY.and}
                          <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 underline">{CONSENT_COPY.privacy}</Link>
                        </span>
                      </label>
                      <p className="text-xs text-slate-500 leading-relaxed" data-testid="signup-data-location">
                        {t('lp_data_location_note')}{' '}
                        <Link to="/sub-processors" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-white underline">{t('lp_sub_processors_link')}</Link>
                      </p>
                      <button id="signup-btn" onClick={async () => {
                          if (!authName) { setAuthError(t('lp_enter_name')); return; }
                          if (!authEmail) { setAuthError(t('lp_enter_email')); return; }
                          // One rule, shared with the live hint above and with
                          // the disabled state on the button, so the three can
                          // never disagree about what is acceptable.
                          const pwProblem = passwordProblem(authPassword, { email: authEmail, name: authName });
                          if (pwProblem) { setAuthError(t(pwProblem)); return; }
                          if (authPassword !== authConfirm) { setAuthError(t('lp_password_mismatch')); return; }
                          setLoading(true); setAuthError('');
                          const { user, error } = await registerWithEmail(authEmail, authPassword, authName);
                          if (error) {
                            setAuthError(authErrorMessage(error, t) || t('err_auth_generic'));
                            setLoading(false); return;
                          }
                          if (user) {
                            track('sign_up', { method: 'password' });
                            toast.success(t('account_created_verify'));
                            const cur = seedDbIfEmpty();
                            cur.user = { ...cur.user, is_authenticated: true, is_demo: false, email: user.email, displayName: authName, uid: user.uid };
                            saveDb(cur);
                            window.location.replace('/dashboard');
                          }
                          setLoading(false);
                        }}
                        disabled={loading || !authEmail || !authName || !authPassword || !authConfirm}
                        className="w-full py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl text-white font-bold text-sm transition-all shadow-lg flex items-center justify-center gap-2">
                        {loading ? t('lp_creating_account') : t('lp_create_account_btn')}
                      </button>

                      <div className="flex items-center gap-3 my-1">
                        <div className="flex-1 h-px bg-slate-700" />
                        <span className="text-xs text-slate-500">{t('lp_or_sign_up_with')}</span>
                        <div className="flex-1 h-px bg-slate-700" />
                      </div>

                      <button onClick={() => handleSSOClick({ id: 'google', live: true })}
                        disabled={loading}
                        className="w-full py-3 bg-white hover:bg-slate-100 rounded-xl text-slate-900 font-bold text-sm transition-all flex items-center justify-center gap-3 shadow-sm">
                        <svg className="w-4 h-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
                        {t('lp_sign_up_google')}
                      </button>

                      <button onClick={() => handleSSOClick({ id: 'microsoft', live: true })}
                        disabled={loading}
                        className="w-full py-3 bg-white hover:bg-slate-100 rounded-xl text-slate-900 font-bold text-sm transition-all flex items-center justify-center gap-3 shadow-sm">
                        <span className="w-4 h-4 grid grid-cols-2 gap-0.5"><span className="bg-[#F25022] rounded-sm"/><span className="bg-[#7FBA00] rounded-sm"/><span className="bg-[#00A4EF] rounded-sm"/><span className="bg-[#FFB900] rounded-sm"/></span>
                        {t('lp_sign_up_microsoft')}
                      </button>

                      <p className="text-center text-[11px] text-slate-500 leading-relaxed">
                        {t('lp_terms_fine_print')}{' '}
                        <Link to="/terms" className="text-slate-400 hover:text-white underline" onClick={() => setShowAuth(false)}>{t('footer_terms')}</Link>
                        {' '}{t('lp_terms_and')}{' '}
                        <Link to="/privacy" className="text-slate-400 hover:text-white underline" onClick={() => setShowAuth(false)}>{t("hc_privacy_policy")}</Link>
                      </p>
                    </>
                  ) : (
                    <div className="text-center py-6 space-y-4">
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                        <Mail className="w-8 h-8 text-emerald-400" />
                      </div>
                      <div>
                        <div className="text-white font-bold text-lg mb-1">{t('lp_almost_there').replace('{name}', authName.split(' ')[0])}</div>
                        <div className="text-slate-400 text-sm">{t("hc_your_activation_link_is_on_its_way_")}</div>
                        <div className="text-emerald-400 font-semibold text-sm mt-1">{authEmail}</div>
                      </div>
                      <div className="text-slate-500 text-xs px-4">{t('click_link_activate')}</div>
                      <button onClick={() => { setMagicSent(false); setAuthName(''); setAuthEmail(''); }} className="text-sm text-slate-400 hover:text-white transition-colors underline underline-offset-2">
                        {t('lp_start_over')}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* ── SSO TAB ── */}
              {authTab === 'sso' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 mb-4">{t('lp_sso_desc')}</p>
                  {[
                    { id: 'google',    name: 'Google Workspace', sub: 'G Suite / Google Cloud Identity', live: true,  logo: <svg className="w-5 h-5" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg> },
                    { id: 'microsoft', name: 'Microsoft 365',    sub: 'Microsoft Entra ID (OpenID Connect)', live: true,  logo: <div className="w-5 h-5 grid grid-cols-2 gap-0.5"><div className="bg-[#F25022] rounded-sm"/><div className="bg-[#7FBA00] rounded-sm"/><div className="bg-[#00A4EF] rounded-sm"/><div className="bg-[#FFB900] rounded-sm"/></div> },
                    // Okta and SAML 2.0 used to sit here greyed out as "Soon".
                    // Neither exists, no date exists, and the Settings copy
                    // says so: a roadmap promise is not a sign-in option.
                  ].map(p => (
                    <button key={p.id}
                      onClick={() => handleSSOClick({ id: p.id, live: true })}
                      className="w-full flex items-center justify-between p-4 rounded-2xl border transition-all group border-slate-700 bg-slate-800/60 hover:bg-slate-800 hover:border-blue-500/40">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center flex-shrink-0">{p.logo}</div>
                        <div className="text-left">
                          <div className="text-sm font-semibold text-white">{p.name}</div>
                          <div className="text-xs text-slate-500">{p.sub}</div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-blue-400 transition-colors" />
                    </button>
                  ))}
                  <p className="text-xs text-slate-500 pt-1">{t('lp_sso_not_yet')}</p>
                </div>
              )}

              {/* ── Demo + divider ── */}
              <div className="mt-6 pt-5 border-t border-slate-800">
                <button onClick={() => { setShowAuth(false); startDemo(); navigate('/dashboard'); }}
                  className="w-full py-2.5 rounded-xl border border-emerald-600/30 bg-emerald-600/5 hover:bg-emerald-600/10 text-emerald-400 hover:text-emerald-300 text-sm font-semibold transition-all flex items-center justify-center gap-2">
                  <Play className="w-3.5 h-3.5" />
                  {t('lp_try_live_demo')}
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Scroll to Top Button */}
      <ScrollToTop />
    </div>
  );
}
