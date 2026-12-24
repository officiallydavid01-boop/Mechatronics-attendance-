import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';

export default function StaffAuth({ mode }: { mode: 'login' | 'signup' }) {
  const { backend, refresh, user, loading } = useAuth();
  const navigate = useNavigate();
  const isSignup = mode === 'signup';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user || user.role === 'student') return;
    navigate(user.organisationId ? '/classes' : '/org/setup', { replace: true });
  }, [loading, user, navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setError(null);
    setInfo(null);

    if (isSignup && fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (isSignup) {
        const { needsEmailConfirm } = await backend.signUpStaff(email, password, fullName);
        if (needsEmailConfirm) {
          setInfo(
            'Account created. Confirm your email before logging in. Tip: turn off "Confirm email" in Supabase Auth settings so staff can log in right away (see SETUP.md).',
          );
          return;
        }
        await refresh();
        navigate('/org/setup', { replace: true });
      } else {
        await backend.signInStaff(email, password);
        const me = await refresh();
        navigate(me?.organisationId ? '/classes' : '/org/setup', { replace: true });
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader>
        <Link to="/" className="font-semibold text-slate-600 hover:text-slate-900">
          Home
        </Link>
      </AppHeader>

      <main className="mx-auto max-w-md px-4 py-10">
        <Card>
          <h1 className="text-2xl font-bold text-slate-900">{isSignup ? 'Staff sign up' : 'Staff login'}</h1>
          <p className="mt-1 text-sm text-slate-600">
            For lecturers and school admins. Use your email and password.
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            {isSignup ? (
              <Field label="Full name">
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Jane Doe"
                  autoComplete="name"
                  required
                />
              </Field>
            ) : null}

            <Field label="Email">
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@school.edu"
                autoComplete="email"
                required
              />
            </Field>

            <Field label="Password" hint={isSignup ? 'At least 6 characters.' : undefined}>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
              />
            </Field>

            {error ? <Alert kind="error">{error}</Alert> : null}
            {info ? <Alert kind="info">{info}</Alert> : null}

            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Please wait...' : isSignup ? 'Create staff account' : 'Log in'}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            {isSignup ? (
              <>
                Already have an account?{' '}
                <Link to="/staff/login" className="font-semibold text-emerald-700 hover:underline">
                  Log in
                </Link>
              </>
            ) : (
              <>
                New here?{' '}
                <Link to="/staff/signup" className="font-semibold text-emerald-700 hover:underline">
                  Create a staff account
                </Link>
              </>
            )}
          </p>
          <p className="mt-2 text-center text-sm text-slate-600">
            Are you a student?{' '}
            <Link to={isSignup ? '/student/signup' : '/student/login'} className="font-semibold text-emerald-700 hover:underline">
              Student {isSignup ? 'sign up' : 'login'}
            </Link>
          </p>
        </Card>
      </main>
    </div>
  );
}
