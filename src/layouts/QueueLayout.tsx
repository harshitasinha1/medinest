import React from 'react';
import { Outlet } from 'react-router-dom';

export const QueueLayout: React.FC = () => (
  <div className="min-h-screen w-full bg-sidebar text-ink-inverse">
    <Outlet />
  </div>
);
