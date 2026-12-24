import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { FullPageLoading } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { setupMissing } from './lib/config';
import Classes from './pages/Classes';
import ClassPage from './pages/ClassPage';
import Landing from './pages/Landing';
import OrgSetup from './pages/OrgSetup';
import SessionPage from './pages/SessionPage';
import SetupRequired from './pages/SetupRequired';
import StaffAuth from './pages/StaffAuth';
import StudentAuth from './pages/StudentAuth';
import StudentHome from './pages/StudentHome';

function StaffRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/staff/login" replace />;
  if (user.role === 'student') return <Navigate to="/student" replace />;
  if (!user.organisationId) return <Navigate to="/org/setup" replace />;
  return <>{children}</>;
}

function OrgRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/staff/login" replace />;
  if (user.role === 'student') return <Navigate to="/student" replace />;
  if (user.organisationId) return <Navigate to="/classes" replace />;
  return <>{children}</>;
}

function StudentRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/student/login" replace />;
  if (user.role !== 'student') return <Navigate to={user.organisationId ? '/classes' : '/org/setup'} replace />;
  return <>{children}</>;
}

export default function App() {
  if (setupMissing) {
    return <SetupRequired />;
  }

  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/staff/login" element={<StaffAuth mode="login" />} />
        <Route path="/staff/signup" element={<StaffAuth mode="signup" />} />
        <Route path="/student/login" element={<StudentAuth mode="login" />} />
        <Route path="/student/signup" element={<StudentAuth mode="signup" />} />
        <Route
          path="/org/setup"
          element={
            <OrgRoute>
              <OrgSetup />
            </OrgRoute>
          }
        />
        <Route
          path="/classes"
          element={
            <StaffRoute>
              <Classes />
            </StaffRoute>
          }
        />
        <Route
          path="/classes/:id"
          element={
            <StaffRoute>
              <ClassPage />
            </StaffRoute>
          }
        />
        <Route
          path="/student"
          element={
            <StudentRoute>
              <StudentHome />
            </StudentRoute>
          }
        />
        <Route path="/s/:code" element={<SessionPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
