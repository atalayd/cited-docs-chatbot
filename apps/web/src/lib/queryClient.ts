import { QueryClient } from "@tanstack/react-query";
import { setBaseUrl } from "@workspace/api-client-react";

// API server is reachable at the same origin via the shared proxy at /api.
setBaseUrl(null);

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});
