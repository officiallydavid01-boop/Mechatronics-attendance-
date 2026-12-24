import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, CodeBox, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';
import { formatDateTime, sessionStatus } from '../lib/format';
import { getPosition } from '../lib/geo';
import type { SessionInfo } from '../lib/types';

type Result = { kind: 'success' | 'error' | 'info'; text: string };

export default function SessionPage() {
  const { code = '' } = useParams();
  const cleanCode = code.trim().toUpperCase();
  const { backend, user, loading, signOut } = useAuth();
  const navigate = useNavigate();

  const [info, setInfo] = useState<SessionInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const isStudent = user?.role === 'student';
  const nextPath = `/s/${cleanCode}`;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const loadInfo = useCallback(async () => {
    if (!backend || !isStudent || !cleanCode) return;
    setLoadingInfo(true);
    setLoadError(null);
    try {
      setInfo(await backend.getSessionByCode(cleanCode));
    } catch (err) {
      setInfo(null);
      setLoadError(friendlyError(err));
    } finally {
      setLoadingInfo(false);
    }
  }, [backend, isStudent, cleanCode]);

  useEffect(() => {
    if (loading) return;
    if (!isStudent) {
      setInfo(null);
      setLoadError(null);
      return;
    }
    void loadInfo();
  }, [loading, isStudent, loadInfo]);

  async function handleCheckIn() {
    if (!backend || !info) return;
    setBusy(true);
    setResult(null);
    try {
      const pos = await getPosition();
      const res = await backend.checkIn(
        info.code,
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.accuracy ?? 0,
      );
      setResult({
        kind: 'success',
        text: `You are present. You were ${res.distanceM} m from the hall (limit ${res.radiusM} m).`,
      });
      setInfo({ ...info, checkedIn: true });
      await loadInfo();
    } catch (err) {
      setResult({ kind: 'error', text: friendlyError(err) });
      await loadInfo();
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  const status = info ? sessionStatus(info.startAt, info.expiresAt, now) : null;

  return (
    <div className="min-h-screen">
      <AppHeader>
        {isStudent ? (
          <Link to="/student" className="text-sm font-semibold text-slate-600 hover:text-slate-900">
            My classes
          </Link>
        ) : null}
        {user ? (
          <Button variant="ghost" className="px-3 py-1.5" onClick={handleSignOut}>
            Sign out
          </Button>
        ) : (
          <Link to="/" className="text-sm font-semibold text-slate-600 hover:text-slate-900">
            Home
          </Link>
        )}
      </AppHeader>

      <main className="mx-auto max-w-md px-4 py-8">
        {loading ? (
          <Card className="flex justify-center py-10">
            <Spinner className="h-8 w-8" />
          </Card>
        ) : null}

        {!loading && !user ? (
          <Card>
            <h1 className="text-xl font-bold text-slate-900">Sign in to check in</h1>
            <p className="mt-2 text-sm text-slate-600">
              This is an attendance check-in link. Use your student account: school ID, full name and PIN. No email
              needed.
            </p>
            <div className="mt-5 space-y-2">
              <Link to={`/student/login?next=${encodeURIComponent(nextPath)}`} className="block">
                <Button variant="secondary" className="w-full">
                  Student log in
                </Button>
              </Link>
              <Link to={`/student/signup?next=${encodeURIComponent(nextPath)}`} className="block">
                <Button className="w-full">Create student account</Button>
              </Link>
            </div>
            <p className="mt-4 text-center text-xs text-slate-500">
              Are you staff?{' '}
              <Link to="/staff/login" className="font-semibold text-emerald-700 hover:underline">
                Staff login
              </Link>
            </p>
          </Card>
        ) : null}

        {!loading && user && !isStudent ? (
          <Card>
            <h1 className="text-xl font-bold text-slate-900">This link is for students</h1>
            <p className="mt-2 text-sm text-slate-600">
              You are signed in as staff ({user.role === 'admin' ? 'organisation admin' : user.role}). Open this link
              on a student's device to check in. To test it yourself, sign out and log in with a student account.
            </p>
            <div className="mt-5 space-y-2">
              <Link to="/classes" className="block">
                <Button variant="secondary" className="w-full">
                  Back to classes
                </Button>
              </Link>
            </div>
          </Card>
        ) : null}

        {!loading && isStudent ? (
          <div className="space-y-4">
            {loadingInfo && !info ? (
              <Card className="flex justify-center py-10">
                <Spinner className="h-8 w-8" />
              </Card>
            ) : null}

            {loadError ? (
              <Card>
                <Alert kind="error">{loadError}</Alert>
                <div className="mt-4">
                  <Link to="/student" className="block">
                    <Button variant="secondary" className="w-full">
                      Go to my classes
                    </Button>
                  </Link>
                </div>
              </Card>
            ) : null}

            {info && status ? (
              <Card>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">Check-in</p>
                    <h1 className="mt-1 text-xl font-bold text-slate-900">{info.className}</h1>
                    <p className="mt-1 text-sm text-slate-600">Lecturer: {info.lecturerName ?? 'Unknown'}</p>
                  </div>
                  <CodeBox code={info.code} className="shrink-0 text-sm" />
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                  <span
                    className={
                      status.state === 'active'
                        ? 'rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800'
                        : status.state === 'ended'
                          ? 'rounded-full bg-slate-200 px-2.5 py-1 text-xs font-bold text-slate-700'
                          : 'rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800'
                    }
                  >
                    {status.label}
                  </span>
                  <span className="text-xs text-slate-500">Ends {formatDateTime(info.expiresAt)}</span>
                </div>

                <p className="mt-3 text-sm text-slate-600">
                  You are signed in as <span className="font-semibold text-slate-900">{user?.fullName}</span>
                  {user?.schoolId ? ` (${user.schoolId})` : ''}.
                </p>

                <div className="mt-5">
                  {info.checkedIn ? (
                    <Alert kind="success">You are marked present for this session.</Alert>
                  ) : status.state === 'ended' ? (
                    <Alert kind="info">This session has ended. Check-in is closed.</Alert>
                  ) : status.state === 'upcoming' ? (
                    <Alert kind="info">This session has not started yet. Try again in a moment.</Alert>
                  ) : (
                    <>
                      <Button className="w-full py-3 text-base" onClick={handleCheckIn} disabled={busy}>
                        {busy ? 'Checking your location...' : 'Check in at the hall'}
                      </Button>
                      <p className="mt-2 text-center text-xs text-slate-500">
                        Keep location on. You must be within {info.radiusM} m of the hall.
                      </p>
                    </>
                  )}
                </div>

                {result ? (
                  <div className="mt-4">
                    <Alert kind={result.kind}>{result.text}</Alert>
                  </div>
                ) : null}
              </Card>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
}
