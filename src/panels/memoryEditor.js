import { bus } from '../core/events.js';
import { createIcon } from '../core/icons.js';

const CATEGORY_META = {
  failed_approach: { label: 'Avoid', color: 'var(--cat-avoid)' },
  decision: { label: 'Locked', color: 'var(--cat-decision)' },
  fact: { label: 'Fact', color: 'var(--cat-fact)' },
  open_task: { label: 'Open', color: 'var(--cat-open)' },
};

export class MemoryEditor {
  /** @param {{ container: HTMLElement, state: import('../core/state.js').AppState }} deps */
  constructor({ container, state }) {
    this._container = container;
    this._state = state;
    this._filterCat = 'all';
    this._searchQuery = '';
    this._listEl = null;
    this._statEl = null;
    this._filterBtns = [];
    this._catCountEls = {};
    this._modeBtns = [];

    this._render();
    this._bindBus();
  }

  _bindBus() {
    bus.on('memory:updated', () => this.refresh());
    bus.on('memory:selected', ({ id }) => {
      this._highlightSelected(id);
    });
    bus.on('memory:filterCategory', ({ category }) => {
      const nextCat = category || 'all';
      if (this._filterCat !== nextCat) {
        this._filterCat = nextCat;
        this._syncFilterTabs();
        this.refreshListOnly();
      }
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
          <span class="panel-head__eyebrow">02 / MEMORY</span>
          <h2 class="panel-head__title">Canonical Guardrails</h2>
        </div>
        <span class="panel-head__stat" id="memory-count-stat">0 active</span>
      </div>
      <p class="panel-head__desc">Distilled anti-patterns, locked architectural choices, verified facts, and open tasks.</p>
    `;
    this._statEl = head.querySelector('#memory-count-stat');
    this._container.appendChild(head);

    // 2. Synthesis Mode & Search Bar
    const modeBar = document.createElement('div');
    modeBar.className = 'mode-bar';

    const modeSwitch = document.createElement('div');
    modeSwitch.className = 'mode-switch';
    modeSwitch.setAttribute('role', 'group');
    modeSwitch.setAttribute('aria-label', 'Synthesis Mode');

    const modes = [
      ['ai', 'AI Synthesis'],
      ['local', 'Local Extractor'],
    ];
    for (const [mId, mLabel] of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-switch__btn';
      btn.dataset.mode = mId;
      btn.textContent = mLabel;
      btn.addEventListener('click', () => {
        this._state.synthesisMode = mId;
        this._syncModeBtns();
      });
      modeSwitch.appendChild(btn);
      this._modeBtns.push(btn);
    }
    modeBar.appendChild(modeSwitch);

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'c-input mode-bar__search';
    searchInput.placeholder = 'Filter guardrails...';
    searchInput.setAttribute('aria-label', 'Filter guardrails');
    searchInput.addEventListener('input', () => {
      this._searchQuery = searchInput.value.trim().toLowerCase();
      this.refreshListOnly();
    });
    modeBar.appendChild(searchInput);

    this._container.appendChild(modeBar);

    // 3. Flush Hairline Filter Tabs
    const segBar = document.createElement('div');
    segBar.className = 'seg-bar';
    segBar.setAttribute('role', 'tablist');
    segBar.setAttribute('aria-label', 'Filter by guardrail category');

    const filters = [
      ['all', 'All', 'var(--primary)'],
      ['failed_approach', 'Avoid', 'var(--cat-avoid)'],
      ['decision', 'Locked', 'var(--cat-decision)'],
      ['fact', 'Fact', 'var(--cat-fact)'],
      ['open_task', 'Open', 'var(--cat-open)'],
    ];

    for (const [cat, label, accent] of filters) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-tab';
      btn.setAttribute('role', 'tab');
      btn.dataset.cat = cat;
      btn.style.setProperty('--seg-accent', accent);
      btn.innerHTML = `<span>${label}</span><span class="seg-tab__count" data-cat-count="${cat}">0</span>`;
      const countEl = btn.querySelector('[data-cat-count]');
      if (countEl) this._catCountEls[cat] = countEl;
      btn.addEventListener('click', () => {
        this._filterCat = cat;
        this._syncFilterTabs();
        bus.emit('memory:filterCategory', { category: cat });
        this.refreshListOnly();
      });
      segBar.appendChild(btn);
      this._filterBtns.push(btn);
    }
    this._container.appendChild(segBar);

    // 4. Ledger List
    this._listEl = document.createElement('div');
    this._listEl.className = 'ledger-list';
    this._container.appendChild(this._listEl);

    // 5. Manual Guardrail Quick-Add Footer
    const addForm = document.createElement('form');
    addForm.className = 'inline-add';

    const catSelect = document.createElement('select');
    catSelect.className = 'c-select';
    catSelect.name = 'category';
    catSelect.setAttribute('aria-label', 'Guardrail Category');
    for (const [catKey, catInfo] of Object.entries(CATEGORY_META)) {
      const opt = document.createElement('option');
      opt.value = catKey;
      opt.textContent = catInfo.label;
      catSelect.appendChild(opt);
    }
    addForm.appendChild(catSelect);

    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.className = 'c-input';
    titleInput.placeholder = 'Add manual guardrail or decision...';
    titleInput.setAttribute('aria-label', 'Manual guardrail title');
    titleInput.required = true;
    addForm.appendChild(titleInput);

    const addBtn = document.createElement('button');
    addBtn.type = 'submit';
    addBtn.className = 'btn btn--primary btn--sm';
    addBtn.appendChild(createIcon('plus', { size: 14 }));
    addBtn.appendChild(document.createTextNode('Add'));
    addForm.appendChild(addBtn);

    addForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = titleInput.value.trim();
      if (!val) return;
      this._state.addMemoryNode({
        id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: catSelect.value,
        title: val,
        detail: '',
        rationaleOrAvoidReason: '',
        sourcePlatforms: ['manual'],
        confidence: 1.0,
        pinned: true,
        archived: false,
        createdAt: new Date().toISOString(),
      });
      titleInput.value = '';
      bus.emit('toast:show', { message: 'Manual guardrail pinned to Constellation.', type: 'success' });
    });

    this._container.appendChild(addForm);

    this._syncModeBtns();
    this._syncFilterTabs();
    this.refresh();
  }

  _syncModeBtns() {
    const active = this._state.synthesisMode || 'ai';
    for (const btn of this._modeBtns) {
      btn.classList.toggle('active', btn.dataset.mode === active);
    }
  }

  _syncFilterTabs() {
    for (const btn of this._filterBtns) {
      const isActive = btn.dataset.cat === this._filterCat;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    }
  }

  refresh() {
    const allNodes = this._state.memoryNodes || [];
    const activeNodes = allNodes.filter((n) => n.active !== false && !n.archived);

    if (this._statEl) {
      this._statEl.textContent = `${activeNodes.length} active · ${allNodes.length} total`;
    }

    const counts = {
      all: allNodes.length,
      failed_approach: 0,
      decision: 0,
      fact: 0,
      open_task: 0,
    };
    for (const n of allNodes) {
      if (Object.hasOwn(counts, n.category)) counts[n.category] += 1;
    }
    for (const [k, v] of Object.entries(counts)) {
      const badge = this._catCountEls[k] || this._container.querySelector(`[data-cat-count="${k}"]`);
      const next = String(v);
      if (badge && badge.textContent !== next) badge.textContent = next;
    }

    this.refreshListOnly();
  }

  refreshListOnly() {
    if (!this._listEl) return;
    const allNodes = this._state.memoryNodes || [];
    const filtered = allNodes.filter((n) => {
      if (this._filterCat !== 'all' && n.category !== this._filterCat) return false;
      if (this._searchQuery) {
        const hay = `${n.title || ''} ${n.detail || ''} ${n.rationaleOrAvoidReason || ''}`.toLowerCase();
        if (!hay.includes(this._searchQuery)) return false;
      }
      return true;
    });

    // Sort pinned first, then newest
    filtered.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

    const frag = document.createDocumentFragment();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      const ic = document.createElement('div');
      ic.className = 'empty-state__icon';
      ic.appendChild(createIcon('memory', { size: 28 }));
      empty.appendChild(ic);

      const h = document.createElement('h3');
      h.className = 'empty-state__title';
      h.textContent = allNodes.length === 0 ? 'No canonical guardrails yet' : 'No matching guardrails';
      empty.appendChild(h);

      const p = document.createElement('p');
      p.className = 'empty-state__copy';
      p.textContent =
        allNodes.length === 0
          ? 'Import threads and click Synthesize to distill persistent cross-model memory.'
          : 'Try clearing the category filter or search query.';
      empty.appendChild(p);

      if (allNodes.length === 0) {
        const goImportBtn = document.createElement('button');
        goImportBtn.type = 'button';
        goImportBtn.className = 'btn btn--subtle btn--sm';
        goImportBtn.textContent = 'Go to Import';
        goImportBtn.addEventListener('click', () => this._state.setActiveTab('import'));
        empty.appendChild(goImportBtn);
      }

      frag.appendChild(empty);
      this._listEl.replaceChildren(frag);
      return;
    }

    for (const node of filtered) {
      const meta = CATEGORY_META[node.category] || CATEGORY_META.fact;
      const article = document.createElement('article');
      article.className = 'ledger-row node-row';
      if (node.archived) article.classList.add('is-archived');
      if (this._state.selectedNodeId === node.id) article.classList.add('is-selected');
      article.dataset.id = node.id;
      article.style.setProperty('--row-accent', meta.color);

      article.addEventListener('click', (e) => {
        if (e.target.closest('button, input')) return;
        this._state.selectNode(node.id);
      });

      const main = document.createElement('div');
      main.className = 'ledger-row__main';

      const rowMeta = document.createElement('div');
      rowMeta.className = 'ledger-row__meta';
      const catTag = document.createElement('span');
      catTag.className = 'ledger-row__tag';
      catTag.textContent = meta.label;
      rowMeta.appendChild(catTag);

      const origins = Array.isArray(node.sourcePlatforms) && node.sourcePlatforms.length
        ? node.sourcePlatforms.join(' · ')
        : 'vault';
      const originSpan = document.createElement('span');
      originSpan.textContent = `· ${origins}`;
      rowMeta.appendChild(originSpan);

      if (node.archived) {
        const archTag = document.createElement('span');
        archTag.textContent = '· ARCHIVED';
        rowMeta.appendChild(archTag);
      }
      main.appendChild(rowMeta);

      const titleEl = document.createElement('div');
      titleEl.className = 'ledger-row__title';
      titleEl.title = 'Double-click to rename';
      titleEl.textContent = node.title || 'Untitled Guardrail';
      titleEl.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        this._beginInlineEdit(titleEl, node);
      });
      main.appendChild(titleEl);

      if (node.detail) {
        const detail = document.createElement('p');
        detail.className = 'ledger-row__preview';
        detail.textContent = node.detail;
        main.appendChild(detail);
      }

      if (node.rationaleOrAvoidReason) {
        const why = document.createElement('div');
        why.className = 'chat-turn__trail';
        why.textContent =
          node.category === 'failed_approach'
            ? `Avoid: ${node.rationaleOrAvoidReason}`
            : `Rationale: ${node.rationaleOrAvoidReason}`;
        main.appendChild(why);
      }

      article.appendChild(main);

      // SVG Action Icons (Pin, Archive, Delete)
      const actions = document.createElement('div');
      actions.className = 'ledger-row__actions';

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = `icon-btn ${node.pinned ? 'icon-btn--pin-active' : ''}`;
      pinBtn.title = node.pinned ? 'Unpin guardrail' : 'Pin guardrail';
      pinBtn.setAttribute('aria-label', pinBtn.title);
      pinBtn.setAttribute('aria-pressed', String(Boolean(node.pinned)));
      pinBtn.appendChild(createIcon(node.pinned ? 'pinFilled' : 'pin', { size: 15 }));
      pinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._state.updateMemoryNode(node.id, { pinned: !node.pinned });
      });
      actions.appendChild(pinBtn);

      const archBtn = document.createElement('button');
      archBtn.type = 'button';
      archBtn.className = 'icon-btn';
      archBtn.title = node.archived ? 'Restore guardrail' : 'Archive guardrail';
      archBtn.setAttribute('aria-label', archBtn.title);
      archBtn.appendChild(createIcon('archive', { size: 15 }));
      archBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._state.updateMemoryNode(node.id, { archived: !node.archived });
      });
      actions.appendChild(archBtn);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-btn icon-btn--danger';
      delBtn.title = 'Delete guardrail';
      delBtn.setAttribute('aria-label', `Delete ${node.title || 'guardrail'}`);
      delBtn.appendChild(createIcon('trash', { size: 15 }));
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this._state.removeMemoryNode(node.id);
      });
      actions.appendChild(delBtn);

      article.appendChild(actions);
      frag.appendChild(article);
    }

    this._listEl.replaceChildren(frag);
  }

  _beginInlineEdit(titleEl, node) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'node-row__title-input';
    input.value = node.title || '';
    input.setAttribute('aria-label', 'Edit guardrail title');

    let committed = false;
    const commit = () => {
      if (committed) return;
      committed = true;
      const next = input.value.trim();
      if (next && next !== node.title) {
        this._state.updateMemoryNode(node.id, { title: next });
      } else {
        this.refreshListOnly();
      }
    };

    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        committed = true;
        this.refreshListOnly();
      }
    });
    input.addEventListener('blur', commit);

    titleEl.replaceWith(input);
    input.focus();
    input.select();
  }

  _highlightSelected(id) {
    if (!this._listEl) return;
    const rows = this._listEl.querySelectorAll('.node-row');
    for (const row of rows) {
      const match = row.dataset.id === id;
      row.classList.toggle('is-selected', match);
      if (match) {
        row.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }
  }
}
