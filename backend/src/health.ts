import {
  HEALTH_PATHS,
  OLLAMA_MODEL,
  type HealthResponse,
  type OllamaHealthResponse,
} from '@trackmyexpense/shared';
import { Router } from 'express';
import { z } from 'zod';
import { config } from './config.js';
import { database } from './database.js';

const modelList = z.object({
  models: z.array(z.object({ name: z.string() })),
});

export const health = Router();

health.get(HEALTH_PATHS.backend, (_request, response) => {
  response.json({ status: 'ok' } satisfies HealthResponse);
});

health.get(HEALTH_PATHS.database, async (_request, response) => {
  try {
    // A real table read also detects a database that hasn't been migrated.
    await database.appMetadata.findFirst({ select: { key: true } });
    response.json({ status: 'ok' } satisfies HealthResponse);
  } catch {
    response.status(503).json({ status: 'unavailable' } satisfies HealthResponse);
  }
});

health.get(HEALTH_PATHS.ollama, async (_request, response) => {
  try {
    // Listing installed tags doesn't start an inference session or load model weights.
    const tags = await fetch(config.ollamaTagsUrl, {
      signal: AbortSignal.timeout(2000),
      redirect: 'error',
    });
    if (!tags.ok) throw new Error('Ollama unavailable');

    const { models } = modelList.parse(await tags.json());
    response.json({
      status: 'ok',
      model: OLLAMA_MODEL,
      modelAvailable: models.some(({ name }) => name === OLLAMA_MODEL),
    } satisfies OllamaHealthResponse);
  } catch {
    response.status(503).json({
      status: 'unavailable',
      model: OLLAMA_MODEL,
      modelAvailable: null,
    } satisfies OllamaHealthResponse);
  }
});
