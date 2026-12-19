import React, { useState } from 'react';
import {
  LogIn,
  UserPlus,
  GraduationCap,
  AlertCircle,
  CheckCircle2,
  X,
  Mail,
  KeyRound,
  ArrowLeft,
  Eye,
  EyeOff
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export type AuthModalMode = 'signin' | 'signup' | 'forgot' | 'reset';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: AuthModalMode;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'signin' }) => {
  const {
    user,
    signInWithPassword,
    signUpWithPassword,
    requestPasswordReset,
    updatePassword,
    cancelPasswordRecovery,
    isSupabaseConnected,
    setDemoRole
  } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [resetComplete, setResetComplete] = useState(false);
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setSuccessMsg(null);
      setResetComplete(false);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      if (initialMode === 'forgot' && user?.email) {
        setEmail(user.email);
      }
    }
  }, [isOpen, initialMode, user?.email]);

  if (!isOpen) return null;

  const handleClose = () => {
    if (mode === 'reset' && !resetComplete) {
      cancelPasswordRecovery();
    }
    onClose();
  };

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    setResetComplete(false);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    if (!isSupabaseConnected) {
      setErrorMsg('Supabase is not configured yet. Use the demo role buttons below to explore.');
      setLoading(false);
      return;
    }

    try {
      if (mode === 'signin') {
        const { error } = await signInWithPassword(email.trim(), password);
        if (error) {
          setErrorMsg(error.message);
        } else {
          onClose();
        }
      } else if (mode === 'signup') {
        if (!fullName.trim()) {
          setErrorMsg('Full name is required to register');
          setLoading(false);
          return;
        }
        const { error } = await signUpWithPassword(email.trim(), password, fullName.trim());
        if (error) {
          setErrorMsg(error.message);
        } else {
          setSuccessMsg('Account created! Please check your email to confirm registration or sign in.');
        }
      } else if (mode === 'forgot') {
        const targetEmail = email.trim();
        if (!targetEmail) {
          setErrorMsg('Please enter your registered email address.');
          setLoading(false);
          return;
        }
        const { error } = await requestPasswordReset(targetEmail);
        if (error) {
          setErrorMsg(error.message);
        } else {
          setSuccessMsg(
            `Password reset link sent to ${targetEmail}. Open the link in your Gmail (check Spam/Junk too) to set a new password.`
          );
        }
      } else if (mode === 'reset') {
        if (password.length < 6) {
          setErrorMsg('New password must be at least 6 characters long.');
          setLoading(false);
          return;
        }
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match. Please re-enter carefully.');
          setLoading(false);
          return;
        }
        const { error } = await updatePassword(password);
        if (error) {
          setErrorMsg(error.message);
        } else {
          setResetComplete(true);
          setSuccessMsg('Your password has been updated successfully. You are now signed in.');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'An unexpected authentication error occurred.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const subtitle =
    mode === 'signin'
      ? 'Sign in to access your student leads pipeline'
      : mode === 'signup'
      ? 'Create a staff counselor account'
      : mode === 'forgot'
      ? 'We will email a secure password reset link to your Gmail'
      : 'Choose a strong new password for your BrightPath account';

  const heading =
    mode === 'forgot' ? 'Reset Password' : mode === 'reset' ? 'Set New Password' : 'BrightPath CRM';

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2000,
        padding: '16px'
      }}
    >
      <div
        className="modal-content"
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '440px',
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
        }}
      >
        {/* Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
            color: '#ffffff',
            padding: '24px 20px',
            position: 'relative'
          }}
        >
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close authentication modal"
            style={{
              position: 'absolute',
              top: '16px',
              right: '16px',
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer'
            }}
          >
            <X size={20} />
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
            <div
              style={{
                background: '#4f46e5',
                padding: '8px',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {mode === 'forgot' ? (
                <Mail size={22} color="#ffffff" />
              ) : mode === 'reset' ? (
                <KeyRound size={22} color="#ffffff" />
              ) : (
                <GraduationCap size={22} color="#ffffff" />
              )}
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>{heading}</h2>
              <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Staff & Counselor Portal</span>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: '0.8rem', color: '#cbd5e1' }}>{subtitle}</p>
        </div>

        {/* Tab Toggle (only for Sign In / Register) */}
        {(mode === 'signin' || mode === 'signup') && (
          <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <button
              type="button"
              onClick={() => switchMode('signin')}
              style={{
                flex: 1,
                padding: '12px',
                border: 'none',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'signin' ? '#ffffff' : 'transparent',
                color: mode === 'signin' ? '#2563eb' : '#64748b',
                borderBottom: mode === 'signin' ? '2px solid #2563eb' : 'none'
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              style={{
                flex: 1,
                padding: '12px',
                border: 'none',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'signup' ? '#ffffff' : 'transparent',
                color: mode === 'signup' ? '#2563eb' : '#64748b',
                borderBottom: mode === 'signup' ? '2px solid #2563eb' : 'none'
              }}
            >
              Register
            </button>
          </div>
        )}

        {/* Form Body */}
        <div style={{ padding: '24px' }}>
          {errorMsg && (
            <div
              role="alert"
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
                color: '#b91c1c',
                fontSize: '0.825rem',
                lineHeight: 1.5
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                  marginBottom: errorMsg.toLowerCase().includes('email not confirmed') ? '6px' : '0'
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
              {errorMsg.toLowerCase().includes('email not confirmed') && (
                <div style={{ marginTop: '4px', fontSize: '0.78rem', color: '#7f1d1d' }}>
                  Supabase requires email confirmation before signing in. To confirm instantly:
                  <div
                    style={{
                      background: '#1e293b',
                      color: '#e2e8f0',
                      padding: '6px 8px',
                      borderRadius: '4px',
                      fontFamily: 'monospace',
                      fontSize: '0.72rem',
                      marginTop: '6px',
                      userSelect: 'all'
                    }}
                  >
                    UPDATE auth.users SET email_confirmed_at = now() WHERE email = '{email.trim() || 'your-email'}';
                  </div>
                  <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#991b1b' }}>
                    Tip: In Supabase Dashboard &rarr; <em>Auth &rarr; Providers &rarr; Email</em>, toggle off{' '}
                    <strong>Confirm email</strong> to disable this requirement during development.
                  </div>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              style={{
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderRadius: '8px',
                padding: '12px 14px',
                marginBottom: '16px',
                color: '#15803d',
                fontSize: '0.82rem',
                lineHeight: 1.5,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px'
              }}
            >
              <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{successMsg}</span>
            </div>
          )}

          {resetComplete ? (
            <button
              type="button"
              onClick={onClose}
              className="btn-primary"
              style={{
                width: '100%',
                padding: '10px',
                fontSize: '0.9rem',
                justifyContent: 'center'
              }}
            >
              Continue to BrightPath CRM
            </button>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {mode === 'signup' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Pooja Nair"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                  />
                </div>
              )}

              {mode !== 'reset' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="counselor@brightpath.edu"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.875rem' }}
                  />
                </div>
              )}

              {(mode === 'signin' || mode === 'signup' || mode === 'reset') && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                      {mode === 'reset' ? 'New Password' : 'Password'}
                    </label>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          color: '#4f46e5',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder={mode === 'reset' ? 'At least 6 characters' : '••••••••'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 38px 9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      style={{
                        position: 'absolute',
                        right: '8px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: '4px'
                      }}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'reset' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Confirm New Password
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '9px 38px 9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      style={{
                        position: 'absolute',
                        right: '8px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#64748b',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        padding: '4px'
                      }}
                    >
                      {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-primary"
                style={{
                  width: '100%',
                  padding: '10px',
                  fontSize: '0.9rem',
                  justifyContent: 'center',
                  marginTop: '6px',
                  opacity: loading ? 0.7 : 1
                }}
              >
                {loading ? (
                  <span>
                    {mode === 'forgot'
                      ? 'Sending Reset Link...'
                      : mode === 'reset'
                      ? 'Updating Password...'
                      : 'Authenticating...'}
                  </span>
                ) : mode === 'signin' ? (
                  <>
                    <LogIn size={16} /> <span>Sign In</span>
                  </>
                ) : mode === 'signup' ? (
                  <>
                    <UserPlus size={16} /> <span>Create Staff Account</span>
                  </>
                ) : mode === 'forgot' ? (
                  <>
                    <Mail size={16} /> <span>Send Reset Link to Email</span>
                  </>
                ) : (
                  <>
                    <KeyRound size={16} /> <span>Update Password</span>
                  </>
                )}
              </button>

              {mode === 'forgot' && !user && (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#64748b',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    marginTop: '2px'
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Back to Sign In</span>
                </button>
              )}

              {mode === 'forgot' && user && (
                <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#64748b', textAlign: 'center' }}>
                  You can also click the link sent to your inbox to update your password safely.
                </p>
              )}
            </form>
          )}

          {/* Quick Demo Switcher if Supabase is offline */}
          {!isSupabaseConnected && (mode === 'signin' || mode === 'signup') && (
            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #f1f5f9' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  color: '#64748b',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  display: 'block',
                  marginBottom: '8px'
                }}
              >
                Quick Demo Role Selector (Offline Mode)
              </span>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    setDemoRole('admin');
                    onClose();
                  }}
                  style={{ flex: 1, padding: '6px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Admin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoRole('manager');
                    onClose();
                  }}
                  style={{ flex: 1, padding: '6px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Manager
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDemoRole('counsellor');
                    onClose();
                  }}
                  style={{ flex: 1, padding: '6px', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#f8fafc', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Counsellor
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
