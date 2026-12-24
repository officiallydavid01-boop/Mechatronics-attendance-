import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, CodeBox, Field, Input, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';
import type { ClassRow } from '../lib/types';

export default function StudentHome() {
  const { backend, user, refresh, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const initialNotice = (location.state as { notice?: unknown } | null)?.notice;
  const [notice, setNotice] = useState<string | null>(
    typeof initialNotice === 'string' ? initialNotice : null,
  );
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!backend) return;
    setLoading(true);
    setError(null);
    try {
      setClasses(await backend.listMyClasses());
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleJoin(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setJoinError(null);
    setNotice(null);
    if (code.trim().length < 4) {
      setJoinError('Enter the class code from your lecturer.');
      return;
    }
    setJoining(true);
    try {
      const res = await backend.joinClassByCode(code);
      setCode('');
      setNotice(`You joined ${res.className}.`);
      await refresh();
      await load();
    } catch (err) {
      setJoinError(friendlyError(err));
    } finally {
      setJoining(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="min-h-screen">
      <AppHeader>
        <span className="hidden text-slate-500 sm:inline">{user?.fullName}</span>
        <Button variant="ghost" className="px-3 py-1.5" onClick={handleSignOut}>
          Sign out
        </Button>
      </AppHeader>

      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            {user?.organisationName ?? 'Student'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Hi, {user?.fullName ?? 'student'}</h1>
          <p className="mt-1 text-sm text-slate-600">Your classes and attendance check-in links.</p>
        </div>

        {notice ? <Alert kind="success">{notice}</Alert> : null}
        {error ? <Alert kind="error">{error}</Alert> : null}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">My classes</h2>
            {loading ? <Spinner /> : null}
          </div>

          {!loading && !error && classes.length === 0 ? (
            <Card className="text-center text-sm text-slate-600">
              You have not joined a class yet. Enter the class code your lecturer shared below.
            </Card>
          ) : null}

          <div className="space-y-3">
            {classes.map((cls) => (
              <Card key={cls.id} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-bold text-slate-900">{cls.name}</h3>
                  <p className="mt-0.5 text-sm text-slate-600">Lecturer: {cls.lecturerName ?? 'Unknown'}</p>
                </div>
                <CodeBox code={cls.code} className="shrink-0 text-sm" />
              </Card>
            ))}
          </div>
        </section>

        <Card>
          <h2 className="text-lg font-bold text-slate-900">Join a class with a code</h2>
          <p className="mt-1 text-sm text-slate-600">
            Ask your lecturer for the 6-character class code. To check in later, open the link or QR code your
            lecturer shows in class.
          </p>
          <form onSubmit={handleJoin} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label="Class code">
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. K7M2QX"
                  autoCapitalize="characters"
                />
              </Field>
            </div>
            <Button type="submit" disabled={joining} className="h-[46px]">
              {joining ? 'Joining...' : 'Join class'}
            </Button>
          </form>
          {joinError ? (
            <div className="mt-3">
              <Alert kind="error">{joinError}</Alert>
            </div>
          ) : null}
        </Card>
      </main>
    </div>
  );
}
