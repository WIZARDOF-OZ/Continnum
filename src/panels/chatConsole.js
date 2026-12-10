import { bus } from '../core/events.js';
import { createIcon } from '../core/icons.js';
import { HandoffCompiler } from '../handoff/compiler.js';

const PROVIDER_META = {
  'gemini-primary': { name: 'Gemini 4 Hydrogen', model: 'gemini-4-hydrogen' },
  'gemini-lite': { name: 'Gemini 3.1 Flash Lite', model: 'gemini-3.1-flash-lite' },
  'local-llm': { name: 'Local LLM', model: 'ollama / lm-studio' },
  openai: { name: 'OpenAI GPT-4o', model: 'gpt-4o' },
  claude: { name: 'Claude Sonnet', model: 'claude-sonnet' },
};

function appendInlineTokens(parent, text) {
  const regex = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith('`')) {
      const code = document.createElement('code');
      code.className = 'chat-turn__code';
      code.textContent = token.slice(1, -1);
      parent.appendChild(code);
    } else {
      const strong = document.createElement('strong');
      strong.textContent = token.slice(2, -2);
      parent.appendChild(strong);
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function renderFormattedMessage(container, rawText) {
  const lines = String(rawText || '').split('\n');
  let listEl = null;

  const flushList = () => {
    if (listEl) {
      container.appendChild(listEl);
      listEl = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    if (/^#{1,4}\s+/.test(trimmed)) {
      flushList();
      const h = document.createElement('h4');
      h.className = 'chat-turn__h';
      appendInlineTokens(h, trimmed.replace(/^#{1,4}\s+/, ''));
      container.appendChild(h);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (!listEl) {
        listEl = document.createElement('ul');
        listEl.className = 'chat-turn__list';
      }
      const li = document.createElement('li');
      appendInlineTokens(li, trimmed.replace(/^[-*]\s+/, ''));
      listEl.appendChild(li);
    } else {
      flushList();
      const p = document.createElement('p');
      p.className = 'chat-turn__p';
      appendInlineTokens(p, trimmed);
      container.appendChild(p);
    }
  }
  flushList();
}

export class ChatConsole {
  /** @param {{ container: HTMLElement, state: import('../core/state.js').AppState }} deps */
  constructor({ container, state }) {
    this._container = container;
    this._state = state;
    this._compiler = new HandoffCompiler();
    this._chainListEl = null;
    this._summaryRouteEl = null;
    this._streamEl = null;
    this._inputEl = null;
    this._sendBtn = null;
    this._loading = false;

    this._render();
    this._bindBus();
  }

  _bindBus() {
    bus.on('providers:updated', () => this.refreshChain());
    bus.on('chat:message', () => this.refreshMessages());
    bus.on('chat:cleared', () => this.refreshMessages());
    bus.on('vault:imported', () => {
      this.refreshMessages();
      this.refreshChain();
    });
    bus.on('vault:reset', () => {
      this.refreshMessages();
      this.refreshChain();
    });
  }

  _render() {
    this._container.innerHTML = '';

    // 1. Header Band
    const head = document.createElement('div');
    head.className = 'panel-band';
    head.innerHTML = `
      <div class="panel-head__top">
        <div>
          <span class="panel-head__eyebrow">03 / FAILOVER ROUTER</span>
          <h2 class="panel-head__title">Resilient Chat Console</h2>
        </div>
        <span class="panel-head__stat">Auto-429 Recovery</span>
      </div>
      <p class="panel-head__desc">Routes prompts with injected canonical guardrails across your active provider chain.</p>
    `;
    this._container.appendChild(head);

    // 2. Native <details> Failover Chain Drawer (collapsed by default < 900px for mobile usability)
    const drawer = document.createElement('details');
    drawer.className = 'failover-drawer';
    drawer.open = window.innerWidth >= 900;

    const summary = document.createElement('summary');
    summary.className = 'failover-drawer__summary';

    const routeWrap = document.createElement('div');
    routeWrap.className = 'failover-drawer__route';
    routeWrap.appendChild(createIcon('zap', { size: 14 }));
    this._summaryRouteEl = document.createElement('span');
    routeWrap.appendChild(this._summaryRouteEl);
    summary.appendChild(routeWrap);

    const toggleHint = document.createElement('span');
    toggleHint.className = 'panel-head__stat';
    toggleHint.textContent = 'Failover Chain';
    summary.appendChild(toggleHint);
    drawer.appendChild(summary);

    this._chainListEl = document.createElement('div');
    this._chainListEl.className = 'failover-drawer__list';
    drawer.appendChild(this._chainListEl);
    this._container.appendChild(drawer);

    // 3. Chat Stream
    this._streamEl = document.createElement('div');
    this._streamEl.className = 'chat-stream';
    this._container.appendChild(this._streamEl);

    // 4. Composer Footer
    const composer = document.createElement('div');
    composer.className = 'chat-composer';

    const inputWrap = document.createElement('div');
    inputWrap.className = 'chat-composer__input-wrap';

    this._inputEl = document.createElement('textarea');
    this._inputEl.className = 'c-textarea c-textarea--auto';
    this._inputEl.rows = 1;
    this._inputEl.placeholder = 'Prompt with injected canonical guardrails (Enter to send)...';
    this._inputEl.setAttribute('aria-label', 'Chat message input');

    // IME-safe Enter submit + non-field-sizing height fallback
    this._inputEl.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this._sendMessage();
      }
    });
    if (!CSS.supports('field-sizing', 'content')) {
      this._inputEl.addEventListener('input', () => {
        this._inputEl.style.height = 'auto';
        this._inputEl.style.height = `${Math.min(this._inputEl.scrollHeight, 160)}px`;
      });
    }
    inputWrap.appendChild(this._inputEl);
    composer.appendChild(inputWrap);

    this._sendBtn = document.createElement('button');
    this._sendBtn.type = 'button';
    this._sendBtn.className = 'btn btn--primary';
    this._sendBtn.appendChild(createIcon('send', { size: 15 }));
    this._sendBtn.appendChild(document.createTextNode('Send'));
    this._sendBtn.addEventListener('click', () => this._sendMessage());
    composer.appendChild(this._sendBtn);

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'icon-btn';
    clearBtn.title = 'Clear conversation history';
    clearBtn.setAttribute('aria-label', 'Clear conversation history');
    clearBtn.appendChild(createIcon('trash', { size: 15 }));
    clearBtn.addEventListener('click', () => this._state.clearChat());
    composer.appendChild(clearBtn);

    this._container.appendChild(composer);

    this.refreshChain();
    this.refreshMessages();
  }

  refreshChain() {
    if (!this._chainListEl) return;
    const cfg = this._state.providerConfig || {};
    const chain = cfg.chain || Object.keys(PROVIDER_META);
    const providers = cfg.providers || {};

    if (this._summaryRouteEl) {
      const activeNames = chain
        .filter((id) => providers[id]?.enabled && providers[id]?.status === 'ready')
        .map((id) => PROVIDER_META[id]?.name.split(' ')[0] || id);
      this._summaryRouteEl.textContent = activeNames.length ? activeNames.join(' -> ') : 'No ready providers';
    }

    const frag = document.createDocumentFragment();

    chain.forEach((id, idx) => {
      const meta = PROVIDER_META[id] || { name: id, model: id };
      const pState = providers[id] || { enabled: false, simulateLimit: false, status: 'unavailable' };

      const line = document.createElement('div');
      line.className = 'provider-line';

      const num = document.createElement('span');
      num.className = 'provider-line__idx';
      num.textContent = String(idx + 1).padStart(2, '0');
      line.appendChild(num);

      const dot = document.createElement('span');
      const dotMod = !pState.enabled
        ? 'disabled'
        : pState.simulateLimit || pState.status === 'rate_limited'
          ? 'rate_limited'
          : pState.status === 'ready'
            ? 'ready'
            : 'disabled';
      dot.className = `status-dot status-dot--${dotMod}`;
      dot.title = !pState.enabled ? 'Disabled' : pState.simulateLimit ? 'Simulating 429' : pState.status || 'Standby';
      line.appendChild(dot);

      const nameWrap = document.createElement('div');
      nameWrap.className = 'provider-line__name';
      const label = document.createElement('span');
      label.className = 'provider-line__label';
      label.textContent = meta.name;
      nameWrap.appendChild(label);
      const modelSpan = document.createElement('span');
      modelSpan.className = 'provider-line__model';
      modelSpan.textContent = pState.simulateLimit ? 'SIMULATING 429 RATE LIMIT' : meta.model;
      nameWrap.appendChild(modelSpan);
      line.appendChild(nameWrap);

      // Reorder SVG arrows
      const reorderWrap = document.createElement('div');
      reorderWrap.style.display = 'inline-flex';
      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'icon-btn';
      upBtn.title = 'Move provider up';
      upBtn.setAttribute('aria-label', `Move ${meta.name} up`);
      upBtn.disabled = idx === 0;
      upBtn.appendChild(createIcon('arrowUp', { size: 13 }));
      upBtn.addEventListener('click', () => this._state.moveProviderInChain(id, -1));
      reorderWrap.appendChild(upBtn);

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'icon-btn';
      downBtn.title = 'Move provider down';
      downBtn.setAttribute('aria-label', `Move ${meta.name} down`);
      downBtn.disabled = idx === chain.length - 1;
      downBtn.appendChild(createIcon('arrowDown', { size: 13 }));
      downBtn.addEventListener('click', () => this._state.moveProviderInChain(id, 1));
      reorderWrap.appendChild(downBtn);
      line.appendChild(reorderWrap);

      // Simulate 429 toggle
      const simBtn = document.createElement('button');
      simBtn.type = 'button';
      simBtn.className = 'btn btn--ghost btn--sm';
      simBtn.setAttribute('aria-pressed', String(Boolean(pState.simulateLimit)));
      simBtn.textContent = 'Sim 429';
      simBtn.addEventListener('click', () => this._state.toggleSimulateLimit(id));
      line.appendChild(simBtn);

      // Enabled checkbox wrapped for 44x44 coarse-pointer touch target
      const enableWrap = document.createElement('label');
      enableWrap.className = 'provider-check';
      enableWrap.title = `Enable ${meta.name}`;

      const enableSr = document.createElement('span');
      enableSr.className = 'sr-only';
      enableSr.textContent = `Enable ${meta.name}`;
      enableWrap.appendChild(enableSr);

      const enableCb = document.createElement('input');
      enableCb.type = 'checkbox';
      enableCb.checked = Boolean(pState.enabled);
      enableCb.setAttribute('aria-label', `Enable ${meta.name}`);
      enableCb.addEventListener('change', () => this._state.toggleProviderEnabled(id));
      enableWrap.appendChild(enableCb);

      line.appendChild(enableWrap);

      frag.appendChild(line);
    });

    this._chainListEl.replaceChildren(frag);
  }

  refreshMessages() {
    if (!this._streamEl) return;
    const turns = this._state.chatTurns || [];
    const frag = document.createDocumentFragment();

    if (turns.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const ic = document.createElement('div');
      ic.className = 'empty-state__icon';
      ic.appendChild(createIcon('chat', { size: 28 }));
      empty.appendChild(ic);

      const h = document.createElement('h3');
      h.className = 'empty-state__title';
      h.textContent = 'Failover Router Standing By';
      empty.appendChild(h);

      const p = document.createElement('p');
      p.className = 'empty-state__copy';
      p.textContent = 'Every message carries your active canonical memory nodes. Toggle Sim 429 above to watch live automatic 3D failover.';
      empty.appendChild(p);

      frag.appendChild(empty);
      this._streamEl.replaceChildren(frag);
      return;
    }

    for (const turn of turns) {
      const article = document.createElement('article');
      article.className = `chat-turn chat-turn--${turn.role === 'user' ? 'user' : 'assistant'}`;

      const meta = document.createElement('div');
      meta.className = 'chat-turn__meta';
      const sender = document.createElement('span');
      sender.textContent = turn.role === 'user' ? 'YOU' : `${turn.providerUsed || 'ASSISTANT'} · ${turn.modelUsed || ''}`;
      meta.appendChild(sender);
      article.appendChild(meta);

      if (Array.isArray(turn.failoverTrail) && turn.failoverTrail.length > 0) {
        const trailEl = document.createElement('div');
        trailEl.className = 'chat-turn__trail';
        trailEl.textContent = `Route: ${turn.failoverTrail
          .map((s) => `${s.provider} (${s.status})`)
          .join(' -> ')}`;
        article.appendChild(trailEl);
      }

      const body = document.createElement('div');
      body.className = 'chat-turn__body';
      renderFormattedMessage(body, turn.content || '');
      article.appendChild(body);

      frag.appendChild(article);
    }

    this._streamEl.replaceChildren(frag);
    this._streamEl.scrollTop = this._streamEl.scrollHeight;
  }

  async _sendMessage() {
    if (this._loading || !this._inputEl) return;
    const message = this._inputEl.value.trim();
    if (!message) return;

    this._inputEl.value = '';
    if (!CSS.supports('field-sizing', 'content')) {
      this._inputEl.style.height = 'auto';
    }

    this._state.addChatTurn({ role: 'user', content: message, timestamp: new Date().toISOString() });
    this._loading = true;
    this._sendBtn.disabled = true;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          memoryNodes: this._state.getActiveMemoryNodes(),
          providerConfig: this._state.providerConfig,
        }),
      });
      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        /* Non-JSON response body; fall through using HTTP status */
      }

      if (Array.isArray(data.failoverTrail) && data.failoverTrail.length) {
        bus.emit('chat:failover', { trail: data.failoverTrail });
      }

      if (!res.ok) {
        const compiled = this._compiler.compile(this._state.getActiveMemoryNodes(), 'universal');
        const errDetail = data.message || (typeof data.error === 'string' ? data.error : res.status);
        this._state.addChatTurn({
          role: 'assistant',
          content: `Provider chain exhausted (${errDetail}). Zero-key handoff packet compiled below for instant paste into ChatGPT / Claude / Gemini Web:\n\n${compiled.packet}`,
          providerUsed: 'Handoff Fallback',
          modelUsed: 'Local Compiler',
          failoverTrail: data.failoverTrail || [],
        });
        bus.emit('toast:show', {
          message: 'All enabled providers unavailable or rate-limited. Fallback handoff brief generated.',
          type: 'warning',
        });
      } else {
        this._state.addChatTurn({
          role: 'assistant',
          content: data.reply,
          providerUsed: data.providerUsed,
          modelUsed: data.modelUsed,
          failoverTrail: data.failoverTrail || [],
        });
      }
    } catch (err) {
      bus.emit('toast:show', { message: `Chat request failed: ${err.message}`, type: 'error' });
    } finally {
      this._loading = false;
      this._sendBtn.disabled = false;
      this._inputEl.focus();
    }
  }
}
