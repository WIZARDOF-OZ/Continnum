// src/parsers/claude.js — Claude JSON export parser
import { safeId } from '../core/uuid.js';

/**
 * Maps Claude sender values to standard roles.
 * @param {unknown} sender
 * @returns {string}
 */
function mapSender(sender) {
  const normalized = typeof sender === 'string' ? sender.toLowerCase() : '';
  switch (normalized) {
    case 'human':
      return 'user';
    case 'assistant':
      return 'assistant';
    default:
      return normalized || 'user';
  }
}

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
 * Parses a Claude JSON export.
 *
 * Supported formats:
 *   - Array of conversations
 *   - Single conversation object
 *
 * Each conversation has:
 *   `{ uuid, name, chat_messages: [{ uuid, sender, text, created_at }] }`
 *
 * @param {Object|Array} jsonData — parsed Claude export JSON
 * @returns {import('./index.js').ImportedThread[]}
 */
export function parseClaude(jsonData) {
  const conversations = Array.isArray(jsonData) ? jsonData : [jsonData];
  const threads = [];

  for (const conv of conversations) {
    if (!conv || typeof conv !== 'object') continue;

    const chatMessages = conv.chat_messages;
    if (!Array.isArray(chatMessages) || chatMessages.length === 0) continue;

    const messages = chatMessages
      .map((msg) => {
        if (!msg || typeof msg !== 'object') return null;

        let text = '';
        if (typeof msg.text === 'string') {
          text = msg.text;
        } else if (Array.isArray(msg.text)) {
          text = msg.text.filter((p) => typeof p === 'string').join('\n');
        } else if (Array.isArray(msg.content)) {
          text = msg.content
            .map((b) => (typeof b === 'string' ? b : typeof b?.text === 'string' ? b.text : ''))
            .filter(Boolean)
            .join('\n');
        } else if (typeof msg.content === 'string') {
          text = msg.content;
        }

        const trimmed = text.trim();
        if (!trimmed) return null;

        return {
          role: mapSender(msg.sender),
          content: trimmed,
          timestamp: msg.created_at ?? null,
        };
      })
      .filter(Boolean);

    if (messages.length === 0) continue;

    const allText = messages.map((m) => m.content).join(' ');

    threads.push({
      id: conv.uuid ?? safeId(),
      title: conv.name ?? 'Untitled Claude Conversation',
      messages,
      rawTokenEstimate: estimateTokens(allText),
      platform: 'claude',
      synthesized: false,
      importedAt: new Date().toISOString(),
    });
  }

  return threads;
}
