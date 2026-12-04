import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Store as StoreIcon,
  BarChart3,
  KeyRound,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

interface LandingAndAuthProps {
  onAuthSuccess: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
  onOpenSampleStoreSlug?: (slug: string) => void;
}

export function LandingAndAuth({ onAuthSuccess, onToast, onOpenSampleStoreSlug }: LandingAndAuthProps) {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [storeLookupSlug, setStoreLookupSlug] = useState('');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [generatedTokenNotice, setGeneratedTokenNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');

  const openModal = (mode: AuthMode) => {
    setAuthMode(mode);
    setFormError('');
    setGeneratedTokenNotice(null);
    setAuthModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setLoading(true);

    try {
      if (authMode === 'login') {
        await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        onToast('success', 'Signed in to SELLIFY.');
        setAuthModalOpen(false);
        await onAuthSuccess();
      } else if (authMode === 'signup') {
        const res = await apiFetch<{ verificationTokenPreview?: string }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        });
        if (res.verificationTokenPreview) {
          onToast('success', 'Account created. You can verify your email anytime in Settings.');
        } else {
          onToast('success', 'Account created successfully.');
        }
        setAuthModalOpen(false);
        await onAuthSuccess();
      } else if (authMode === 'forgot') {
        const res = await apiFetch<{ message: string; resetTokenPreview?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        if (res.resetTokenPreview) {
          setGeneratedTokenNotice(res.resetTokenPreview);
          setResetToken(res.resetTokenPreview);
        }
        onToast('success', res.message);
        setAuthMode('reset');
      } else if (authMode === 'reset') {
        await apiFetch('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token: resetToken, newPassword: password }),
        });
        onToast('success', 'Password updated. Please sign in with your new password.');
        setAuthMode('login');
        setPassword('');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FAFAFA]/95 backdrop-blur-sm border-b border-neutral-200">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-xl font-bold tracking-tight text-[#111827] whitespace-nowrap shrink-0"
          >
            SELLIFY
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600">
            <a href="#platform" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#security" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              PIN Security
            </a>
            <a href="#pricing" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Plans
            </a>
            <a href="#storefront-visit" className="hover:text-[#111827] transition-colors whitespace-nowrap shrink-0">
              Visit Store
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => openModal('login')}
              className="px-4 py-2 text-sm font-medium text-neutral-700 hover:text-[#111827] transition-colors whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => openModal('signup')}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
            >
              Start Free Store
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-[1280px] mx-auto px-6 py-16 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-neutral-500 mb-4">
                Your Business · Your Store · Your Freedom
              </p>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#111827] leading-[1.1] text-balance mb-6">
                Run your online store with merchant-grade control.
              </h1>
              <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-xl mb-8">
                SELLIFY gives independent brands a clean storefront, real-time inventory and order management,
                cash-on-delivery checkout, and hardware-style PIN protection in one unified workspace.
              </p>

              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Launch Your Store
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openModal('login')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#111827] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Merchant Sign In
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[340px] rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-100">
                <img
                  src="/src/assets/images/sellify_hero_studio_1796392648939.jpg"
                  alt="SELLIFY packaged commerce studio parcels on stone surface"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Section */}
        <section id="platform" className="bg-[#F3F4F6] border-y border-neutral-200 py-16 lg:py-20">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight text-balance mb-3">
                Built for daily retail operations, not guesswork.
              </h2>
              <p className="text-neutral-600 text-base">
                Every store, product variant, customer profile, and stock deduction stays synchronized in your private database.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="w-10 h-10 rounded-lg bg-[#111827] text-white flex items-center justify-center mb-4">
                  <StoreIcon className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-[#111827] mb-2">
                  Instant Public Storefront
                </h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Publish your branded catalog with custom URL slug, product variants, multi-image galleries, and frictionless Cash on Delivery checkout.
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="w-10 h-10 rounded-lg bg-[#111827] text-white flex items-center justify-center mb-4">
                  <BarChart3 className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-[#111827] mb-2">
                  Transactional Stock & Analytics
                </h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Stock automatically reduces when an order is confirmed and restores if cancelled. Track real revenue, average order value, and top sellers.
                </p>
              </div>

              <div className="bg-white border border-neutral-200 rounded-xl p-6">
                <div className="w-10 h-10 rounded-lg bg-[#111827] text-white flex items-center justify-center mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-semibold text-[#111827] mb-2">
                  Salted PIN Lock & PRO Codes
                </h3>
                <p className="text-sm text-neutral-600 leading-relaxed">
                  Protect sensitive merchant revenue behind an encrypted 4 or 6-digit PIN with auto-lock, attempt lockout, and verified SELLIFY PRO licensing.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Security Showcase Split */}
        <section id="security" className="max-w-[1280px] mx-auto px-6 py-16 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-5">
              <div className="h-full min-h-[300px] rounded-2xl overflow-hidden border border-neutral-200 bg-neutral-100">
                <img
                  src="/src/assets/images/sellify_craft_workspace_1796392650947.jpg"
                  alt="Merchant packing retail orders at fulfillment counter"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col justify-center">
              <p className="text-sm font-medium text-neutral-500 mb-3">
                PIN Protection & Access Control
              </p>
              <h2 className="text-3xl font-bold text-[#111827] tracking-tight text-balance mb-4">
                Your dashboard stays private even on shared devices.
              </h2>
              <p className="text-neutral-600 text-base leading-relaxed mb-6">
                Enable your personal 4-digit or 6-digit security PIN in Settings. SELLIFY enforces PIN lock on the server, preventing bypass on page reload or direct URL access, and automatically locks after inactivity.
              </p>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="border border-neutral-200 bg-white rounded-xl p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] mb-1">
                    <Lock className="w-4 h-4 text-neutral-700" />
                    Server-Enforced Lock
                  </div>
                  <p className="text-xs text-neutral-600">
                    All business data remains withheld until your salted scrypt PIN hash is verified.
                  </p>
                </div>
                <div className="border border-neutral-200 bg-white rounded-xl p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] mb-1">
                    <KeyRound className="w-4 h-4 text-neutral-700" />
                    Brute-Force Lockout
                  </div>
                  <p className="text-xs text-neutral-600">
                    Rate limiting pauses PIN checks after repeated errors and recovers securely via account password.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Plans Comparison */}
        <section id="pricing" className="bg-[#F3F4F6] border-y border-neutral-200 py-16 lg:py-20">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-2xl mb-12">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#111827] tracking-tight mb-3">
                Start free, unlock SELLIFY PRO when you scale.
              </h2>
              <p className="text-neutral-600 text-base">
                Every merchant gets a complete working store at zero cost. Upgrade anytime using a verified SELLIFY PRO activation code.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6 max-w-4xl">
              <div className="bg-white border border-neutral-200 rounded-2xl p-7 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-500">For new merchants</p>
                  <h3 className="text-2xl font-bold text-[#111827] mt-1">Free Plan</h3>
                  <p className="text-3xl font-bold text-[#111827] mt-4 tabular-nums">$0</p>
                  <ul className="mt-6 space-y-3 text-sm text-neutral-700">
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      1 published online storefront with unique URL
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      Up to 25 products with variants & images
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      Cash on Delivery checkout & order tracking
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      Encrypted 4 or 6-digit PIN security lock
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className="mt-8 w-full py-2.5 px-4 text-sm font-semibold text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors"
                >
                  Create Free Account
                </button>
              </div>

              <div className="bg-[#111827] text-white border border-neutral-800 rounded-2xl p-7 flex flex-col justify-between">
                <div>
                  <p className="text-sm font-medium text-neutral-400">For growing operations</p>
                  <h3 className="text-2xl font-bold text-white mt-1">SELLIFY PRO</h3>
                  <p className="text-lg font-semibold text-emerald-400 mt-4">
                    Code or Admin Activated (Lifetime / Expiring)
                  </p>
                  <ul className="mt-6 space-y-3 text-sm text-neutral-200">
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      Unlimited online stores & custom URLs
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      Unlimited products, variants & galleries
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      Full revenue, AOV & customer growth reports
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                      Supports Lifetime, Expiring, One-Time & Daily codes
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className="mt-8 w-full py-2.5 px-4 text-sm font-semibold text-[#111827] bg-white hover:bg-neutral-100 rounded-lg transition-colors"
                >
                  Get Started & Activate PRO
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Visit a Public Storefront */}
        <section id="storefront-visit" className="max-w-[1280px] mx-auto px-6 py-16">
          <div className="bg-white border border-neutral-200 rounded-2xl p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h3 className="text-xl font-bold text-[#111827]">Have a SELLIFY store link?</h3>
              <p className="text-sm text-neutral-600 mt-1">
                Enter a merchant’s store slug below to browse their live storefront and place an order without signing in.
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = storeLookupSlug.trim().toLowerCase();
                if (cleaned && onOpenSampleStoreSlug) {
                  onOpenSampleStoreSlug(cleaned);
                }
              }}
              className="flex items-center gap-2 w-full md:w-auto"
            >
              <input
                type="text"
                value={storeLookupSlug}
                onChange={(e) => setStoreLookupSlug(e.target.value)}
                placeholder="store-slug"
                className="flex-1 md:w-60 px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
              />
              <button
                type="submit"
                className="px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
              >
                Open Store
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-neutral-200 bg-white py-8">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-neutral-500">
          <span className="font-semibold text-[#111827]">SELLIFY</span>
          <span>Your Business. Your Store. Your Freedom.</span>
        </div>
      </footer>

      {/* Auth Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-md w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-xl font-bold text-[#111827]">
                  {authMode === 'login' && 'Sign in to SELLIFY'}
                  {authMode === 'signup' && 'Create your SELLIFY account'}
                  {authMode === 'forgot' && 'Forgot your password?'}
                  {authMode === 'reset' && 'Reset your password'}
                </h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {authMode === 'login' && 'Access your stores, orders, and analytics.'}
                  {authMode === 'signup' && 'Start your private e-commerce workspace.'}
                  {authMode === 'forgot' && 'Enter your email to generate a reset token.'}
                  {authMode === 'reset' && 'Enter your reset token and choose a new password.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
                aria-label="Close authentication modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {formError}
              </div>
            )}

            {generatedTokenNotice && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <p className="font-semibold mb-1">Password Reset Token Generated:</p>
                <code className="font-mono break-all select-all">{generatedTokenNotice}</code>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {authMode === 'signup' && (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rahmatullah Shah"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>
              )}

              {(authMode === 'login' || authMode === 'signup' || authMode === 'forgot') && (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@business.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>
              )}

              {authMode === 'reset' && (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Reset Token</label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste reset token"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>
              )}

              {(authMode === 'login' || authMode === 'signup' || authMode === 'reset') && (
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">
                    {authMode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={authMode === 'login' ? 1 : 8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authMode === 'login' ? 'Enter your password' : 'Minimum 8 characters'}
                      className="w-full px-3.5 py-2.5 pr-10 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 p-1"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 disabled:opacity-60 transition-colors"
              >
                {loading
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? 'Sign In'
                    : authMode === 'signup'
                      ? 'Create Account'
                      : authMode === 'forgot'
                        ? 'Generate Reset Token'
                        : 'Update Password'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-neutral-200 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
              {authMode === 'login' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('forgot');
                      setFormError('');
                    }}
                    className="hover:text-[#111827] underline-offset-2 hover:underline"
                  >
                    Forgot password?
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setFormError('');
                    }}
                    className="font-semibold text-[#111827] hover:underline"
                  >
                    Create new account
                  </button>
                </>
              )}
              {authMode === 'signup' && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setFormError('');
                  }}
                  className="font-semibold text-[#111827] hover:underline ml-auto"
                >
                  Already have an account? Sign in
                </button>
              )}
              {(authMode === 'forgot' || authMode === 'reset') && (
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setFormError('');
                  }}
                  className="font-semibold text-[#111827] hover:underline"
                >
                  Back to Sign In
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
