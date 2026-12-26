import React, { useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../../app/AuthContext';
import {
  buttonPrimaryClassName,
  buttonSecondaryClassName,
  FieldLabel,
  inputClassName,
} from '../../components/ui/Primitives';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthView() {
  const {
    status,
    firebaseUser,
    error,
    notice,
    isBusy,
    isFirebaseConfigured,
    missingConfigKeys,
    firebaseProjectId,
    localDevEnabled,
    localDevProfiles,
    signIn,
    signUp,
    sendPasswordReset,
    signInLocalDev,
    signOut,
    refreshIdentity,
    clearMessages,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setFormError(null);
    clearMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFormError('Please enter a valid work email address.');
      return;
    }

    if (mode === 'reset') {
      await sendPasswordReset(trimmedEmail);
      return;
    }

    if (password.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      await signUp(trimmedEmail, password, displayName);
      return;
    }

    await signIn(trimmedEmail, password);
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-[#F1F5F9] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-[#1456FF]/20 border border-[#1456FF]/50 flex items-center justify-center shrink-0">
            <Briefcase className="w-4 h-4 text-[#5B8CFF]" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-100">
              CEO OS · Adziink Group
            </h1>
            <p className="text-xs text-slate-400">
              Verified Executive Workspace · Adziink &amp; Tamkin Express
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-[#131822] border border-white/[0.08] p-6 space-y-5">
          {(status === 'loading' || status === 'verifying') && (
            <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-6 h-6 text-[#5B8CFF] animate-spin" />
              <div className="text-sm font-medium text-slate-200">
                {status === 'verifying'
                  ? 'Verifying organization & role claims...'
                  : 'Restoring authentication session...'}
              </div>
              <p className="text-xs text-slate-400">
                Checking Firebase Authentication and server RBAC authorization.
              </p>
            </div>
          )}

          {status === 'unconfigured' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-md bg-amber-500/10 border border-amber-500/25">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-semibold text-amber-300">
                    Firebase Authentication Not Configured
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    Access to CEO OS fails closed until client Firebase Authentication environment
                    variables are configured for project{' '}
                    <span className="font-mono text-slate-100">{firebaseProjectId}</span>.
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Missing Public Environment Keys
                </div>
                <ul className="rounded-md bg-[#0B0E14] border border-white/[0.07] p-3 space-y-1 font-mono text-[11px] text-slate-300">
                  {missingConfigKeys.map((key) => (
                    <li key={key}>{key}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {status === 'claim_error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-md bg-rose-500/10 border border-rose-500/25">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-xs">
                  <div className="font-semibold text-rose-300">
                    Workspace Authorization Required
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    {error ??
                      'Your Firebase account is authenticated, but required organization/role custom claims are missing or inactive.'}
                  </p>
                </div>
              </div>

              {firebaseUser && (
                <dl className="rounded-md bg-[#0B0E14] border border-white/[0.07] divide-y divide-white/[0.06] text-xs px-3">
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-slate-500">Signed-in Email</dt>
                    <dd className="text-slate-200 font-mono">{firebaseUser.email ?? '—'}</dd>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <dt className="text-slate-500">Firebase UID</dt>
                    <dd className="text-slate-300 font-mono truncate max-w-[210px]">
                      {firebaseUser.uid}
                    </dd>
                  </div>
                </dl>
              )}

              <p className="text-xs text-slate-400 leading-relaxed">
                Roles and division permissions cannot be self-assigned. Ask an administrator to
                assign <span className="font-mono text-slate-300">organizationId</span>,{' '}
                <span className="font-mono text-slate-300">role</span>,{' '}
                <span className="font-mono text-slate-300">allowedDivisions</span>, and{' '}
                <span className="font-mono text-slate-300">accountStatus</span> via the server
                claims CLI, then click Retry Verification.
              </p>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void refreshIdentity()}
                  className={`${buttonPrimaryClassName} flex-1`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>Retry Verification</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void signOut()}
                  className={buttonSecondaryClassName}
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {status === 'unauthenticated' && localDevEnabled && !isFirebaseConfigured && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-md bg-amber-500/10 border border-amber-500/30">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                      LOCAL_DEVELOPMENT_AUTH
                    </span>
                    <span className="font-semibold text-amber-200">
                      Safe Local Development Mode
                    </span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    Firebase Authentication and Firestore remain disconnected. Choose a
                    server-generated development identity below to test verified RBAC enforcement
                    locally. Roles and permissions are never accepted from the browser.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-md p-3"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-md p-3"
                >
                  {notice}
                </div>
              )}

              <div className="space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Select Server-Issued Test Profile (6 RBAC Roles)
                </div>
                <div className="space-y-2">
                  {localDevProfiles.map((profile) => (
                    <button
                      key={profile.profileId}
                      type="button"
                      disabled={isBusy}
                      onClick={() => void signInLocalDev(profile.profileId)}
                      className="w-full text-left px-3.5 py-2.5 rounded-md bg-[#0B0E14] hover:bg-[#171E2C] border border-white/[0.08] hover:border-[#1456FF]/50 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100">
                          {profile.displayName}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#1456FF]/15 text-[#7CA4FF] border border-[#1456FF]/30">
                          {profile.role}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
                        <span>{profile.organizationId}</span>
                        <span>{profile.allowedDivisions.join(', ')}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {status === 'unauthenticated' && (!localDevEnabled || isFirebaseConfigured) && (
            <>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-100">
                  {mode === 'signin'
                    ? 'Sign in to CEO OS'
                    : mode === 'signup'
                      ? 'Create executive account'
                      : 'Reset password'}
                </h2>
                <p className="text-xs text-slate-400">
                  {mode === 'signin'
                    ? 'Authenticate with your verified Firebase Email & Password credentials.'
                    : mode === 'signup'
                      ? 'New accounts require admin claim provisioning before workspace access is granted.'
                      : 'We will email a password reset link through Firebase Authentication.'}
                </p>
              </div>

              {(formError || error) && (
                <div
                  role="alert"
                  className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-md p-3"
                >
                  {formError ?? error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-md p-3"
                >
                  {notice}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <FieldLabel htmlFor="auth-display-name">Full Name (Optional)</FieldLabel>
                    <div className="relative">
                      <UserIcon className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-display-name"
                        type="text"
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Tariq Al-Mansoori"
                        className={`${inputClassName} pl-9`}
                      />
                    </div>
                  </div>
                )}

                <div>
                  <FieldLabel htmlFor="auth-email">Work Email</FieldLabel>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@adziinkgroup.com"
                      className={`${inputClassName} pl-9`}
                    />
                  </div>
                </div>

                {mode !== 'reset' && (
                  <div>
                    <FieldLabel htmlFor="auth-password">Password</FieldLabel>
                    <div className="relative">
                      <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        className={`${inputClassName} pl-9 pr-9`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className={`${buttonPrimaryClassName} w-full`}
                >
                  {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? 'Create Account'
                        : 'Send Reset Email'}
                  </span>
                </button>
              </form>

              <div className="pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                {mode === 'signin' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="hover:text-slate-200 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="text-[#5B8CFF] hover:text-blue-300 cursor-pointer"
                    >
                      Create account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="text-[#5B8CFF] hover:text-blue-300 cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="text-[11px] text-slate-500 flex items-center justify-between px-1">
          <span>
            {localDevEnabled && !isFirebaseConfigured
              ? 'Auth: LOCAL_DEVELOPMENT_AUTH'
              : `Project: ${firebaseProjectId}`}
          </span>
          <span>Server-verified RBAC · Phase 8.2</span>
        </div>
      </div>
    </div>
  );
}
