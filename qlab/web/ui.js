// Shared UI kit — escaping, command palette, shortcut sheet. No deps.

export function esc(s) {   // safe in text and in quoted attributes
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------- palette
// Subsequence match; runs and word starts score higher.
function score(q, text) {
  const t = text.toLowerCase();
  let s = 0, at = -1, run = 0;
  for (const ch of q) {
    const i = t.indexOf(ch, at + 1);
    if (i < 0) return -1;
    run = i === at + 1 ? run + 1 : 0;
    s += 1 + run * 2 + (i === 0 || /[\s\-_:/]/.test(t[i - 1]) ? 4 : 0);
    at = i;
  }
  return s - t.length * 0.02;
}

let paletteOpen = false;
export async function palette(getItems, hint = 'jump to…') {
  if (paletteOpen || document.querySelector('.ovl')) return;
  paletteOpen = true;
  const back = document.activeElement;
  const w = document.createElement('div');
  w.className = 'kpal-wrap';
  w.innerHTML = `<div class="kpal" role="dialog" aria-label="command palette">
    <div class="kpal-in"><span>⟩</span><input placeholder="${esc(hint)}" spellcheck="false" autocomplete="off" aria-label="command"></div>
    <div class="kpal-list" role="listbox"></div>
    <div class="kpal-foot"><kbd>↑↓</kbd> move <kbd>enter</kbd> go <kbd>esc</kbd> close</div></div>`;
  document.body.appendChild(w);
  const inp = w.querySelector('input'), list = w.querySelector('.kpal-list');
  let items = [], hits = [], cur = 0;
  const close = () => { paletteOpen = false; w.remove(); back?.focus?.(); };
  const go = i => { const h = hits[i]; if (h) { close(); h.run(); } };
  const mark = () => {
    list.querySelectorAll('.kpal-row').forEach((r, i) => r.classList.toggle('sel', i === cur));
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const paint = () => {
    const q = inp.value.trim().toLowerCase().replace(/\s+/g, '');
    hits = q ? items.map(it => [score(q, it.label), it]).filter(x => x[0] >= 0)
      .sort((a, b) => b[0] - a[0]).map(x => x[1]) : items;
    hits = hits.slice(0, 60); cur = 0;
    list.innerHTML = hits.map((h, i) => `<div class="kpal-row" role="option" data-i="${i}"><i>${h.icon || ''}</i><span>${esc(h.label)}</span><em>${esc(h.hint || '')}</em></div>`).join('')
      || '<div class="kpal-none">nothing matches</div>';
    mark();
  };
  inp.oninput = paint;
  inp.onkeydown = e => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) cur = Math.min(cur + 1, hits.length - 1);
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) cur = Math.max(cur - 1, 0);
    else if (e.key === 'Enter') { e.stopPropagation(); return go(cur); }
    else return;
    e.preventDefault(); e.stopPropagation(); mark();
  };
  w.onpointerdown = e => { if (e.target === w) close(); };
  list.onclick = e => { const r = e.target.closest('.kpal-row'); if (r) go(+r.dataset.i); };
  list.onpointermove = e => { const r = e.target.closest('.kpal-row'); if (r && +r.dataset.i !== cur) { cur = +r.dataset.i; mark(); } };
  inp.focus();
  items = await getItems();
  if (paletteOpen) paint();
}

// ---------------------------------------------------------------- shortcuts
export const typing = e => !!e.target.closest?.('input,textarea,select,[contenteditable]');
export const covered = () => !!document.querySelector('.ovl,.kpal-wrap');

// keys: [['ctrl k', 'what it does'] | null (separator), …]
export function helpSheet(keys) {
  if (covered()) return;
  const w = document.createElement('div');
  w.className = 'ovl';
  w.innerHTML = `<div class="dlg keys" role="dialog" aria-label="keyboard shortcuts"><div class="dlg-t">keyboard</div>${keys.map(k => k
    ? `<div class="krow"><span>${k[0].split(' ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ')}</span><em>${esc(k[1])}</em></div>` : '<hr>').join('')}</div>`;
  const close = () => { w.remove(); document.removeEventListener('keydown', kd, true); };
  const kd = e => { if (['Escape', '?', 'Enter'].includes(e.key)) { e.stopPropagation(); e.preventDefault(); close(); } };
  document.addEventListener('keydown', kd, true);
  w.onclick = close;
  document.body.appendChild(w);
}
