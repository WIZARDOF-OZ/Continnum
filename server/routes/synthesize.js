import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { GeminiClient } from '../lib/gemini.js';

const router = Router();
const gemini = new GeminiClient();

const MAX_CONTENT_CHARS = 500_000;

/**
 * POST /api/synthesize
 *
 * Body: { messages: [{ role, content }], platform: string }
 * Returns: { nodes: [...], tokenSavings: { original, compressed } }
 */
router.post('/api/synthesize', async (req, res) => {
  try {
    const { messages, platform } = req.body ?? {};

    // ── validation ──
    if (!Array.isArray(messages) || messages.length === 0) {
      return res
        .status(400)
        .json({ error: 'messages must be a non-empty array' });
    }

    let totalChars = 0;
    for (const m of messages) {
      if (
        !m ||
        typeof m !== 'object' ||
        typeof m.role !== 'string' ||
        typeof m.content !== 'string'
      ) {
        return res.status(400).json({
          error: 'Each message must be an object with string role and content',
        });
      }
      totalChars += m.content.length;
    }
    if (totalChars > MAX_CONTENT_CHARS) {
      return res.status(400).json({
        error: `Total content exceeds ${MAX_CONTENT_CHARS.toLocaleString()} characters (got ${totalChars.toLocaleString()})`,
      });
    }

    if (!gemini.available) {
      return res
        .status(503)
        .json({ error: 'Gemini client is unavailable (no API key)' });
    }

    // ── synthesize ──
    const rawNodes = await gemini.synthesize(
      messages,
      platform ?? 'unknown',
    );

    if (!Array.isArray(rawNodes)) {
      return res
        .status(502)
        .json({ error: 'Synthesis returned invalid data' });
    }

    const safePlatform =
      typeof platform === 'string' && platform.trim()
        ? platform.trim()
        : 'custom';

    const nodes = rawNodes
      .filter((node) => node && typeof node === 'object')
      .map((node) => ({
        id: randomUUID(),
        sourcePlatforms: [safePlatform],
        extractionSource: 'ai',
        pinned: false,
        active: true,
        archived: false,
        createdAt: new Date().toISOString(),
        category: node.category,
        title: node.title,
        detail: node.detail,
        ...(node.rationaleOrAvoidReason !== undefined
          ? { rationaleOrAvoidReason: node.rationaleOrAvoidReason }
          : {}),
      }));

    // Rough token-savings estimate (chars → ~tokens at 4 chars/token)
    const originalTokens = Math.ceil(totalChars / 4);
    const compressedText = JSON.stringify(nodes);
    const compressedTokens = Math.ceil(compressedText.length / 4);

    res.json({
      nodes,
      tokenSavings: {
        original: originalTokens,
        compressed: compressedTokens,
      },
    });
  } catch (err) {
    console.error('[/api/synthesize] Error:', err);
    res.status(500).json({ error: 'Synthesis failed' });
  }
});

export default router;
