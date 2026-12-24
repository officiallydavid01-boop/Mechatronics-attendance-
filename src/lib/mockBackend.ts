// Local mock backend for development previews without Supabase.
// Data lives in localStorage. It copies the checks done by the real RPCs and
// the check-in Edge Function, so the server rules are not imported here.

import type { Backend } from './backend';
import { haversineMetres } from './geo';
import type {
  AddMemberResult,
  AppUser,
  AttendanceRow,
  ClassRow,
  MemberRow,
  Role,
  SessionInfo,
} from './types';

const STORAGE_KEY = 'attendance_mock_v2';
const ACCURACY_ALLOWANCE_M = 50;
const EARLY_START_GRACE_MS = 60_000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface MockUser {
  id: string;
  email: string;
  password: string;
  role: Role;
  fullName: string;
  schoolId: string | null;
  orgId: string | null;
}

interface MockOrg {
  id: string;
  name: string;
  joinCode: string;
}

interface MockClass {
  id: string;
  orgId: string;
  name: string;
  code: string;
  lecturerId: string;
  createdAt: string;
}

interface MockMember {
  classId: string;
  studentId: string;
  createdAt: string;
}

interface MockSession {
  id: string;
  classId: string;
  code: string;
  startAt: string;
  expiresAt: string;
  radiusM: number;
  hallLat: number;
  hallLon: number;
  createdBy: string;
  createdAt: string;
}

interface MockAttendance {
  id: string;
  sessionId: string;
  classId: string;
  studentId: string;
  status: 'present' | 'absent';
  markedBy: 'self' | 'lecturer';
  distanceM: number | null;
  accuracyM: number | null;
  createdAt: string;
}

interface MockDB {
  users: MockUser[];
  orgs: MockOrg[];
  classes: MockClass[];
  members: MockMember[];
  sessions: MockSession[];
  attendance: MockAttendance[];
  currentUserId: string | null;
}

function emptyDb(): MockDB {
  return {
    users: [],
    orgs: [],
    classes: [],
    members: [],
    sessions: [],
    attendance: [],
    currentUserId: null,
  };
}

function load(): MockDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyDb();
    const parsed = JSON.parse(raw) as Partial<MockDB>;
    return { ...emptyDb(), ...parsed };
  } catch {
    return emptyDb();
  }
}

function save(db: MockDB): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function shortCode(existing: string[]): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.includes(code)) return code;
  }
  return `${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function synthEmail(schoolId: string): string {
  const clean = schoolId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `s-${clean}@student.attendance.local`;
}

const listeners = new Set<(user: AppUser | null) => void>();

function buildUser(db: MockDB, user: MockUser | undefined | null): AppUser | null {
  if (!user) return null;
  const org = user.orgId ? db.orgs.find((o) => o.id === user.orgId) : undefined;
  return {
    id: user.id,
    fullName: user.fullName,
    role: user.role,
    schoolId: user.schoolId,
    organisationId: org?.id ?? null,
    organisationName: org?.name ?? null,
    email: user.email,
  };
}

function emit(db: MockDB): void {
  const current = buildUser(db, db.users.find((u) => u.id === db.currentUserId));
  listeners.forEach((fn) => fn(current));
}

function currentUser(db: MockDB): MockUser {
  const user = db.users.find((u) => u.id === db.currentUserId);
  if (!user) throw new Error('not_authenticated');
  return user;
}

function requireStaffWithOrg(db: MockDB): { user: MockUser; org: MockOrg } {
  const user = currentUser(db);
  if (user.role === 'student') throw new Error('not_allowed');
  const org = db.orgs.find((o) => o.id === user.orgId);
  if (!org) throw new Error('not_allowed');
  return { user, org };
}

function findClass(db: MockDB, classId: string): MockClass {
  const cls = db.classes.find((c) => c.id === classId);
  if (!cls) throw new Error('not_allowed');
  return cls;
}

function isClassStaff(_db: MockDB, user: MockUser, cls: MockClass): boolean {
  return user.orgId === cls.orgId && (user.role === 'admin' || (user.role === 'lecturer' && cls.lecturerId === user.id));
}

function requireClassStaff(db: MockDB, classId: string): { user: MockUser; cls: MockClass } {
  const user = currentUser(db);
  const cls = findClass(db, classId);
  if (!isClassStaff(db, user, cls)) throw new Error('not_allowed');
  return { user, cls };
}

function toClassRow(db: MockDB, cls: MockClass): ClassRow {
  const lecturer = db.users.find((u) => u.id === cls.lecturerId);
  return {
    id: cls.id,
    name: cls.name,
    code: cls.code,
    lecturerId: cls.lecturerId,
    lecturerName: lecturer?.fullName ?? null,
    organisationId: cls.orgId,
    createdAt: cls.createdAt,
  };
}

const backend: Backend = {
  async signUpStaff(email, password, fullName) {
    const db = load();
    const cleanEmail = email.trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      throw new Error('An account with these details already exists. Log in instead.');
    }
    const user: MockUser = {
      id: uid(),
      email: cleanEmail,
      password,
      role: 'lecturer',
      fullName: fullName.trim(),
      schoolId: null,
      orgId: null,
    };
    db.users.push(user);
    db.currentUserId = user.id;
    save(db);
    emit(db);
    return { needsEmailConfirm: false };
  },

  async signInStaff(email, password) {
    const db = load();
    const user = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.password !== password || user.role === 'student') {
      throw new Error('Wrong email/school ID or password/PIN.');
    }
    db.currentUserId = user.id;
    save(db);
    emit(db);
  },

  async signUpStudent(schoolId, fullName, pin) {
    const db = load();
    if (!(await backend.isSchoolIdAvailable(schoolId))) {
      throw new Error('That school ID is already registered. Try logging in.');
    }
    const user: MockUser = {
      id: uid(),
      email: synthEmail(schoolId),
      password: `pin:${pin}`,
      role: 'student',
      fullName: fullName.trim(),
      schoolId: schoolId.trim(),
      orgId: null,
    };
    db.users.push(user);
    db.currentUserId = user.id;
    save(db);
    emit(db);
    return { needsEmailConfirm: false };
  },

  async signInStudent(schoolId, pin) {
    const db = load();
    const email = synthEmail(schoolId);
    const user = db.users.find((u) => u.email === email && u.role === 'student');
    if (!user || user.password !== `pin:${pin}`) {
      throw new Error('Wrong email/school ID or password/PIN.');
    }
    db.currentUserId = user.id;
    save(db);
    emit(db);
  },

  async signOut() {
    const db = load();
    db.currentUserId = null;
    save(db);
    emit(db);
  },

  async getCurrentUser() {
    const db = load();
    return buildUser(db, db.users.find((u) => u.id === db.currentUserId));
  },

  onAuthChange(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  async isSchoolIdAvailable(schoolId) {
    const db = load();
    const wanted = schoolId.trim().toLowerCase();
    return !db.users.some((u) => u.schoolId && u.schoolId.toLowerCase() === wanted);
  },

  async createOrganisation(name) {
    const db = load();
    const user = currentUser(db);
    if (user.role === 'student') throw new Error('students_cannot_create_organisations');
    if (user.orgId) throw new Error('already_in_organisation');
    const clean = name.trim();
    if (clean.length < 2 || clean.length > 120) throw new Error('invalid_name');
    const org: MockOrg = {
      id: uid(),
      name: clean,
      joinCode: shortCode(db.orgs.map((o) => o.joinCode)),
    };
    db.orgs.push(org);
    user.orgId = org.id;
    user.role = 'admin';
    save(db);
    emit(db);
    return { name: org.name, joinCode: org.joinCode };
  },

  async joinOrganisation(code) {
    const db = load();
    const user = currentUser(db);
    if (user.role === 'student') throw new Error('students_join_by_class_code');
    if (user.orgId) throw new Error('already_in_organisation');
    const org = db.orgs.find((o) => o.joinCode === code.trim().toUpperCase());
    if (!org) throw new Error('invalid_code');
    user.orgId = org.id;
    user.role = 'lecturer';
    save(db);
    emit(db);
    return { name: org.name };
  },

  async getOrgJoinCode() {
    const db = load();
    const user = currentUser(db);
    if (user.role !== 'admin') return null;
    return db.orgs.find((o) => o.id === user.orgId)?.joinCode ?? null;
  },

  async listStaffClasses() {
    const db = load();
    const { user, org } = requireStaffWithOrg(db);
    return db.classes
      .filter((c) => c.orgId === org.id && (user.role === 'admin' || c.lecturerId === user.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => toClassRow(db, c));
  },

  async createClass(name) {
    const db = load();
    const { user, org } = requireStaffWithOrg(db);
    const clean = name.trim();
    if (clean.length < 2 || clean.length > 120) throw new Error('invalid_name');
    const cls: MockClass = {
      id: uid(),
      orgId: org.id,
      name: clean,
      code: shortCode(db.classes.map((c) => c.code)),
      lecturerId: user.id,
      createdAt: new Date().toISOString(),
    };
    db.classes.push(cls);
    save(db);
    return toClassRow(db, cls);
  },

  async getClass(classId) {
    const db = load();
    const user = currentUser(db);
    const cls = findClass(db, classId);
    const allowed =
      isClassStaff(db, user, cls) || db.members.some((m) => m.classId === cls.id && m.studentId === user.id);
    if (!allowed) throw new Error('not_allowed');
    return toClassRow(db, cls);
  },

  async listClassMembers(classId) {
    const db = load();
    requireClassStaff(db, classId);
    return db.members
      .filter((m) => m.classId === classId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => {
        const student = db.users.find((u) => u.id === m.studentId);
        return {
          studentId: m.studentId,
          fullName: student?.fullName ?? 'Unknown',
          schoolId: student?.schoolId ?? null,
          createdAt: m.createdAt,
        } satisfies MemberRow;
      });
  },

  async addClassMember(classId, schoolId) {
    const db = load();
    const { cls } = requireClassStaff(db, classId);
    const wanted = schoolId.trim().toLowerCase();
    if (wanted.length < 2) return { status: 'not_found' } satisfies AddMemberResult;
    const student = db.users.find((u) => u.role === 'student' && u.schoolId && u.schoolId.toLowerCase() === wanted);
    if (!student || (student.orgId && student.orgId !== cls.orgId)) return { status: 'not_found' };
    if (db.members.some((m) => m.classId === classId && m.studentId === student.id)) {
      return { status: 'already_member', fullName: student.fullName } satisfies AddMemberResult;
    }
    if (!student.orgId) student.orgId = cls.orgId;
    db.members.push({ classId, studentId: student.id, createdAt: new Date().toISOString() });
    save(db);
    return { status: 'added', fullName: student.fullName } satisfies AddMemberResult;
  },

  async removeClassMember(classId, studentId) {
    const db = load();
    requireClassStaff(db, classId);
    db.members = db.members.filter((m) => !(m.classId === classId && m.studentId === studentId));
    save(db);
  },

  async joinClassByCode(code) {
    const db = load();
    const student = currentUser(db);
    if (student.role !== 'student') throw new Error('only_students_join_classes');
    const cls = db.classes.find((c) => c.code === code.trim().toUpperCase());
    if (!cls) throw new Error('class_not_found');
    if (student.orgId && student.orgId !== cls.orgId) throw new Error('other_organisation');
    if (!student.orgId) student.orgId = cls.orgId;
    if (!db.members.some((m) => m.classId === cls.id && m.studentId === student.id)) {
      db.members.push({ classId: cls.id, studentId: student.id, createdAt: new Date().toISOString() });
    }
    save(db);
    emit(db);
    return { classId: cls.id, className: cls.name };
  },

  async listMyClasses() {
    const db = load();
    const student = currentUser(db);
    const ids = db.members.filter((m) => m.studentId === student.id).map((m) => m.classId);
    return db.classes
      .filter((c) => ids.includes(c.id))
      .map((c) => toClassRow(db, c))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createSession(classId, lat, lon, radiusM, durationMinutes) {
    const db = load();
    const { user, cls } = requireClassStaff(db, classId);
    if (!Number.isFinite(radiusM) || radiusM < 10 || radiusM > 500) throw new Error('Radius must be between 10 and 500 metres.');
    if (!Number.isFinite(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) throw new Error('Duration must be between 1 and 600 minutes.');
    const start = new Date();
    const session: MockSession = {
      id: uid(),
      classId,
      code: shortCode(db.sessions.map((s) => s.code)),
      startAt: start.toISOString(),
      expiresAt: new Date(start.getTime() + durationMinutes * 60_000).toISOString(),
      radiusM: Math.round(radiusM),
      hallLat: lat,
      hallLon: lon,
      createdBy: user.id,
      createdAt: start.toISOString(),
    };
    db.sessions.push(session);
    save(db);
    return {
      id: session.id,
      classId: cls.id,
      code: session.code,
      startAt: session.startAt,
      expiresAt: session.expiresAt,
      radiusM: session.radiusM,
      createdAt: session.createdAt,
    };
  },

  async listSessions(classId) {
    const db = load();
    requireClassStaff(db, classId);
    return db.sessions
      .filter((s) => s.classId === classId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10)
      .map((s) => ({
        id: s.id,
        classId: s.classId,
        code: s.code,
        startAt: s.startAt,
        expiresAt: s.expiresAt,
        radiusM: s.radiusM,
        createdAt: s.createdAt,
      }));
  },

  async getSessionByCode(code) {
    const db = load();
    const user = currentUser(db);
    const session = db.sessions.find((s) => s.code === code.trim().toUpperCase());
    if (!session) throw new Error('session_not_found');
    const cls = findClass(db, session.classId);
    const isMember = db.members.some((m) => m.classId === cls.id && m.studentId === user.id);
    if (!isMember && !isClassStaff(db, user, cls)) throw new Error('not_allowed');
    const lecturer = db.users.find((u) => u.id === cls.lecturerId);
    const checkedIn = db.attendance.some((a) => a.sessionId === session.id && a.studentId === user.id);
    return {
      id: session.id,
      classId: cls.id,
      className: cls.name,
      code: session.code,
      startAt: session.startAt,
      expiresAt: session.expiresAt,
      radiusM: session.radiusM,
      lecturerName: lecturer?.fullName ?? null,
      checkedIn,
    } satisfies SessionInfo;
  },

  async checkIn(code, lat, lon, accuracy) {
    const db = load();
    const user = currentUser(db);
    if (user.role !== 'student') throw new Error('not_a_student');
    const session = db.sessions.find((s) => s.code === code.trim().toUpperCase());
    if (!session) throw new Error('session_not_found');
    if (!db.members.some((m) => m.classId === session.classId && m.studentId === user.id)) {
      throw new Error('not_a_member');
    }
    const now = Date.now();
    const start = new Date(session.startAt).getTime();
    const expires = new Date(session.expiresAt).getTime();
    if (now < start - EARLY_START_GRACE_MS) throw new Error('session_not_started');
    if (now > expires) throw new Error('session_expired');
    const distance = haversineMetres(lat, lon, session.hallLat, session.hallLon);
    const allowance = Math.min(Math.max(accuracy, 0), ACCURACY_ALLOWANCE_M);
    if (distance > session.radiusM + allowance) {
      throw new Error(`You are ${distance} m away from the hall. Move closer and try again.`);
    }
    if (db.attendance.some((a) => a.sessionId === session.id && a.studentId === user.id)) {
      throw new Error('already_checked_in');
    }
    db.attendance.push({
      id: uid(),
      sessionId: session.id,
      classId: session.classId,
      studentId: user.id,
      status: 'present',
      markedBy: 'self',
      distanceM: distance,
      accuracyM: accuracy,
      createdAt: new Date().toISOString(),
    });
    save(db);
    return { distanceM: distance, radiusM: session.radiusM };
  },

  async listSessionAttendance(sessionId) {
    const db = load();
    const session = db.sessions.find((s) => s.id === sessionId);
    if (!session) throw new Error('session_not_found');
    requireClassStaff(db, session.classId);
    return db.attendance
      .filter((a) => a.sessionId === sessionId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((a) => {
        const student = db.users.find((u) => u.id === a.studentId);
        return {
          id: a.id,
          studentId: a.studentId,
          fullName: student?.fullName ?? null,
          schoolId: student?.schoolId ?? null,
          status: a.status,
          markedBy: a.markedBy,
          distanceM: a.distanceM,
          createdAt: a.createdAt,
        } satisfies AttendanceRow;
      });
  },

  subscribeSessionAttendance(_sessionId, onChange) {
    // Mock has no realtime; poll so the live list still updates.
    const timer = window.setInterval(onChange, 2000);
    return () => window.clearInterval(timer);
  },
};

export const mockBackend = backend;
