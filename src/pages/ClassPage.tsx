import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  AppHeader,
  Button,
  Card,
  CodeBox,
  CopyButton,
  Field,
  Input,
  Spinner,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { friendlyError } from '../lib/backend';
import { parseSchoolIdCsv } from '../lib/csv';
import { formatDate, formatDateTime, formatTime, sessionStatus } from '../lib/format';
import { getPosition } from '../lib/geo';
import type { AttendanceRow, ClassRow, MemberRow, SessionRow } from '../lib/types';

type Notice = { kind: 'success' | 'error' | 'info'; text: string };

export default function ClassPage() {
  const { id } = useParams<{ id: string }>();
  const { backend, user, signOut } = useAuth();
  const navigate = useNavigate();

  const [cls, setCls] = useState<ClassRow | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newSchoolId, setNewSchoolId] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  const [memberNotice, setMemberNotice] = useState<Notice | null>(null);

  const [csvText, setCsvText] = useState('');
  const [importing, setImporting] = useState(false);

  const [radius, setRadius] = useState('80');
  const [duration, setDuration] = useState('30');
  const [starting, setStarting] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const reloadMembers = useCallback(async () => {
    if (!backend || !id) return;
    setMembers(await backend.listClassMembers(id));
  }, [backend, id]);

  const loadAll = useCallback(async () => {
    if (!backend || !id) return;
    setLoading(true);
    setError(null);
    try {
      const [c, m, s] = await Promise.all([
        backend.getClass(id),
        backend.listClassMembers(id),
        backend.listSessions(id),
      ]);
      setCls(c);
      setMembers(m);
      setSessions(s);
      setSelectedId((prev) => prev ?? s[0]?.id ?? null);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [backend, id]);

  useEffect(() => {
    void loadAll();
    // Pick up students who join with the class code while this page is open.
    const timer = window.setInterval(() => {
      void reloadMembers().catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [loadAll, reloadMembers]);

  const refreshAttendance = useCallback(async () => {
    if (!backend || !selectedId) {
      setAttendance([]);
      return;
    }
    try {
      setAttendance(await backend.listSessionAttendance(selectedId));
    } catch {
      // The list reloads on the next event; no need to show an error here.
    }
  }, [backend, selectedId]);

  useEffect(() => {
    if (!backend || !selectedId) {
      setAttendance([]);
      return;
    }
    void refreshAttendance();
    return backend.subscribeSessionAttendance(selectedId, () => {
      void refreshAttendance();
      // A new check-in can come from a student who joined the class after this page loaded.
      void reloadMembers();
    });
  }, [backend, selectedId, refreshAttendance, reloadMembers]);

  async function handleAddMember(e: FormEvent) {
    e.preventDefault();
    if (!backend || !id) return;
    setMemberNotice(null);
    if (newSchoolId.trim().length < 2) {
      setMemberNotice({ kind: 'error', text: 'Enter a school ID.' });
      return;
    }
    setAddingMember(true);
    try {
      const res = await backend.addClassMember(id, newSchoolId);
      if (res.status === 'added') {
        setMemberNotice({ kind: 'success', text: `Added ${res.fullName ?? newSchoolId.trim()} to the class.` });
        setNewSchoolId('');
        await reloadMembers();
      } else if (res.status === 'already_member') {
        setMemberNotice({
          kind: 'info',
          text: `${res.fullName ?? newSchoolId.trim()} is already in this class.`,
        });
      } else {
        setMemberNotice({
          kind: 'error',
          text: `No student account found for "${newSchoolId.trim()}". The student must sign up first, or use the class code.`,
        });
      }
    } catch (err) {
      setMemberNotice({ kind: 'error', text: friendlyError(err) });
    } finally {
      setAddingMember(false);
    }
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      setMemberNotice({ kind: 'info', text: `Loaded ${file.name}. Click "Import list" to add the students.` });
    } catch {
      setMemberNotice({ kind: 'error', text: 'Could not read that file. Paste the list instead.' });
    }
  }

  async function handleImport() {
    if (!backend || !id) return;
    setMemberNotice(null);
    const parsed = parseSchoolIdCsv(csvText);
    if (parsed.schoolIds.length === 0) {
      setMemberNotice({ kind: 'error', text: 'Paste school IDs or choose a CSV file first.' });
      return;
    }
    setImporting(true);
    let added = 0;
    let already = 0;
    const notFound: string[] = [];
    try {
      for (const schoolId of parsed.schoolIds) {
        const res = await backend.addClassMember(id, schoolId);
        if (res.status === 'added') added++;
        else if (res.status === 'already_member') already++;
        else notFound.push(schoolId);
      }
      await reloadMembers();
      const parts = [`${added} added`, `${already} already in class`];
      if (notFound.length) parts.push(`${notFound.length} not signed up yet`);
      if (parsed.invalidRows) parts.push(`${parsed.invalidRows} empty rows skipped`);
      let text = `Import done: ${parts.join(', ')}.`;
      if (notFound.length) {
        text += ` Not found: ${notFound.slice(0, 8).join(', ')}${notFound.length > 8 ? ', ...' : ''}. Those students must sign up first.`;
      }
      setMemberNotice({ kind: notFound.length ? 'info' : 'success', text });
      if (added > 0) setCsvText('');
    } catch (err) {
      setMemberNotice({ kind: 'error', text: friendlyError(err) });
    } finally {
      setImporting(false);
    }
  }

  async function handleRemove(studentId: string, fullName: string) {
    if (!backend || !id) return;
    if (!window.confirm(`Remove ${fullName} from this class?`)) return;
    try {
      await backend.removeClassMember(id, studentId);
      await reloadMembers();
      setMemberNotice({ kind: 'info', text: `Removed ${fullName} from the class.` });
    } catch (err) {
      setMemberNotice({ kind: 'error', text: friendlyError(err) });
    }
  }

  async function handleStartSession() {
    if (!backend || !id) return;
    setSessionError(null);
    const r = Number(radius);
    const d = Number(duration);
    if (!Number.isFinite(r) || r < 10 || r > 500) {
      setSessionError('Radius must be between 10 and 500 metres.');
      return;
    }
    if (!Number.isFinite(d) || d < 1 || d > 600) {
      setSessionError('Duration must be between 1 and 600 minutes.');
      return;
    }
    setStarting(true);
    try {
      const pos = await getPosition();
      const created = await backend.createSession(
        id,
        pos.coords.latitude,
        pos.coords.longitude,
        r,
        d,
      );
      const list = await backend.listSessions(id);
      setSessions(list);
      setSelectedId(created.id);
      setNow(Date.now());
    } catch (err) {
      setSessionError(friendlyError(err));
    } finally {
      setStarting(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  const selected = sessions.find((s) => s.id === selectedId) ?? null;
  const status = selected ? sessionStatus(selected.startAt, selected.expiresAt, now) : null;
  const sessionLink = selected ? `${window.location.origin}/s/${selected.code}` : '';

  return (
    <div className="min-h-screen">
      <AppHeader>
        <span className="hidden text-slate-500 sm:inline">{user?.fullName}</span>
        <Button variant="ghost" className="px-3 py-1.5" onClick={handleSignOut}>
          Sign out
        </Button>
      </AppHeader>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <Link to="/classes" className="inline-block text-sm font-semibold text-slate-600 hover:text-slate-900">
          ← Back to classes
        </Link>

        {loading ? (
          <div className="flex justify-center py-10">
            <Spinner className="h-8 w-8" />
          </div>
        ) : null}

        {error ? <Alert kind="error">{error}</Alert> : null}

        {cls ? (
          <>
            <Card>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">{cls.name}</h1>
                  <p className="mt-1 text-sm text-slate-600">Lecturer: {cls.lecturerName ?? 'Unknown'}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Class join code</p>
                  <div className="mt-2 flex items-center gap-2">
                    <CodeBox code={cls.code} />
                    <CopyButton value={cls.code} />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-500">
                Students enter this code when they sign up, or later from their home page.
              </p>
            </Card>

            {/* Sessions */}
            <Card>
              <h2 className="text-lg font-bold text-slate-900">Attendance session</h2>
              <p className="mt-1 text-sm text-slate-600">
                Your current location becomes the hall position. It is stored on the server and never sent to
                students.
              </p>

              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <Field label="Radius (metres)" hint="10 to 500. Default 80 m.">
                  <Input
                    type="number"
                    min={10}
                    max={500}
                    value={radius}
                    onChange={(e) => setRadius(e.target.value)}
                    inputMode="numeric"
                  />
                </Field>
                <Field label="Open for (minutes)" hint="1 to 600.">
                  <Input
                    type="number"
                    min={1}
                    max={600}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    inputMode="numeric"
                  />
                </Field>
                <Button onClick={handleStartSession} disabled={starting} className="h-[46px]">
                  {starting ? 'Starting...' : 'Start session'}
                </Button>
              </div>

              {sessionError ? (
                <div className="mt-3">
                  <Alert kind="error">{sessionError}</Alert>
                </div>
              ) : null}

              {selected && status ? (
                <div className="mt-6 rounded-2xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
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
                        <span className="text-xs text-slate-500">
                          Ends {formatDateTime(selected.expiresAt)} - radius {selected.radiusM} m
                        </span>
                      </div>

                      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Session code</p>
                      <div className="mt-1 flex items-center gap-2">
                        <CodeBox code={selected.code} className="text-2xl" />
                        <CopyButton value={selected.code} />
                      </div>

                      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">Check-in link</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <code className="break-all rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs text-slate-800">
                          {sessionLink}
                        </code>
                        <CopyButton value={sessionLink} label="Copy link" />
                      </div>
                      <p className="mt-2 text-sm text-slate-600">
                        Students can open the link or enter the code on the check-in page.
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-2">
                      <QRCodeSVG value={sessionLink} size={132} />
                      <span className="text-[11px] text-slate-500">Scan to check in</span>
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Present now ({attendance.length})
                      </h3>
                      <span className="text-xs text-slate-500">Updates automatically</span>
                    </div>
                    {attendance.length === 0 ? (
                      <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                        No check-ins yet. Share the link or code with the class.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                            <tr>
                              <th className="px-3 py-2 font-semibold">Student</th>
                              <th className="px-3 py-2 font-semibold">School ID</th>
                              <th className="px-3 py-2 font-semibold">Time</th>
                              <th className="px-3 py-2 font-semibold">Distance</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {attendance.map((row) => (
                              <tr key={row.id}>
                                <td className="px-3 py-2 font-semibold text-slate-800">
                                  {row.fullName ?? 'Unknown'}
                                  {row.markedBy === 'lecturer' ? (
                                    <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                      lecturer
                                    </span>
                                  ) : null}
                                </td>
                                <td className="px-3 py-2 font-mono text-xs text-slate-600">{row.schoolId ?? '-'}</td>
                                <td className="px-3 py-2 text-slate-600">{formatTime(row.createdAt)}</td>
                                <td className="px-3 py-2 text-slate-600">
                                  {row.distanceM !== null ? `${row.distanceM} m` : '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              ) : null}

              {sessions.length > 1 ? (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Recent sessions</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sessions.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedId(s.id)}
                        className={
                          s.id === selectedId
                            ? 'rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-800'
                            : 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-slate-600 hover:bg-slate-50'
                        }
                      >
                        {s.code} - {formatDateTime(s.startAt)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </Card>

            {/* Members */}
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Class list ({members.length})</h2>
              </div>

              {memberNotice ? (
                <div className="mt-3">
                  <Alert kind={memberNotice.kind}>{memberNotice.text}</Alert>
                </div>
              ) : null}

              <form onSubmit={handleAddMember} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Field label="Add a student by school ID" hint="The student must have a student account already.">
                    <Input
                      value={newSchoolId}
                      onChange={(e) => setNewSchoolId(e.target.value)}
                      placeholder="e.g. MECH/2021/001"
                      autoCapitalize="characters"
                    />
                  </Field>
                </div>
                <Button type="submit" variant="secondary" disabled={addingMember} className="h-[46px]">
                  {addingMember ? 'Adding...' : 'Add student'}
                </Button>
              </form>

              <details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                  Import a class list (CSV)
                </summary>
                <p className="mt-2 text-sm text-slate-600">
                  Upload a CSV or paste rows. Use one column for school IDs, or two columns:{' '}
                  <code className="rounded bg-white px-1 font-mono text-xs">school_id,full_name</code>. Students who
                  have not signed up yet are reported at the end.
                </p>
                <div className="mt-3 space-y-3">
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleFile}
                    className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold file:text-slate-700 file:shadow-sm hover:file:bg-slate-100"
                  />
                  <textarea
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    rows={5}
                    placeholder={'school_id,full_name\nMECH/2021/001,Jane Doe\nMECH/2021/002,John Bello'}
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  />
                  <Button onClick={handleImport} disabled={importing}>
                    {importing ? 'Importing...' : 'Import list'}
                  </Button>
                </div>
              </details>

              <div className="mt-5">
                {members.length === 0 ? (
                  <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-500">
                    No students in this class yet. Share the class code {cls.code}.
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {members.map((member) => (
                      <li key={member.studentId} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800">{member.fullName}</p>
                          <p className="font-mono text-xs text-slate-500">
                            {member.schoolId ?? 'No school ID'} - added {formatDate(member.createdAt)}
                          </p>
                        </div>
                        <Button
                          variant="danger"
                          className="shrink-0 px-3 py-1.5 text-xs"
                          onClick={() => handleRemove(member.studentId, member.fullName)}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          </>
        ) : null}
      </main>
    </div>
  );
}
