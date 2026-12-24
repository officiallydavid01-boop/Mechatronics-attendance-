import { Alert, Brand, Card } from '../components/ui';
import { keyIsServiceRole } from '../lib/config';

export default function SetupRequired() {
  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex justify-center">
          <Brand />
        </div>

        <Card>
          <h1 className="text-2xl font-bold text-slate-900">Set up Supabase to start</h1>
          <p className="mt-2 text-sm text-slate-600">
            This app needs two settings before it can run. Nothing is broken.
          </p>

          {keyIsServiceRole ? (
            <div className="mt-4">
              <Alert kind="error">
                The key in <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> is a service role key. Remove it
                now. Use the <strong>anon public</strong> key from Supabase instead. The service role key must never be
                in the browser.
              </Alert>
            </div>
          ) : (
            <div className="mt-4">
              <Alert kind="info">
                Missing or placeholder values: <code className="font-mono">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>.
              </Alert>
            </div>
          )}

          <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm text-slate-700">
            <li>
              Create a free project at <span className="font-semibold">supabase.com</span>.
            </li>
            <li>
              Open <span className="font-semibold">SQL Editor</span> and run the three files in{' '}
              <code className="rounded bg-slate-100 px-1 font-mono text-xs">supabase/migrations/</code> in order.
            </li>
            <li>
              In Supabase go to <span className="font-semibold">Project Settings</span> then{' '}
              <span className="font-semibold">API</span>. Copy the Project URL and the <strong>anon public</strong> key.
            </li>
            <li>
              Copy <code className="rounded bg-slate-100 px-1 font-mono text-xs">.env.example</code> to{' '}
              <code className="rounded bg-slate-100 px-1 font-mono text-xs">.env</code> and paste both values.
            </li>
            <li>
              Restart the dev server. Full steps are in{' '}
              <code className="rounded bg-slate-100 px-1 font-mono text-xs">SETUP.md</code>.
            </li>
          </ol>

          <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-700">Just want to preview the screens?</p>
            <p className="mt-1">
              Set <code className="rounded bg-white px-1 font-mono text-xs">VITE_MOCK_MODE=true</code> in{' '}
              <code className="rounded bg-white px-1 font-mono text-xs">.env</code> and restart. Data stays in this
              browser only. Do not use mock mode in production.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
