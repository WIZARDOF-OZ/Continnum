// src/parsers/chatgpt.js — ChatGPT conversations.json parser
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
 * Safely converts a ChatGPT numeric epoch-seconds timestamp to ISO string.
 * @param {unknown} createTime
 * @returns {string|null}
 */
function formatTimestamp(createTime) {
  if (typeof createTime !== 'number' || !Number.isFinite(createTime)) {
    return null;
  }
  try {
    return new Date(createTime * 1000).toISOString();
  } catch {
    return null;
  }
}

/**
 * Extracts a normalized message from a ChatGPT mapping node, or null if not usable.
 * @param {Object} node
 * @returns {{ role: string, content: string, timestamp: string|null }|null}
 */
function extractNodeMessage(node) {
  const msg = node?.message;
  if (!msg || typeof msg !== 'object' || !msg.author || !msg.content) return null;

  const role = msg.author.role; // 'user', 'assistant', 'system', 'tool'
  if (role !== 'user' && role !== 'assistant' && role !== 'system') return null;

  const parts = Array.isArray(msg.content.parts) ? msg.content.parts : [];
  // Flatten parts — keep only string parts (images / objects are ignored)
  const text = parts
    .filter((p) => typeof p === 'string')
    .join('\n')
    .trim();

  if (!text) return null;

  return {
    role,
    content: text,
    timestamp: formatTimestamp(msg.create_time),
  };
}

/**
 * Traces the active branch backward from `currentNodeId` to the root.
 *
 * @param {Object} mapping
 * @param {string} currentNodeId
 * @returns {{ role: string, content: string, timestamp: string|null }[]}
 */
function traceFromCurrentNode(mapping, currentNodeId) {
  const nodes = [];
  const visited = new Set();
  let currentId = currentNodeId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = mapping[currentId];
    if (!node || typeof node !== 'object') break;
    nodes.push(node);
    currentId = node.parent;
  }

  nodes.reverse();
  const messages = [];
  for (const node of nodes) {
    const extracted = extractNodeMessage(node);
    if (extracted) messages.push(extracted);
  }
  return messages;
}

/**
 * Walks the mapping tree starting from a root node and collects messages in
 * linear conversation order (depth-first, first-child path).
 *
 * @param {Object} mapping  — the conversation's `mapping` object
 * @param {string} rootId   — ID of the root node (no parent)
 * @returns {{ role: string, content: string, timestamp: string|null }[]}
 */
function walkMapping(mapping, rootId) {
  const messages = [];
  const visited = new Set();
  let currentId = rootId;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const node = mapping[currentId];
    if (!node || typeof node !== 'object') break;

    const extracted = extractNodeMessage(node);
    if (extracted) messages.push(extracted);

    // Advance to first child (linear path)
    const children = Array.isArray(node.children) ? node.children : [];
    currentId = children.length > 0 ? children[0] : null;
  }

  return messages;
}

/**
 * Parses a ChatGPT `conversations.json` export.
 *
 * The export can be:
 *   - An array of conversation objects
 *   - A single conversation object
 *
 * Each conversation has a `mapping` object keyed by node IDs. Each node
 * contains `{ message, parent, children }`. We locate the root (parent is
 * null or absent) and walk the first-child chain to build a linear thread.
 *
 * @param {Object|Array} jsonData — parsed JSON from conversations.json
 * @returns {import('./index.js').ImportedThread[]}
 */
export function parseChatGPT(jsonData) {
  const conversations = Array.isArray(jsonData) ? jsonData : [jsonData];
  const threads = [];

  for (const conv of conversations) {
    if (!conv || typeof conv !== 'object') continue;

    const mapping = conv.mapping;
    if (!mapping || typeof mapping !== 'object') continue;

    let messages = [];
    if (conv.current_node && mapping[conv.current_node]) {
      messages = traceFromCurrentNode(mapping, conv.current_node);
    }

    if (messages.length === 0) {
      // Find root node(s): parent is null / undefined / empty string
      const rootId = Object.keys(mapping).find((id) => {
        const node = mapping[id];
        if (!node || typeof node !== 'object') return false;
        return !node.parent;
      });

      if (!rootId) continue;
      messages = walkMapping(mapping, rootId);
    }

    if (messages.length === 0) continue;

    const allText = messages.map((m) => m.content).join(' ');

    threads.push({
      id: conv.id ?? safeId(),
      title: conv.title ?? 'Untitled ChatGPT Conversation',
      messages,
      rawTokenEstimate: estimateTokens(allText),
      platform: 'chatgpt',
      synthesized: false,
      importedAt: new Date().toISOString(),
    });
  }

  return threads;
}
