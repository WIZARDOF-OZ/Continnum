import { Router } from 'express';

const router = Router();

/**
 * GET /api/providers
 *
 * Returns the list of configured AI providers with their availability status.
 * NEVER exposes actual API key values.
 */
router.get('/api/providers', (_req, res) => {
  const providers = [
    {
      id: 'gemini-primary',
      name: 'Gemini 4 Hydrogen',
      envKey: 'GEMINI_API_KEY',
      tier: 'primary',
      isBuiltIn: true,
    },
    {
      id: 'gemini-lite',
      name: 'Gemini 3.1 Flash Lite',
      envKey: 'GEMINI_API_KEY',
      tier: 'fallback',
      isBuiltIn: true,
    },
    {
      id: 'local-llm',
      name: 'Local LLM',
      envKey: 'LOCAL_LLM_BASE_URL',
      tier: 'fallback',
      isBuiltIn: false,
    },
    {
      id: 'openai',
      name: 'OpenAI',
      envKey: 'OPENAI_API_KEY',
      tier: 'fallback',
      isBuiltIn: false,
    },
    {
      id: 'claude',
      name: 'Claude (Anthropic)',
      envKey: 'ANTHROPIC_API_KEY',
      tier: 'fallback',
      isBuiltIn: false,
    },
  ];

  const result = providers.map(({ id, name, envKey, tier, isBuiltIn }) => ({
    id,
    name,
    status: process.env[envKey] ? 'configured' : 'missing',
    tier,
    isBuiltIn,
  }));

  res.json({ providers: result });
});

export default router;
