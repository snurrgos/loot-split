/* What a button does, in plain words, when somebody points at it or reaches it with the keyboard.
   A button gets its words with `tip` in el(). A grey one says why it is grey. The box never lies over
   the button itself and never takes a click, and one switch turns it all off. */
'use strict';
const tips = (() => {
  const box = el('div', { id: 'tip', role: 'tooltip', hidden: true }); document.body.append(box);
  let on = true, over = null, shown = null, hush = null, timer = 0, x = -1, y = -1, keys = false;
  const inside = b => { const r = b.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  /* a grey button hears no mouse at all (base.css lets it through), so it is found by where it is */
  const find = t => t && t.closest && (t.closest('[data-tip]') || [...t.querySelectorAll(':disabled[data-tip]')].find(inside)) || null;
  function hide() { clearTimeout(timer); timer = 0; box.hidden = true; if (shown) shown.removeAttribute('aria-describedby'); shown = null; }
  function place() {
    const r = shown.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, gap = 8, W = document.documentElement.clientWidth;
    const top = r.top - h - gap >= 4 ? r.top - h - gap : r.bottom + gap;
    box.style.left = Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w / 2)) + 'px'; box.style.top = top + 'px';
  }
  function show(b) { hide(); if (!on || !b.isConnected) return; shown = b; box.textContent = b.dataset.tip; box.hidden = false; b.setAttribute('aria-describedby', 'tip'); place(); }
  function point(b, wait) { if (b === over) return; over = b; if (b !== hush) hush = null; const soon = !!shown; hide(); if (b && b !== hush && on) timer = setTimeout(() => show(b), soon ? 80 : wait); }
  addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; x = e.clientX; y = e.clientY; keys = false; point(find(e.target), 450); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { x = y = -1; point(null); });
  /* once pressed it is out of the way until the mouse has been somewhere else */
  addEventListener('pointerdown', () => { hush = over; hide(); }, true);
  addEventListener('focusin', e => { if (e.target.matches(':focus-visible') && !(e.target.matches('input[type=text]'))) { keys = true; point(find(e.target), 450); } });
  addEventListener('focusout', () => { if (keys) point(null); });
  addEventListener('keydown', e => { if (e.key === 'Escape') { hush = over; hide(); } });
  addEventListener('scroll', () => { if (shown) place(); }, { passive: true, capture: true });
  /* the page draws itself again while somebody reads: go on with the same button, now a new one */
  setInterval(() => {
    if (!over || (over.isConnected && (!shown || box.textContent === shown.dataset.tip))) return;
    const was = over, b = keys ? find(document.activeElement) : x < 0 ? null : find(document.elementFromPoint(x, y)), open = !!shown;
    if (b && b.dataset.k === was.dataset.k) { over = b; if (hush === was) hush = b; if (open) show(b); else if (!hush) { clearTimeout(timer); timer = setTimeout(() => show(b), 450); } } else { over = null; hide(); point(b, 450); }
  }, 200);
  return { set(v) { on = !!v; if (!on) hide(); } };
})();
