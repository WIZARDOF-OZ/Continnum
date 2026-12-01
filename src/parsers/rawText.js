// src/parsers/rawText.js — Raw pasted chat transcript parser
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
 * Turn-boundary patterns. Order matters: first match wins the role for a line.
 * Each entry maps a regex (anchored to line start after optional whitespace)
 * to a standard role string.
 */
const TURN_PATTERNS = [
  // User-like labels
  { regex: /^\s*(User|Human|Me)\s*:\s*/i, role: 'user' },
  // Assistant-like labels
  { regex: /^\s*(Assistant|AI|ChatGPT|Claude|Gemini|Bot|System)\s*:\s*/i, role: 'assistant' },
  // Blockquote style (treat as assistant)
  { regex: /^\s*>\s+/, role: 'assistant' },
];

/**
 * Parses a raw/pasted chat transcript into an ImportedThread.
 *
 * Detection heuristics:
 *   - Lines matching known speaker labels (e.g. "User:", "Assistant:") start
 *     new turns.
 *   - Lines starting with "> " are treated as assistant turns.
 *   - If no pattern is detected the entire text is a single user message.
 *
 * @param {string} text      — raw transcript text
 * @param {string} platform  — platform label (default 'custom')
 * @returns {import('./index.js').ImportedThread}
 */
export function parseRawText(text, platform = 'custom') {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return {
      id: safeId(),
      title: 'Empty Import',
      messages: [],
      rawTokenEstimate: 0,
      platform,
      synthesized: false,
      importedAt: new Date().toISOString(),
    };
  }

  const lines = text.split('\n');

  /** @type {{ role: string, lines: string[] }[]} */
  const turns = [];
  let patternDetected = false;

  for (const line of lines) {
    let matched = false;

    for (const { regex, role } of TURN_PATTERNS) {
      const match = line.match(regex);
      if (match) {
        patternDetected = true;
        matched = true;
        const remainder = line.slice(match[0].length).trim();
        turns.push({ role, lines: remainder ? [remainder] : [] });
        break;
      }
    }

    if (!matched) {
      if (turns.length > 0) {
        // Continuation of current turn
        turns[turns.length - 1].lines.push(line);
      } else {
        // No turn started yet — buffer as implicit user turn
        turns.push({ role: 'user', lines: [line] });
      }
    }
  }

  // If no pattern detected at all, treat entire text as single user message
  if (!patternDetected) {
    const content = text.trim();
    return {
      id: safeId(),
      title: content.slice(0, 60).replace(/\n/g, ' ') || 'Pasted Text',
      messages: [{ role: 'user', content, timestamp: null }],
      rawTokenEstimate: estimateTokens(content),
      platform,
      synthesized: false,
      importedAt: new Date().toISOString(),
    };
  }

  const messages = turns
    .map((t) => ({
      role: t.role,
      content: t.lines.join('\n').trim(),
      timestamp: null,
    }))
    .filter((m) => m.content.length > 0);

  const allText = messages.map((m) => m.content).join(' ');
  const title =
    messages.length > 0
      ? messages[0].content.slice(0, 60).replace(/\n/g, ' ')
      : 'Pasted Text';

  return {
    id: safeId(),
    title,
    messages,
    rawTokenEstimate: estimateTokens(allText),
    platform,
    synthesized: false,
    importedAt: new Date().toISOString(),
  };
}
