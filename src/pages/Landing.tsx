import { Link } from 'react-router-dom';
import { AppHeader, Button, Card } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function Landing() {
  const { user } = useAuth();

  const dashboardPath = !user
    ? null
    : user.role === 'student'
      ? '/student'
      : user.organisationId
        ? '/classes'
        : '/org/setup';

  return (
    <div className="min-h-screen">
      <AppHeader>
        {user && dashboardPath ? (
          <Link to={dashboardPath}>
            <Button variant="secondary" className="px-3 py-1.5">
              Open dashboard
            </Button>
          </Link>
        ) : (
          <Link to="/staff/login" className="font-semibold text-slate-600 hover:text-slate-900">
            Staff login
          </Link>
        )}
      </AppHeader>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-emerald-600">For universities and schools</p>
          <h1 className="mt-2 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Simple, honest class attendance.
          </h1>
          <p className="mt-4 text-base text-slate-600 sm:text-lg">
            Lecturers open a session. Students check in at the hall with a code. Every school has its own private space.
          </p>
        </div>

        {user && dashboardPath ? (
          <div className="mx-auto mt-8 max-w-xl">
            <Card className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm text-slate-600">
                You are signed in as <span className="font-semibold text-slate-900">{user.fullName}</span> (
                {user.role === 'admin' ? 'organisation admin' : user.role})
              </p>
              <Link to={dashboardPath}>
                <Button>Open dashboard</Button>
              </Link>
            </Card>
          </div>
        ) : null}

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          <Card className="flex flex-col">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 19.5V6a2 2 0 0 1 2-2h13v16H6a2 2 0 0 1-2-2.5z" />
                <path d="M8 8h7M8 12h7" />
              </svg>
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Lecturers and school admins</h2>
            <p className="mt-1 flex-1 text-sm text-slate-600">
              Create a class, share the join code, and start a session from your phone. Mark attendance by hand or
              import a class list from CSV when you need to.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/staff/signup">
                <Button>Create staff account</Button>
              </Link>
              <Link to="/staff/login">
                <Button variant="secondary">Log in</Button>
              </Link>
            </div>
          </Card>

          <Card className="flex flex-col">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
            </div>
            <h2 className="mt-4 text-xl font-bold text-slate-900">Students</h2>
            <p className="mt-1 flex-1 text-sm text-slate-600">
              Join with your school ID, full name and a PIN you choose. No email needed. Add classes with the code
              your lecturer shares.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to="/student/signup">
                <Button>Create student account</Button>
              </Link>
              <Link to="/student/login">
                <Button variant="secondary">Log in</Button>
              </Link>
            </div>
          </Card>
        </div>

        <div className="mt-12 grid gap-6 text-center sm:grid-cols-3">
          <div>
            <p className="text-sm font-bold text-slate-900">1. Create a class</p>
            <p className="mt-1 text-sm text-slate-600">Share the 6-character class code.</p>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">2. Start a session</p>
            <p className="mt-1 text-sm text-slate-600">The hall location stays on the server.</p>
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">3. Students check in</p>
            <p className="mt-1 text-sm text-slate-600">The server checks place, class and time.</p>
          </div>
        </div>
      </main>
    </div>
  );
}
