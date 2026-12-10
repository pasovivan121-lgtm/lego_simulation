import React, { useEffect, useMemo, useState } from 'react';
import { Bot, KeyRound, Loader2, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import { useTeamStore } from './useTeamStore';
import { supabaseConfigProblem, validatePassword } from '../lib/supabase';

type Mode = 'signin' | 'signup' | 'reset';

/**
 * Sign-in / sign-up modal. Never rendered on launch: the app starts in Local
 * Mode and this opens only when the user asks for Team Sync.
 */
export const AuthScreen: React.FC = () => {
  const open = useTeamStore((s) => s.showAuth);
  const setOpen = useTeamStore((s) => s.setShowAuth);
  const configured = useTeamStore((s) => s.configured);
  const session = useTeamStore((s) => s.session);

  const signIn = useTeamStore((s) => s.signIn);
  const signUp = useTeamStore((s) => s.signUp);
  const resetPassword = useTeamStore((s) => s.resetPassword);
  const clearAuthMessages = useTeamStore((s) => s.clearAuthMessages);
  const loading = useTeamStore((s) => s.authLoading);
  const error = useTeamStore((s) => s.authError);
  const notice = useTeamStore((s) => s.authNotice);

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const strength = useMemo(() => validatePassword(password), [password]);

  // Close as soon as the session lands (sign-in or confirmed sign-up).
  useEffect(() => {
    if (open && session) setOpen(false);
  }, [open, session, setOpen]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  if (!open) return null;

  const switchMode = (next: Mode) => {
    setMode(next);
    setLocalError(null);
    clearAuthMessages();
  };

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setLocalError(null);
    clearAuthMessages();

    if (!configured) {
      const reason =
        supabaseConfigProblem ??
        'Team cloud is not configured in this build — everything stays on this PC.';
      console.error('[auth] submit blocked:', reason);
      setLocalError(reason);
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (mode === 'reset') {
      await resetPassword(email);
      return;
    }

    if (mode === 'signup') {
      if (!strength.ok) {
        setLocalError(`Password needs ${strength.errors.join(', ')}.`);
        return;
      }
      if (password !== confirm) {
        setLocalError('Passwords do not match.');
        return;
      }
      await signUp(email, password, displayName);
      return;
    }

    if (!password) {
      setLocalError('Enter your password.');
      return;
    }
    await signIn(email, password);
  };

  const message = localError ?? error ?? supabaseConfigProblem;

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-ide-panel border border-ide-border shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto pointer-events-auto relative z-50">
        <div className="px-6 pt-6 pb-4 border-b border-ide-border flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 flex items-center justify-center text-slate-950 font-black text-lg">
              B
            </div>
            <div>
              <div className="font-extrabold tracking-tight text-slate-100">
                Brickfliks <span className="text-amber-400">Builder</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Optional — your local projects stay on this PC
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            title="Back to Local Mode"
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-ide-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!configured ? (
          <div className="mx-5 mt-4 p-2.5 rounded-lg bg-red-950/60 border border-red-500/50 text-[11px] text-red-200 leading-relaxed">
            <div className="font-bold">Sign-in is unavailable in this build:</div>
            <div className="mt-0.5">
              {supabaseConfigProblem ??
                'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.'}
            </div>
            <div className="mt-1 text-red-300/80">
              You can still use Local Mode — projects stay on this computer.
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-3 gap-1 p-2 bg-ide-bg border-b border-ide-border text-[11px] font-semibold">
          {(
            [
              ['signin', 'Sign in'],
              ['signup', 'Create account'],
              ['reset', 'Reset password'],
            ] as [Mode, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => switchMode(id)}
              className={`py-1.5 rounded-md transition-colors ${
                mode === id
                  ? 'bg-ide-surface text-amber-400 border border-amber-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="p-5 space-y-3">
          {mode === 'signup' ? (
            <label className="block space-y-1">
              <span className="text-xs text-slate-300 font-semibold">Display name</span>
              <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-ide-bg border border-ide-border focus-within:border-amber-500/60">
                <User className="w-3.5 h-3.5 text-slate-500" />
                <input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ivan Petrov"
                  autoComplete="name"
                  className="flex-1 bg-transparent outline-none text-sm"
                />
              </div>
            </label>
          ) : null}

          <label className="block space-y-1">
            <span className="text-xs text-slate-300 font-semibold">Email</span>
            <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-ide-bg border border-ide-border focus-within:border-amber-500/60">
              <Mail className="w-3.5 h-3.5 text-slate-500" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="team@school.bg"
                autoComplete="email"
                className="flex-1 bg-transparent outline-none text-sm"
              />
            </div>
          </label>

          {mode !== 'reset' ? (
            <label className="block space-y-1">
              <span className="text-xs text-slate-300 font-semibold">Password</span>
              <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-ide-bg border border-ide-border focus-within:border-amber-500/60">
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className="flex-1 bg-transparent outline-none text-sm"
                />
              </div>
            </label>
          ) : null}

          {mode === 'signup' ? (
            <>
              <label className="block space-y-1">
                <span className="text-xs text-slate-300 font-semibold">Confirm password</span>
                <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-ide-bg border border-ide-border focus-within:border-amber-500/60">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                  <input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    className="flex-1 bg-transparent outline-none text-sm"
                  />
                </div>
              </label>
              <div className="space-y-1">
                <div className="h-1 rounded bg-ide-bg overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      strength.ok
                        ? 'w-full bg-emerald-500'
                        : password.length === 0
                          ? 'w-0'
                          : `bg-amber-500 ${password.length < 8 ? 'w-1/3' : 'w-2/3'}`
                    }`}
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  8+ characters with uppercase, lowercase and a number.
                </p>
              </div>
            </>
          ) : null}

          {message ? (
            <div
              role="alert"
              className="p-2 rounded-lg bg-red-950/50 border border-red-500/40 text-[11px] text-red-300 whitespace-pre-line break-words"
            >
              {message}
            </div>
          ) : null}

          {notice ? (
            <div className="p-2 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-[11px] text-emerald-300">
              {notice}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={loading}
            title={configured ? undefined : 'Supabase keys missing — click to see the exact reason'}
            className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            <span>
              {mode === 'signup'
                ? 'Create team account'
                : mode === 'reset'
                  ? 'Send reset link'
                  : 'Sign in'}
            </span>
          </button>

          <p className="flex items-start gap-1.5 text-[10px] text-slate-500 leading-relaxed pt-1">
            <Bot className="w-3 h-3 mt-0.5 shrink-0" />
            You can close this at any time — Local Mode keeps every project, mat, robot and script
            on this computer.
          </p>
        </form>
      </div>
    </div>
  );
};
