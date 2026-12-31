/* The overlay for OBS. The board, its words and its glow are a copy of the overlay on the stream it came from; the numbers
   come from this program only. What the stream has besides (chat reactions, guess the haul, jackpot) is not here. */
'use strict';
(function(){
  /* what the program sends is already added up. Here it gets the shape the board below was written for */
  function shape(s){
    var going = s.step === 'take' || s.step === 'done', nameOf = {}, split = null, t = { rows: [], latest: [], loose: [], value: 0 }, members = {}; s.people.forEach(function(p){ nameOf[p.key] = p.name; });
    s.people.forEach(function(p){ var v = going ? p.value : 0; t.rows.push({ key: p.key, name: p.name, share: p.share, items: going ? p.items : 0, value: v, host: !!(s.cut && s.cut.name === p.name) }); t.value += v; members[p.key] = { ready: p.ready }; });
    function late(a, b){ return b.ts - a.ts || (a.key < b.key ? 1 : -1); }
    if (going) { t.latest = s.takes.filter(function(x){ return nameOf[x.by]; }).sort(late); t.loose = s.loose.map(function(x){ return Object.assign({}, x, { by: '', ts: x.ts || 0 }); }).sort(late); }
    if (going && s.share) { split = { total: s.total, share: s.share, at: s.id + ' ' + s.total, fee: s.cut ? s.cut.n : 0, pct: s.cut ? s.cut.pct : 0, people: {} }; s.people.forEach(function(p){ if (!p.share) return; var owes = s.pay.filter(function(x){ return x.from === p.name; }); split.people[p.key] = { name: p.name, paid: owes.length > 0 && owes.every(function(x){ return x.done; }) }; }); }
    return { state: { id: s.id }, t: t, members: members, taking: going ? s.id : null, turn: s.step === 'done' ? { done: true } : s.turn, split: split, host: s.cut };
  }
  var splitAt = 0, L = { short: short }, cols = {}, seen = null, had = {}, hadOf = null, back = {}, runId = null, BIG = 500000,
      looseId = '', hadSplit = false, shownTotal = 0, timer = null, last = null;
  /* any size: the board is drawn for 1920 wide, or for 1080 wide on an upright picture, and grows or shrinks with the one OBS gives it */
  var zoom = 1;
  function fit(){ var tall = innerHeight > innerWidth; document.body.classList.toggle('tall', tall); zoom = innerWidth / (tall ? 1080 : 1920) || 1; document.documentElement.style.setProperty('--z', zoom); }
  addEventListener('resize', fit); fit();
  function el(tag, c, t){ var e = document.createElement(tag); if (c) e.className = c; if (t) e.textContent = t; return e; }
  function items(n){ return n + (n === 1 ? ' item' : ' items'); }
  function replay(e, c){ e.classList.remove(c); void e.offsetWidth; e.classList.add(c); }
  function make(i){
    var r = { root: el('section', 'col'), name: el('div', 'name'), val: el('b', 'gold'), sub: el('span', 'sub'), picks: el('div', 'picks'), ring: el('div', 'ring'), pct: el('span'), now: el('div', 'now'), ids: '' }; r.ring.appendChild(r.pct); r.root.appendChild(r.ring);
    var who = el('div', 'who metal'), bar = el('div', 'bar'), sum = el('div', 'sum'); sum.appendChild(r.val); sum.appendChild(r.sub); who.appendChild(r.name); who.appendChild(sum); r.fill = el('u'); bar.appendChild(r.fill); r.bar = bar; who.appendChild(bar);
    r.root.appendChild(who); r.root.appendChild(r.now); r.root.appendChild(r.picks); r.root.style.animationDelay = i * 0.07 + 's'; return r;
  }
  function row(x, isNew){
    var l = el('div', 'pick' + (isNew ? ' new' : '') + (x.value >= BIG ? ' big' : '')), pic = el('i');
    /* the game's own picture of the item; without one the row is just text */
    if (/^[A-Z0-9_]+(@\d)?$/.test(x.id || '') && x.id.indexOf('UNKNOWN') !== 0) pic.style.backgroundImage = 'url("https://render.albiononline.com/v1/item/' + x.id + '.png?size=80")';
    if (!x.by) l.appendChild(el('b', 'lbl', 'Taken')); l.appendChild(pic); l.appendChild(el('span', '', x.name + (x.n > 1 ? ' × ' + x.n : ''))); l.appendChild(el('em', '', x.value ? L.short(x.value) : '')); return l;
  }
  function reveal(s, n){
    var old = $('reveal'), e = el('div'), m = $('medal').cloneNode(true); if (old) old.remove(); m.removeAttribute('id'); e.id = 'reveal';
    e.appendChild(m); e.appendChild(el('span', 'lbl', 'Loot locked in')); e.appendChild(el('b', 'gold', L.short(s.share))); e.appendChild(el('span', 'lbl', n > 1 ? 'each for ' + n + ' people' : 'for ' + s.people[Object.keys(s.people)[0]].name)); $('fx').appendChild(e);
    setTimeout(function(){ e.remove(); }, 6500);
  }
  function fly(to, from){
    var pic = to.querySelector('i'), src = pic && pic.style.backgroundImage; if (calm || !src || !pic.animate) return;
    var a = from.getBoundingClientRect(), b = pic.getBoundingClientRect(), e = el('div', 'fly'); e.style.backgroundImage = src; var f = $('fx').getBoundingClientRect(); e.style.left = (b.left - f.left + b.width / 2) / zoom - 29 + 'px'; e.style.top = (b.top - f.top + b.height / 2) / zoom - 29 + 'px'; $('fx').appendChild(e);
    var x = (a.left - b.left) / zoom, y = (a.top - b.top) / zoom;
    e.animate([{ transform: 'translate(' + x + 'px,' + y + 'px) scale(.5)', opacity: 0 }, { transform: 'translate(' + x * .55 + 'px,' + (y * .55 + 30) + 'px) scale(1.5)', opacity: 1, offset: .45 }, { transform: 'none', opacity: 1 }], { duration: 1100, easing: 'ease-in-out' }).onfinish = function(){ e.remove(); };
    setTimeout(function(){ e.remove(); }, 1500);
  }
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches;
  for (var d = 0; d < 22 && !calm; d++) { var dot = el('span', 'dust'); dot.style.left = 780 + d * 37 % 430 + 'px'; dot.style.top = 46 + d * 29 % 120 + 'px'; dot.style.animationDelay = -d * .73 + 's'; $('fx').appendChild(dot); }
  /* the total counts up; the last step always lands on the exact figure */
  function countTo(v){
    clearInterval(timer); var from = shownTotal, n = 0; shownTotal = v; if (from === v) { $('total').textContent = L.short(v); return; }
    timer = setInterval(function(){ n++; $('total').textContent = L.short(n >= 24 ? v : from + (v - from) * (1 - Math.pow(1 - n / 24, 3))); if (n >= 24) clearInterval(timer); }, 33);
  }
  function render(run){
    last = run; var st = run.state || {}, t = run.t, on = !!st.id, s = run.split;
    $('board').classList.toggle('on', on); $('fx').hidden = !on; if (!on) { splitAt = (s && s.at) || 0; return; }
    if (st.id !== runId) { runId = st.id; $('board').classList.remove('shine'); seen = null; shownTotal = 0; $('cols').textContent = ''; cols = {}; }
    var first = !seen, fresh = {}, by = {}, ps = (s && s.people) || {};
    t.latest.forEach(function(p){ var k = p.by; (by[k] = by[k] || []).push(p); if (!first && !seen[p.key]) fresh[p.key] = fresh['@' + k] = 1; });
    seen = {}; t.latest.forEach(function(p){ seen[p.key] = 1; });
    /* put back: it is gone from the list, or fewer are left of it. Said for a few seconds */
    var left = {}; t.latest.concat(t.loose).forEach(function(p){ left[p.key] = p; });
    if (hadOf === run.taking && run.taking) Object.keys(had).forEach(function(k){ var o = had[k], l = o.n - (left[k] ? left[k].n : 0); if (l > 0 && o.by) { back[o.by] = { name: o.name, n: l, to: Date.now() + 8000 }; setTimeout(function(){ if (last) render(last); }, 8100); } });
    else back = {};
    had = left; hadOf = run.taking;
    if (s && s.at !== splitAt && !first) replay($('board'), 'shine'); splitAt = (s && s.at) || 0;
    if (s && !hadSplit && !first) reveal(s, Object.keys(ps).length); hadSplit = !!s;
    /* after a split the total is the pot that was actually shared */
    countTo(s ? s.total : t.value);
    $('f-share').hidden = !s; $('f-left').hidden = !(s && run.taking);
    if (s) { var n = Object.keys(ps).length, gone = t.loose.reduce(function(a, x){ return a + x.value; }, t.value); $('n').textContent = n > 1 ? 'Each of ' + n + ' gets' : 'Gets'; $('share').textContent = L.short(s.share); $('left').textContent = L.short(Math.max(0, s.total - gone)); }
    /* taken, not known by whom: the newest one, until the Party loot tab names somebody */
    var lo = t.loose[0], lk = lo ? lo.key + lo.value + t.loose.length : ''; if (lk !== looseId) { looseId = lk; $('loose').textContent = ''; if (lo) { var lr = row(lo, !first); if (t.loose.length > 1) lr.lastChild.textContent += ' +' + (t.loose.length - 1); $('loose').appendChild(lr); } }
    /* those who share first, then by name, so a section never jumps while people are reading it */
    var max = 7, when = function(p){ return by[p.key] ? by[p.key][0].ts : 0; }, name = function(a, b){ return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; },
        turn = (run.taking && run.turn) || {}, list = t.rows.slice().sort(function(a, b){ return (b.key === turn.key) - (a.key === turn.key) || when(b) - when(a) || name(a, b); }), show = list.slice(0, max).sort(function(a, b){ return b.share - a.share || name(a, b); }), keep   /* too many for the strip: whoever took something last is in it */ = {}, box = $('cols');
    $('more').hidden = list.length <= max; $('more').textContent = '+' + (list.length - max) + ' more';
    box.style.gridTemplateColumns = 'repeat(' + Math.max(1, show.length) + ', minmax(0, 1fr))';
    /* as many of the latest as there is room for */
    function room(i){
      var fit = show.length > 4 ? 6 : 12; return (by[show[i].key] || []).length > fit ? fit - 1 : fit;   /* one or two rows of pictures */
    }
    /* whoever has picked up the most wears the crown */
    var top = show.reduce(function(a, b){ return b.value > a ? b.value : a; }, 0);
    show.forEach(function(p, i){
      var r = cols[p.key] || (cols[p.key] = make(i)), mine = (by[p.key] || []).slice(0, room(i)), more = (by[p.key] || []).length - mine.length, ids = more + mine.map(function(x){ return x.key + x.value; }).join(), q = ps[p.key], goal = (q ? s.share : 0) + (s && p.host ? s.fee || 0 : 0), full1 = goal && run.taking && p.value >= goal * .98; keep[p.key] = 1;
      r.name.textContent = p.name; if (top && p.value === top) r.name.insertBefore(el('span', 'crown', '♛'), r.name.firstChild); r.val.textContent = !p.share && !p.host ? '' : L.short(goal && !p.items ? goal : p.value);
      /* words, not colour, carry the state */
      r.sub.textContent = goal ? (q && q.paid ? '✓ paid ' + L.short(goal) : run.taking ? (p.value > goal * 1.02 ? L.short(p.value - goal) + ' over' : full1 ? '✓ full share' : !p.items ? 'to take' : 'of ' + L.short(goal)) : p.items ? 'of ' + L.short(goal) : 'share') + (p.host && s.fee ? ' · island ' + s.pct + '%' : '') : p.host ? 'island ' + run.host.pct + '%' : !p.share ? 'takes no share' : s ? 'not in this split' : items(p.items);
      var last1 = mine[0], part = goal ? Math.min(100, Math.round(p.value / goal * 100)) : 0; r.ring.style.setProperty('--p', part); r.pct.textContent = full1 ? '✓' : goal ? part + '%' : p.share || p.host ? p.items : '★';
      var now1 = turn.key === p.key, tag = now1 ? 'Taking now' : run.taking && ((run.members || {})[p.key] || {}).ready ? '✓ Done' : ''; if (tag) r.root.setAttribute('data-tag', tag); else r.root.removeAttribute('data-tag'); r.root.classList.toggle('turn', now1);
      /* finished: a big tick, and what this person took in all */
      var fin = tag === '✓ Done'; r.root.classList.toggle('fin', fin);
      if (fin) { r.pct.textContent = '✓'; if (p.share || p.host) { r.val.textContent = L.short(p.value); r.sub.textContent = 'taken'; } if (r.fin === false) replay(r.root, 'shine'); } r.fin = fin;
      var put = back[p.key]; if (put && Date.now() > put.to) { delete back[p.key]; put = null; }
      r.root.classList.toggle('none', !last1 && !put); r.now.textContent = ''; if (put) r.now.appendChild(el('span', '', 'Put back ' + put.name + (put.n > 1 ? ' × ' + put.n : ''))); else if (last1) { r.now.appendChild(el('span', '', last1.name + (last1.n > 1 ? ' × ' + last1.n : ''))); r.now.appendChild(el('em', '', (last1.value >= BIG ? '★ ' : '') + (last1.value ? L.short(last1.value) : ''))); }
      r.bar.hidden = !(goal && run.taking); r.root.classList.toggle('has', !r.bar.hidden); r.fill.style.width = goal ? Math.min(100, p.value / goal * 100) + '%' : 0; if (full1 && r.was === false) replay(r.root, 'shine'); r.was = !!full1;
      if (r.ids !== ids) { r.ids = ids; r.picks.textContent = ''; mine.forEach(function(x){ r.picks.appendChild(row(x, fresh[x.key])); }); if (more > 0) r.picks.appendChild(el('div', 'rest', '+' + more)); }
      if (box.children[i] !== r.root) box.insertBefore(r.root, box.children[i] || null);
      if (fresh['@' + p.key]) { replay(r.root, 'hit'); mine.forEach(function(x, j){ if (fresh[x.key]) fly(r.picks.children[j], $('medal')); }); if (mine.some(function(x){ return fresh[x.key] && x.value >= BIG; })) replay(r.root, 'shine'); }
    });
    Object.keys(cols).forEach(function(k){ if (!keep[k]) { cols[k].root.remove(); delete cols[k]; } });
  }
  /* Loot Split closed in the middle of a split: an old picture does not stay on somebody's stream. Open again, it comes back by itself */
  var live = new EventSource('/overlay/live'), start = 0, lost = null;
  live.onerror = function(){ lost = lost || setTimeout(function(){ render({}); }, 10000); };
  live.onmessage = function(e){ clearTimeout(lost); lost = null; var d = JSON.parse(e.data); if (start && d.start !== start) return location.reload(); start = d.start; var s = d.on && d.split; render(s && s.step !== 'party' ? shape(s) : {}); };
})();
