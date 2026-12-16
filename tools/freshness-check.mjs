#!/usr/bin/env node
// Weekly drift report for the published dataset (Node 22, no dependencies). It reads the data and never edits it.
// Usage: node freshness-check.mjs <dataset.json> [--out report.md] [--limit N]
// GITHUB_TOKEN, if set, is sent only to https://api.github.com.
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args.splice(i, 2)[1];
};
const out = option('--out');
const limitArg = option('--limit');
const limit = limitArg === null ? Infinity : Number(limitArg);
const file = args[0];
if (!file || !(limit > 0)) {
  console.error('usage: freshness-check.mjs <dataset.json> [--out report.md] [--limit N]');
  process.exit(2);
}

const data = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(data.entries) || !data.entries.length) {
  console.error('dataset has no entries');
  process.exit(2);
}
const entries = data.entries.slice(0, limit);
const token = process.env.GITHUB_TOKEN;
const UA = 'patchbay-freshness-check';
const STAR_DRIFT = 0.1;
const OLD_DAYS = 90;

// dataset and API text is untrusted in a Markdown issue: keep it inside code spans so nothing links or mentions
const code = (s) => `\`${String(s).replace(/[`\r\n|]+/g, ' ').slice(0, 200)}\``;
const link = (u) => `<${encodeURI(decodeURI(u)).replace(/[<>]/g, '')}>`;

async function request(url, method = 'GET') {
  const u = new URL(url);
  const headers = { 'user-agent': UA, accept: '*/*' };
  if (u.protocol === 'https:' && u.host === 'api.github.com') {
    headers.accept = 'application/vnd.github+json';
    if (token) headers.authorization = `Bearer ${token}`;
  }
  return fetch(u, { method, headers, redirect: 'follow', signal: AbortSignal.timeout(15000) });
}

async function pool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

// ---- source URLs ------------------------------------------------------------
const sources = new Map(); // url -> Set of entry ids
for (const e of entries) {
  for (const url of [...e.facts.map((f) => f.source), ...(e.relations ?? []).map((r) => r.source), ...(e.sources ?? [])]) {
    if (typeof url !== 'string' || !url.startsWith('https://')) continue;
    if (!sources.has(url)) sources.set(url, new Set());
    sources.get(url).add(e.id);
  }
}
const broken = [];
const unverified = [];
await pool([...sources.keys()], 6, async (url) => {
  try {
    let res = await request(url, 'HEAD');
    if (!res.ok) {
      res = await request(url);
      await res.body?.cancel();
    }
    if (res.ok) return;
    (res.status === 404 || res.status === 410 ? broken : unverified).push({ url, why: `HTTP ${res.status}` });
  } catch (error) {
    unverified.push({ url, why: error.cause?.code ?? error.name });
  }
});

// ---- GitHub releases and stars ----------------------------------------------
const repoOf = (e) => e.links?.repo?.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/)?.slice(1).join('/');
const parseStars = (v) => {
  const m = String(v).replace(/,/g, '').match(/^\s*([\d.]+)\s*([kKmM])?/);
  return m ? Number(m[1]) * ({ k: 1e3, m: 1e6 }[m[2]?.toLowerCase()] ?? 1) : null;
};
const releases = [];
const stars = [];
const apiErrors = [];
let compared = 0;
async function api(path) {
  const res = await request(`https://api.github.com/repos/${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
await pool(entries.filter(repoOf), 4, async (e) => {
  const repo = repoOf(e);
  const version = e.facts.find((f) => f.key === 'latest_version' && f.value !== null);
  const star = e.facts.find((f) => f.key === 'github_stars' && f.value !== null);
  if (!version && !star) return;
  compared++;
  try {
    if (version) {
      const latest = await api(`${repo}/releases/latest`);
      const tag = latest?.tag_name;
      if (tag && !String(version.value).includes(tag.replace(/^v(?=\d)/, ''))) releases.push({ e, repo, recorded: version.value, tag, asOf: version.asOf });
    }
    if (star) {
      const info = await api(repo);
      const recorded = parseStars(star.value);
      const now = info?.stargazers_count;
      if (!info) apiErrors.push({ repo, why: 'repository not found' });
      else if (recorded && Number.isFinite(now) && Math.abs(now - recorded) / recorded > STAR_DRIFT) stars.push({ e, repo, recorded: star.value, now, asOf: star.asOf });
    }
  } catch (error) {
    apiErrors.push({ repo, why: error.message });
  }
});

// ---- report -----------------------------------------------------------------
const today = new Date().toISOString().slice(0, 10);
const dates = entries.flatMap((e) => e.facts.map((f) => f.asOf)).filter(Boolean).sort();
const old = entries.flatMap((e) => e.facts).filter((f) => f.asOf && (Date.now() - Date.parse(f.asOf)) / 86400000 > OLD_DAYS).length;
const byUrl = (a, b) => a.url.localeCompare(b.url);
const byRepo = (a, b) => a.repo.localeCompare(b.repo);
const section = (title, rows) => [`## ${title} (${rows.length})`, '', ...(rows.length ? rows : ['None.']), ''];
const report = [
  `# Freshness report, ${today}`,
  '',
  'Automated check. No data was edited, and nothing here counts as a fact being re-verified.',
  '',
  `Checked ${entries.length} of ${data.entries.length} entries: ${sources.size} source URLs and ${compared} GitHub repositories.`,
  `Recorded check dates run from ${dates[0] ?? 'unknown'} to ${dates.at(-1) ?? 'unknown'}; ${old} fields are over ${OLD_DAYS} days old.`,
  '',
  ...section('Sources that are gone (404 or 410)', broken.sort(byUrl).map((b) => `- ${link(b.url)} ${b.why}; used by ${[...sources.get(b.url)].map(code).join(', ')}`)),
  ...section('GitHub latest release differs from the record', releases.sort(byRepo).map((r) => `- ${code(r.e.id)} (${code(r.repo)}): latest tag ${code(r.tag)}, recorded ${code(r.recorded)} on ${code(r.asOf)}`)),
  ...section(`GitHub stars moved by more than ${STAR_DRIFT * 100}%`, stars.sort(byRepo).map((s) => `- ${code(s.e.id)} (${code(s.repo)}): now ${s.now}, recorded ${code(s.recorded)} on ${code(s.asOf)}`)),
  ...section('Sources that could not be checked (blocked, rate limited or timed out)', unverified.sort(byUrl).map((b) => `- ${link(b.url)} ${code(b.why)}`)),
  ...section('GitHub lookups that failed', apiErrors.sort(byRepo).map((a) => `- ${code(a.repo)}: ${code(a.why)}`)),
  'A release in a repository with several packages can differ from the recorded package version without the record being wrong. Read the source before changing data.',
  '',
].join('\n');

const MAX = 60000; // GitHub issue bodies are capped at 65536 characters
const body = report.length > MAX ? `${report.slice(0, report.lastIndexOf('\n', MAX))}\n\nReport truncated; see the workflow log.\n` : report;
if (out) writeFileSync(out, body);
console.log(report);
