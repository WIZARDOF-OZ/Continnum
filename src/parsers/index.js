// src/parsers/index.js — Unified parser dispatcher and auto-detector

import { safeId } from '../core/uuid.js';
import { parseChatGPT } from './chatgpt.js';
import { parseClaude } from './claude.js';
import { parseGemini } from './gemini.js';
import { parseRawText } from './rawText.js';

export { parseChatGPT, parseClaude, parseGemini, parseRawText };

/**
 * @typedef {Object} ImportedMessage
 * @property {string} role
 * @property {string} content
 * @property {string|null} [timestamp]
 */

/**
 * @typedef {Object} ImportedThread
 * @property {string} id
 * @property {string} title
 * @property {ImportedMessage[]} messages
 * @property {number} rawTokenEstimate
 * @property {'chatgpt'|'claude'|'gemini'|'custom'|string} platform
 * @property {boolean} synthesized
 * @property {string} importedAt
 */

/**
 * Normalize parsed thread metadata so all consumers see consistent fields.
 * @param {ImportedThread} thread
 * @param {string} [fallbackTitle]
 * @returns {ImportedThread}
 */
function normalizeThread(thread, fallbackTitle) {
  const messages = Array.isArray(thread.messages) ? thread.messages : [];
  const rawTokenEstimate =
    typeof thread.rawTokenEstimate === 'number'
      ? thread.rawTokenEstimate
      : Math.ceil(messages.map((m) => m.content || '').join(' ').length / 4);

  return {
    id: thread.id || safeId(),
    title: thread.title || fallbackTitle || 'Imported Conversation',
    messages,
    messageCount: messages.length,
    rawTokenEstimate,
    tokenEstimate: rawTokenEstimate,
    platform: thread.platform || 'custom',
    synthesized: Boolean(thread.synthesized),
    importedAt: thread.importedAt || new Date().toISOString(),
  };
}

/**
 * Parses generic JSON message arrays ({ role, content }[] or { messages: [...] }).
 * @param {any} jsonData
 * @param {string} platform
 * @param {string} title
 * @returns {ImportedThread[]}
 */
function parseGenericJson(jsonData, platform, title) {
  let rawMessages = null;
  let detectedTitle = title;
  let detectedPlatform = platform;

  if (Array.isArray(jsonData)) {
    rawMessages = jsonData;
  } else if (jsonData && typeof jsonData === 'object') {
    if (Array.isArray(jsonData.messages)) {
      rawMessages = jsonData.messages;
      if (jsonData.title) detectedTitle = jsonData.title;
      if (jsonData.platform && detectedPlatform === 'custom') {
        detectedPlatform = jsonData.platform;
      }
    }
  }

  if (!rawMessages) return [];

  const messages = rawMessages
    .map((m) => {
      if (!m || typeof m !== 'object') return null;
      const content =
        typeof m.content === 'string'
          ? m.content.trim()
          : typeof m.text === 'string'
            ? m.text.trim()
            : '';
      if (!content) return null;
      const rawRole = String(m.role ?? m.sender ?? 'user');
      return {
        role: rawRole.toLowerCase() === 'human' ? 'user' : rawRole,
        content,
        timestamp: m.timestamp ?? null,
      };
    })
    .filter(Boolean);

  if (messages.length === 0) return [];

  return [
    normalizeThread({
      id: jsonData?.id ?? safeId(),
      title: detectedTitle || 'Imported Conversation',
      messages,
      platform: detectedPlatform,
    }),
  ];
}

/**
 * Auto-detects format and parses JSON, Markdown, or raw transcript text into ImportedThread[].
 *
 * @param {string|Object|Array} input
 * @param {string} [filename='']
 * @param {string} [platform='auto']  'auto'|'chatgpt'|'claude'|'gemini'|'raw'|'custom'
 * @returns {ImportedThread[]}
 */
export function detectAndParse(input, filename = '', platform = 'auto') {
  const normalizedPlatform = (typeof platform === 'string' ? platform : 'auto').toLowerCase().trim();
  const baseTitle = filename ? filename.replace(/\.[^.]+$/, '') : 'Imported Transcript';

  let parsedObj = null;
  let rawText = '';

  if (typeof input === 'string') {
    rawText = input.trim();
    if (!rawText) return [];
    try {
      parsedObj = JSON.parse(rawText);
    } catch {
      parsedObj = null;
    }
  } else if (input && typeof input === 'object') {
    parsedObj = input;
  }

  // Explicit non-auto platform
  if (normalizedPlatform === 'chatgpt' && parsedObj) {
    const res = parseChatGPT(parsedObj);
    if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
  }
  if (normalizedPlatform === 'claude' && parsedObj) {
    const res = parseClaude(parsedObj);
    if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
  }
  if (normalizedPlatform === 'gemini' && parsedObj) {
    const res = parseGemini(parsedObj);
    if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
  }
  if (normalizedPlatform === 'raw' || normalizedPlatform === 'raw_text' || normalizedPlatform === 'raw text') {
    return [normalizeThread(parseRawText(rawText || JSON.stringify(parsedObj), 'custom'), baseTitle)];
  }

  // Auto-detect JSON structures
  if (parsedObj) {
    const sample = Array.isArray(parsedObj) ? parsedObj[0] : parsedObj;

    // ChatGPT tree mapping
    if (sample && typeof sample === 'object' && sample.mapping) {
      const res = parseChatGPT(parsedObj);
      if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
    }

    // Claude export
    if (sample && typeof sample === 'object' && Array.isArray(sample.chat_messages)) {
      const res = parseClaude(parsedObj);
      if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
    }

    // Gemini Takeout / API export
    if (
      (sample && typeof sample === 'object' && (sample.contents || sample.history || sample.parts)) ||
      (parsedObj && Array.isArray(parsedObj.conversations))
    ) {
      const res = parseGemini(parsedObj);
      if (res.length) return res.map((t) => normalizeThread(t, baseTitle));
    }

    // Generic message array (e.g. from Companion Extension)
    const fallbackPlatform =
      normalizedPlatform !== 'auto' && normalizedPlatform !== 'auto-detect'
        ? normalizedPlatform
        : parsedObj?.platform || guessPlatformFromMeta(rawText, filename);
    const generic = parseGenericJson(parsedObj, fallbackPlatform, baseTitle);
    if (generic.length) return generic;

    // Try Gemini Takeout generic array shape
    const gemFallback = parseGemini(parsedObj);
    if (gemFallback.length) return gemFallback.map((t) => normalizeThread(t, baseTitle));
  }

  // Plain text / Markdown fallback
  const textPlatform =
    normalizedPlatform !== 'auto' && normalizedPlatform !== 'auto-detect'
      ? normalizedPlatform
      : guessPlatformFromMeta(rawText, filename);

  const thread = parseRawText(rawText || JSON.stringify(parsedObj), textPlatform);
  return thread.messages.length ? [normalizeThread(thread, baseTitle)] : [];
}

function guessPlatformFromMeta(text, filename) {
  const hint = `${filename} ${text.slice(0, 400)}`.toLowerCase();
  if (hint.includes('chatgpt') || hint.includes('openai')) return 'chatgpt';
  if (hint.includes('claude') || hint.includes('anthropic')) return 'claude';
  if (hint.includes('gemini')) return 'gemini';
  return 'custom';
}
