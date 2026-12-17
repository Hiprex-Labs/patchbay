// Imports public registries into public/data/registry/*.json. These are automatically collected records, kept apart from the
// hand-checked entries in src/data/dataset.json and never marked as verified.
//   node scripts/registry.mjs            fetch, validate, write, and print a change report
//   node scripts/registry.mjs --check    same, but write only the report (reports/registry-changes.md)
// A source that fails, shrinks by more than 30% or returns invalid data keeps its last good file.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, process.env.REGISTRY_DIR || 'public/data/registry');
const check = process.argv.includes('--check');
const today = new Date().toISOString().slice(0, 10);
mkdirSync(out, { recursive: true });
mkdirSync(join(root, 'reports'), { recursive: true });

async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'patchbay-registry', Accept: 'application/json' }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.json();
    } catch (e) {
      if (i >= 3) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * (i + 1)));
    }
  }
}
// Every text is untrusted: plain characters only, one line, limited length. URLs must be https.
const text = (s, n = 170) => {
  const t = String(s ?? '').normalize('NFKC').replace(/[\p{C}\p{DI}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
};
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && x.href.length < 300 ? x.href : undefined; } catch { return undefined; } };
const price = (n) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 10000 ? Math.round(n * 1e6) / 1e6 : undefined);
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));

// ---- models with per-provider prices: models.dev (MIT) --------------------------------------------------------------
// model makers whose own listing is the reference for name, limits and price
const LABS = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', xai: 'xAI', mistral: 'Mistral AI', deepseek: 'DeepSeek', alibaba: 'Alibaba Cloud', moonshotai: 'Moonshot AI', zai: 'Z.ai (Zhipu AI)', zhipuai: 'Z.ai (Zhipu AI)', minimax: 'MiniMax', cohere: 'Cohere', perplexity: 'Perplexity', xiaomi: 'Xiaomi', inception: 'Inception', morph: 'Morph', stepfun: 'StepFun', llama: 'Meta', nvidia: 'NVIDIA', 'amazon-bedrock': 'Amazon', upstage: 'Upstage', v0: 'Vercel' };
const PREFIX = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', 'x-ai': 'xAI', mistralai: 'Mistral AI', deepseek: 'DeepSeek', qwen: 'Alibaba Cloud', moonshotai: 'Moonshot AI', 'z-ai': 'Z.ai (Zhipu AI)', minimax: 'MiniMax', cohere: 'Cohere', perplexity: 'Perplexity', 'meta-llama': 'Meta', nvidia: 'NVIDIA', amazon: 'Amazon', microsoft: 'Microsoft', 'ibm-granite': 'IBM', ai21: 'AI21', nousresearch: 'Nous Research', 'arcee-ai': 'Arcee AI', tencent: 'Tencent', baidu: 'Baidu', 'bytedance-seed': 'ByteDance', bytedance: 'ByteDance', liquid: 'Liquid AI', allenai: 'Ai2', inception: 'Inception', stepfun: 'StepFun', writer: 'Writer', upstage: 'Upstage', xiaomi: 'Xiaomi', inclusionai: 'inclusionAI', morph: 'Morph', relace: 'Relace', thudm: 'Z.ai (Zhipu AI)' };
const bare = (id) => id.toLowerCase().split('/').pop().replace(/:(free|thinking|beta|extended|nitro)$/, '').replace(/[._]/g, '-');
async function models() {
  const md = await get('https://models.dev/api.json');
  const byKey = new Map();
  const add = (maker, m, provider) => {
    const key = bare(m.id);
    if (!key || /:free$/.test(m.id) || byKey.has(key)) return;
    const cost = m.cost ?? {};
    byKey.set(key, tidy({
      id: key, n: text(m.name, 70), by: maker, d: text(m.description, 150), rel: /^\d{4}-\d{2}(-\d{2})?$/.test(m.release_date ?? '') ? m.release_date : undefined,
      ctx: m.limit?.context > 0 ? m.limit.context : undefined, max: m.limit?.output > 0 ? m.limit.output : undefined,
      i: (m.modalities?.input ?? []).map((x) => text(x, 10)), o: (m.modalities?.output ?? []).map((x) => text(x, 10)),
      r: m.reasoning ? 1 : undefined, t: m.tool_call ? 1 : undefined, w: m.open_weights ? 1 : undefined, old: m.status === 'deprecated' ? 1 : undefined,
      in: price(cost.input), out: price(cost.output), c: price(cost.cache_read), cw: price(cost.cache_write), src: provider,
    }));
  };
  for (const [pid, maker] of Object.entries(LABS)) for (const m of Object.values(md[pid]?.models ?? {})) {
    if (pid === 'amazon-bedrock' && !/^amazon\.|nova/i.test(m.id)) continue;
    if (pid === 'nvidia' && !/nemotron|^nvidia\//i.test(m.id)) continue;
    add(maker, m, pid);
  }
  for (const m of Object.values(md.openrouter?.models ?? {})) {
    const maker = PREFIX[m.id.split('/')[0].toLowerCase()];
    if (maker) add(maker, m, 'openrouter');
  }
  const providers = {}, offers = {};
  for (const p of Object.values(md)) {
    providers[p.id] = tidy({ n: text(p.name, 50), doc: link(p.doc) });
    for (const m of Object.values(p.models ?? {})) {
      const key = bare(m.id), inp = price(m.cost?.input), outp = price(m.cost?.output);
      // a price of exactly zero for both means a free or unpriced listing, which is not a comparable price
      if (!byKey.has(key) || inp === undefined || outp === undefined || (!inp && !outp) || /:free$/.test(m.id)) continue;
      (offers[key] ??= {})[p.id] ??= [inp, outp, price(m.cost.cache_read) ?? null, m.limit?.context ?? null];
    }
  }
  const rows = [...byKey.values()].filter((m) => m.n && (m.ctx || m.in !== undefined)).map((m) => ({ ...m, hosts: Object.keys(offers[m.id] ?? {}).length || undefined })).map(tidy)
    .sort((a, b) => (b.rel ?? '').localeCompare(a.rel ?? '') || a.n.localeCompare(b.n));
  const keep = new Set(rows.map((r) => r.id));
  const used = new Set(rows.map((r) => r.src));
  const trimmed = Object.fromEntries(Object.entries(offers).filter(([k]) => keep.has(k)).map(([k, v]) => [k, Object.entries(v).sort((a, b) => a[1][0] + a[1][1] - b[1][0] - b[1][1]).map(([p, x]) => [p, ...x])]));
  for (const list of Object.values(trimmed)) for (const [p] of list) used.add(p);
  save('offers', { providers: Object.fromEntries(Object.entries(providers).filter(([p]) => used.has(p))), offers: trimmed }, Object.keys(trimmed).length);
  return rows;
}

// ---- MCP servers: the official registry. Only servers you can install from a package and whose source is public. ------
async function mcp() {
  const rows = new Map();
  let cursor = '', seen = 0;
  for (let page = 0; page < 1200; page++) {
    const r = await get(`https://registry.modelcontextprotocol.io/v0/servers?version=latest&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    for (const { server: s, _meta } of r.servers) {
      seen++;
      const meta = _meta?.['io.modelcontextprotocol.registry/official'] ?? {};
      const repo = link(s.repository?.url);
      const pk = (s.packages ?? []).filter((p) => ['npm', 'pypi', 'oci', 'nuget', 'mcpb', 'cargo'].includes(p.registryType) && /^[\w@][\w@./:+-]{0,200}$/.test(p.identifier ?? ''));
      if (meta.status !== 'active' || !repo || !pk.length || !/^[\w.-]+\/[\w.-]+$/.test(s.name) || !text(s.description)) continue;
      const env = pk[0].environmentVariables ?? [];
      rows.set(s.name, tidy({
        id: s.name, n: text(s.title || s.name.split('/')[1], 70), d: text(s.description), v: text(s.version, 20), up: meta.updatedAt?.slice(0, 10),
        pk: pk[0].registryType, pi: pk[0].identifier, tr: text(pk[0].transport?.type, 20), repo, remote: s.remotes?.length ? 1 : undefined,
        key: env.some((e) => e.isSecret) ? 1 : undefined, req: env.filter((e) => e.isRequired).length || undefined,
      }));
    }
    cursor = r.metadata?.nextCursor ?? '';
    if (!cursor) break;
  }
  scanned.mcp = seen;
  // one project sometimes publishes many near-identical servers: keep at most three per repository
  const per = {};
  return [...rows.values()].sort((a, b) => (b.up ?? '').localeCompare(a.up ?? '')).filter((r) => (per[r.repo] = (per[r.repo] ?? 0) + 1) <= 3).slice(0, 8000);
}

// ---- Claude Code plugins: Anthropic's official marketplace file --------------------------------------------------------
async function plugins() {
  const m = await get('https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/.claude-plugin/marketplace.json');
  return (m.plugins ?? []).filter((p) => /^[\w.-]{1,80}$/.test(p.name) && text(p.description)).map((p) => tidy({
    id: p.name, n: text(p.name, 60), d: text(p.description), by: text(p.author?.name, 50), cat: text(p.category, 30).toLowerCase(),
    url: link(p.homepage) ?? link(String(p.source?.url ?? '').replace(/\.git$/, '')) ?? `https://github.com/anthropics/claude-plugins-official/tree/main/plugins/${p.name}`,
  })).sort((a, b) => a.n.localeCompare(b.n));
}

// ---- open models for images, audio, video and search: Hugging Face, the most downloaded per task ------------------------
const TASKS = { 'text-to-image': 'Image generation', 'image-to-image': 'Image editing', 'text-to-video': 'Video generation', 'image-to-video': 'Video generation', 'text-to-speech': 'Speech generation', 'automatic-speech-recognition': 'Speech recognition', 'text-to-audio': 'Audio generation', 'feature-extraction': 'Embeddings', 'sentence-similarity': 'Embeddings', 'text-ranking': 'Reranking', 'image-text-to-text': 'Vision and text', 'text-generation': 'Text generation' };
async function open() {
  const rows = new Map();
  for (const [task, label] of Object.entries(TASKS)) {
    for (const m of await get(`https://huggingface.co/api/models?pipeline_tag=${task}&sort=downloads&direction=-1&limit=60`)) {
      if (m.private || !/^[\w.-]+\/[\w.-]+$/.test(m.id) || rows.has(m.id)) continue;
      const lic = m.tags?.find((t) => t.startsWith('license:'))?.slice(8);
      rows.set(m.id, tidy({ id: m.id, n: m.id.split('/')[1], by: m.id.split('/')[0], cat: label, lic: text(lic, 30), dl: m.downloads, likes: m.likes, gated: m.gated ? 1 : undefined, rel: m.createdAt?.slice(0, 10) }));
    }
  }
  return [...rows.values()].sort((a, b) => b.dl - a.dl);
}

const scanned = {}, report = [], meta = { sources: {} };
const metaFile = join(out, 'meta.json');
const before = existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : { sources: {} };
function save(name, value, count) {
  const file = join(out, name + '.json');
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  const was = before.sources[name]?.count ?? 0;
  if (!count || count < was * 0.7) throw new Error(`${name}: ${count} records after ${was}; kept the last good file`);
  if (Array.isArray(value) && Array.isArray(old)) {
    const a = new Map(old.map((r) => [r.id, r])), b = new Map(value.map((r) => [r.id, r]));
    const added = value.filter((r) => !a.has(r.id)), gone = old.filter((r) => !b.has(r.id));
    const priced = value.filter((r) => a.has(r.id) && (a.get(r.id).in !== r.in || a.get(r.id).out !== r.out || a.get(r.id).c !== r.c));
    report.push(`## ${name}`, '', `${value.length} records, ${added.length} new, ${gone.length} gone, ${priced.length} price changes`, '');
    for (const r of priced.slice(0, 60)) { const o = a.get(r.id); report.push(`- PRICE ${r.n}: input ${o.in ?? '?'} to ${r.in ?? '?'}, output ${o.out ?? '?'} to ${r.out ?? '?'}, cached ${o.c ?? '?'} to ${r.c ?? '?'} (USD per 1M)`); }
    for (const r of added.slice(0, 40)) report.push(`- NEW ${r.id}`);
    for (const r of gone.slice(0, 40)) report.push(`- GONE ${r.id}`);
    report.push('');
  }
  if (!check) writeFileSync(file, JSON.stringify(value));
  meta.sources[name] = { count, fetched: today };
}
const SOURCES = [
  ['models', models, 'models.dev', 'https://models.dev'],
  ['mcp', mcp, 'Official MCP Registry', 'https://registry.modelcontextprotocol.io'],
  ['plugins', plugins, 'Claude Code official plugin marketplace', 'https://github.com/anthropics/claude-plugins-official'],
  ['open', open, 'Hugging Face Hub', 'https://huggingface.co/models'],
];
let failed = 0;
for (const [name, run, label, url] of SOURCES) {
  try {
    const rows = await run();
    save(name, rows, rows.length);
  } catch (e) {
    failed++;
    report.push(`## ${name}`, '', `NOT UPDATED: ${e.message}`, '');
    if (before.sources[name]) meta.sources[name] = before.sources[name];
  }
  if (meta.sources[name]) Object.assign(meta.sources[name], { label, url, ...(scanned[name] ? { scanned: scanned[name] } : {}) });
  console.log(name, meta.sources[name] ?? 'missing');
}
if (!check) writeFileSync(metaFile, JSON.stringify(meta));
writeFileSync(join(root, 'reports/registry-changes.md'), `# Registry update ${today}\n\nAutomatically collected. Review price changes before copying any into the checked dataset.\n\n${report.join('\n')}\n`);
process.exit(failed === SOURCES.length ? 1 : 0);
