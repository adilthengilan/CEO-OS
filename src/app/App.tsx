import React from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { ErrorBoundary } from './ErrorBoundary';
import { ExecutiveShell } from './ExecutiveShell';
import { WorkspaceProvider } from './WorkspaceContext';
import { AuthView } from '../features/auth/AuthView';

function ProtectedWorkspaceGate() {
  const { status, verifiedIdentity } = useAuth();

  if (status !== 'authenticated' || !verifiedIdentity) {
    return <AuthView />;
  }

  return (
    <WorkspaceProvider>
      <ExecutiveShell />
    </WorkspaceProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ProtectedWorkspaceGate />
      </AuthProvider>
    </ErrorBoundary>
  );
}
