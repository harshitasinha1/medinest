import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { UserRole } from '@/config/permissions';
import { Skeleton } from '@/components/ui/Primitives';
import { useAuth } from './AuthContext';

export const ProtectedRoute: React.FC<{
  allowedRoles: UserRole[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { user, isAuthenticated, verifying } = useAuth();
  const location = useLocation();

  if (verifying) {
    return (
      <div className="mx-auto max-w-content space-y-4 p-8">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to="/403" replace />;
  }

  return <>{children}</>;
};
