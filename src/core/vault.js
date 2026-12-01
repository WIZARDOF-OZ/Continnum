/**
 * Continuum — Local Vault (localStorage persistence + JSON backup/restore)
 */
import { bus } from './events.js';

const STORAGE_KEY = 'continuum-vault';
const VAULT_VERSION = 1;

/** @returns {object} Fresh default vault state */
function defaults() {
  return {
    threads: [],
    memoryNodes: [],
    chatTurns: [],
    providerConfig: {
      chain: ['gemini-primary', 'gemini-lite', 'local-llm', 'openai', 'claude'],
      providers: {
        'gemini-primary': { enabled: true, simulateLimit: false, status: 'ready', exhausted: false },
        'gemini-lite':    { enabled: true, simulateLimit: false, status: 'ready', exhausted: false },
        'local-llm':      { enabled: true, simulateLimit: false, status: 'unavailable', exhausted: false },
        'openai':         { enabled: true, simulateLimit: false, status: 'unavailable', exhausted: false },
        'claude':         { enabled: true, simulateLimit: false, status: 'unavailable', exhausted: false },
      },
    },
    handoffTarget: 'claude',
    selectedNodeId: null,
    activeTab: 'import',
  };
}

/** @returns {boolean} */
function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/** Recursively strip prototype-pollution keys (`__proto__`, `constructor`, `prototype`). */
function stripDangerousKeys(val) {
  if (Array.isArray(val)) {
    return val.map(stripDangerousKeys);
  }
  if (isPlainObject(val)) {
    const clean = {};
    for (const key of Object.keys(val)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      clean[key] = stripDangerousKeys(val[key]);
    }
    return clean;
  }
  return val;
}

/**
 * Sanitize parsed vault payload against defaults.
 * @param {object} rawParsed
 * @returns {object}
 */
function sanitizeVaultData(rawParsed) {
  const base = defaults();
  const parsed = stripDangerousKeys(rawParsed);
  if (!isPlainObject(parsed)) return base;

  const threads = Array.isArray(parsed.threads)
    ? parsed.threads.filter((t) => isPlainObject(t) && Array.isArray(t.messages))
    : base.threads;

  const memoryNodes = Array.isArray(parsed.memoryNodes)
    ? parsed.memoryNodes.filter((n) => isPlainObject(n))
    : base.memoryNodes;

  const chatTurns = Array.isArray(parsed.chatTurns)
    ? parsed.chatTurns.filter((c) => isPlainObject(c))
    : [];

  const rawChain = Array.isArray(parsed.providerConfig?.chain)
    ? parsed.providerConfig.chain.filter((id) => typeof id === 'string')
    : null;
  const chain = rawChain && rawChain.length > 0 ? rawChain : base.providerConfig.chain;

  const rawProviders = isPlainObject(parsed.providerConfig?.providers)
    ? parsed.providerConfig.providers
    : {};
  const cleanProviders = {};
  for (const [k, v] of Object.entries(rawProviders)) {
    if (isPlainObject(v)) cleanProviders[k] = v;
  }

  const VALID_TABS = new Set(['import', 'memory', 'chat', 'handoff']);
  const VALID_TARGETS = new Set(['claude', 'chatgpt', 'gemini', 'universal']);

  return {
    ...base,
    threads,
    memoryNodes,
    chatTurns,
    providerConfig: {
      chain,
      providers: {
        ...base.providerConfig.providers,
        ...cleanProviders,
      },
    },
    handoffTarget: VALID_TARGETS.has(parsed.handoffTarget) ? parsed.handoffTarget : base.handoffTarget,
    selectedNodeId: typeof parsed.selectedNodeId === 'string' ? parsed.selectedNodeId : null,
    activeTab: VALID_TABS.has(parsed.activeTab) ? parsed.activeTab : base.activeTab,
  };
}

export class Vault {
  constructor() {
    this._quotaWarned = false;
    this._data = this.load();
  }

  /** Load vault from localStorage or return defaults. */
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return sanitizeVaultData(parsed);
      }
    } catch (err) {
      console.warn('[Vault] Failed to load from localStorage — using defaults.', err);
    }
    return defaults();
  }

  /** Persist current vault state to localStorage. */
  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this._data));
      this._quotaWarned = false;
    } catch (err) {
      console.error('[Vault] Failed to persist state:', err);
      if (!this._quotaWarned) {
        this._quotaWarned = true;
        bus.emit('toast:show', {
          message: 'Browser storage quota exceeded — export Vault JSON to avoid losing changes.',
          type: 'warning',
        });
      }
    }
  }

  /* ── Threads ── */

  getThreads() {
    return this._data.threads;
  }

  addThread(thread) {
    this._data.threads.push(thread);
    this.save();
    bus.emit('threads:updated', this._data.threads);
  }

  removeThread(id) {
    this._data.threads = this._data.threads.filter((t) => t.id !== id);
    this.save();
    bus.emit('threads:updated', this._data.threads);
  }

  updateThread(id, updates) {
    const thread = this._data.threads.find((t) => t.id === id);
    if (thread) {
      Object.assign(thread, updates);
      this.save();
      bus.emit('threads:updated', this._data.threads);
    }
  }

  /* ── Memory Nodes ── */

  getMemoryNodes() {
    return this._data.memoryNodes;
  }

  addMemoryNode(node) {
    this._data.memoryNodes.push(node);
    this.save();
    bus.emit('memory:updated', this._data.memoryNodes);
  }

  addMemoryNodes(nodes) {
    if (!Array.isArray(nodes) || nodes.length === 0) return;
    this._data.memoryNodes.push(...nodes);
    this.save();
    bus.emit('memory:updated', this._data.memoryNodes);
  }

  updateMemoryNode(id, updates) {
    const node = this._data.memoryNodes.find((n) => n.id === id);
    if (node) {
      Object.assign(node, updates);
      this.save();
      bus.emit('memory:updated', this._data.memoryNodes);
    }
  }

  removeMemoryNode(id) {
    this._data.memoryNodes = this._data.memoryNodes.filter((n) => n.id !== id);
    if (this._data.selectedNodeId === id) {
      this._data.selectedNodeId = null;
    }
    this.save();
    bus.emit('memory:updated', this._data.memoryNodes);
  }

  /* ── Chat Turns ── */

  getChatTurns() {
    return this._data.chatTurns;
  }

  addChatTurn(turn) {
    this._data.chatTurns.push(turn);
    this.save();
  }

  clearChat() {
    this._data.chatTurns = [];
    this.save();
  }

  /* ── Provider Config ── */

  getProviderConfig() {
    return this._data.providerConfig;
  }

  updateProviderConfig(config) {
    this._data.providerConfig = {
      ...this._data.providerConfig,
      ...config,
      providers: {
        ...this._data.providerConfig.providers,
        ...(config?.providers || {}),
      },
    };
    this.save();
    bus.emit('providers:updated', this._data.providerConfig);
  }

  /* ── Handoff & Selection & Tab ── */

  getHandoffTarget() {
    return this._data.handoffTarget;
  }

  setHandoffTarget(target) {
    this._data.handoffTarget = target;
    this.save();
  }

  getActiveTab() {
    return this._data.activeTab;
  }

  setActiveTab(tab) {
    this._data.activeTab = tab;
    this.save();
  }

  getSelectedNodeId() {
    return this._data.selectedNodeId;
  }

  setSelectedNodeId(id) {
    this._data.selectedNodeId = id;
    this.save();
  }

  /* ── Full Vault Export / Import / Reset ── */

  exportJSON() {
    const payload = {
      _meta: {
        app: 'Continuum',
        version: VAULT_VERSION,
        exportedAt: new Date().toISOString(),
      },
      ...this._data,
    };
    bus.emit('vault:exported');
    return JSON.stringify(payload, null, 2);
  }

  importJSON(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!isPlainObject(parsed) || !Array.isArray(parsed.threads) || !Array.isArray(parsed.memoryNodes)) {
      throw new Error('Invalid vault format: missing threads or memoryNodes arrays');
    }
    this._data = sanitizeVaultData(parsed);
    this.save();
    bus.emit('vault:imported');
    bus.emit('threads:updated', this._data.threads);
    bus.emit('memory:updated', this._data.memoryNodes);
    bus.emit('providers:updated', this._data.providerConfig);
    return true;
  }

  reset() {
    this._data = defaults();
    this.save();
    bus.emit('vault:reset');
    bus.emit('threads:updated', this._data.threads);
    bus.emit('memory:updated', this._data.memoryNodes);
    bus.emit('providers:updated', this._data.providerConfig);
  }
}
