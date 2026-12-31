// Runs qpdf (WebAssembly) off the main thread. The page prepends qpdf.js to this file.
let qpdf, wasm, input, runs = 0, out = [], err = [];
const IN = '/in.pdf', OUT = '/out.pdf';

// Each run leaks a little inside qpdf and it fails after several hundred, so restart it regularly.
async function boot() {
  out = []; err = []; runs = 0;
  // This qpdf build ignores Emscripten's print and wasmBinary options. It binds console.log and
  // console.error once at start-up and loads its engine with fetch, so stand in for all three then.
  const { log, error } = console, realFetch = self.fetch;
  console.log = s => out.push(String(s)); console.error = s => err.push(String(s));
  self.fetch = async () => new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } });
  try { qpdf = await Module({ noInitialRun: true, locateFile: f => 'https://engine.invalid/' + f }); }
  finally { console.log = log; console.error = error; self.fetch = realFetch; }
  qpdf.FS.writeFile(IN, input, { canOwn: true });
}
function run(args) {
  out.length = err.length = 0;
  let code;
  try { code = qpdf.callMain(args); }
  catch (e) {
    if (typeof e?.status === 'number') code = e.status;
    else throw e;
  }
  if (code && code !== 3) { // 3 means success with warnings
    const text = err.join('\n');
    throw Object.assign(new Error(text), { kind: /invalid password/i.test(text) ? 'password' : 'damaged' });
  }
}
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

async function load({ buffer, password }) {
  input = new Uint8Array(buffer);
  await boot();
  count(password);
}
function count(password) {
  run(['--password=' + password, '--show-npages', IN]);
  postMessage({ type: 'loaded', pages: parseInt(out.join(''), 10) });
}

async function make(from, to, password) {
  if (++runs > 50) await boot();
  try { qpdf.FS.unlink(OUT); } catch {}
  run(['--empty', '--object-streams=generate', '--pages', IN, '--password=' + password, from + '-' + to, '--', OUT]);
  return qpdf.FS.stat(OUT).size;
}

async function split({ pages, maxPages, maxBytes, fileSize, password }) {
  let from = 1, perPage = fileSize / pages;
  while (from <= pages) {
    const limit = Math.min(maxPages || pages, pages - from + 1);
    let good = 0, bad = limit + 1, made = 0, size = 0;
    let n = maxBytes ? Math.min(limit, Math.max(1, Math.floor(maxBytes / perPage))) : limit;
    for (let tries = 1; ; tries++) {
      size = await make(from, from + n - 1, password); made = n;
      if (!maxBytes || size <= maxBytes) good = n; else bad = n;
      if (bad - good <= 1 || (good === n && size > maxBytes * 0.92)) break;
      // Guess from the measured size first, then fall back to halving.
      n = tries < 4 ? Math.floor(n * maxBytes / size * 0.97) : (good + bad) >> 1;
      n = Math.max(good + 1, Math.min(bad - 1, n));
    }
    const take = Math.max(1, good);
    if (made !== take) size = await make(from, from + take - 1, password);
    const data = qpdf.FS.readFile(OUT);
    perPage = size / take;
    postMessage({ type: 'part', from, to: from + take - 1, size, over: !!maxBytes && size > maxBytes, crc: crc32(data), data }, [data.buffer]);
    from += take;
  }
  try { qpdf.FS.unlink(OUT); } catch {}
  postMessage({ type: 'done' });
}

onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'init') wasm = m.wasm;
    if (m.type === 'load') await load(m);
    if (m.type === 'unlock') count(m.password);
    if (m.type === 'split') await split(m);
  } catch (e) { postMessage({ type: 'error', kind: e.kind || (e instanceof RangeError || /memory|OOM|allocation/i.test(e.message) ? 'memory' : 'unexpected'), detail: String(e.message).slice(0, 300) }); }
};
