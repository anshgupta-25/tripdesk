import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { FullPageSpinner } from '@/components/ui/spinner';
import { homePathFor, useAuth } from '@/lib/auth';
import type { Role } from '@/lib/types';

/**
 * UI-level guard only (hides pages). Real authorization is enforced by the backend
 * on every API call — a student who forces their way here still gets 403s.
 */
export function ProtectedRoute({ role, children }: { role?: Role; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullPageSpinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={homePathFor(user)} replace />;
  return <>{children}</>;
}
