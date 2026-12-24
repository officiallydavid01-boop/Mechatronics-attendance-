import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';

function safeNext(raw: string | null): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//')) return null;
  return raw;
}

export default function StudentAuth({ mode }: { mode: 'login' | 'signup' }) {
  const { backend, refresh, user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isSignup = mode === 'signup';
  const next = safeNext(new URLSearchParams(location.search).get('next'));

  const [schoolId, setSchoolId] = useState('');
  const [fullName, setFullName] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [classCode, setClassCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (loading || !user) return;
    if (user.role === 'student') {
      navigate(next ?? '/student', { replace: true });
    } else {
      navigate(user.organisationId ? '/classes' : '/org/setup', { replace: true });
    }
  }, [loading, user, navigate, next]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setError(null);
    setInfo(null);

    if (schoolId.trim().length < 2) {
      setError('Enter your school ID.');
      return;
    }
    if (!/^\d{4,6}$/.test(pin)) {
      setError('PIN must be 4 to 6 digits.');
      return;
    }

    if (isSignup) {
      if (fullName.trim().length < 2) {
        setError('Enter your full name.');
        return;
      }
      if (pin !== confirmPin) {
        setError('The two PINs do not match.');
        return;
      }
      if (classCode.trim().length < 4) {
        setError('Enter the class code from your lecturer.');
        return;
      }
    }

    setBusy(true);
    try {
      if (isSignup) {
        const available = await backend.isSchoolIdAvailable(schoolId);
        if (!available) {
          setError('That school ID is already registered. Try logging in instead.');
          return;
        }

        const { needsEmailConfirm } = await backend.signUpStudent(schoolId, fullName, pin);
        if (needsEmailConfirm) {
          setInfo(
            'Account created. Ask the admin to turn off "Confirm email" in Supabase Auth settings, then log in (see SETUP.md).',
          );
          return;
        }

        let joinNotice: string | null = null;
        try {
          await backend.joinClassByCode(classCode);
        } catch (err) {
          joinNotice = `Your account is ready, but the class code failed: ${friendlyError(err)} Join the class on your home page.`;
        }

        await refresh();
        navigate(next ?? '/student', { replace: true, state: joinNotice ? { notice: joinNotice } : undefined });
      } else {
        await backend.signInStudent(schoolId, pin);
        await refresh();
        navigate(next ?? '/student', { replace: true });
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  const otherQuery = next ? `?next=${encodeURIComponent(next)}` : '';

  return (
    <div className="min-h-screen">
      <AppHeader>
        <Link to="/" className="font-semibold text-slate-600 hover:text-slate-900">
          Home
        </Link>
      </AppHeader>

      <main className="mx-auto max-w-md px-4 py-10">
        <Card>
          <h1 className="text-2xl font-bold text-slate-900">{isSignup ? 'Student sign up' : 'Student login'}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {isSignup
              ? 'Use your school ID, your full name and a PIN you choose. No email needed.'
              : 'Use your school ID and PIN.'}
          </p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <Field label="School ID">
              <Input
                value={schoolId}
                onChange={(e) => setSchoolId(e.target.value)}
                placeholder="e.g. MECH/2021/001"
                autoComplete="username"
                autoCapitalize="characters"
                required
              />
            </Field>

            {isSignup ? (
              <Field label="Full name">
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Surname First Name"
                  autoComplete="name"
                  required
                />
              </Field>
            ) : null}

            <Field label="PIN" hint={isSignup ? '4 to 6 digits. You will use this to log in.' : undefined}>
              <Input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                required
              />
            </Field>

            {isSignup ? (
              <>
                <Field label="Confirm PIN">
                  <Input
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    autoComplete="new-password"
                    required
                  />
                </Field>

                <Field label="Class code" hint="The 6-character code from your lecturer.">
                  <Input
                    value={classCode}
                    onChange={(e) => setClassCode(e.target.value.toUpperCase())}
                    placeholder="e.g. K7M2QX"
                    autoCapitalize="characters"
                    required
                  />
                </Field>
              </>
            ) : null}

            {error ? <Alert kind="error">{error}</Alert> : null}
            {info ? <Alert kind="info">{info}</Alert> : null}

            <Button type="submit" disabled={busy} className="w-full">
              {busy ? 'Please wait...' : isSignup ? 'Create student account' : 'Log in'}
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            {isSignup ? (
              <>
                Already have an account?{' '}
                <Link to={`/student/login${otherQuery}`} className="font-semibold text-emerald-700 hover:underline">
                  Log in
                </Link>
              </>
            ) : (
              <>
                New student?{' '}
                <Link to={`/student/signup${otherQuery}`} className="font-semibold text-emerald-700 hover:underline">
                  Create an account
                </Link>
              </>
            )}
          </p>
          <p className="mt-2 text-center text-sm text-slate-600">
            Are you staff?{' '}
            <Link to={isSignup ? '/staff/signup' : '/staff/login'} className="font-semibold text-emerald-700 hover:underline">
              Staff {isSignup ? 'sign up' : 'login'}
            </Link>
          </p>
        </Card>
      </main>
    </div>
  );
}
