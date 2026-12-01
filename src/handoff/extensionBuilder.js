// src/handoff/extensionBuilder.js — Manifest V3 Chrome/Edge Companion Extension generator & ZIP packager

/**
 * Build the source files for the Continuum Chat Grabber browser extension.
 */
export function buildExtensionBundle() {
  const manifest = {
    manifest_version: 3,
    name: 'Continuum Chat Grabber',
    version: '1.0.0',
    description: 'Capture free or paid ChatGPT, Claude, and Gemini web conversations for Continuum.',
    permissions: ['activeTab', 'clipboardWrite'],
    action: {
      default_popup: 'popup.html',
      default_title: 'Grab Chat for Continuum',
    },
    content_scripts: [
      {
        matches: [
          'https://chatgpt.com/*',
          'https://chat.openai.com/*',
          'https://claude.ai/*',
          'https://gemini.google.com/*',
        ],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  const contentScript = `// Continuum Chat Grabber — Content Scraper
(function () {
  if (document.getElementById('continuum-grab-btn')) return;

  function detectPlatform() {
    const host = location.hostname;
    if (host.includes('chatgpt.com') || host.includes('openai.com')) return 'chatgpt';
    if (host.includes('claude.ai')) return 'claude';
    if (host.includes('gemini.google.com')) return 'gemini';
    return 'custom';
  }

  function scrapeConversation() {
    const platform = detectPlatform();
    const messages = [];

    if (platform === 'chatgpt') {
      document.querySelectorAll('[data-message-author-role]').forEach((el) => {
        const role = el.getAttribute('data-message-author-role') === 'assistant' ? 'assistant' : 'user';
        const content = (el.innerText || '').trim();
        if (content) messages.push({ role, content });
      });
    } else if (platform === 'claude') {
      const candidates = Array.from(
        document.querySelectorAll('[data-testid="user-message"], .font-claude-response')
      );
      candidates.forEach((el) => {
        if (candidates.some((other) => other !== el && other.contains(el))) return;
        const isUser = el.getAttribute('data-testid') === 'user-message';
        const content = (el.innerText || '').trim();
        if (content) messages.push({ role: isUser ? 'user' : 'assistant', content });
      });
    } else if (platform === 'gemini') {
      document.querySelectorAll('user-query, model-response').forEach((el) => {
        const role = el.tagName.toLowerCase() === 'user-query' ? 'user' : 'assistant';
        const content = (el.innerText || '').trim();
        if (content) messages.push({ role, content });
      });
    }

    if (messages.length === 0) {
      const main = document.querySelector('main') || document.body;
      const text = (main.innerText || '').trim();
      if (text) messages.push({ role: 'user', content: text });
    }

    return {
      title: document.title || platform + ' session',
      platform,
      exportedAt: new Date().toISOString(),
      messages,
    };
  }

  async function copyConversation(btn) {
    const payload = scrapeConversation();
    const json = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      const prev = btn.textContent;
      btn.textContent = 'Copied (' + payload.messages.length + ' msgs)';
      setTimeout(() => { btn.textContent = prev; }, 2200);
    } catch {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'continuum-' + payload.platform + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  const btn = document.createElement('button');
  btn.id = 'continuum-grab-btn';
  btn.textContent = 'Export to Continuum';
  Object.assign(btn.style, {
    position: 'fixed',
    bottom: '20px',
    right: '20px',
    zIndex: '2147483647',
    padding: '10px 14px',
    borderRadius: '8px',
    border: '1px solid rgba(229,152,36,0.5)',
    background: '#0B0E14',
    color: '#E59824',
    fontFamily: 'system-ui, sans-serif',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
  });
  btn.addEventListener('click', () => copyConversation(btn));
  document.body.appendChild(btn);

  chrome.runtime.onMessage.addListener((req, _sender, sendResponse) => {
    if (req && req.type === 'CONTINUUM_SCRAPE') {
      sendResponse(scrapeConversation());
    }
  });
})();
`;

  const popupHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    body { width: 240px; padding: 14px; font-family: system-ui, sans-serif; background: #0B0E14; color: #F1F5F9; margin: 0; }
    h1 { font-size: 14px; margin: 0 0 8px; }
    p { font-size: 12px; color: #94A3B8; margin: 0 0 12px; }
    button { width: 100%; padding: 8px 12px; border: none; border-radius: 6px; background: #E59824; color: #0B0E14; font-weight: 600; cursor: pointer; }
    #status { font-size: 11px; color: #10B981; margin-top: 8px; min-height: 16px; }
  </style>
</head>
<body>
  <h1>Continuum Chat Grabber</h1>
  <p>Copies the open ChatGPT, Claude, or Gemini chat as Continuum JSON.</p>
  <button id="grab">Grab Current Chat</button>
  <div id="status"></div>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `document.getElementById('grab').addEventListener('click', async () => {
  const status = document.getElementById('status');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { type: 'CONTINUUM_SCRAPE' }, async (res) => {
    if (chrome.runtime.lastError || !res) {
      status.textContent = 'Open ChatGPT, Claude, or Gemini first.';
      return;
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(res, null, 2));
      status.textContent = 'Copied ' + (res.messages?.length || 0) + ' messages!';
    } catch {
      status.textContent = 'Clipboard write failed. Use the page button instead.';
    }
  });
});
`;

  const instructions = [
    'Continuum Chat Grabber — Unpacked Chrome / Edge Extension',
    '=======================================================',
    '',
    '1. Unzip this archive into a folder (e.g., continuum-grabber/).',
    '2. Open chrome://extensions (or edge://extensions).',
    '3. Enable "Developer mode" in the top-right corner.',
    '4. Click "Load unpacked" and select the unzipped folder.',
    '5. Visit chatgpt.com, claude.ai, or gemini.google.com.',
    '6. Click "Export to Continuum" (bottom-right) or the toolbar icon,',
    '   then paste directly into the Continuum Import tab.',
  ].join('\n');

  return {
    manifest,
    contentScript,
    popup: { html: popupHtml, js: popupJs },
    instructions,
  };
}

/* ── Minimal dependency-free ZIP (STORE / method 0) builder ── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZipBlob(files) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of files) {
    const nameBytes = encoder.encode(name);
    const dataBytes = encoder.encode(content);
    const crc = crc32(dataBytes);

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    localParts.push(new Uint8Array(localHeader), dataBytes);

    const centralHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(centralHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(centralHeader, 46).set(nameBytes);

    centralParts.push(new Uint8Array(centralHeader));
    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
    type: 'application/zip',
  });
}

/**
 * Generates and downloads the unpacked Chrome/Edge companion extension as a .zip archive.
 */
export function downloadExtensionBundle() {
  const bundle = buildExtensionBundle();
  const blob = createZipBlob([
    { name: 'manifest.json', content: JSON.stringify(bundle.manifest, null, 2) },
    { name: 'content.js', content: bundle.contentScript },
    { name: 'popup.html', content: bundle.popup.html },
    { name: 'popup.js', content: bundle.popup.js },
    { name: 'README.txt', content: bundle.instructions },
  ]);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'continuum-chat-grabber-extension.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
