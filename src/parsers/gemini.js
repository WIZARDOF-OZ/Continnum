// src/parsers/gemini.js — Gemini Google Takeout / API export parser
import { safeId } from '../core/uuid.js';

/**
 * Estimates token count from text (rough: chars / 4).
 * @param {string} text
 * @returns {number}
 */
function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Normalizes role strings from various Gemini export formats.
 * @param {unknown} role
 * @returns {string}
 */
function normalizeRole(role) {
  if (role === undefined || role === null || role === '') return 'user';
  const lower = String(role).toLowerCase();
  if (lower === 'user' || lower === 'human' || lower === '0') return 'user';
  if (lower === 'model' || lower === 'assistant' || lower === '1') return 'assistant';
  return lower;
}

/**
 * Extracts text from a Gemini message/part structure.
 * Handles several variants:
 *   - `{ text: "..." }`
 *   - `{ parts: [{ text: "..." }, ...] }`
 *   - `{ content: { parts: [{ text }] } }`
 *
 * @param {Object} msg
 * @returns {string}
 */
function extractText(msg) {
  if (!msg || typeof msg !== 'object') return '';
  if (typeof msg.text === 'string') return msg.text;

  const parts = msg.parts ?? msg.content?.parts ?? [];
  if (Array.isArray(parts)) {
    return parts
      .map((p) => (typeof p === 'string' ? p : p?.text ?? ''))
      .filter(Boolean)
      .join('\n');
  }

  return '';
}

/**
 * Extracts role from a Gemini message structure.
 * @param {Object} msg
 * @returns {string}
 */
function extractRole(msg) {
  if (!msg || typeof msg !== 'object') return 'user';
  return normalizeRole(
    msg.role ?? msg.author ?? msg.content?.role ?? undefined,
  );
}

/**
 * Parses a single Gemini Takeout conversation object.
 * @param {Object} conv
 * @returns {import('./index.js').ImportedThread|null}
 */
function parseSingleConversation(conv) {
  if (!conv || typeof conv !== 'object') return null;

  // Takeout format may store messages at different keys
  const rawMessages = conv.messages ?? conv.contents ?? conv.history ?? [];
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) return null;

  const messages = rawMessages
    .map((msg) => {
      if (!msg || typeof msg !== 'object') return null;
      const content = extractText(msg).trim();
      if (!content) return null;
      return {
        role: extractRole(msg),
        content,
        timestamp: msg.create_time ?? msg.createTime ?? msg.timestamp ?? null,
      };
    })
    .filter(Boolean);

  if (messages.length === 0) return null;

  const allText = messages.map((m) => m.content).join(' ');

  return {
    id: conv.id ?? conv.conversationId ?? safeId(),
    title: conv.title ?? conv.name ?? 'Untitled Gemini Conversation',
    messages,
    rawTokenEstimate: estimateTokens(allText),
    platform: 'gemini',
    synthesized: false,
    importedAt: new Date().toISOString(),
  };
}

/**
 * Parses Gemini exports — Google Takeout format or simpler API-style exports.
 *
 * Supported shapes:
 *   - Array of conversation objects (Takeout)
 *   - Single conversation object
 *   - Object with a `conversations` key
 *   - API-style: `{ contents: [{ role, parts }] }`  (single conversation)
 *
 * @param {Object|Array} jsonData — parsed Gemini JSON export
 * @returns {import('./index.js').ImportedThread[]}
 */
export function parseGemini(jsonData) {
  // Array of conversations
  if (Array.isArray(jsonData)) {
    return jsonData.map(parseSingleConversation).filter(Boolean);
  }

  // Object with conversations key
  if (jsonData && Array.isArray(jsonData.conversations)) {
    return jsonData.conversations.map(parseSingleConversation).filter(Boolean);
  }

  // Single conversation (API-style or Takeout single)
  const thread = parseSingleConversation(jsonData);
  return thread ? [thread] : [];
}
