import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './api';

// Bounded refresh: operational data 5–10 s; never per-second polling storms (§360).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5_000,
      refetchInterval: false,
      refetchOnWindowFocus: true,
      retry: (count, err) => !(isApiError(err) && err.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
});
