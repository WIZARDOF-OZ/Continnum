/**
 * Continuum — Reactive Application State
 * Wraps Vault for in-memory access and emits event bus updates.
 */
import { bus } from './events.js';

export class AppState {
  /** @param {import('./vault.js').Vault} vault */
  constructor(vault) {
    this.vault = vault;

    this._syncFromVault();

    // Ephemeral UI state
    this.dockVisible = true;
    this.synthesizing = false;
    this.chatLoading = false;
    this.synthesisMode = 'ai'; // 'ai' | 'local'

    bus.on('vault:imported', () => this._syncFromVault());
    bus.on('vault:reset', () => this._syncFromVault());
  }

  _syncFromVault() {
    this.threads = this.vault.getThreads();
    this.memoryNodes = this.vault.getMemoryNodes();
    this.chatTurns = this.vault.getChatTurns();
    this.providerConfig = this.vault.getProviderConfig();
    this.handoffTarget = this.vault.getHandoffTarget();
    this.selectedNodeId = this.vault.getSelectedNodeId();
    this.activeTab = this.vault.getActiveTab();
  }

  /* ── Tabs ── */

  setActiveTab(tab) {
    this.activeTab = tab;
    this.vault.setActiveTab(tab);
    bus.emit('tab:changed', { tab });
  }

  /* ── Dock ── */

  toggleDock(forceVisible) {
    this.dockVisible = typeof forceVisible === 'boolean' ? forceVisible : !this.dockVisible;
    bus.emit('dock:toggled', { visible: this.dockVisible });
  }

  /* ── Selection ── */

  selectNode(id) {
    this.selectedNodeId = id;
    this.vault.setSelectedNodeId(id);
    bus.emit('memory:selected', { id });
  }

  deselectNode() {
    this.selectedNodeId = null;
    this.vault.setSelectedNodeId(null);
    bus.emit('memory:selected', { id: null });
  }

  /* ── Threads ── */

  addThread(thread) {
    this.vault.addThread(thread);
    this.threads = this.vault.getThreads();
  }

  removeThread(id) {
    this.vault.removeThread(id);
    this.threads = this.vault.getThreads();
  }

  markThreadSynthesized(id, value = true) {
    this.vault.updateThread(id, { synthesized: value });
    this.threads = this.vault.getThreads();
  }

  getUnsynthesizedThreads() {
    return this.threads.filter((t) => !t.synthesized);
  }

  /* ── Memory Nodes ── */

  addMemoryNode(node) {
    this.vault.addMemoryNode(node);
    this.memoryNodes = this.vault.getMemoryNodes();
  }

  addMemoryNodes(nodes) {
    this.vault.addMemoryNodes(nodes);
    this.memoryNodes = this.vault.getMemoryNodes();
  }

  updateMemoryNode(id, updates) {
    // Keep active and archived mutually consistent
    const normalized = { ...updates };
    if (typeof normalized.archived === 'boolean' && normalized.active === undefined) {
      normalized.active = !normalized.archived;
    } else if (typeof normalized.active === 'boolean' && normalized.archived === undefined) {
      normalized.archived = !normalized.active;
    }
    this.vault.updateMemoryNode(id, normalized);
    this.memoryNodes = this.vault.getMemoryNodes();
  }

  removeMemoryNode(id) {
    this.vault.removeMemoryNode(id);
    this.memoryNodes = this.vault.getMemoryNodes();
    if (this.selectedNodeId === id) {
      this.selectedNodeId = null;
      bus.emit('memory:selected', { id: null });
    }
  }

  getActiveMemoryNodes() {
    return this.memoryNodes.filter((n) => n.active !== false && !n.archived);
  }

  getNodesByCategory(category) {
    return this.memoryNodes.filter((n) => n.category === category);
  }

  /* ── Chat ── */

  addChatTurn(turn) {
    this.vault.addChatTurn(turn);
    this.chatTurns = this.vault.getChatTurns();
    bus.emit('chat:message', turn);
  }

  clearChat() {
    this.vault.clearChat();
    this.chatTurns = [];
    bus.emit('chat:cleared');
  }

  /* ── Providers ── */

  updateProviderConfig(config) {
    this.vault.updateProviderConfig(config);
    this.providerConfig = this.vault.getProviderConfig();
  }

  toggleProviderEnabled(id) {
    const p = this.providerConfig.providers[id];
    if (p) {
      p.enabled = !p.enabled;
      this.vault.updateProviderConfig(this.providerConfig);
      this.providerConfig = this.vault.getProviderConfig();
    }
  }

  toggleSimulateLimit(id) {
    const p = this.providerConfig.providers[id];
    if (p) {
      p.simulateLimit = !p.simulateLimit;
      this.vault.updateProviderConfig(this.providerConfig);
      this.providerConfig = this.vault.getProviderConfig();
    }
  }

  moveProviderInChain(id, direction) {
    const chain = [...this.providerConfig.chain];
    const idx = chain.indexOf(id);
    if (idx === -1) return;
    const swapIdx = idx + direction;
    if (swapIdx < 0 || swapIdx >= chain.length) return;
    [chain[idx], chain[swapIdx]] = [chain[swapIdx], chain[idx]];
    this.vault.updateProviderConfig({ chain });
    this.providerConfig = this.vault.getProviderConfig();
  }

  /* ── Handoff ── */

  setHandoffTarget(target) {
    this.handoffTarget = target;
    this.vault.setHandoffTarget(target);
  }

  /* ── Synthesis Status ── */

  setSynthesizing(val) {
    this.synthesizing = val;
  }

  /* ── Utilities ── */

  /** Rough token estimate (~4 chars/token). */
  getTokenEstimate(text) {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }
}
