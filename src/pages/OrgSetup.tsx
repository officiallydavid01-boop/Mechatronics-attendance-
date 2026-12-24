import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, Field, Input } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';

export default function OrgSetup() {
  const { backend, refresh, user, signOut } = useAuth();
  const navigate = useNavigate();

  const [orgName, setOrgName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (user?.organisationId) {
    return <Navigate to="/classes" replace />;
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setError(null);
    if (orgName.trim().length < 2) {
      setError('Enter your school or university name.');
      return;
    }
    setBusy('create');
    try {
      await backend.createOrganisation(orgName);
      await refresh();
      navigate('/classes', { replace: true });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function onJoin(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setError(null);
    if (joinCode.trim().length < 4) {
      setError('Enter the organisation code from your school admin.');
      return;
    }
    setBusy('join');
    try {
      await backend.joinOrganisation(joinCode);
      await refresh();
      navigate('/classes', { replace: true });
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(null);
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

      <main className="mx-auto max-w-2xl px-4 py-10">
        <h1 className="text-2xl font-bold text-slate-900">Set up your organisation</h1>
        <p className="mt-1 text-sm text-slate-600">
          Your organisation is your school or university. All classes and attendance data stay private to it.
        </p>

        {error ? (
          <div className="mt-4">
            <Alert kind="error">{error}</Alert>
          </div>
        ) : null}

        <div className="mt-6 space-y-5">
          <Card>
            <h2 className="text-lg font-bold text-slate-900">I am the school owner</h2>
            <p className="mt-1 text-sm text-slate-600">
              Create a new organisation. You become its admin. You can then add lecturers with the organisation code.
            </p>
            <form onSubmit={onCreate} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Field label="School or university name">
                  <Input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g. Federal University of Technology"
                    required
                  />
                </Field>
              </div>
              <Button type="submit" disabled={busy !== null}>
                {busy === 'create' ? 'Creating...' : 'Create organisation'}
              </Button>
            </form>
          </Card>

          <Card>
            <h2 className="text-lg font-bold text-slate-900">I am joining an existing organisation</h2>
            <p className="mt-1 text-sm text-slate-600">
              Lecturers join with the organisation code from the school admin. You will get access as a lecturer.
            </p>
            <form onSubmit={onJoin} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <Field label="Organisation code">
                  <Input
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. H4T9KP"
                    autoCapitalize="characters"
                    required
                  />
                </Field>
              </div>
              <Button type="submit" variant="secondary" disabled={busy !== null}>
                {busy === 'join' ? 'Joining...' : 'Join organisation'}
              </Button>
            </form>
          </Card>
        </div>
      </main>
    </div>
  );
}
