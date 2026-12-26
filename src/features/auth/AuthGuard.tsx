import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Loader2 } from 'lucide-react';
import { useAuth } from './AuthContext';

export function AuthGuard({ children }: { children: ReactNode }) {
  const { loading, user, membership, configured } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 p-4">
        <h1 className="m-0 text-lg font-bold">Supabase not configured</h1>
        <p className="m-0 text-sm text-muted-foreground">
          Add <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to <code>.env.local</code> and
          restart the dev server.
        </p>
      </main>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-foreground">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!membership) {
    return <Navigate to="/setup" replace />;
  }

  return <>{children}</>;
}
