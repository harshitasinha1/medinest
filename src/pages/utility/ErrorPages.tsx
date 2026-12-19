import React from 'react';
import { Link } from 'react-router-dom';
import { Lock, SearchX } from 'lucide-react';
import { ROLE_HOME_ROUTE } from '@/config/permissions';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/context/AuthContext';

export const ForbiddenPage: React.FC = () => {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <Card className="max-w-md text-center p-8 space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-status-danger-bg text-status-danger">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="font-display text-3xl font-bold text-ink">403 — Access Denied</h1>
        <p className="text-sm text-ink-secondary">
          Your current role does not have permission to open this workspace.
        </p>
        <div className="flex justify-center gap-2 pt-2">
          <Link to={user ? ROLE_HOME_ROUTE[user.role] : '/login'}>
            <Button>{user ? 'Go to My Portal' : 'Sign In'}</Button>
          </Link>
          <Link to="/">
            <Button variant="outline">Home</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
};

export const NotFoundPage: React.FC = () => (
  <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
    <Card className="max-w-md text-center p-8 space-y-4">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-subtle text-ink-muted">
        <SearchX className="h-7 w-7" />
      </div>
      <h1 className="font-display text-3xl font-bold text-ink">404 — Page Not Found</h1>
      <p className="text-sm text-ink-secondary">
        The page you are looking for doesn&apos;t exist or has moved.
      </p>
      <div className="flex justify-center gap-2 pt-2">
        <Link to="/">
          <Button>Back to Home</Button>
        </Link>
      </div>
    </Card>
  </div>
);
