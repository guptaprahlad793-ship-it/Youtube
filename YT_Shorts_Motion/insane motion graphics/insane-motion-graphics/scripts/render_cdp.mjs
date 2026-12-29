#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const rawArgs = process.argv.slice(2);
const positional = [];
let WIDTH = 1920;
let HEIGHT = 1080;
let FPS = 60;
let JPEG_QUALITY = 95;
let START_SEC = 0;
let NO_AUDIO = false;

for (let i = 0; i < rawArgs.length; i++) {
  const a = rawArgs[i];
  if (a === '--width' && rawArgs[i + 1]) WIDTH = parseInt(rawArgs[++i], 10);
  else if (a === '--height' && rawArgs[i + 1]) HEIGHT = parseInt(rawArgs[++i], 10);
  else if (a === '--fps' && rawArgs[i + 1]) FPS = parseInt(rawArgs[++i], 10);
  else if (a === '--quality' && rawArgs[i + 1]) JPEG_QUALITY = parseInt(rawArgs[++i], 10);
  else if (a === '--start-sec' && rawArgs[i + 1]) START_SEC = parseFloat(rawArgs[++i]);
  else if (a === '--no-audio') NO_AUDIO = true;
  else if (a === '--portrait' || a === '--9x16') { WIDTH = 1080; HEIGHT = 1920; }
  else if (a.startsWith('--')) throw new Error(`Unknown flag: ${a}`);
  else positional.push(a);
}

const [sceneHtmlPath, audioWavPath, outMp4Path, durationArg, previewCsvArg] = positional;
if (!sceneHtmlPath || !audioWavPath || !outMp4Path || !durationArg) {
  console.error('Usage: node render_cdp.mjs <scene.html> <audio.wav> <output.mp4> <duration_sec> [preview_frames_csv] [--width 1080] [--height 1920] [--fps 60] [--portrait]');
  process.exit(1);
}

const DURATION = parseFloat(durationArg);
const TOTAL_FRAMES = Math.round(FPS * DURATION);
const PREVIEW_DIR = path.join(path.dirname(sceneHtmlPath), 'previews');
const USER_DATA = path.join(os.tmpdir(), `img_chrome_profile_${Date.now()}`);

const defaultPreviews = [0.14, 0.36, 0.58, 0.78, 0.94].map(r => Math.min(TOTAL_FRAMES - 1, Math.round(TOTAL_FRAMES * r)));
const PREVIEW_FRAMES = new Set(
  previewCsvArg
    ? previewCsvArg.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !Number.isNaN(n))
    : defaultPreviews
);

function findBrowser() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
      ]
    : process.platform === 'darwin'
    ? [
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'
      ]
    : [
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/usr/bin/microsoft-edge'
      ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error('No supported Chromium browser (Chrome/Edge) found.');
}

fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(USER_DATA, { recursive: true });
fs.mkdirSync(path.dirname(path.resolve(outMp4Path)), { recursive: true });

const absScene = path.resolve(sceneHtmlPath).replace(/\\/g, '/');
const SCENE_URL = absScene.startsWith('/') ? `file://${absScene}` : `file:///${absScene}`;
const PORT = 9250 + Math.floor(Math.random() * 140);
const BROWSER = findBrowser();

const chrome = spawn(BROWSER, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${USER_DATA}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  '--force-device-scale-factor=1',
  '--hide-scrollbars',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--disable-gpu-sandbox',
  '--no-sandbox',
  '--allow-file-access-from-files',
  'about:blank'
], { stdio: ['ignore', 'pipe', 'pipe'] });

async function waitForCDP() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find(t => t.type === 'page');
        if (page && page.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 150));
  }
  throw new Error(`Timed out connecting to Chrome CDP on 127.0.0.1:${PORT}`);
}

class CDPClient {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 1;
    this.pending = new Map();
    this.events = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.events.has(msg.method)) {
        const cbs = this.events.get(msg.method);
        this.events.delete(msg.method);
        cbs.forEach(cb => cb(msg.params));
      }
    });
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  once(method) {
    return new Promise(resolve => {
      if (!this.events.has(method)) this.events.set(method, []);
      this.events.get(method).push(resolve);
    });
  }
  close() { this.ws.close(); }
}

try {
  const wsUrl = await waitForCDP();
  const cdp = new CDPClient(wsUrl);
  await cdp.connect();

  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const runtimeErrors = [];
  cdp.ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      runtimeErrors.push(m.params?.exceptionDetails?.text || JSON.stringify(m.params));
    }
  });
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false
  });

  const loadDone = cdp.once('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: SCENE_URL });
  await loadDone;

  await cdp.send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });
  const fontInfo = await cdp.send('Runtime.evaluate', {
    expression: '[...document.fonts].filter(f => f.status === "loaded").map(f => `${f.family}:${f.weight}`).filter((v,i,a)=>a.indexOf(v)===i)',
    returnByValue: true
  });
  console.log(`Loaded fonts: ${(fontInfo.result?.value || []).join(', ') || '(system fallbacks)'}`);

  console.log(`Rendering ${TOTAL_FRAMES} frames (${WIDTH}x${HEIGHT} @ ${FPS}fps) -> ${outMp4Path}`);

  const ffArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(FPS),
    '-i', '-',
  ];
  if (!NO_AUDIO) ffArgs.push('-i', audioWavPath);
  ffArgs.push(
    '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '21',
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'high',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    '-movflags', '+faststart',
  );
  if (!NO_AUDIO) ffArgs.push('-c:a', 'aac', '-b:a', '256k', '-shortest');
  ffArgs.push(outMp4Path);
  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'pipe', 'pipe'] });

  let ffErr = '';
  ff.stderr.on('data', d => { ffErr += d.toString(); });

  const t0 = Date.now();
  let pIdx = 1;
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = START_SEC + f / FPS;
    await cdp.send('Runtime.evaluate', {
      expression: `window.renderAt(${t.toFixed(6)})`
    });
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: JPEG_QUALITY });
    const buf = Buffer.from(data, 'base64');

    if (PREVIEW_FRAMES.has(f)) {
      fs.writeFileSync(path.join(PREVIEW_DIR, `hero_${pIdx}_f${f}.jpg`), buf);
      pIdx++;
    }

    if (!ff.stdin.write(buf)) {
      await new Promise(r => ff.stdin.once('drain', r));
    }
    if (f % 120 === 0 || f === TOTAL_FRAMES - 1) {
      const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`Frame ${f + 1}/${TOTAL_FRAMES} (${elapsed}s)`);
    }
  }

  ff.stdin.end();
  const code = await new Promise(resolve => ff.on('close', resolve));
  cdp.close();
  if (code !== 0) throw new Error(`ffmpeg failed (${code}): ${ffErr.slice(-800)}`);
  if (runtimeErrors.length) console.warn(`WARNING: ${runtimeErrors.length} runtime error(s):\n${runtimeErrors.slice(0, 5).join('\n')}`);
  const stat = fs.statSync(outMp4Path);
  console.log(`SUCCESS! Rendered ${outMp4Path} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
  console.log(`PREVIEWS_DIR=${PREVIEW_DIR}`);
} finally {
  chrome.kill();
  try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch {}
}
