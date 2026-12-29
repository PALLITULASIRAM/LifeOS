import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Spinner } from '@/components/ui';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-light-bg dark:bg-navy-950">
        <Spinner label="Loading LifeOS..." />
      </div>
    );
  }

  if (!session) return <Navigate to="/auth" replace state={{ from: location }} />;

  return <>{children}</>;
}
