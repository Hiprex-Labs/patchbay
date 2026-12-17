// Old address: sends the data to the new one, only to that exact origin and only after the visitor agrees.
(function () {
  const { newOrigin } = window.PB_MOVE;
  const { ITEMS, clean } = window.PBCore;
  const $ = (id) => document.getElementById(id);
  const say = (t) => { $('status').textContent = t; };
  $('new').href = `${newOrigin}/move/`;
  if (!window.opener) {
    say('To move your data, start from the new address.');
    return;
  }

  // only the listed keys are ever read: this origin is shared with other Hiprex Labs sites
  const read = () => {
    const raw = {};
    try {
      for (const key of Object.keys(ITEMS)) {
        const v = localStorage.getItem(key);
        if (v !== null) raw[key] = v;
      }
    } catch {
      /* storage blocked */
    }
    return clean(raw);
  };

  let nonce = '';
  addEventListener('message', (e) => {
    if (e.origin !== newOrigin || e.source !== window.opener || !e.data) return;
    if (e.data.type === 'patchbay-move:request' && typeof e.data.nonce === 'string') {
      nonce = e.data.nonce;
      ask();
    } else if (e.data.type === 'patchbay-move:done' && nonce && e.data.nonce === nonce) {
      try { localStorage.setItem('patchbay.moveDone', '1'); } catch { /* ignore */ }
      say('Done. You can close this window.');
      $('close').textContent = 'Close';
    }
  });

  function ask() {
    const data = read();
    const keys = Object.keys(data);
    $('close').hidden = false;
    if (!keys.length) return say('There is nothing saved here to move.');
    say(`Send the following to ${newOrigin}? Your data here is not changed.`);
    $('items').replaceChildren(...keys.map((key) => {
      const li = document.createElement('li');
      if (!ITEMS[key].secret) li.textContent = ITEMS[key].label;
      else {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.id = 'secret';
        const l = document.createElement('label');
        l.append(box, 'Also move my reviewer sign-in, so I stay signed in. Only on a device that is yours.');
        li.append(l);
      }
      return li;
    }));
    $('send').hidden = false;
  }

  $('send').addEventListener('click', () => {
    const data = read();
    if (!$('secret')?.checked) for (const key of Object.keys(data)) if (ITEMS[key].secret) delete data[key];
    window.opener.postMessage({ type: 'patchbay-move:data', version: 1, nonce, data }, newOrigin);
    $('send').hidden = true;
    $('items').replaceChildren();
    say('Sent. Finish in the other window.');
  });
  $('close').addEventListener('click', () => window.close());

  window.opener.postMessage({ type: 'patchbay-move:ready' }, newOrigin);
})();
