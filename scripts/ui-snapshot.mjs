// Screenshot the homescreen into the UI journey log (docs/ui-journey/).
//
//   npm run ui:snapshot -- <label> [url]
//
// <label>  short kebab-case name for this UI version, e.g. motion-redesign
// [url]    page to capture; default http://localhost:3001 (the offline dev
//          server: no database, no Gemini key, so nothing reaches production)
//
// Optional: SNAP_DATE=YYYY-MM-DD to date an entry other than today.
// Saves <date>-<label>/mobile.png and desktop.png, then adds an entry to
// docs/ui-journey/README.md for you to describe.
//
// Drives your installed Chrome over the DevTools protocol (no packages), with
// real phone emulation, in a throwaway profile that never touches your own.

import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const [label, url = 'http://localhost:3001'] = process.argv.slice(2);
if (!label) {
  console.error('usage: npm run ui:snapshot -- <label> [url]');
  process.exit(1);
}
const date = process.env.SNAP_DATE ?? new Date().toLocaleDateString('en-CA');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rel = `docs/ui-journey/${date}-${label}`;
mkdirSync(join(root, rel), { recursive: true });

const VIEWS = [
  { name: 'mobile', width: 390, height: 844, scale: 2, mobile: true },
  { name: 'desktop', width: 1280, height: 800, scale: 1, mobile: false },
];

const profile = mkdtempSync(join(tmpdir(), 'ui-snapshot-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    target = await fetch(`http://127.0.0.1:${PORT}/json/list`)
      .then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined);
  }
  if (!target) throw new Error('Chrome did not start');

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  for (const v of VIEWS) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: v.width, height: v.height, deviceScaleFactor: v.scale, mobile: v.mobile,
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: v.mobile });
    await send('Page.navigate', { url });
    await sleep(3500); // let entrance animations finish
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(root, rel, `${v.name}.png`), Buffer.from(data, 'base64'));
    console.log(`saved ${rel}/${v.name}.png`);
  }
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}

appendFileSync(join(root, 'docs/ui-journey/README.md'), `
## ${date} · ${label}

_Describe what changed._

<img src="${date}-${label}/mobile.png" width="240" alt="Homescreen on a phone"> <img src="${date}-${label}/desktop.png" width="560" alt="Homescreen on a desktop">
`);
console.log('added entry to docs/ui-journey/README.md');
