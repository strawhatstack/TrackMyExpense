import { useQuery } from '@tanstack/react-query';
import {
  HEALTH_PATHS,
  type HealthResponse,
  type OllamaHealthResponse,
} from '@trackmyexpense/shared';

async function check<T extends HealthResponse>(
  path: string,
  signal: AbortSignal,
): Promise<T | null> {
  try {
    const response = await fetch(path, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      cache: 'no-store',
    });
    // A 503 from the API still tells us which local service is unavailable.
    if (response.status !== 200 && response.status !== 503) return null;
    const result: T = await response.json();
    return result.status === 'ok' || result.status === 'unavailable' ? result : null;
  } catch {
    return null;
  }
}

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    networkMode: 'always',
    refetchInterval: 15_000,
    queryFn: async ({ signal }) => {
      const [backend, database, ollama] = await Promise.all([
        check<HealthResponse>(HEALTH_PATHS.backend, signal),
        check<HealthResponse>(HEALTH_PATHS.database, signal),
        check<OllamaHealthResponse>(HEALTH_PATHS.ollama, signal),
      ]);
      return { backend, database, ollama };
    },
  });
}
