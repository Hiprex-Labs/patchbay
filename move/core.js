// What may move between the old and new address, and the only shapes accepted for it. Used on both ends.
(function () {
  const json = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const ID = /^[\w@./:+-]{1,200}$/;
  const list = (max, re) => (s) => {
    const v = json(s);
    if (!Array.isArray(v)) return null;
    const ok = [...new Set(v.filter((x) => typeof x === 'string' && re.test(x)))].slice(0, max);
    return ok.length ? JSON.stringify(ok) : null;
  };
  const one = (values) => (s) => (values.includes(s) ? s : null);
  const hex = (s) => (/^[0-9a-f]{64}$/.test(s) ? s : null);

  const ITEMS = {
    'patchbay.rig': { label: 'Your rig', check(s) {
      const v = json(s);
      if (!obj(v)) return null;
      const id = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
      const rig = { model: id(v.model), agent: id(v.agent), extras: Array.isArray(v.extras) ? v.extras.filter(id).slice(0, 14) : [] };
      return rig.model || rig.agent || rig.extras.length ? JSON.stringify(rig) : null;
    } },
    'patchbay.saved': { label: 'Saved items', max: 200, check: list(200, /^(entry|models|mcp|plugins|open|research):[\w@./:+-]{1,200}$/) },
    'patchbay.compare': { label: 'Compare selection', max: 4, check: list(4, ID) },
    'patchbay.benchExtra': { label: 'Extra Bench models', max: 12, check: list(12, /^[\w.:+-]{1,120}$/) },
    'patchbay.benchSort': { label: 'Bench sort order', check(s) {
      const v = json(s);
      return obj(v) && /^[A-Za-z]{1,30}$/.test(v.key) && (v.dir === 'asc' || v.dir === 'desc') ? JSON.stringify({ key: v.key, dir: v.dir }) : null;
    } },
    'patchbay.currency': { label: 'Currency', check: one(['USD', 'EUR']) },
    'patchbay.theme': { label: 'Light or dark theme', check: one(['light', 'dark']) },
    'patchbay.assistant': { label: 'Assistant answers', check(s) {
      const v = json(s);
      if (!obj(v)) return null;
      const ok = Object.entries(v).filter(([k, x]) => /^[A-Za-z]{1,30}$/.test(k) && (typeof x === 'boolean' || Number.isFinite(x) || (typeof x === 'string' && x.length <= 200))).slice(0, 20);
      return ok.length ? JSON.stringify(Object.fromEntries(ok)) : null;
    } },
    'hiprex-arena-voter': { label: 'Anonymous voting ID (keeps your votes yours, so you are not counted twice)', check: hex },
    // a sign-in secret: only sent when the visitor ticks it
    'hiprex-arena-reviewer': { label: 'Reviewer sign-in', secret: true, check: hex },
  };

  /** Keeps known keys with valid values, in canonical form. Everything else is dropped. */
  function clean(data) {
    const out = {};
    if (!obj(data)) return out;
    for (const [key, item] of Object.entries(ITEMS)) {
      if (!Object.hasOwn(data, key) || typeof data[key] !== 'string' || data[key].length > 60000) continue;
      const v = item.check(data[key]);
      if (v !== null) out[key] = v;
    }
    return out;
  }

  /**
   * Compares incoming values with what this site already has. kind: new (nothing here), same, merge (a list:
   * items are added, none removed), conflict (replaced only if the visitor says so).
   */
  function plan(incoming, read) {
    return Object.entries(clean(incoming)).flatMap(([key, value]) => {
      const item = ITEMS[key];
      const raw = read(key);
      const here = typeof raw === 'string' ? item.check(raw) : null;
      if (here === null) return [{ key, kind: 'new', value }];
      if (here === value) return [{ key, kind: 'same', value }];
      if (!item.max) return [{ key, kind: 'conflict', value }];
      const merged = JSON.stringify([...new Set([...JSON.parse(here), ...JSON.parse(value)])].slice(0, item.max));
      return [{ key, kind: merged === here ? 'same' : 'merge', value: merged }];
    });
  }

  globalThis.PBCore = { ITEMS, clean, plan };
})();
