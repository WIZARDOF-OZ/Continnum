export class FailoverExhaustedError extends Error {
  constructor(trail) {
    super('All providers exhausted');
    this.name = 'FailoverExhaustedError';
    this.failoverTrail = trail;
  }
}

/**
 * Provider failover orchestrator.
 *
 * Default chain order: gemini-primary → gemini-lite → local-llm → openai → claude
 * Supports custom allowlisted chain order from client preferences.
 */
export class FailoverOrchestrator {
  static CHAIN = [
    'gemini-primary',
    'gemini-lite',
    'local-llm',
    'openai',
    'claude',
  ];

  #providers;
  #chain;

  /**
   * @param {Record<string, { enabled: boolean, configured?: boolean, model?: string, handler: (task: any, ctx: any) => Promise<any>, simulateLimit?: boolean }>} providers
   * @param {string[]} [customChain]
   */
  constructor(providers = {}, customChain = null) {
    this.#providers = providers;

    // Validate customChain against strict allowlist to prevent unknown provider IDs
    const seen = new Set();
    const ordered = [];
    if (Array.isArray(customChain)) {
      for (const id of customChain) {
        if (FailoverOrchestrator.CHAIN.includes(id) && !seen.has(id)) {
          seen.add(id);
          ordered.push(id);
        }
      }
    }
    for (const id of FailoverOrchestrator.CHAIN) {
      if (!seen.has(id)) {
        seen.add(id);
        ordered.push(id);
      }
    }
    this.#chain = ordered;
  }

  /**
   * Execute a task through the failover chain.
   *
   * @param {any} task
   * @param {any} context
   */
  async execute(task, context) {
    const trail = [];

    for (const providerId of this.#chain) {
      const provider = this.#providers[providerId];

      if (!provider) {
        trail.push({
          provider: providerId,
          status: 'skipped',
          reason: 'not configured on server',
        });
        continue;
      }

      if (!provider.enabled) {
        trail.push({
          provider: providerId,
          status: 'skipped',
          reason: 'disabled',
        });
        continue;
      }

      if (provider.simulateLimit) {
        trail.push({
          provider: providerId,
          status: 'failed',
          reason: 'simulated rate limit',
        });
        continue;
      }

      if (provider.configured === false) {
        trail.push({
          provider: providerId,
          status: 'skipped',
          reason: 'not configured on server',
        });
        continue;
      }

      try {
        const result = await provider.handler(task, context);
        trail.push({ provider: providerId, status: 'success' });
        return {
          result,
          providerUsed: providerId,
          modelUsed: provider.model ?? providerId,
          failoverTrail: trail,
        };
      } catch (err) {
        const reason = err.message ?? 'unknown error';
        trail.push({ provider: providerId, status: 'failed', reason });
      }
    }

    return {
      error: true,
      failoverTrail: trail,
      message: 'All configured providers failed or hit limits.',
    };
  }
}
