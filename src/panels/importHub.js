import { bus } from '../core/events.js';
import { createIcon } from '../core/icons.js';
import { detectAndParse } from '../parsers/index.js';
import { downloadExtensionBundle } from '../handoff/extensionBuilder.js';

const PLATFORM_META = {
  chatgpt: { label: 'ChatGPT', color: 'var(--platform-chatgpt)' },
  claude: { label: 'Claude', color: 'var(--platform-claude)' },
  gemini: { label: 'Gemini', color: 'var(--platform-gemini)' },
  custom: { label: 'Raw / Text', color: 'var(--platform-custom)' },
};

const SAMPLE_INCIDENT = [
  {
    platform: 'chatgpt',
    title: 'Checkout Latency: Redis Read-Replica & Worker Pool',
    messages: [
      {
        role: 'user',
        content:
          'Checkout p99 latency jumped from 210ms to 1840ms right after flash traffic doubled in us-east-1. Here are the traces from express-checkout-worker:\n' +
          '[trace] POST /api/checkout total=1842ms -> sessionHydrate=1140ms | pgPoolAcquire=390ms | redisLockRead=180ms | stripeCharge=132ms\n' +
          'Pool stats: pg-pool waitingCount=47 totalCount=10 idleCount=0; redis replica lag oscillating between 90ms and 650ms under write bursts; nginx upstream timeouts on 4.2% of concurrent cart locks. We need a root-cause fix without rewriting our Express API or replacing Stripe Elements.',
      },
      {
        role: 'assistant',
        content:
          'Root cause: synchronous session hydration on Postgres runs before Stripe charge creation. Avoid Redis read-replicas for primary inventory locking because eventual replication failed and caused double-charges. Decided to use PostgreSQL 16 SERIALIZABLE transactions with SELECT FOR UPDATE SKIP LOCKED for inventory claims.',
      },
      {
        role: 'user',
        content:
          'Makes sense. Before switching the pool settings, we tried clustering Node worker_threads for JSON serialization on every webhook & cart payload (payload median 4.8KB, 40k RPS peak), testing 4, 8, and 16 worker threads across c6i.2xlarge containers, but structured clone overhead failed and increased latency by 40% while spiking heap usage.',
      },
      {
        role: 'assistant',
        content:
          'Avoid Worker Threads on checkout payloads under 12KB since clone overhead is a wrong approach. TODO: Add p95/p99 histogram metrics around Stripe webhook verification.',
      },
    ],
  },
  {
    platform: 'claude',
    title: 'Event Streaming Architecture & Token Budget',
    messages: [
      {
        role: 'user',
        content:
          'Continuing the checkout telemetry redesign from earlier today. Operations also wants live sub-second order updates in the admin portal across 4 ECS tasks behind an Application Load Balancer with stateless Envoy draining enabled. Should we stand up a Kafka cluster, RabbitMQ fanout exchange, or Socket.io with sticky ALB cookies?',
      },
      {
        role: 'assistant',
        content:
          'Avoid Socket.io sticky sessions behind our stateless load balancer because WebSocket upgrades failed during blue/green drains. Confirmed: settled on native Server-Sent Events (SSE) over HTTP/2 backed by Postgres LISTEN/NOTIFY for unidirectional live updates. Important: Stripe webhook handler must respond within 2000ms before backoff triggers.',
      },
    ],
  },
  {
    platform: 'gemini',
    title: 'Edge Caching & Remaining QA Signoff',
    messages: [
      {
        role: 'user',
        content:
          'Before our release readiness review tomorrow morning, please double-check Cloudflare CDN cache rules, Vary headers, and any remaining chaos engineering checks required so stale session or idempotency responses never leak across users at the POP edge.',
      },
      {
        role: 'assistant',
        content:
          'Keep in mind that /api/checkout/* and /api/webhooks/* must send Cache-Control: no-store. TODO: Write automated chaos test verifying SSE auto-reconnect after 5s keepalive drop.',
      },
    ],
  },
];

export class ImportHub {
  /**
   * @param {{ container: HTMLElement, state: import('../core/state.js').AppState }} deps
   */
  constructor({ container, state }) {
    this._container = container;
    this._state = state;
    this._platformHint = 'auto';
    this._pasteOpen = false;
    this._listEl = null;
    this._statEl = null;

    this._render();
    this._bindBus();
  }

  _bindBus() {
    bus.on('threads:updated', () => this.refreshList());
  }

  _render() {
    this._container.innerHTML = '';

    // 1. Header Band
    const headBand = document.createElement('div');
    headBand.className = 'panel-band';
    headBand.innerHTML = `
      <div class="panel-head__top">
        <div>
          <span class="panel-head__eyebrow">01 / INGEST</span>
          <h2 class="panel-head__title">Import Conversations</h2>
        </div>
        <span class="panel-head__stat" id="import-count-stat">0 threads</span>
      </div>
      <p class="panel-head__desc">Drop ChatGPT, Claude, or Gemini exports, or grab active browser threads into one canonical log.</p>
    `;
    this._statEl = headBand.querySelector('#import-count-stat');
    this._container.appendChild(headBand);

    // 2. Compact Intake Bay + Utility Bar
    const intakeBand = document.createElement('div');
    intakeBand.className = 'panel-band panel-band--subtle';

    const dropzone = document.createElement('div');
    dropzone.className = 'import-bay';
    dropzone.setAttribute('tabindex', '0');
    dropzone.setAttribute('role', 'button');
    dropzone.setAttribute('aria-label', 'Drop export files or click to browse');

    const dzIcon = document.createElement('div');
    dzIcon.className = 'import-bay__icon';
    dzIcon.appendChild(createIcon('upload', { size: 22 }));
    dropzone.appendChild(dzIcon);

    const dzTitle = document.createElement('div');
    dzTitle.className = 'import-bay__title';
    dzTitle.textContent = 'Drop exports (.json, .md, .txt) or click to browse';
    dropzone.appendChild(dzTitle);

    const dzSub = document.createElement('div');
    dzSub.className = 'import-bay__sub';
    dzSub.textContent = 'Auto-detects ChatGPT conversations.json, Claude exports, Gemini Markdown';
    dropzone.appendChild(dzSub);

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = '.json,.md,.markdown,.txt,.jsonl';
    fileInput.hidden = true;
    dropzone.appendChild(fileInput);

    dropzone.addEventListener('click', (e) => {
      if (e.target !== fileInput) fileInput.click();
    });
    dropzone.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      if (e.dataTransfer?.files?.length) {
        this._handleFiles(e.dataTransfer.files);
      }
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files?.length) {
        this._handleFiles(fileInput.files);
        fileInput.value = '';
      }
    });

    intakeBand.appendChild(dropzone);

    // Controls strip
    const controls = document.createElement('div');
    controls.className = 'action-strip';

    const select = document.createElement('select');
    select.className = 'c-select';
    select.setAttribute('aria-label', 'Platform Format');
    select.name = 'platformHint';
    const opts = [
      ['auto', 'Auto-Detect'],
      ['chatgpt', 'ChatGPT'],
      ['claude', 'Claude'],
      ['gemini', 'Gemini'],
      ['custom', 'Raw Text'],
    ];
    for (const [val, label] of opts) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = label;
      if (val === this._platformHint) o.selected = true;
      select.appendChild(o);
    }
    select.addEventListener('change', () => {
      this._platformHint = select.value;
    });
    controls.appendChild(select);

    const sampleBtn = document.createElement('button');
    sampleBtn.type = 'button';
    sampleBtn.className = 'btn btn--subtle btn--sm';
    sampleBtn.appendChild(createIcon('sample', { size: 14 }));
    sampleBtn.appendChild(document.createTextNode('Load Sample'));
    sampleBtn.addEventListener('click', () => this._loadSampleIncident());
    controls.appendChild(sampleBtn);

    const pasteToggleBtn = document.createElement('button');
    pasteToggleBtn.type = 'button';
    pasteToggleBtn.className = 'btn btn--ghost btn--sm';
    pasteToggleBtn.setAttribute('aria-expanded', String(this._pasteOpen));
    pasteToggleBtn.appendChild(createIcon('plus', { size: 14 }));
    pasteToggleBtn.appendChild(document.createTextNode('Paste'));
    controls.appendChild(pasteToggleBtn);

    const extBtn = document.createElement('button');
    extBtn.type = 'button';
    extBtn.className = 'btn btn--ghost btn--sm';
    extBtn.appendChild(createIcon('extension', { size: 14 }));
    extBtn.appendChild(document.createTextNode('Grabber .zip'));
    extBtn.addEventListener('click', () => {
      try {
        downloadExtensionBundle();
        bus.emit('toast:show', {
          message: 'Downloaded Continuum Chat Grabber MV3 extension (.zip)',
          type: 'success',
        });
      } catch (err) {
        bus.emit('toast:show', { message: err.message, type: 'error' });
      }
    });
    controls.appendChild(extBtn);

    intakeBand.appendChild(controls);
    this._container.appendChild(intakeBand);

    // 3. Collapsible Paste Drawer
    const pasteDrawer = document.createElement('div');
    pasteDrawer.className = 'paste-drawer';
    pasteDrawer.hidden = !this._pasteOpen;

    const pasteArea = document.createElement('textarea');
    pasteArea.className = 'c-textarea';
    pasteArea.placeholder = 'Paste raw markdown, JSON, or chat transcript...';
    pasteArea.setAttribute('aria-label', 'Raw conversation text');
    pasteDrawer.appendChild(pasteArea);

    const pasteFoot = document.createElement('div');
    pasteFoot.className = 'paste-drawer__foot';
    const pasteTitleInput = document.createElement('input');
    pasteTitleInput.type = 'text';
    pasteTitleInput.className = 'c-input';
    pasteTitleInput.placeholder = 'Optional session title';
    pasteTitleInput.setAttribute('aria-label', 'Optional session title');
    pasteFoot.appendChild(pasteTitleInput);

    const ingestBtn = document.createElement('button');
    ingestBtn.type = 'button';
    ingestBtn.className = 'btn btn--primary btn--sm';
    ingestBtn.textContent = 'Ingest Thread';
    ingestBtn.addEventListener('click', () => {
      const raw = pasteArea.value.trim();
      if (!raw) {
        bus.emit('toast:show', { message: 'Paste conversation text first.', type: 'warning' });
        return;
      }
      this._ingestText(raw, pasteTitleInput.value.trim() || 'Pasted Conversation');
      pasteArea.value = '';
      pasteTitleInput.value = '';
      this._pasteOpen = false;
      pasteDrawer.hidden = true;
      pasteToggleBtn.setAttribute('aria-expanded', 'false');
    });
    pasteFoot.appendChild(ingestBtn);
    pasteDrawer.appendChild(pasteFoot);
    this._container.appendChild(pasteDrawer);

    pasteToggleBtn.addEventListener('click', () => {
      this._pasteOpen = !this._pasteOpen;
      pasteDrawer.hidden = !this._pasteOpen;
      pasteToggleBtn.setAttribute('aria-expanded', String(this._pasteOpen));
      if (this._pasteOpen) pasteArea.focus();
    });

    // 4. Ledger Section Header & List
    const ledgerHead = document.createElement('div');
    ledgerHead.className = 'ledger-head';
    ledgerHead.innerHTML = '<span>Imported Ledger</span><span>Actions</span>';
    this._container.appendChild(ledgerHead);

    this._listEl = document.createElement('div');
    this._listEl.className = 'ledger-list';
    this._container.appendChild(this._listEl);

    this.refreshList();
  }

  async _handleFiles(fileList) {
    const MAX_FILE_BYTES = 20 * 1024 * 1024;
    let importedCount = 0;
    for (const file of Array.from(fileList)) {
      if (file.size > MAX_FILE_BYTES) {
        bus.emit('toast:show', {
          message: `Skipped "${file.name}": file exceeds 20 MB limit.`,
          type: 'error',
        });
        continue;
      }
      try {
        const text = await file.text();
        const threads = detectAndParse(text, file.name, this._platformHint);
        for (const t of threads) {
          this._state.addThread(t);
          importedCount += 1;
        }
      } catch (err) {
        bus.emit('toast:show', {
          message: `Failed to parse ${file.name}: ${err.message}`,
          type: 'error',
        });
      }
    }
    if (importedCount > 0) {
      bus.emit('toast:show', {
        message: `Imported ${importedCount} thread${importedCount === 1 ? '' : 's'}`,
        type: 'success',
      });
    }
  }

  _ingestText(text, fallbackTitle) {
    try {
      const threads = detectAndParse(text, fallbackTitle, this._platformHint);
      for (const t of threads) {
        if (fallbackTitle && (!t.title || t.title.startsWith('Pasted'))) {
          t.title = fallbackTitle;
        }
        this._state.addThread(t);
      }
      bus.emit('toast:show', {
        message: `Imported ${threads.length} thread${threads.length === 1 ? '' : 's'}`,
        type: 'success',
      });
    } catch (err) {
      bus.emit('toast:show', { message: `Parse error: ${err.message}`, type: 'error' });
    }
  }

  _loadSampleIncident() {
    for (const sample of SAMPLE_INCIDENT) {
      const id = `sample-${sample.platform}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this._state.addThread({
        id,
        title: sample.title,
        platform: sample.platform,
        importedAt: new Date().toISOString(),
        synthesized: false,
        messages: sample.messages,
      });
    }
    bus.emit('toast:show', {
      message: 'Loaded 3 cross-platform incident threads (ChatGPT, Claude, Gemini). Click Synthesize!',
      type: 'success',
    });
  }

  refreshList() {
    if (!this._listEl) return;
    const threads = this._state.threads || [];
    const threadEntries = threads.map((thread) => {
      const msgs = Array.isArray(thread.messages) ? thread.messages : [];
      const tok = this._state.getTokenEstimate(msgs.map((m) => m?.content || '').join(' '));
      return { thread, msgs, tok };
    });

    if (this._statEl) {
      const totalTok = threadEntries.reduce((sum, entry) => sum + entry.tok, 0);
      this._statEl.textContent = `${threads.length} thread${threads.length === 1 ? '' : 's'} · ${totalTok.toLocaleString()} tok`;
    }

    const frag = document.createDocumentFragment();

    if (threadEntries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const ic = document.createElement('div');
      ic.className = 'empty-state__icon';
      ic.appendChild(createIcon('import', { size: 28 }));
      empty.appendChild(ic);

      const h = document.createElement('h3');
      h.className = 'empty-state__title';
      h.textContent = 'No threads imported yet';
      empty.appendChild(h);

      const p = document.createElement('p');
      p.className = 'empty-state__copy';
      p.textContent = 'Drop an export above, or load the 3-provider production incident sample to inspect Continuum.';
      empty.appendChild(p);

      const cta = document.createElement('button');
      cta.type = 'button';
      cta.className = 'btn btn--subtle btn--sm';
      cta.appendChild(createIcon('sample', { size: 14 }));
      cta.appendChild(document.createTextNode('Load Sample Incident'));
      cta.addEventListener('click', () => this._loadSampleIncident());
      empty.appendChild(cta);

      frag.appendChild(empty);
      this._listEl.replaceChildren(frag);
      return;
    }

    for (const { thread, msgs, tok } of threadEntries) {
      const meta = PLATFORM_META[thread.platform] || PLATFORM_META.custom;
      const article = document.createElement('article');
      article.className = 'ledger-row';
      article.style.setProperty('--row-accent', meta.color);

      const main = document.createElement('div');
      main.className = 'ledger-row__main';

      const rowMeta = document.createElement('div');
      rowMeta.className = 'ledger-row__meta';
      const tag = document.createElement('span');
      tag.className = 'ledger-row__tag';
      tag.textContent = meta.label;
      rowMeta.appendChild(tag);

      const metrics = document.createElement('span');
      metrics.textContent = `· ${msgs.length} msgs · ${tok.toLocaleString()} tok`;
      rowMeta.appendChild(metrics);

      const status = document.createElement('span');
      status.className = `status-pill-text ${thread.synthesized ? '' : 'status-pill-text--pending'}`;
      status.textContent = thread.synthesized ? 'SYNTHESIZED' : 'PENDING';
      rowMeta.appendChild(status);
      main.appendChild(rowMeta);

      const title = document.createElement('div');
      title.className = 'ledger-row__title';
      title.textContent = thread.title || 'Untitled Thread';
      main.appendChild(title);

      const previewMsg = msgs[0]?.content || '';
      if (previewMsg) {
        const preview = document.createElement('p');
        preview.className = 'ledger-row__preview';
        preview.textContent = previewMsg.length > 135 ? `${previewMsg.slice(0, 135)}...` : previewMsg;
        main.appendChild(preview);
      }

      article.appendChild(main);

      const actions = document.createElement('div');
      actions.className = 'ledger-row__actions';

      const synthOneBtn = document.createElement('button');
      synthOneBtn.type = 'button';
      synthOneBtn.className = 'icon-btn';
      synthOneBtn.title = thread.synthesized ? 'Re-synthesize this thread' : 'Synthesize this thread';
      synthOneBtn.setAttribute('aria-label', synthOneBtn.title);
      synthOneBtn.appendChild(createIcon('synthesize', { size: 15 }));
      synthOneBtn.addEventListener('click', () => {
        if (this._state.synthesizing) {
          bus.emit('toast:show', { message: 'Synthesis already in progress.', type: 'info' });
          return;
        }
        this._state.markThreadSynthesized(thread.id, false);
        bus.emit('synthesis:start', { threadId: thread.id });
      });
      actions.appendChild(synthOneBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn--danger';
      delBtn.title = 'Remove thread';
      delBtn.setAttribute('aria-label', `Remove thread ${thread.title || ''}`);
      delBtn.appendChild(createIcon('trash', { size: 15 }));
      delBtn.addEventListener('click', () => this._state.removeThread(thread.id));
      actions.appendChild(delBtn);

      article.appendChild(actions);
      frag.appendChild(article);
    }

    this._listEl.replaceChildren(frag);
  }
}
