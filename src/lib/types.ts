export type Role = 'admin' | 'lecturer' | 'student';

export interface AppUser {
  id: string;
  fullName: string;
  role: Role;
  schoolId: string | null;
  organisationId: string | null;
  organisationName: string | null;
  email: string | null;
}

export interface ClassRow {
  id: string;
  name: string;
  code: string;
  lecturerId: string;
  lecturerName: string | null;
  organisationId: string;
  createdAt: string;
}

export interface MemberRow {
  studentId: string;
  fullName: string;
  schoolId: string | null;
  createdAt: string;
}

export interface SessionRow {
  id: string;
  classId: string;
  code: string;
  startAt: string;
  expiresAt: string;
  radiusM: number;
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  classId: string;
  className: string;
  code: string;
  startAt: string;
  expiresAt: string;
  radiusM: number;
  lecturerName: string | null;
  checkedIn: boolean;
}

export interface AttendanceRow {
  id: string;
  studentId: string;
  fullName: string | null;
  schoolId: string | null;
  status: 'present' | 'absent';
  markedBy: 'self' | 'lecturer';
  distanceM: number | null;
  createdAt: string;
}

export interface AddMemberResult {
  status: 'added' | 'already_member' | 'not_found';
  fullName?: string;
}

export interface ImportSummary {
  added: number;
  already: number;
  notFound: string[];
  invalid: number;
}
