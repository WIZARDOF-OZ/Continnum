/**
 * Continuum — Lightweight Event Bus
 *
 * Events:
 *   threads:updated      — Import list changed
 *   memory:updated       — Memory nodes added/removed/edited
 *   memory:selected      — A memory node was selected ({ id })
 *   chat:message         — New chat turn added (ChatTurn)
 *   chat:failover        — Failover occurred ({ trail })
 *   vault:exported       — Vault JSON exported
 *   vault:imported       — Vault JSON imported
 *   vault:reset          — Vault was reset
 *   tab:changed          — Active tab switched ({ tab })
 *   dock:toggled         — Dock visibility toggled ({ visible })
 *   scene:nodeClicked    — 3D node clicked ({ id })
 *   scene:ready          — 3D scene initialized
 *   synthesis:start      — Synthesis requested / started ({ threadId? })
 *   synthesis:complete   — Synthesis finished ({ nodes })
 *   synthesis:error      — Synthesis failed ({ error })
 *   providers:updated    — Provider status refreshed
 *   toast:show           — Display toast notification ({ message, type, duration? })
 */

class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  /**
   * Subscribe to an event.
   * @param {string} event
   * @param {Function} handler
   * @returns {() => void} Unsubscribe function
   */
  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  /**
   * Unsubscribe from an event.
   * @param {string} event
   * @param {Function} handler
   */
  off(event, handler) {
    const handlers = this._listeners.get(event);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) this._listeners.delete(event);
    }
  }

  /**
   * Emit an event with optional payload.
   * @param {string} event
   * @param {*} [data]
   */
  emit(event, data) {
    const handlers = this._listeners.get(event);
    if (!handlers) return;
    for (const handler of [...handlers]) {
      try {
        handler(data);
      } catch (err) {
        console.error(`[EventBus] Handler error for "${event}":`, err);
      }
    }
  }

  /**
   * Subscribe once, auto-unsubscribing after the first invocation.
   * @param {string} event
   * @param {Function} handler
   */
  once(event, handler) {
    const wrapper = (data) => {
      this.off(event, wrapper);
      handler(data);
    };
    this.on(event, wrapper);
  }
}

export const bus = new EventBus();
