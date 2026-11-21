import { useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { CandidateProvider } from './candidate/CandidateContext';
import { ToastProvider } from './design-system';
import { registerApiHooks } from './lib/api';
import { queryClient } from './lib/queryClient';
import { ThemeProvider } from './lib/theme';
import { router } from './router';

export default function App() {
  useEffect(() => {
    registerApiHooks({
      unauthenticated: () => {
        if (!window.location.pathname.startsWith('/login')) void router.navigate('/login');
      },
      gate: (code) => void router.navigate(code === 'PASSWORD_CHANGE_REQUIRED' ? '/auth/password' : '/auth/mfa'),
    });
  }, []);
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <CandidateProvider>
              <RouterProvider router={router} />
            </CandidateProvider>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
