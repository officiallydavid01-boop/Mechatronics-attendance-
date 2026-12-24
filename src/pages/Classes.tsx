import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, AppHeader, Button, Card, CodeBox, CopyButton, Field, Input, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';
import { formatDate } from '../lib/format';
import type { ClassRow } from '../lib/types';

export default function Classes() {
  const { backend, user, signOut } = useAuth();
  const navigate = useNavigate();

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [orgCode, setOrgCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!backend) return;
    setLoading(true);
    setError(null);
    try {
      const list = await backend.listStaffClasses();
      setClasses(list);
      if (user?.role === 'admin') {
        setOrgCode(await backend.getOrgJoinCode());
      } else {
        setOrgCode(null);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [backend, user?.role]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!backend) return;
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError('Enter a class name, for example "CSC 201 Data Structures".');
      return;
    }
    setCreating(true);
    try {
      const cls = await backend.createClass(name);
      navigate(`/classes/${cls.id}`);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  const isAdmin = user?.role === 'admin';

  return (
    <div className="min-h-screen">
      <AppHeader>
        <span className="hidden text-slate-500 sm:inline">{user?.fullName}</span>
        <Button variant="ghost" className="px-3 py-1.5" onClick={handleSignOut}>
          Sign out
        </Button>
      </AppHeader>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-600">
            {isAdmin ? 'Organisation admin' : 'Lecturer'}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{user?.organisationName ?? 'Your classes'}</h1>
        </div>

        {isAdmin && orgCode ? (
          <Card className="bg-slate-50">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">Organisation join code</p>
                <p className="mt-0.5 text-sm text-slate-600">
                  Share this with lecturers so they can join your organisation as staff.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CodeBox code={orgCode} />
                <CopyButton value={orgCode} />
              </div>
            </div>
          </Card>
        ) : null}

        <Card>
          <h2 className="text-lg font-bold text-slate-900">Create a class</h2>
          <p className="mt-1 text-sm text-slate-600">
            You get a 6-character class code. Students use it to join. Keep the name clear, like a course code and topic.
          </p>
          <form onSubmit={onCreate} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field label="Class name">
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. CSC 201 Data Structures"
                  required
                />
              </Field>
            </div>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create class'}
            </Button>
          </form>
          {formError ? (
            <div className="mt-3">
              <Alert kind="error">{formError}</Alert>
            </div>
          ) : null}
        </Card>

        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Your classes</h2>
            {loading ? <Spinner /> : null}
          </div>

          {error ? <Alert kind="error">{error}</Alert> : null}

          {!loading && !error && classes.length === 0 ? (
            <Card className="text-center text-sm text-slate-600">
              No classes yet. Create your first class above.
            </Card>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            {classes.map((cls) => (
              <Link key={cls.id} to={`/classes/${cls.id}`} className="block">
                <Card className="h-full transition hover:border-emerald-300 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-bold text-slate-900">{cls.name}</h3>
                    <CodeBox code={cls.code} className="shrink-0 text-sm" />
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    Lecturer: {cls.lecturerName ?? 'Unknown'}
                    {cls.createdAt ? ` - created ${formatDate(cls.createdAt)}` : ''}
                  </p>
                  <p className="mt-3 text-sm font-semibold text-emerald-700">Open class</p>
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
