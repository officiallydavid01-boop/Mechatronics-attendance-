import type {
  AddMemberResult,
  AppUser,
  AttendanceRow,
  ClassRow,
  MemberRow,
  SessionInfo,
  SessionRow,
} from './types';
import { backendMode, mockMode, setupMissing } from './config';

export interface Backend {
  signUpStaff(email: string, password: string, fullName: string): Promise<{ needsEmailConfirm: boolean }>;
  signInStaff(email: string, password: string): Promise<void>;
  signUpStudent(schoolId: string, fullName: string, pin: string): Promise<{ needsEmailConfirm: boolean }>;
  signInStudent(schoolId: string, pin: string): Promise<void>;
  signOut(): Promise<void>;

  getCurrentUser(): Promise<AppUser | null>;
  onAuthChange(listener: (user: AppUser | null) => void): () => void;

  isSchoolIdAvailable(schoolId: string): Promise<boolean>;
  createOrganisation(name: string): Promise<{ name: string; joinCode: string }>;
  joinOrganisation(code: string): Promise<{ name: string }>;
  getOrgJoinCode(): Promise<string | null>;

  listStaffClasses(): Promise<ClassRow[]>;
  createClass(name: string): Promise<ClassRow>;
  getClass(classId: string): Promise<ClassRow>;
  listClassMembers(classId: string): Promise<MemberRow[]>;
  addClassMember(classId: string, schoolId: string): Promise<AddMemberResult>;
  removeClassMember(classId: string, studentId: string): Promise<void>;

  joinClassByCode(code: string): Promise<{ classId: string; className: string }>;
  listMyClasses(): Promise<ClassRow[]>;

  createSession(
    classId: string,
    lat: number,
    lon: number,
    radiusM: number,
    durationMinutes: number,
  ): Promise<SessionRow>;
  listSessions(classId: string): Promise<SessionRow[]>;
  getSessionByCode(code: string): Promise<SessionInfo>;
  checkIn(
    code: string,
    lat: number,
    lon: number,
    accuracy: number,
  ): Promise<{ distanceM: number; radiusM: number }>;
  listSessionAttendance(sessionId: string): Promise<AttendanceRow[]>;
  subscribeSessionAttendance(sessionId: string, onChange: () => void): () => void;
}

// Normalise a school ID into the local part of a synthetic student email.
export function normalizeSchoolId(schoolId: string): string {
  return schoolId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

export const STUDENT_EMAIL_DOMAIN = 'student.attendance.local';

export function studentSyntheticEmail(schoolId: string): string {
  return `s-${normalizeSchoolId(schoolId)}@${STUDENT_EMAIL_DOMAIN}`;
}

export function pinPassword(pin: string): string {
  return `pin:${pin}`;
}

// Map backend error text to a message a user can act on.
export function friendlyError(error: unknown): string {
  const raw =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : 'Something went wrong. Try again.';

  const msg = raw.toLowerCase();

  if (msg.includes('invalid login credentials')) return 'Wrong email/school ID or password/PIN.';
  if (msg.includes('email not confirmed')) return 'Email not confirmed. Turn off "Confirm email" in Supabase Auth settings.';
  if (msg.includes('user already registered') || msg.includes('already been registered'))
    return 'An account with these details already exists. Log in instead.';
  if (msg.includes('password should be at least')) return 'Password is too short. Use at least 6 characters.';
  if (msg.includes('unable to validate email') || msg.includes('invalid email')) return 'Enter a valid email address.';
  if (msg.includes('database error saving new user')) return 'Could not create the account. The school ID may already be in use.';
  if (msg.includes('rate limit') || msg.includes('too many requests')) return 'Too many tries. Wait a minute and try again.';
  if (msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed'))
    return 'Cannot reach the server. Check your internet connection.';

  if (msg.includes('invalid_code' ) || msg.includes('invalid code')) return 'That code is not valid. Check it and try again.';
  if (msg.includes('class_not_found')) return 'Class code not found. Check the code and try again.';
  if (msg.includes('session_not_found')) return 'Session not found. Check the link or ask your lecturer.';
  if (msg.includes('other_organisation')) return 'This class belongs to another school.';
  if (msg.includes('already_in_organisation')) return 'You are already in an organisation.';
  if (msg.includes('not_allowed') || msg.includes('not allowed') || msg.includes('row-level security') || msg.includes('permission denied'))
    return 'You do not have access to do that.';
  if (msg.includes('students_cannot_create_organisations')) return 'Student accounts cannot create an organisation.';
  if (msg.includes('students_join_by_class_code')) return 'Students join with a class code, not an organisation code.';
  if (msg.includes('invalid_name')) return 'Enter a valid name (2 to 120 characters).';
  if (msg.includes('only_students_join_classes')) return 'Only student accounts can join a class.';

  return raw.length > 0 && raw.length < 200 ? raw : 'Something went wrong. Try again.';
}

// The active backend, or null when the app has no Supabase credentials.
export async function getBackend(): Promise<Backend | null> {
  if (setupMissing) return null;
  if (mockMode) {
    const { mockBackend } = await import('./mockBackend');
    return mockBackend;
  }
  const { supabaseBackend } = await import('./supabaseBackend');
  return supabaseBackend;
}

export const activeBackendMode = backendMode;
