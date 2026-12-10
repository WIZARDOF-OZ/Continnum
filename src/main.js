/**
 * Application entry point and spatial event integration
 */
import { bus } from './core/events.js';
import { Vault } from './core/vault.js';
import { AppState } from './core/state.js';
import { TopBar } from './panels/topBar.js';
import { ImportHub } from './panels/importHub.js';
import { MemoryEditor } from './panels/memoryEditor.js';
import { ChatConsole } from './panels/chatConsole.js';
import { HandoffPanel } from './panels/handoffPanel.js';
import { showToast } from './panels/toast.js';
import { LocalRuleExtractor } from './synthesis/localExtractor.js';

function init() {
  const vault = new Vault();
  const state = new AppState(vault);
  const localExtractor = new LocalRuleExtractor();

  //  Mobile Visual Viewport Sync (--vvh) so virtual keyboards never clip chat/import layouts
  const syncVisualViewport = () => {
    if (window.visualViewport) {
      document.documentElement.style.setProperty('--vvh', `${window.visualViewport.height}px`);
    }
  };
  syncVisualViewport();
  window.visualViewport?.addEventListener('resize', syncVisualViewport);
  window.visualViewport?.addEventListener('scroll', syncVisualViewport);

  //  Mount HUD Panels synchronously first so controls become interactive immediately
  const canvas = document.getElementById('scene-canvas');
  const tooltipEl = document.getElementById('scene-tooltip');
  let observatory = null;

  const topBar = new TopBar({
    state,
    onResetCamera: () => observatory?.resetView(),
  });

  const panelImport = document.getElementById('panel-import');
  const panelMemory = document.getElementById('panel-memory');
  const panelChat = document.getElementById('panel-chat');
  const panelHandoff = document.getElementById('panel-handoff');

  if (panelImport) new ImportHub({ container: panelImport, state });
  if (panelMemory) new MemoryEditor({ container: panelMemory, state });
  if (panelChat) new ChatConsole({ container: panelChat, state });
  if (panelHandoff) new HandoffPanel({ container: panelHandoff, state, vault });

  // Workspace Rail Toggle, Mobile Sheet Handle & Panel Tabs
  const dockEl = document.getElementById('workspace-dock');
  const dockToggleBtn = document.getElementById('dock-toggle');
  const dockHandleBtn = document.getElementById('dock-handle');
  const panelsMap = {
    import: panelImport,
    memory: panelMemory,
    chat: panelChat,
    handoff: panelHandoff,
  };
  let dockExpanded = false;

  function syncDockExpanded(expanded) {
    dockExpanded = Boolean(expanded);
    dockEl?.classList.toggle('is-expanded', dockExpanded);
    dockHandleBtn?.setAttribute('aria-expanded', String(dockExpanded));
    observatory?.setDockExpanded(dockExpanded);
  }

  function syncDockUI(visible) {
    const isVisible = Boolean(visible);
    dockEl?.classList.toggle('is-collapsed', !isVisible);
    if (!isVisible) {
      dockExpanded = false;
      dockEl?.classList.remove('is-expanded');
      dockHandleBtn?.setAttribute('aria-expanded', 'false');
      observatory?.setDockExpanded(false);
    }
    observatory?.setDockOpen(isVisible);
  }

  function syncTabs(activeTab) {
    for (const [key, panel] of Object.entries(panelsMap)) {
      panel?.classList.toggle('active', key === activeTab);
    }
  }

  dockToggleBtn?.addEventListener('click', () => state.toggleDock());
  dockHandleBtn?.addEventListener('click', () => syncDockExpanded(!dockExpanded));

  // Bottom-Left 3D Stage Telemetry, Tooltip & Interactive Legend
  const telemetryEl = document.getElementById('stage-telemetry');
  const legendBtns = Array.from(document.querySelectorAll('#stage-legend .legend-chip'));
  let stageFilterCat = 'all';

  const updateTooltip = (info) => {
    if (!tooltipEl) return;
    if (!info) {
      tooltipEl.hidden = true;
      return;
    }
    tooltipEl.hidden = false;
    tooltipEl.style.setProperty('--tooltip-accent', info.accent || 'var(--primary)');

    const frag = document.createDocumentFragment();
    const tag = document.createElement('span');
    tag.className = 'scene-tooltip__tag';
    tag.textContent = info.kind === 'provider' ? 'INFERENCE PROVIDER' : (info.categoryLabel || 'MEMORY NODE');
    frag.appendChild(tag);

    const title = document.createElement('div');
    title.className = 'scene-tooltip__title';
    title.textContent = info.title || info.id;
    frag.appendChild(title);

    if (info.statusLabel) {
      const sub = document.createElement('span');
      sub.className = 'scene-tooltip__sub';
      sub.textContent = info.statusLabel;
      frag.appendChild(sub);
    }

    tooltipEl.replaceChildren(frag);

    const vw = window.visualViewport?.width || window.innerWidth;
    const vh = window.visualViewport?.height || window.innerHeight;
    const x = Math.min(vw - 280, Math.max(12, info.clientX + 14));
    const y = Math.min(vh - 96, Math.max(60, info.clientY - 12));
    tooltipEl.style.setProperty('--tx', `${x}px`);
    tooltipEl.style.setProperty('--ty', `${y}px`);
  };

  function updateStageTelemetry() {
    if (!telemetryEl) return;
    const threadCount = state.threads?.length || 0;
    const nodeCount = state.getActiveMemoryNodes().length;
    const chain = state.providerConfig?.chain || [];
    const providers = state.providerConfig?.providers || {};
    const readyCount = chain.filter(
      (id) => providers[id]?.enabled && !providers[id]?.simulateLimit && providers[id]?.status === 'ready'
    ).length;
    telemetryEl.textContent = `${threadCount} THREADS · ${nodeCount} NODES · ${readyCount} PROVIDERS READY`;
  }

  for (const btn of legendBtns) {
    btn.addEventListener('click', () => {
      const cat = btn.dataset.cat;
      stageFilterCat = stageFilterCat === cat ? 'all' : cat;
      bus.emit('memory:filterCategory', { category: stageFilterCat });
    });
  }

  // Initial 3D Scene Sync & Bus Subscriptions
  function sync3DMemory() {
    observatory?.syncMemory(state.memoryNodes);
    observatory?.selectNode(state.selectedNodeId);
    updateStageTelemetry();
  }

  function sync3DProviders() {
    observatory?.syncProviders(state.providerConfig);
    updateStageTelemetry();
  }

  updateStageTelemetry();

  bus.on('toast:show', ({ message, type = 'info', duration = 3400 } = {}) => {
    showToast(message, type, duration);
  });

  bus.on('tab:changed', ({ tab }) => syncTabs(tab));
  bus.on('dock:toggled', ({ visible }) => syncDockUI(visible));
  bus.on('threads:updated', () => updateStageTelemetry());

  let prevNodeCount = state.memoryNodes.length;
  bus.on('memory:updated', () => {
    sync3DMemory();
    if (state.memoryNodes.length > prevNodeCount) {
      observatory?.pulseSynthesis();
    }
    prevNodeCount = state.memoryNodes.length;
  });

  bus.on('memory:selected', ({ id }) => {
    observatory?.selectNode(id);
  });

  bus.on('memory:filterCategory', ({ category }) => {
    stageFilterCat = category || 'all';
    observatory?.filterCategory(stageFilterCat);
    for (const btn of legendBtns) {
      btn.classList.toggle('is-active', btn.dataset.cat === stageFilterCat);
    }
  });

  bus.on('scene:nodeClicked', ({ id }) => {
    state.selectNode(id);
    if (!state.dockVisible) {
      state.toggleDock(true);
    }
    if (state.activeTab !== 'memory') {
      state.setActiveTab('memory');
    }
  });

  bus.on('chat:failover', ({ trail }) => {
    observatory?.triggerFailoverTrail(trail);
  });

  bus.on('providers:updated', () => sync3DProviders());

  const handleVaultSync = () => {
    syncTabs(state.activeTab);
    sync3DMemory();
    sync3DProviders();
    updateStageTelemetry();
    refreshBackendProviders();
  };
  bus.on('vault:imported', handleVaultSync);
  bus.on('vault:reset', handleVaultSync);

  //  Synthesis Orchestration (AI Gemini + Local Fallback)
  bus.on('synthesis:start', async (payload = {}) => {
    if (state.synthesizing) return;

    const targetThreads = payload.threadId
      ? state.threads.filter((t) => t.id === payload.threadId)
      : state.getUnsynthesizedThreads();

    if (state.threads.length === 0) {
      showToast('Import or load sample threads first before synthesizing.', 'warning');
      bus.emit('synthesis:error', { error: 'No threads' });
      return;
    }

    if (!payload.threadId && targetThreads.length === 0) {
      showToast(
        "All imported threads are already synthesized. Use a thread's re-synthesize icon to run again.",
        'info'
      );
      bus.emit('synthesis:complete', { nodes: [] });
      return;
    }

    const toProcess = targetThreads;
    if (toProcess.length === 0) {
      bus.emit('synthesis:error', { error: 'Thread not found' });
      return;
    }

    state.setSynthesizing(true);
    const mode = state.synthesisMode || 'ai';
    let addedNodes = [];
    let usedLocalFallback = false;

    try {
      for (const thread of toProcess) {
        let extracted = null;

        if (mode === 'ai') {
          try {
            const resp = await fetch('/api/synthesize', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ messages: thread.messages, platform: thread.platform }),
            });
            const rawText = await resp.text();
            let data = {};
            try {
              data = rawText ? JSON.parse(rawText) : {};
            } catch {
              /* Non-JSON response body; fall back to local extraction */
            }
            if (resp.ok && Array.isArray(data.nodes) && data.nodes.length > 0) {
              extracted = data.nodes;
            } else {
              usedLocalFallback = true;
            }
          } catch {
            usedLocalFallback = true;
          }
        }

        if (!extracted) {
          extracted = localExtractor.extract(thread.messages, thread.platform);
        }

        if (Array.isArray(extracted) && extracted.length > 0) {
          state.addMemoryNodes(extracted);
          addedNodes = addedNodes.concat(extracted);
        }
        state.markThreadSynthesized(thread.id, true);
      }

      state.setSynthesizing(false);
      bus.emit('synthesis:complete', { nodes: addedNodes });
      observatory?.pulseSynthesis();
      const plural = addedNodes.length === 1 ? '' : 's';
      if (usedLocalFallback) {
        showToast(
          `AI unavailable; synthesized ${addedNodes.length} node${plural} using Local Extractor.`,
          'warning'
        );
      } else {
        showToast(
          `Synthesized ${addedNodes.length} canonical memory node${plural}!`,
          'success'
        );
      }
      state.setActiveTab('memory');
    } catch (err) {
      state.setSynthesizing(false);
      bus.emit('synthesis:error', { error: err.message });
      showToast(`Synthesis failed: ${err.message}`, 'error');
    }
  });

  //  Keyboard Shortcuts (H, 1-4, Esc)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      document.activeElement?.isContentEditable;
    if (isTyping) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const key = e.key.toLowerCase();
    if (key === 'h') {
      state.toggleDock();
    } else if (key === '1' || key === '2' || key === '3' || key === '4') {
      const tabMap = { 1: 'import', 2: 'memory', 3: 'chat', 4: 'handoff' };
      const tab = tabMap[key];
      if (!state.dockVisible) state.toggleDock(true);
      if (tab) state.setActiveTab(tab);
    } else if (key === 'escape') {
      state.deselectNode();
    }
  });

  syncTabs(state.activeTab);
  syncDockExpanded(false);
  syncDockUI(state.dockVisible);
  topBar.syncCounts();

  //  Fetch Backend Provider Availability
  function refreshBackendProviders() {
    fetch('/api/providers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.providers) return;
        const updated = { ...state.providerConfig.providers };
        for (const p of data.providers) {
          const existing = updated[p.id] || {
            enabled: p.isBuiltIn,
            simulateLimit: false,
            exhausted: false,
          };
          updated[p.id] = {
            ...existing,
            status: p.status === 'configured' ? 'ready' : 'unavailable',
          };
        }
        state.updateProviderConfig({ providers: updated });
      })
      .catch(() => { });
  }
  refreshBackendProviders();

  // Dynamically Load 3D Observatory after HUD Mount & First Frame
  async function mountObservatory() {
    if (!canvas) return;
    try {
      const { Observatory } = await import('./scene/observatory.js');
      observatory = new Observatory(canvas, {
        onNodeClick: (nodeId) => bus.emit('scene:nodeClicked', { id: nodeId }),
        onNodeHover: updateTooltip,
      });
      observatory.setDockOpen(state.dockVisible);
      observatory.setDockExpanded(dockExpanded);
      observatory.syncMemory(state.memoryNodes);
      observatory.syncProviders(state.providerConfig);
      observatory.selectNode(state.selectedNodeId);
      observatory.filterCategory(stageFilterCat);
      bus.emit('scene:ready');
    } catch (err) {
      console.warn('3D Observatory degraded:', err);
    }
  }

  const scheduleScene =
    typeof window.requestAnimationFrame === 'function'
      ? window.requestAnimationFrame.bind(window)
      : (fn) => window.setTimeout(fn, 0);
  scheduleScene(() => {
    void mountObservatory();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
