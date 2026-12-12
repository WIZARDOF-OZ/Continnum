import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href);

// 1. Test ChatGPT, Claude, Gemini, and raw text parsers
const { detectAndParse } = await load('src/parsers/index.js');

const chatgptSample = {
  id: 'cg-1',
  title: 'Hydration Fix',
  mapping: {
    root: { id: 'root', parent: null, children: ['n1'], message: null },
    n1: {
      id: 'n1',
      parent: 'root',
      children: ['n2'],
      message: {
        author: { role: 'user' },
        content: { parts: ['Why is hydration failing?'] },
        create_time: 1700000000,
      },
    },
    n2: {
      id: 'n2',
      parent: 'n1',
      children: [],
      message: {
        author: { role: 'assistant' },
        content: { parts: ['Clearing .next failed; use useEffect for Date.'] },
        create_time: 1700000010,
      },
    },
  },
};

const cgThreads = detectAndParse(chatgptSample, 'conversations.json', 'auto');
assert.equal(cgThreads.length, 1);
assert.equal(cgThreads[0].platform, 'chatgpt');
assert.equal(cgThreads[0].messages.length, 2);

const claudeSample = [
  {
    uuid: 'cl-1',
    name: 'Claude Session',
    chat_messages: [
      { uuid: 'm1', sender: 'human', text: 'Let us go with useClientDate hook.', created_at: '2026-01-01T00:00:00Z' },
      { uuid: 'm2', sender: 'assistant', text: 'Confirmed. TODO: add unit tests.', created_at: '2026-01-01T00:00:05Z' },
    ],
  },
];
const clThreads = detectAndParse(claudeSample, 'claude.json', 'auto');
assert.equal(clThreads.length, 1);
assert.equal(clThreads[0].platform, 'claude');
assert.equal(clThreads[0].messages[0].role, 'user');

const geminiSample = {
  conversations: [
    {
      id: 'gm-1',
      title: 'Gemini Session',
      contents: [
        { role: 'user', parts: [{ text: 'What is left?' }] },
        { role: 'model', parts: [{ text: 'Important: avoid suppressHydrationWarning.' }] },
      ],
    },
  ],
};
const gmThreads = detectAndParse(geminiSample, 'takeout.json', 'auto');
assert.equal(gmThreads.length, 1);
assert.equal(gmThreads[0].platform, 'gemini');
assert.equal(gmThreads[0].messages[1].role, 'assistant');

const rawThreads = detectAndParse(
  'User: Tried deleting node_modules but it failed.\nAssistant: Confirmed we will use useEffect instead.',
  '',
  'auto',
);
assert.equal(rawThreads.length, 1);
assert.equal(rawThreads[0].messages.length, 2);

// 2. Test LocalRuleExtractor (zero-key synthesis)
const { LocalRuleExtractor } = await load('src/synthesis/localExtractor.js');
const extractor = new LocalRuleExtractor();
const extracted = extractor.extract(
  [
    { role: 'user', content: 'Clearing .next cache and reinstalling deps failed — the TypeError still happens.' },
    { role: 'assistant', content: 'Let us go with initializing state to empty string in useClientDate hook.' },
    { role: 'assistant', content: 'Keep in mind that toLocaleString differs between Node.js and browser.' },
    { role: 'assistant', content: 'TODO: add fake timer unit tests for cleanup before deploying.' },
  ],
  'chatgpt',
);
const cats = new Set(extracted.map((n) => n.category));
assert.ok(cats.has('failed_approach'), 'Should extract failed_approach');
assert.ok(cats.has('decision'), 'Should extract decision');
assert.ok(cats.has('fact'), 'Should extract fact');
assert.ok(cats.has('open_task'), 'Should extract open_task');

// 3. Test HandoffCompiler targets
const { HandoffCompiler } = await load('src/handoff/compiler.js');
const compiler = new HandoffCompiler();
for (const target of ['claude', 'chatgpt', 'gemini', 'universal']) {
  const res = compiler.compile(extracted, target, 'Hydration Fix', [...cgThreads, ...clThreads]);
  assert.ok(res.packet.length > 50, `Handoff packet for ${target} should not be empty`);
  assert.ok(res.stats.compressedTokens > 0);
}
const xmlRes = compiler.compile(extracted, 'claude', 'Test');
assert.ok(xmlRes.packet.includes('<critical_guardrails'));

// 4. Test Companion Browser Extension generator
const { buildExtensionBundle } = await load('src/handoff/extensionBuilder.js');
const ext = buildExtensionBundle();
assert.equal(ext.manifest.manifest_version, 3);
assert.ok(ext.contentScript.includes('CONTINUUM_SCRAPE'));

// 5. Test FailoverOrchestrator
const { FailoverOrchestrator } = await load('server/lib/failover.js');
const orch = new FailoverOrchestrator(
  {
    'gemini-primary': { enabled: true, simulateLimit: true, model: 'gemini-4-hydrogen', handler: async () => 'primary' },
    'gemini-lite': { enabled: true, simulateLimit: false, model: 'gemini-3.1-flash-lite', handler: async () => 'lite reply' },
  },
  ['gemini-primary', 'gemini-lite'],
);
const outcome = await orch.execute({ systemPrompt: 'sys', userMessage: 'hi' });
assert.equal(outcome.providerUsed, 'gemini-lite');
assert.equal(outcome.result, 'lite reply');
assert.equal(outcome.failoverTrail[0].status, 'failed');
assert.equal(outcome.failoverTrail[1].status, 'success');

// 6. Test live Express API & static serving
async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((err) => (err ? reject(err) : resolve(String(port))));
    });
  });
}

const TEST_PORT = await getFreePort();
const srv = spawn(process.execPath, ['server/index.js', '--prod'], {
  cwd: root,
  env: { ...process.env, PORT: TEST_PORT, HOST: '127.0.0.1', NODE_ENV: 'production' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  await new Promise((resolve, reject) => {
    let stderrLog = '';
    const timer = setTimeout(
      () => reject(new Error(`Server startup timeout after 20s${stderrLog ? `: ${stderrLog}` : ''}`)),
      20000,
    );
    srv.stdout.on('data', (d) => {
      if (d.toString().includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    srv.stderr.on('data', (d) => {
      stderrLog += d.toString();
      if (stderrLog.includes('EADDRINUSE')) {
        clearTimeout(timer);
        reject(new Error(stderrLog));
      }
    });
    srv.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}${stderrLog ? `: ${stderrLog}` : ''}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  const htmlRes = await fetch(`${baseUrl}/`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes('Continuum'));

  // SPA fallback route (non-static path) should emit RateLimit-Policy header
  const spaFallbackRes = await fetch(`${baseUrl}/memory`);
  assert.equal(spaFallbackRes.status, 200);
  assert.ok(spaFallbackRes.headers.get('ratelimit-policy'), 'SPA fallback should emit RateLimit-Policy header');

  const provRes = await fetch(`${baseUrl}/api/providers`);
  assert.equal(provRes.status, 200);
  assert.ok(provRes.headers.get('ratelimit-policy'), '/api routes should emit RateLimit-Policy header');
  const provJson = await provRes.json();
  assert.equal(provJson.providers.length, 5);
  assert.ok(provJson.providers.every((p) => !('GEMINI_API_KEY' in p)));

  // Verify same-host Origin (e.g. LAN/cloud deploy) is permitted while third-party Origin is blocked
  const sameHostCors = await fetch(`${baseUrl}/api/providers`, {
    headers: { Origin: `http://127.0.0.1:${TEST_PORT}` },
  });
  assert.equal(sameHostCors.status, 200);

  const foreignCors = await fetch(`${baseUrl}/api/providers`, {
    headers: { Origin: 'https://untrusted-third-party.example' },
  });
  assert.equal(foreignCors.status, 403);

  const badSynth = await fetch(`${baseUrl}/api/synthesize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [] }),
  });
  assert.equal(badSynth.status, 400);

  const badChat = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(badChat.status, 400);

  const chatRes = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'What failed before?',
      memoryNodes: extracted,
      providerConfig: {
        chain: ['gemini-primary', 'gemini-lite'],
        providers: {
          'gemini-primary': { enabled: true, simulateLimit: true },
          'gemini-lite': { enabled: true, simulateLimit: true },
        },
      },
    }),
  });
  const chatJson = await chatRes.json();
  assert.equal(chatRes.status, 502);
  assert.equal(chatJson.error, true);
  assert.equal(chatJson.failoverTrail[0].reason, 'simulated rate limit');
  assert.equal(chatJson.failoverTrail[1].reason, 'simulated rate limit');

  console.log('ALL VERIFICATION CHECKS PASSED!');
} finally {
  srv.kill();
}
