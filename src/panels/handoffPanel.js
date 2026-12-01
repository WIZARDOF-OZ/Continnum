import { bus } from '../core/events.js';
import { createIcon } from '../core/icons.js';
import { HandoffCompiler } from '../handoff/compiler.js';

const TARGETS = [
  { id: 'claude', label: 'Claude Web', format: 'XML', color: 'var(--platform-claude)' },
  { id: 'chatgpt', label: 'ChatGPT', format: 'MD', color: 'var(--platform-chatgpt)' },
  { id: 'gemini', label: 'Gemini', format: 'MD', color: 'var(--platform-gemini)' },
  { id: 'universal', label: 'Universal', format: 'TXT', color: 'var(--primary)' },
];

export class HandoffPanel {
  /**
   * @param {{ container: HTMLElement, state: import('../core/state.js').AppState, vault: import('../core/vault.js').Vault }} deps
   */
  constructor({ container, state, vault }) {
    this._container = container;
    this._state = state;
    this._vault = vault;
    this._compiler = new HandoffCompiler();
    this._activeTarget = state.handoffTarget || 'claude';
    this._tabBtns = [];
    this._metricsEl = null;
    this._rawTokensEl = null;
    this._briefTokensEl = null;
    this._savingsEl = null;
    this._packetMetaEl = null;
    this._preEl = null;
    this._copyBtn = null;
    this._copyTimer = 0;
    this._resetArm = false;
    this._resetTimer = 0;

    this._render();
    this._bindBus();
  }

  _bindBus() {
    bus.on('memory:updated', () => this.refresh());
    bus.on('threads:updated', () => this.refresh());
    const syncVault = () => {
      this._activeTarget = this._state.handoffTarget || 'claude';
      this._syncTabs();
      this.refresh();
    };
    bus.on('vault:imported', syncVault);
    bus.on('vault:reset', syncVault);
  }

  _render() {
    this._container.innerHTML = '';

    // 1. Header Band
    const head = document.createElement('div');
    head.className = 'panel-band';
    head.innerHTML = `
      <div class="panel-head__top">
        <div>
          <span class="panel-head__eyebrow">04 / HANDOFF</span>
          <h2 class="panel-head__title">Zero-Amnesia Packet</h2>
        </div>
        <span class="panel-head__stat">Deterministic</span>
      </div>
      <p class="panel-head__desc">Compiled canonical memory packet tailored for instant cross-LLM continuation.</p>
    `;
    this._container.appendChild(head);

    // 2. Target Switcher
    const segBar = document.createElement('div');
    segBar.className = 'seg-bar';
    segBar.setAttribute('role', 'tablist');
    segBar.setAttribute('aria-label', 'Target LLM Format');

    for (const target of TARGETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-tab';
      btn.setAttribute('role', 'tab');
      btn.dataset.target = target.id;
      btn.style.setProperty('--seg-accent', target.color);
      btn.innerHTML = `<span>${target.label}</span><span class="seg-tab__count">${target.format}</span>`;
      btn.addEventListener('click', () => {
        this._activeTarget = target.id;
        this._state.setHandoffTarget(target.id);
        this._syncTabs();
        this.refresh();
      });
      segBar.appendChild(btn);
      this._tabBtns.push(btn);
    }
    this._container.appendChild(segBar);

    // 3. Three-column Token Reduction Strip (built once; updated in place without layout thrash)
    this._metricsEl = document.createElement('div');
    this._metricsEl.className = 'metrics-strip';
    const metricsFrag = document.createDocumentFragment();
    const createMetricCell = (labelText, accent = false) => {
      const cell = document.createElement('div');
      cell.className = 'metric-cell';
      const labelEl = document.createElement('span');
      labelEl.className = 'metric-cell__label';
      labelEl.textContent = labelText;
      const valEl = document.createElement('span');
      valEl.className = accent ? 'metric-cell__val metric-cell__val--accent' : 'metric-cell__val';
      valEl.textContent = '0';
      cell.append(labelEl, valEl);
      metricsFrag.appendChild(cell);
      return valEl;
    };
    this._rawTokensEl = createMetricCell('Raw Threads');
    this._briefTokensEl = createMetricCell('Brief Packet');
    this._savingsEl = createMetricCell('Token Reduction', true);
    this._metricsEl.replaceChildren(metricsFrag);
    this._container.appendChild(this._metricsEl);

    // 4. Packet Toolbar & Output <pre>
    const packetBar = document.createElement('div');
    packetBar.className = 'packet-bar';

    this._packetMetaEl = document.createElement('span');
    this._packetMetaEl.className = 'packet-bar__meta';
    packetBar.appendChild(this._packetMetaEl);

    this._copyBtn = document.createElement('button');
    this._copyBtn.type = 'button';
    this._copyBtn.className = 'btn btn--primary btn--sm';
    this._setCopyButtonState(false);
    this._copyBtn.addEventListener('click', () => this._copyPacket());
    packetBar.appendChild(this._copyBtn);

    this._container.appendChild(packetBar);

    this._preEl = document.createElement('pre');
    this._preEl.className = 'packet-pre';
    this._container.appendChild(this._preEl);

    // 5. Vault I/O Strip
    const vaultStrip = document.createElement('div');
    vaultStrip.className = 'vault-strip';

    const vLabel = document.createElement('span');
    vLabel.className = 'vault-strip__label';
    vLabel.textContent = 'Vault';
    vaultStrip.appendChild(vLabel);

    const vBtns = document.createElement('div');
    vBtns.className = 'vault-strip__btns';

    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.className = 'btn btn--ghost btn--sm';
    expBtn.appendChild(createIcon('download', { size: 13 }));
    expBtn.appendChild(document.createTextNode('Export JSON'));
    expBtn.addEventListener('click', () => this._exportVault());
    vBtns.appendChild(expBtn);

    const importFileInput = document.createElement('input');
    importFileInput.type = 'file';
    importFileInput.accept = '.json';
    importFileInput.hidden = true;
    importFileInput.addEventListener('change', async () => {
      const f = importFileInput.files?.[0];
      if (!f) return;
      try {
        const text = await f.text();
        this._vault.importJSON(text);
        bus.emit('toast:show', { message: 'Vault restored from JSON backup.', type: 'success' });
      } catch (err) {
        bus.emit('toast:show', { message: `Invalid Vault JSON: ${err.message}`, type: 'error' });
      }
      importFileInput.value = '';
    });
    vBtns.appendChild(importFileInput);

    const impBtn = document.createElement('button');
    impBtn.type = 'button';
    impBtn.className = 'btn btn--ghost btn--sm';
    impBtn.appendChild(createIcon('upload', { size: 13 }));
    impBtn.appendChild(document.createTextNode('Restore'));
    impBtn.addEventListener('click', () => importFileInput.click());
    vBtns.appendChild(impBtn);

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'btn btn--ghost btn--sm';
    resetBtn.appendChild(createIcon('reset', { size: 13 }));
    const resetText = document.createTextNode('Reset');
    resetBtn.appendChild(resetText);
    resetBtn.addEventListener('click', () => {
      if (!this._resetArm) {
        this._resetArm = true;
        resetText.nodeValue = 'Confirm?';
        resetBtn.classList.add('btn--active-state');
        if (this._resetTimer) window.clearTimeout(this._resetTimer);
        this._resetTimer = window.setTimeout(() => {
          this._resetTimer = 0;
          this._resetArm = false;
          resetText.nodeValue = 'Reset';
          resetBtn.classList.remove('btn--active-state');
        }, 3000);
        return;
      }
      if (this._resetTimer) {
        window.clearTimeout(this._resetTimer);
        this._resetTimer = 0;
      }
      this._resetArm = false;
      resetText.nodeValue = 'Reset';
      resetBtn.classList.remove('btn--active-state');
      this._vault.reset();
      bus.emit('toast:show', { message: 'Vault cleared.', type: 'info' });
    });
    vBtns.appendChild(resetBtn);

    vaultStrip.appendChild(vBtns);
    this._container.appendChild(vaultStrip);

    this._syncTabs();
    this.refresh();
  }

  _syncTabs() {
    for (const btn of this._tabBtns) {
      const isActive = btn.dataset.target === this._activeTarget;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
  }

  _setCopyButtonState(copied) {
    if (!this._copyBtn) return;
    this._copyBtn.replaceChildren(
      createIcon(copied ? 'check' : 'copy', { size: 14 }),
      document.createTextNode(copied ? 'Copied' : 'Copy Packet')
    );
  }

  refresh() {
    const nodes = this._state.getActiveMemoryNodes();
    const threads = this._state.threads || [];
    const title = threads[0]?.title || 'Continuum Session';
    const { packet, stats } = this._compiler.compile(nodes, this._activeTarget, title, threads);

    const rawText = stats.rawTokens.toLocaleString();
    const briefText = stats.compressedTokens.toLocaleString();
    const savingsText = `${stats.savingsPercent}%`;

    if (this._rawTokensEl && this._rawTokensEl.textContent !== rawText) {
      this._rawTokensEl.textContent = rawText;
    }
    if (this._briefTokensEl && this._briefTokensEl.textContent !== briefText) {
      this._briefTokensEl.textContent = briefText;
    }
    if (this._savingsEl && this._savingsEl.textContent !== savingsText) {
      this._savingsEl.textContent = savingsText;
    }

    const metaText = `${nodes.length} guardrails · ${packet.length.toLocaleString()} chars`;
    if (this._packetMetaEl && this._packetMetaEl.textContent !== metaText) {
      this._packetMetaEl.textContent = metaText;
    }

    if (this._preEl && this._preEl.textContent !== packet) {
      this._preEl.textContent = packet;
    }
  }

  async _copyPacket() {
    const text = this._preEl?.textContent || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this._setCopyButtonState(true);
    bus.emit('toast:show', { message: 'Handoff packet copied to clipboard!', type: 'success' });
    if (this._copyTimer) window.clearTimeout(this._copyTimer);
    this._copyTimer = window.setTimeout(() => {
      this._copyTimer = 0;
      this._setCopyButtonState(false);
    }, 1800);
  }

  _exportVault() {
    const json = this._vault.exportJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `continuum-vault-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    bus.emit('toast:show', { message: 'Vault backup downloaded.', type: 'success' });
  }
}
