// Imports the research document (AI-Ecosystem-Research.md, JSON lines inside ```jsonl blocks) into
// public/data/registry/research.json. Usage: node scripts/research.mjs <path to the document>
// Records are untrusted input: schema, sources, text and links are validated; "Unknown" is dropped, never filled in.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public/data/registry');
const doc = readFileSync(process.argv[2], 'utf8');
const dataset = JSON.parse(readFileSync(join(root, 'src/data/dataset.json'), 'utf8')).entries;

const text = (s, n = 300) => {
  if (Array.isArray(s)) s = s.join('; ');
  else if (s && typeof s === 'object') s = Object.entries(s).filter(([, v]) => v && v !== 'Unknown').map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('; ');
  const t = String(s ?? '').normalize('NFKC').replace(/[\p{C}\p{DI}]+/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!t || /^(unknown|n\/a|none|not stated|unavailable)\.?$/i.test(t)) return undefined;
  return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…';
};
const link = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && x.href.length < 400 ? x.href : undefined; } catch { return undefined; } };
const tidy = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const lines = [];
for (const m of doc.matchAll(/^```jsonl\n([\s\S]*?)^```/gm)) lines.push(...m[1].split('\n').filter(Boolean));
const records = [], relations = [], stats = { lines: lines.length, bad: 0, noSource: 0, duplicate: 0, registry: {}, relationsDropped: 0 };
const ids = new Set();
for (const line of lines) {
  let r;
  try { r = JSON.parse(line); } catch { stats.bad++; continue; }
  if (r.from && r.to) { relations.push(r); continue; }
  if (typeof r.id !== 'string' || !/^[a-z]+:[^\s<>"]{1,200}$/i.test(r.id) || !text(r.name) || !text(r.category, 20)) { stats.bad++; continue; }
  if (r.status !== 'curated') { stats.registry[r.category] = (stats.registry[r.category] ?? 0) + 1; continue; }
  const sources = (r.sources ?? []).map((s) => tidy({ url: link(s?.url), what: text(s?.support, 160) })).filter((s) => s.url);
  if (!sources.length || !text(r.description)) { stats.noSource++; continue; }
  if (ids.has(r.id)) { stats.duplicate++; continue; }
  ids.add(r.id);
  const entry = dataset.find((e) => norm(e.name) === norm(r.name));
  records.push(tidy({
    id: r.id, n: text(r.name, 80), cat: text(r.category, 20), sub: text(r.subcategory, 60), by: text(r.provider, 60), d: text(r.description, 400),
    site: link(r.website), docs: link(r.docs), repo: link(r.repository), lic: text(r.license, 120), install: text(r.install, 400),
    avail: text(r.availability, 300), price: text(r.pricing, 300), specs: text(r.specs, 400), limits: text(r.limitations, 400), ver: text(r.latestVersion, 60),
    at: /^\d{4}-\d{2}-\d{2}$/.test(r.verified ?? '') ? r.verified : undefined, src: sources.slice(0, 5), entry: entry?.id,
  }));
}
const known = new Set(records.map((r) => r.id));
const links = [];
for (const r of relations) {
  const source = link(r.source);
  if (!known.has(r.from) || !known.has(r.to) || r.from === r.to || !source) { stats.relationsDropped++; continue; }
  const scope = String(r.kind).toLowerCase();
  const evidence = scope === 'conditional' || scope === 'possible' ? scope : 'documented';
  links.push(tidy({ a: r.from, b: r.to, note: text(r.evidence, 160), ev: evidence, src: source }));
}
records.sort((a, b) => a.cat.localeCompare(b.cat) || a.n.localeCompare(b.n));
if (records.length < 100) throw new Error(`Only ${records.length} records parsed; the document or its format changed.`);
writeFileSync(join(out, 'research.json'), JSON.stringify({ records, links }));
const metaFile = join(out, 'meta.json');
const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
meta.sources.research = { count: records.length, fetched: records.map((r) => r.at).filter(Boolean).sort().at(-1), label: 'Hiprex Labs ecosystem research', documentSha256: createHash('sha256').update(doc).digest('hex').slice(0, 16) };
writeFileSync(metaFile, JSON.stringify(meta));
const byCat = records.reduce((b, r) => ({ ...b, [r.cat]: (b[r.cat] ?? 0) + 1 }), {});
console.log(JSON.stringify({ ...stats, imported: records.length, byCat, links: links.length, matchDirectory: records.filter((r) => r.entry).length }));
