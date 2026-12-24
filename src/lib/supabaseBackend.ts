import { createClient, type PostgrestError } from '@supabase/supabase-js';
import type { Backend } from './backend';
import { pinPassword, studentSyntheticEmail } from './backend';
import { supabaseAnonKey, supabaseUrl } from './config';
import type {
  AddMemberResult,
  AppUser,
  AttendanceRow,
  ClassRow,
  Role,
  SessionInfo,
  SessionRow,
} from './types';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

function unwrap<T>(data: T | null, error: PostgrestError | null): T {
  if (error) throw new Error(error.message);
  if (data === null) throw new Error('The server returned no data.');
  return data;
}

interface ProfileRow {
  id: string;
  role: Role;
  full_name: string;
  school_id: string | null;
  organisation_id: string | null;
}

async function fetchUser(): Promise<AppUser | null> {
  const { data: sessionData } = await supabase.auth.getSession();
  const authUser = sessionData.session?.user;
  if (!authUser) return null;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('id, role, full_name, school_id, organisation_id')
    .eq('id', authUser.id)
    .maybeSingle<ProfileRow>();
  if (error) throw new Error(error.message);
  if (!profile) return null;

  let organisationName: string | null = null;
  if (profile.organisation_id) {
    const { data: org } = await supabase
      .from('organisations')
      .select('name')
      .eq('id', profile.organisation_id)
      .maybeSingle<{ name: string }>();
    organisationName = org?.name ?? null;
  }

  return {
    id: profile.id,
    fullName: profile.full_name,
    role: profile.role,
    schoolId: profile.school_id,
    organisationId: profile.organisation_id,
    organisationName,
    email: authUser.email ?? null,
  };
}

type ClassQueryRow = {
  id: string;
  name: string;
  code: string;
  lecturer_id: string;
  organisation_id: string;
  created_at: string;
  lecturer: { full_name: string } | { full_name: string }[] | null;
};

function toClassRow(row: ClassQueryRow): ClassRow {
  const lecturer = Array.isArray(row.lecturer) ? row.lecturer[0] : row.lecturer;
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    lecturerId: row.lecturer_id,
    lecturerName: lecturer?.full_name ?? null,
    organisationId: row.organisation_id,
    createdAt: row.created_at,
  };
}

const CLASS_SELECT =
  'id, name, code, lecturer_id, organisation_id, created_at, lecturer:profiles!classes_lecturer_id_fkey(full_name)';

type MemberQueryRow = {
  student_id: string;
  created_at: string;
  student: { full_name: string; school_id: string | null } | { full_name: string; school_id: string | null }[] | null;
};

type SessionQueryRow = {
  id: string;
  class_id: string;
  code: string;
  start_at: string;
  expires_at: string;
  radius_m: number;
  created_at: string;
};

function toSessionRow(row: SessionQueryRow): SessionRow {
  return {
    id: row.id,
    classId: row.class_id,
    code: row.code,
    startAt: row.start_at,
    expiresAt: row.expires_at,
    radiusM: row.radius_m,
    createdAt: row.created_at,
  };
}

type AttendanceQueryRow = {
  id: string;
  student_id: string;
  status: 'present' | 'absent';
  marked_by: 'self' | 'lecturer';
  distance_m: number | null;
  created_at: string;
  student: { full_name: string; school_id: string | null } | { full_name: string; school_id: string | null }[] | null;
};

function checkInErrorMessage(data: Record<string, unknown>): string {
  const code = typeof data.error === 'string' ? data.error : 'server_error';
  const distance = typeof data.distance_m === 'number' ? data.distance_m : null;
  switch (code) {
    case 'not_authenticated':
      return 'Your session ended. Log in again.';
    case 'invalid_location':
      return 'Your location could not be read. Try again.';
    case 'invalid_code':
      return 'That session code is not valid.';
    case 'not_a_student':
      return 'Only a student account can check in.';
    case 'session_not_found':
      return 'Session not found. Check the link or ask your lecturer.';
    case 'not_a_member':
      return 'You are not in this class. Ask your lecturer to add you.';
    case 'session_not_started':
      return 'This session has not started yet.';
    case 'session_expired':
      return 'This session has ended.';
    case 'already_checked_in':
      return 'You are already marked present for this session.';
    case 'out_of_range':
      return distance !== null
        ? `You are ${distance} m away from the hall. Move closer and try again.`
        : 'You are too far from the hall. Move closer and try again.';
    case 'server_not_configured':
      return 'The check-in function is not set up yet. See SETUP.md.';
    default:
      return 'Check-in failed. Try again.';
  }
}

export const supabaseBackend: Backend = {
  async signUpStaff(email, password, fullName) {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: { data: { role: 'lecturer', full_name: fullName.trim() } },
    });
    if (error) throw new Error(error.message);
    return { needsEmailConfirm: !data.session };
  },

  async signInStaff(email, password) {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw new Error(error.message);
  },

  async signUpStudent(schoolId, fullName, pin) {
    const { data, error } = await supabase.auth.signUp({
      email: studentSyntheticEmail(schoolId),
      password: pinPassword(pin),
      options: { data: { role: 'student', full_name: fullName.trim(), school_id: schoolId.trim() } },
    });
    if (error) throw new Error(error.message);
    return { needsEmailConfirm: !data.session };
  },

  async signInStudent(schoolId, pin) {
    const { error } = await supabase.auth.signInWithPassword({
      email: studentSyntheticEmail(schoolId),
      password: pinPassword(pin),
    });
    if (error) throw new Error(error.message);
  },

  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  },

  getCurrentUser: fetchUser,

  onAuthChange(listener) {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'INITIAL_SESSION') return;
      fetchUser()
        .then((user) => listener(user))
        .catch(() => listener(null));
    });
    return () => data.subscription.unsubscribe();
  },

  async isSchoolIdAvailable(schoolId) {
    const { data, error } = await supabase.rpc('is_school_id_available', { p_school_id: schoolId.trim() });
    if (error) throw new Error(error.message);
    return Boolean(data);
  },

  async createOrganisation(name) {
    const { data, error } = await supabase.rpc('create_organisation', { p_name: name.trim() });
    if (error) throw new Error(error.message);
    const row = data as { name: string; join_code: string };
    return { name: row.name, joinCode: row.join_code };
  },

  async joinOrganisation(code) {
    const { data, error } = await supabase.rpc('join_organisation', { p_code: code.trim().toUpperCase() });
    if (error) throw new Error(error.message);
    const row = data as { name: string };
    return { name: row.name };
  },

  async getOrgJoinCode() {
    const { data, error } = await supabase.rpc('get_org_join_code');
    if (error) throw new Error(error.message);
    return (data as string | null) ?? null;
  },

  async listStaffClasses() {
    const { data, error } = await supabase
      .from('classes')
      .select(CLASS_SELECT)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as ClassQueryRow[]).map(toClassRow);
  },

  async createClass(name) {
    const user = await fetchUser();
    if (!user || !user.organisationId) throw new Error('not_allowed');
    const { data, error } = await supabase
      .from('classes')
      .insert({ name: name.trim(), organisation_id: user.organisationId, lecturer_id: user.id })
      .select(CLASS_SELECT)
      .single();
    if (error) throw new Error(error.message);
    return toClassRow(data as unknown as ClassQueryRow);
  },

  async getClass(classId) {
    const { data, error } = await supabase.from('classes').select(CLASS_SELECT).eq('id', classId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('not_allowed');
    return toClassRow(data as unknown as ClassQueryRow);
  },

  async listClassMembers(classId) {
    const { data, error } = await supabase
      .from('class_members')
      .select(
        'student_id, created_at, student:profiles!class_members_student_id_fkey(full_name, school_id)',
      )
      .eq('class_id', classId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as MemberQueryRow[]).map((row) => {
      const student = Array.isArray(row.student) ? row.student[0] : row.student;
      return {
        studentId: row.student_id,
        fullName: student?.full_name ?? 'Unknown',
        schoolId: student?.school_id ?? null,
        createdAt: row.created_at,
      };
    });
  },

  async addClassMember(classId, schoolId) {
    const { data, error } = await supabase.rpc('add_class_member', {
      p_class_id: classId,
      p_school_id: schoolId.trim(),
    });
    if (error) throw new Error(error.message);
    const row = data as { status: AddMemberResult['status']; full_name?: string };
    return { status: row.status, fullName: row.full_name };
  },

  async removeClassMember(classId, studentId) {
    const { error } = await supabase
      .from('class_members')
      .delete()
      .eq('class_id', classId)
      .eq('student_id', studentId);
    if (error) throw new Error(error.message);
  },

  async joinClassByCode(code) {
    const { data, error } = await supabase.rpc('join_class_by_code', { p_code: code.trim().toUpperCase() });
    if (error) throw new Error(error.message);
    const row = data as { class_id: string; class_name: string };
    return { classId: row.class_id, className: row.class_name };
  },

  async listMyClasses() {
    const user = await fetchUser();
    if (!user) throw new Error('not_authenticated');
    // RLS on classes lets a student select only classes they are a member of,
    // but we filter by student_id explicitly for PostgREST.
    const { data, error } = await supabase
      .from('class_members')
      .select(
        'class:classes!inner(id, name, code, lecturer_id, organisation_id, created_at, lecturer:profiles!classes_lecturer_id_fkey(full_name))',
      )
      .eq('student_id', user.id);
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as { class: ClassQueryRow | ClassQueryRow[] }[])
      .map((row) => (Array.isArray(row.class) ? row.class[0] : row.class))
      .filter((c): c is ClassQueryRow => Boolean(c))
      .map(toClassRow)
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createSession(classId, lat, lon, radiusM, durationMinutes) {
    const user = await fetchUser();
    if (!user) throw new Error('not_authenticated');
    const start = new Date();
    const expires = new Date(start.getTime() + durationMinutes * 60_000);
    // Hall coordinates are sent once and stored in columns the client cannot read back.
    const { data, error } = await supabase
      .from('sessions')
      .insert({
        class_id: classId,
        start_at: start.toISOString(),
        expires_at: expires.toISOString(),
        radius_m: radiusM,
        hall_lat: lat,
        hall_lon: lon,
        created_by: user.id,
      })
      .select('id, class_id, code, start_at, expires_at, radius_m, created_at')
      .single();
    if (error) throw new Error(error.message);
    return toSessionRow(unwrap(data as unknown as SessionQueryRow, null));
  },

  async listSessions(classId) {
    const { data, error } = await supabase
      .from('sessions')
      .select('id, class_id, code, start_at, expires_at, radius_m, created_at')
      .eq('class_id', classId)
      .order('created_at', { ascending: false })
      .limit(10);
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as SessionQueryRow[]).map(toSessionRow);
  },

  async getSessionByCode(code) {
    const { data, error } = await supabase.rpc('get_session_by_code', { p_code: code.trim().toUpperCase() });
    if (error) throw new Error(error.message);
    const row = data as {
      id: string;
      class_id: string;
      class_name: string;
      code: string;
      start_at: string;
      expires_at: string;
      radius_m: number;
      lecturer_name: string | null;
      checked_in: boolean;
    };
    const info: SessionInfo = {
      id: row.id,
      classId: row.class_id,
      className: row.class_name,
      code: row.code,
      startAt: row.start_at,
      expiresAt: row.expires_at,
      radiusM: row.radius_m,
      lecturerName: row.lecturer_name,
      checkedIn: row.checked_in,
    };
    return info;
  },

  async checkIn(code, lat, lon, accuracy) {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) throw new Error('Your session ended. Log in again.');

    const res = await fetch(`${supabaseUrl}/functions/v1/check-in`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({ code: code.trim().toUpperCase(), lat, lon, accuracy }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(checkInErrorMessage(data));
    return {
      distanceM: typeof data.distance_m === 'number' ? data.distance_m : 0,
      radiusM: typeof data.radius_m === 'number' ? data.radius_m : 0,
    };
  },

  async listSessionAttendance(sessionId) {
    const { data, error } = await supabase
      .from('attendance')
      .select(
        'id, student_id, status, marked_by, distance_m, created_at, student:profiles!attendance_student_id_fkey(full_name, school_id)',
      )
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as unknown as AttendanceQueryRow[]).map((row) => {
      const student = Array.isArray(row.student) ? row.student[0] : row.student;
      return {
        id: row.id,
        studentId: row.student_id,
        fullName: student?.full_name ?? null,
        schoolId: student?.school_id ?? null,
        status: row.status,
        markedBy: row.marked_by,
        distanceM: row.distance_m,
        createdAt: row.created_at,
      } satisfies AttendanceRow;
    });
  },

  subscribeSessionAttendance(sessionId, onChange) {
    const channel = supabase
      .channel(`attendance-${sessionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance', filter: `session_id=eq.${sessionId}` },
        () => onChange(),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  },
};
