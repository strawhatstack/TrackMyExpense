export const OLLAMA_MODEL = 'qwen3:4b';

export const HEALTH_PATHS = {
  backend: '/api/health',
  database: '/api/health/database',
  ollama: '/api/health/ollama',
} as const;

export interface HealthResponse {
  status: 'ok' | 'unavailable';
}

export type OllamaHealthResponse = { model: typeof OLLAMA_MODEL } & (
  { status: 'ok'; modelAvailable: boolean } | { status: 'unavailable'; modelAvailable: null }
);

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}

export * from './money.js';
export * from './quantity.js';
export * from './imports.js';
export * from './api.js';
