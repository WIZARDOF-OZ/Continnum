import { bus } from '../core/events.js';
import { createIcon } from '../core/icons.js';

/**
 * Top Telemetry Navigation Bar
 * Hydrates SVG glyphs, tab switching with View Transitions, live badge counts,
 * camera reset control, workspace rail toggle, and Synthesize CTA.
 */
export class TopBar {
  /** @param {{ state: import('../core/state.js').AppState, onResetCamera?: () => void }} deps */
  constructor({ state, onResetCamera }) {
    this._state = state;
    this._onResetCamera = onResetCamera;

    this._brandMark = document.getElementById('brand-mark');
    this._tabs = Array.from(document.querySelectorAll('#top-bar .tab-btn'));
    this._synthBtn = document.getElementById('synthesize-btn');
    this._synthIconSlot = this._synthBtn?.querySelector('.btn__icon');
    this._synthLabel = this._synthBtn?.querySelector('.btn__label');
    this._dockToggleBtn = document.getElementById('dock-toggle');
    this._dockToggleIcon = this._dockToggleBtn?.querySelector('.dock__toggle-icon');
    this._dockToggleLabel = this._dockToggleBtn?.querySelector('.dock__toggle-label');
    this._resetCamBtn = document.getElementById('reset-camera-btn');
    this._countEls = {
      import: document.querySelector('[data-count-for="import"]'),
      memory: document.querySelector('[data-count-for="memory"]'),
      chat: document.querySelector('[data-count-for="chat"]'),
    };

    this._hydrateIcons();
    this._bindEvents();
    this.syncCounts();
    this.syncActiveTab(this._state.activeTab);
    this.syncDockButton(this._state.dockVisible);
  }

  _hydrateIcons() {
    if (this._brandMark) {
      this._brandMark.replaceChildren(createIcon('brand', { size: 22 }));
    }
    for (const tab of this._tabs) {
      const iconName = tab.querySelector('.tab-btn__icon')?.dataset.icon;
      const slot = tab.querySelector('.tab-btn__icon');
      if (slot && iconName) {
        slot.replaceChildren(createIcon(iconName, { size: 15 }));
      }
    }
    if (this._synthIconSlot) {
      this._synthIconSlot.replaceChildren(createIcon('synthesize', { size: 15 }));
    }
    if (this._resetCamBtn) {
      this._resetCamBtn.replaceChildren(createIcon('crosshair', { size: 16 }));
    }
  }

  _bindEvents() {
    for (const tab of this._tabs) {
      tab.addEventListener('click', () => {
        const targetTab = tab.dataset.tab;
        if (!targetTab) return;
        const applyChange = () => {
          if (!this._state.dockVisible) {
            this._state.toggleDock(true);
          }
          this._state.setActiveTab(targetTab);
        };

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (typeof document.startViewTransition === 'function' && !reducedMotion) {
          document.startViewTransition(applyChange);
        } else {
          applyChange();
        }
      });
    }

    if (this._resetCamBtn && this._onResetCamera) {
      this._resetCamBtn.addEventListener('click', () => this._onResetCamera());
    }

    if (this._synthBtn) {
      this._synthBtn.addEventListener('click', () => {
        if (this._state.synthesizing) return;
        bus.emit('synthesis:start');
      });
    }

    bus.on('tab:changed', ({ tab }) => this.syncActiveTab(tab));
    bus.on('dock:toggled', ({ visible }) => this.syncDockButton(visible));
    bus.on('threads:updated', () => this.syncCounts());
    bus.on('memory:updated', () => this.syncCounts());
    bus.on('chat:message', () => this.syncCounts());
    const syncVault = () => {
      this.syncCounts();
      this.syncActiveTab(this._state.activeTab);
    };
    bus.on('chat:cleared', syncVault);
    bus.on('vault:imported', syncVault);
    bus.on('vault:reset', syncVault);

    bus.on('synthesis:start', () => this.setSynthesizing(true));
    bus.on('synthesis:complete', () => this.setSynthesizing(false));
    bus.on('synthesis:error', () => this.setSynthesizing(false));
  }

  syncActiveTab(activeTab) {
    for (const tab of this._tabs) {
      const isMatch = tab.dataset.tab === activeTab;
      tab.classList.toggle('active', isMatch);
      tab.setAttribute('aria-current', isMatch ? 'page' : 'false');
    }
  }

  syncDockButton(visible) {
    if (!this._dockToggleBtn) return;
    this._dockToggleBtn.setAttribute('aria-expanded', String(Boolean(visible)));
    if (this._dockToggleIcon) {
      this._dockToggleIcon.replaceChildren(
        createIcon(visible ? 'panelClose' : 'panelOpen', { size: 15 })
      );
    }
    if (this._dockToggleLabel) {
      this._dockToggleLabel.textContent = visible ? 'Hide' : 'Open';
    }
  }

  syncCounts() {
    const threadCount = this._state.threads?.length || 0;
    const memCount = this._state.getActiveMemoryNodes?.().length || 0;
    const chatCount = this._state.chatTurns?.length || 0;

    const map = {
      import: threadCount,
      memory: memCount,
      chat: chatCount,
    };

    for (const [key, val] of Object.entries(map)) {
      const el = this._countEls[key] || document.querySelector(`[data-count-for="${key}"]`);
      const next = String(val);
      if (el && el.textContent !== next) el.textContent = next;
    }
  }

  setSynthesizing(busy) {
    if (!this._synthBtn) return;
    const isBusy = Boolean(busy);
    this._synthBtn.disabled = isBusy;
    this._synthBtn.setAttribute('aria-busy', String(isBusy));
    if (this._synthIconSlot) {
      if (isBusy) {
        const sp = document.createElement('span');
        sp.className = 'spinner';
        sp.setAttribute('aria-hidden', 'true');
        this._synthIconSlot.replaceChildren(sp);
      } else {
        this._synthIconSlot.replaceChildren(createIcon('synthesize', { size: 15 }));
      }
    }
    if (this._synthLabel) {
      this._synthLabel.textContent = isBusy ? 'Synthesizing...' : 'Synthesize';
    }
  }
}
