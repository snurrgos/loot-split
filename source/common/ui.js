/* Shared by the program's page, the party page and the overlay. Names and items come from other
   people's games, so everything is put in as text, never as HTML. */
'use strict';
const $ = id => document.getElementById(id);
function el(tag, props, ...kids) {
  const e = document.createElement(tag); for (const k in props || {}) { const v = props[k]; if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (k === 'tip') e.dataset.tip = v; else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  kids.flat(3).forEach(c => { if (c !== null && c !== undefined && c !== false) e.append(c); }); return e;
}
const full = n => Math.round(Number(n) || 0).toLocaleString('en-US');
const short = n => { n = Number(n) || 0; return n >= 999500 ? (n / 1e6).toFixed(n >= 99.95e6 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(Math.round(n)); };
/* draw again only what changed, so a button does not vanish under somebody's finger */
const drawn = new Map();
function draw(id, key, make) { if (drag.on) { drag.late = true; return; } const k = JSON.stringify(key); if (drawn.get(id) === k) return; drawn.set(id, k); const box = $(id), at = document.activeElement, tag = box.contains(at) && at.dataset.k; box.replaceChildren(...[make()].flat(3).filter(Boolean)); if (tag) { const again = [...box.querySelectorAll('[data-k]')].find(x => x.dataset.k === tag); if (again) again.focus(); } }
function pic(x, cls) {
  const ok = /^[A-Z0-9_]+(@\d)?$/.test(x.id) && !x.id.startsWith('UNKNOWN'), i = ok && el('img', { src: 'https://render.albiononline.com/v1/item/' + x.id + '.png?size=80', alt: '', loading: 'lazy' }); if (i) i.addEventListener('error', () => i.remove());
  return el('li', { class: 'item' + (cls ? ' ' + cls : ''), title: x.name + (x.n > 1 ? ' × ' + x.n : '') + ' · ' + full(x.value) + ' silver' + (cls === 'guess' ? ' · a guess, not confirmed' : '') }, i || null, x.n > 1 ? el('span', { class: 'n' }, String(x.n)) : null, el('span', { hidden: true }, x.name));
}
/* everyone's takes of the same item together */
function byPerson(split, key) { const o = new Map(); split.takes.filter(t => t.by === key).forEach(t => { const k = t.id + t.sure, x = o.get(k); if (x) { x.n += t.n; x.value += t.value; } else o.set(k, { ...t }); }); return [...o.values()]; }
const items = l => el('ul', { class: 'items' }, l.map(x => pic(x, x.sure === false ? 'guess' : '')));
/* the ring by a name: how much of the share is taken. The first letters stand in it */
const part = (v, share) => share ? Math.min(100, v / share * 100) : 0, tooMuch = (v, share) => share > 0 && v > share * 1.02;
const medal = (name, v, share, cls) => el('span', { class: 'medal' + (tooMuch(v, share) ? ' over' : '') + (cls ? ' ' + cls : ''), style: '--p:' + part(v, share).toFixed(1), 'aria-hidden': 'true' }, el('span', {}, name.slice(0, 2)));
function figures(s) {
  const n = s.people.filter(p => p.share).length;
  return el('div', { class: 'figs' }, el('div', { class: 'big' }, el('span', { class: 'soft' }, 'Each gets'), el('b', {}, full(s.share))), el('div', {}, el('span', { class: 'soft' }, 'Total loot'), el('b', {}, full(s.total))), el('div', { class: 'shares' }, el('span', { class: 'soft' }, 'Shares'), el('b', {}, String(n))), s.cut ? el('div', {}, el('span', { class: 'soft' }, s.cut.name + ' gets ' + s.cut.pct + '% first'), el('b', {}, full(s.cut.n))) : null);
}
/* how far somebody got, in words. Too much is no fault: put something back, or pay it at the end */
const pctOf = (v, share) => { const p = v / share * 100; return p > 0 && p < 1 ? 1 : p < 100 && p > 99 ? 99 : Math.round(p); };
function far(value, share, over) {
  if (!(share > 0)) return ''; const left = share - value, near = Math.abs(left) <= share * .02;
  if (over) return near ? '✓ Has the full share' : left > 0 ? 'Took ' + pctOf(value, share) + '% of a share' : '⚠ Took ' + full(-left) + ' more than a share';
  return near ? '✓ Has the full share' : left > 0 ? pctOf(value, share) + '% taken · ' + full(left) + ' left to take' : '⚠ ' + full(-left) + ' too much (' + pctOf(value, share) + '%). Put something back, or pay it at the end';
}
const hostAway = s => '⚠ ' + ((s && s.hostName) || 'The host') + '\'s program is not connected right now, so this can be a little old. It goes on by itself when it is back.';
/* THE WHOLE LOOT AS ONE BAR, cut in as many pieces as there are shares. Each piece fills as its owner takes */
function allOf(s) {
  if (!(s.total > 0) || (s.step !== 'take' && s.step !== 'done')) return null; const left = Math.min(s.total, s.left.reduce((a, x) => a + x.value, 0)), took = s.total - left, l = s.people.filter(p => p.share);
  return el('div', { class: 'whole' }, el('div', { class: 'cutup' + (l.length > 5 ? ' many' : ''), 'aria-hidden': 'true' }, l.map(p => el('div', { class: (tooMuch(p.value, s.share) ? 'over' : '') + (s.turn && s.turn.key === p.key ? ' on' : '') }, el('i', { style: 'width:' + part(p.value, s.share).toFixed(1) + '%' }), l.length < 9 ? el('b', {}, el('em', {}, s.turn && s.turn.key === p.key ? '▶ ' : p.ready ? '✓ ' : '', el('span', { class: 'abbr' }, p.name.slice(0, 2)), el('span', { class: 'whole-name' }, p.name))) : null))),
    el('p', { class: 'small' }, el('b', {}, pctOf(took, s.total) + '% of the loot is taken'), el('span', { class: 'soft' }, ' · ' + (left ? full(left) + ' still in the chests' : 'the chests are empty'))));
}
/* one person, the same on every page. o: you (key), notes and buttons of the page it stands on */
function person(s, p, o = {}) {
  const turn = !!s.turn && s.turn.key === p.key, mine = byPerson(s, p.key), going = s.step === 'take' || s.step === 'done';
  return el('article', { class: 'person' + (turn ? ' turn' : '') + (p.ready ? ' done' : '') }, el('div', { class: 'row' }, medal(p.name, p.value, p.share ? s.share : 0), el('div', { class: 'grow' }, el('span', { class: 'name' }, p.name + (p.key === o.you ? ' (you)' : '')), el('span', { class: 'small num' }, full(p.value), el('span', { class: 'soft' }, p.share ? ' of ' + full(s.share) + (going && s.share ? ' · ' + pctOf(p.value, s.share) + '%' : '') : ' · no share'))), p.ready ? el('span', { class: 'tag' }, '✓ Done') : turn ? el('span', { class: 'tag' }, '▶ Takes now') : null),
    o.first || null, p.share && s.share && going && (tooMuch(p.value, s.share) || /^✓/.test(far(p.value, s.share))) ? el('p', { class: 'small' }, far(p.value, s.share, s.step === 'done')) : null, mine.length ? items(mine) : null, o.last || null);
}
/* what to paste in the game's party chat, with the words to see first */
const toSay = (l, button) => l.map((t, i) => el('div', { class: 'say' }, el('p', {}, t), button(t, l.length > 1 ? (i + 1) + ' of ' + l.length : '')));
/* who pays whom. `tickIt` is only there for those who may tick it */
const payRows = (s, tickIt, me) => s.pay.length ? el('ul', { class: 'list pay' }, (me ? [...s.pay].sort((a, b) => (b.from === me || b.to === me) - (a.from === me || a.to === me)) : s.pay).map(p => { const words = el('span', { class: 'grow' }, el('b', {}, p.from), ' pays ', el('b', {}, p.to)); return el('li', { class: p.done ? 'paid' : '' }, tickIt ? el('label', { class: 'grow', tip: TIP.paid(p) }, tickIt(p), words) : words, p.done ? el('span', { class: 'tag good' }, '✓ Paid') : null, el('b', { class: 'num' }, full(p.n))); })) : null;
/* the buttons of the party leader: the same on the party page and in their own program.
   The host's program does it, and only what is on its list (RUNS in lib/split.js) */
/* the words for buttons that stand in more than one place */
const TIP = {
  lock: 'Locks in what is in the chests now as the loot to share. From then on, what goes out is counted to whoever takes it.',
  took: 'Pick who really took this. It is then counted to them.',
  turn: n => 'Makes it ' + n + '\'s turn. What goes out of the chests now is counted to ' + n + '.',
  ready: p => p.ready ? p.name + ' can take loot again.' : 'Says that ' + p.name + ' has all their loot, so the turns can move on.',
  turns: on => on ? 'Untick it, and nobody has a turn. Loot that nobody\'s own program saw then needs a name by hand.' : 'Tick it, and one person takes at a time. That makes it clear who took what.',
  finish: 'Ends the taking and shows who pays whom.',
  sure: 'Goes straight to who pays whom, without opening the chests again. If something is missed, the sums can be off.',
  notYet: 'Goes back to taking loot. Nothing is lost.',
  rest: 'Who gets what is still in the chests. It counts as part of their share, or you leave it out of the split.',
  paid: p => p.done ? 'Untick it if ' + p.from + ' has not paid after all.' : 'Tick it when ' + p.from + ' has given ' + p.to + ' the silver in the game. No silver moves by itself.',
  stillTakes: 'Goes back one step, so more loot can be taken and counted.',
  done: ready => ready ? 'Grey because you have already said that you are done.' : 'Tells the host that you have all your loot.'
};
const helmOpen = {};
const seeOf = s => ({ id: s.id || '', step: s.step, turn: (s.turn && (s.turn.key || (s.turn.done ? '-' : ''))) || '' });
/* somebody always leads, and everybody sees who. An older program does not say it: then it is whoever runs it, or the host */
const leadOf = s => s.leader && s.leader.name ? s.leader : s.runner || { key: '', name: 'the host' };
const leadLine = (s, you, ...more) => el('p', { class: 'lead' }, '👑 Party leader: ', el('b', {}, leadOf(s).name + (you && leadOf(s).key === you ? ' (you)' : '')), ...more);
/* in twice, with the program and a browser: only the first of the two has the buttons, so nobody gets them by taking a name later */
const leadElse = (s, you, runs) => !runs && you && s.leader && s.leader.key === you ? el('p', { class: 'small soft' }, 'Your leader\'s buttons are where you came in first, in your Loot Split program or another browser. If you have neither open, ask the host to pick you again.') : null;
/* one person scans, the others wait: said the same way everywhere */
const scanTitle = s => (s.hostName || 'The host') + ' is scanning the chests', scanWait = s => 'Only ' + (s.hostName || 'the host') + ' scans. Please take nothing yet: this page says when it is time.';
const leadSays = (s, plain) => { const host = s.hostName ? s.hostName + ', the host,' : 'The host', l = el('ul', { class: 'can' },
  el('li', {}, el('b', {}, 'The party leader'), ' says whose turn it is and who took something, marks people as done, ends the taking and ticks who has paid. Whoever wants the lead has to ask them.'),
  el('li', {}, el('b', {}, host), ' scans the chests, as the only one, and picks who is in, who gets a share and which chests count. The host can also press everything the leader can.'),
  el('li', {}, el('b', {}, 'Everybody else'), ' takes nothing while the chests are scanned, follows the split, and says when they are done.'));
  return plain ? l : el('details', { class: 'panel small', open: !!helmOpen.lead, ontoggle: e => { helmOpen.lead = e.target.open; } }, el('summary', {}, 'Who can do what?'), l); };
/* THE LEAD, seen by somebody who is not the host. Nobody takes it from somebody who is here: they are asked. The leader's yes or no
   goes the same way as their other buttons, and the server only takes it from the leader (share/rooms.js) */
const leadCall = (s, runs, press) => { const a = s.leadAsk; return a && runs ? el('section', { class: 'note ask stack arrive', role: 'alert' }, el('h3', {}, '👑 ' + (a.by === a.key ? a.name + ' asks to be the party leader.' : (s.hostName || 'The host') + ' asks if ' + a.name + ' can be the party leader.')), el('div', { class: 'row' }, el('button', { type: 'button', class: 'main', 'data-k': 'ly', tip: a.name + ' gets your buttons, and you no longer have them.', onclick: () => press({ do: 'leadYes', key: a.key }) }, 'Yes, ' + a.name + ' leads'), el('button', { type: 'button', 'data-k': 'ln', tip: 'You stay the party leader, and everybody sees that you said no.', onclick: () => press({ do: 'leadNo', key: a.key }) }, 'No, I lead')), el('p', { class: 'small soft' }, 'Without an answer, the host can decide after a minute.')) : null; };
const leadBox = (s, you, runs, want) => {
  const a = s.leadAsk, leads = leadOf(s), me = you && leads.key === you;
  return [leadLine(s, you), leadElse(s, you, runs), s.leadNews ? el('p', { class: 'small ask', role: 'status' }, s.leadNews) : null,
    a && a.by === you ? el('div', { class: 'row' }, el('span', { class: 'small grow' }, '… ' + leads.name + ' is asked, and says yes or no.'), el('button', { type: 'button', class: 'quiet tiny', 'data-k': 'ls', tip: 'Takes your question back.', onclick: () => want(false) }, 'Never mind'))
      : !me && you && s.leadAsk === null && s.leader && s.people.some(p => p.key === you) ? el('div', {}, el('button', { type: 'button', class: 'tiny', 'data-k': 'la', disabled: s.leadNo === you, tip: s.leadNo === you ? 'Grey because ' + leads.name + ' has just said no. You can ask again in a minute.' : leads.name + ' is asked if you can lead the split, and says yes or no.', onclick: e => { const b = e.target; b.disabled = true; b.textContent = 'Asking…'; want(true); setTimeout(() => { b.disabled = false; b.textContent = 'Ask to lead'; }, 5000); } }, 'Ask to lead')) : null];
};
/* what somebody who follows the split sees first: what is happening, what they get, and how far they are */
/* people walk away with a full bag and come back: it is fine, and it is said (2026-12-23) */
const BAG = 'Bag full? Empty it in your bank and come back: it stays your turn.';
function follow(s, you, ...more) {
  const p = s.people.find(x => x.key === you), mine = p && !p.ready && s.turn && s.turn.key === you, all = s.people.filter(x => x.share), pay = s.pay.filter(x => p && !x.done && (x.from === p.name || x.to === p.name)), was = p && s.pay.some(x => x.from === p.name || x.to === p.name), open = s.step === 'done' && !!(s.loose.length || s.rest && !s.rest.keeper), k = s.step === 'done' && s.rest && s.rest.keeper, by = k && k !== '-' && s.people.find(x => x.key === k);
  /* what happened with what nobody took: without it the numbers look wrong */
  const kept = !k ? '' : k === '-' ? full(s.rest.n) + ' is still in the chest and is not counted.' : k === you ? 'You keep what is left: ' + full(s.rest.n) + '.' : by ? by.name + ' keeps what is left: ' + full(s.rest.n) + '.' : '';
  const title = s.step === 'scan' ? scanTitle(s) : s.step === 'done' ? pay.length ? pay[0].from === p.name ? 'You pay ' + pay.map(x => x.to + ' ' + full(x.n)).join(' and ') : 'You get ' + pay.map(x => full(x.n) + ' from ' + x.from).join(' and ') : was ? 'You are settled up' : open ? 'Almost done' : 'The split is done' : mine ? 'Take your loot' : p && p.ready ? 'You are done' : s.turn && s.turn.key ? 'It is ' + s.turn.name + '\'s turn' : 'Take your loot';
  const why = s.step === 'scan' ? scanWait(s) : s.step === 'done' ? pay.length ? 'Trade the silver in the game. The party leader ticks it when it is paid.' : open ? (s.loose.length ? 'Some loot has no name yet.' : 'Something is left in the chests.') + ' ' + (s.helm ? 'Choose below, then everybody sees who pays whom.' : leadOf(s).name + ' decides, then you see who pays whom.') : s.pay.length ? 'Nothing more to do for you.' : 'Nobody owes anything.' : mine ? 'Take what you want, up to your share. Then press “I\'m done”.' + (s.canPass ? ' Not ready? Let the next one go first.' : '') + ' ' + BAG : p && p.ready ? s.turn && s.turn.key && s.turn.key !== you ? s.turn.name + ' takes now.' : 'The others finish up.' : s.turn && s.turn.key ? 'Wait until it is your turn. This page tells you.' : 'Everybody can take their loot now.';
  return el('section', { class: 'panel hero stack' }, el('div', { class: 'top2' }, el('div', { class: 'stack' }, s.step === 'take' && s.turn && s.turn.key ? el('p', { class: 'now' }, all.filter(x => x.ready).length + ' of ' + all.length + ' are done') : s.step === 'done' ? el('p', { class: 'now' }, 'Settle up') : s.step === 'scan' ? el('p', { class: 'now' }, 'Please wait') : null, el('h2', {}, title), el('p', { class: 'soft' }, why)), s.total ? figures(s) : null), allOf(s), kept ? el('p', { class: 'soft' }, kept) : null,
    p && p.share && s.share && (s.step === 'take' || s.step === 'done' && !(s.rest && s.rest.keeper === you)) ? el('p', {}, el('b', {}, 'You: ' + far(p.value, s.share, s.step === 'done'))) : null, s.unpriced ? el('p', { class: 'small ask' }, s.unpriced + (s.unpriced === 1 ? ' item has' : ' items have') + ' no value in the game and count' + (s.unpriced === 1 ? 's' : '') + ' as 0.') : null, s.helm ? null : payRows(s, null, p && p.name), s.loose.length ? el('p', { class: 'note ask small' }, 'Nobody has claimed: ' + s.loose.map(x => x.name + (x.n > 1 ? ' × ' + x.n : '')).join(', ')) : null, ...more);
}
/* MOVE A PERSON: the whole box lifts and follows the pointer, and the others slide aside, so the free place is where it lands.
   With a mouse from anywhere on the box; with a finger from the dots, as the rest of the page has to scroll. The arrows
   under "Change the order" do the same without moving anything. Nothing is drawn anew under the hand */
const drag = { on: false, late: false, done: 0, list: null, at: 0, then: () => {} };
function draggable(card, box, drop) {
  card.addEventListener('pointerdown', e => {
    if (e.button || drag.on || e.pointerType !== 'mouse' && !e.target.closest('.grip')) return;
    const id = e.pointerId, x0 = e.pageX, y0 = e.pageY, was = [...box.children], from = was.indexOf(card), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, o = box.getBoundingClientRect(), spots = was.map(c => { const r = c.getBoundingClientRect(); return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }; });
    let on = false, to = from, free = null; drag.on = true;
    const order = () => { const l = was.filter(c => c !== card); l.splice(to, 0, card); return l; }, put = (c, a, b) => { c.style.transform = a === b ? '' : `translate(${b.x - a.x}px,${b.y - a.y}px)`; };
    const aside = () => { order().forEach((c, i) => { if (c !== card) put(c, spots[was.indexOf(c)], spots[i]); }); const s = spots[to]; free.style.cssText = `left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px`; };
    const move = m => {
      if (m.pointerId !== id) return; if (!m.buttons) return end(m);   // let go outside the window
      const dx = m.pageX - x0, dy = m.pageY - y0;
      if (!on) { if (Math.hypot(dx, dy) < 6) return; on = true; card.classList.add('lifted'); box.classList.add('dragging'); free = document.createElement('span'); free.className = 'free'; free.setAttribute('aria-hidden', 'true'); box.append(free); aside(); }
      m.preventDefault(); card.style.transform = `translate(${dx}px,${dy}px)` + (calm ? '' : ' scale(1.04)');
      const cx = spots[from].x + dx + spots[from].w / 2, cy = spots[from].y + dy + spots[from].h / 2, far = s => Math.hypot(s.x + s.w / 2 - cx, s.y + s.h / 2 - cy), near = spots.reduce((b, s, i) => far(s) < far(spots[b]) - 4 ? i : b, to);
      if (near !== to) { to = near; aside(); }
      if (m.clientY < 48) scrollBy(0, -14); else if (m.clientY > innerHeight - 48) scrollBy(0, 14);
    };
    const end = u => {
      if (u.pointerId !== undefined && u.pointerId !== id) return;
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('keydown', esc); removeEventListener('blur', end);
      const over = () => { drag.on = false; if (drag.late) { drag.late = false; setTimeout(() => drag.then()); } }; if (!on) return over();
      drag.done = Date.now(); if (u.type !== 'pointerup') { to = from; aside(); } card.classList.add('landing'); put(card, spots[from], spots[to]);
      setTimeout(() => {   // it glides into the free place first
        drag.done = Date.now(); const l = order(); was.forEach(c => { c.style.transition = 'none'; c.style.transform = ''; }); free.remove(); l.forEach(c => box.append(c)); card.classList.remove('lifted', 'landing'); box.classList.remove('dragging'); void box.offsetWidth; was.forEach(c => { c.style.transition = ''; });
        if (to !== from) { drag.list = l.map(c => c.dataset.key); drag.at = Date.now(); drop(drag.list); } over();
      }, calm ? 0 : 170);
    }, esc = k => { if (k.key === 'Escape') end(k); };
    addEventListener('pointermove', move, { passive: false }); addEventListener('pointerup', end); addEventListener('pointercancel', end); addEventListener('keydown', esc); addEventListener('blur', end);
  });
}
/* until the answer is here the new order stays in sight, so nobody jumps back for a moment */
function asDropped(l) {
  if (!drag.list) return l; if (Date.now() - drag.at > 4000 || l.map(p => p.key).join() === drag.list.join()) { drag.list = null; return l; }
  const at = p => { const i = drag.list.indexOf(p.key); return i < 0 ? 1000 : i; }; return [...l].sort((a, b) => at(a) - at(b));
}
/* WHOSE TURN: everybody in one row, in the order they take. Press a name and that person takes now; drag it to another place */
function turnRow(s, you, take, press, plain) {
  const all = asDropped(s.people.filter(p => p.share)), t = s.turn || {}, taking = s.step === 'take', order = s.upNext !== undefined; if (!order && !taking || s.noTurns || all.length < 2 || s.closing || taking && !s.turn) return null;
  const box = el('div', { class: 'names' }), drop = l => press({ do: 'order', list: l.join(',') });
  all.forEach((p, i) => { const on = t.key === p.key, n = p.key === you ? 'You' : p.name, words = !taking ? 'Number ' + (i + 1) : p.ready ? '✓ Done' : on ? '▶ Takes now' : s.upNext === p.key ? '↪ Next' : 'Waits';
    const c = el('button', { type: 'button', class: on ? 'on' : p.ready ? 'did' : '', 'aria-pressed': taking ? String(on) : null, 'data-k': 'tr' + p.key, tip: (on ? 'It is ' + p.name + '\'s turn now.' : taking ? TIP.turn(p.name) : p.name + ' takes as number ' + (i + 1) + '.') + ' ' + (order ? 'Drag the box to change the order.' : ''), onclick: () => { if (Date.now() - drag.done < 300 || on || !taking) return; take(p); } }, order ? el('span', { class: 'grip', 'aria-hidden': 'true' }, '⠿') : null, el('b', {}, n), el('span', { class: 'small' }, words)); c.dataset.key = p.key; if (order) draggable(c, box, drop); box.append(c); });
  return el('div', { class: 'turnrow stack', role: 'group', 'aria-label': 'Whose turn is it?' }, el('p', { class: 'small soft' }, (taking ? 'Press a name, and that person takes now.' : 'They take in this order.') + (!order ? '' : matchMedia('(pointer:coarse)').matches ? ' Drag the dots to change the order.' : ' Drag a box to change the order.')), box,   // a host with version 21 does not know an order
    !order || plain ? null : el('details', { open: !!helmOpen.order, ontoggle: e => { helmOpen.order = e.target.open; } }, el('summary', {}, 'Change the order with arrows'), turnOrder(s, you, press)));
}
function turnOrder(s, you, press) {
  const all = asDropped(s.people.filter(p => p.share)); if (s.upNext === undefined || s.noTurns || all.length < 2 || s.step === 'take' && !s.turn) return null;
  return el('ul', { class: 'list' }, all.map((p, i) => el('li', {}, el('span', { class: 'grow' }, (i + 1) + '. ' + (p.key === you ? p.name + ' (you)' : p.name)), ...[['up', '↑', 'one place earlier', !i], ['down', '↓', 'one place later', i === all.length - 1]].map(([to, sign, w, off]) => el('button', { type: 'button', class: 'tiny same', disabled: off, 'data-k': 'mv' + to + p.key, 'aria-label': 'Move ' + p.name + ' ' + w, tip: off ? 'Grey because ' + p.name + ' is already ' + (to === 'up' ? 'first.' : 'last.') : p.name + ' takes ' + w + '.', onclick: () => press({ do: 'move', key: p.key, to }) }, sign)))));
}
/* IT IS YOUR TURN: as large as it gets, a sound once, and the tab blinks. The one after that person is told to get ready */
const bell = { was: '', nudged: '', ctx: null, timer: 0 }, sound = { get: () => { try { return localStorage.getItem('turnsound') !== 'off'; } catch (e) { return true; } }, set: on => { try { localStorage.setItem('turnsound', on ? 'on' : 'off'); } catch (e) {} } }, wantsSound = () => sound.get();
function ring(again) { try { const c = bell.ctx = bell.ctx || new AudioContext(), late = Date.now(); if (c.state !== 'running' && !again) { c.resume().then(() => Date.now() - late < 1500 && ring(true)).catch(() => {}); return; } [[660, 0], [880, .18], [1100, .36]].forEach(([f, at]) => { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.frequency.value = f; o.type = 'triangle'; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.28, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .4); o.connect(g).connect(c.destination); o.start(t); o.stop(t + .45); }); } catch (e) {} }
addEventListener('pointerdown', () => { try { bell.ctx = bell.ctx || new AudioContext(); if (bell.ctx.state === 'suspended') bell.ctx.resume().catch(() => {}); } catch (e) {} }, { once: true });   // a browser only lets a page make a sound after a press
function turnBell(s, you, title, chat) {
  const mine = !!s && s.step === 'take' && !!s.turn && s.turn.key === you && s.people.some(p => p.key === you && !p.ready), now = mine ? s.id + ':' + s.turnAt : '', push = chat && [...chat.list].reverse().find(m => m.kind === 'nudge' && !muted.has(m.key)), poke = push && push.to === you ? push.i : '';
  if ((now && now !== bell.was || mine && poke && poke !== bell.nudged) && wantsSound()) ring(); bell.was = now; if (poke) bell.nudged = poke;
  clearInterval(bell.timer); document.title = mine ? '▶ YOUR TURN · Loot Split' : title; if (mine) { let on = true; bell.timer = setInterval(() => { on = !on || !document.hidden; document.title = on ? '▶ YOUR TURN · Loot Split' : '● ● ● Loot Split'; }, 900); }
}
function turnSign(s, you) {
  const p = s.people.find(x => x.key === you), t = s.turn || {}; if (s.step !== 'take' || !p || !t.key || !p.share || p.ready) return null; const mine = t.key === you; if (!mine && s.upNext !== you) return null;
  return el('section', { class: 'yourturn' + (mine ? ' mine' : ''), role: 'status' }, el('span', { class: 'sign', 'aria-hidden': 'true' }, mine ? '▶' : '↪'), el('div', { class: 'grow' }, el('b', {}, mine ? 'It is your turn' : 'You are next'), el('span', {}, mine ? 'Take your loot from the chests now.' : t.name + ' takes now. Get ready.')));
}
/* HANDING OVER: one press says both that this person has their loot and that the next one may begin */
const doneText = (s, name) => '✓ ' + (name ? name + ' is done' : 'I\'m done') + (s.upNext && s.upNext !== (s.turn || {}).key ? ', next person please' : '');
/* the same button for oneself. Before one's turn it is not "done" but "skip me" (2026-12-23: it was not clear why it was there) */
const selfText = (s, p, you) => p.ready ? '✓ You are done' : s.turn && s.turn.key === you ? doneText(s) : s.turn && s.turn.key && !p.value && !p.exact ? 'I take nothing, skip me' : '✓ I\'m done';
/* THE NEXT STEP GLOWS: one button at a time, with an arrow, a ring and a slow breath (common/base.css). A chest that waits
   for a yes comes first, then the first gold button (2026-12-23: after a chest was counted it was not clear what to press) */
function glow(...boxes) {
  const l = boxes.flatMap(b => b ? [...b.querySelectorAll('button')] : []).filter(b => !b.disabled && b.offsetParent), next = l.find(b => b.dataset.next) || l.find(b => b.classList.contains('main'));
  document.querySelectorAll('button.next').forEach(b => { if (b !== next) b.classList.remove('next'); }); if (next) next.classList.add('next');
}
/* NOT READY? On one's own turn the next one can go first. It is no "done": what was taken stays, and the turn comes again right
   after that person (2026-12-23: a pause for everybody was not what was meant by wait) */
function passBtn(s, you, f, cls) {
  const n = s.canPass && s.people.find(p => p.key === s.upNext), t = s.turn || {}, me = t.key === you; if (!n) return null; const who = n.key === you ? 'you' : n.name;
  return el('button', { type: 'button', class: cls || '', 'data-k': 'later', onclick: f, tip: n.name + (n.key === you ? ' (you)' : '') + ' takes now. ' + (me ? 'You are' : t.name + ' is') + ' not done: what ' + (me ? 'you' : 'they') + ' took stays, and ' + (me ? 'your' : 'their') + ' turn comes again right after ' + who + '.' }, '⏭ Let ' + (n.key === you ? 'me' : n.name) + ' go first');
}
/* ONE SWITCH for every sound there is, at the top of the window and on the party page. The program keeps it with its settings */
const soundTick = () => el('label', { class: 'row small soft', tip: 'Untick it, and nothing here makes a sound: not your turn, and not a nudge. Only for you.' }, el('input', { type: 'checkbox', class: 'switch', checked: wantsSound(), 'data-k': 'sound', onchange: e => { sound.set(e.target.checked); if (e.target.checked) ring(); } }), 'Sounds, for example when it is my turn');
/* WHO HAS WHAT: everybody with what they took, what it is worth and how much of their share is left. The same during a split and after it */
function overview(s, you) {
  const l = s.people, un = s.loose || [], left = (s.left || []).reduce((a, x) => a + x.value, 0), n = a => a.reduce((b, x) => b + x.n, 0);
  return [el('div', { class: 'figs' }, el('div', {}, el('span', { class: 'soft' }, 'Total loot'), el('b', {}, full(s.total))), el('div', {}, el('span', { class: 'soft' }, 'Each gets'), el('b', {}, full(s.share))), el('div', {}, el('span', { class: 'soft' }, 'Still in the chests'), el('b', {}, full(left)))),
    el('ul', { class: 'list over' }, l.map(p => { const mine = byPerson(s, p.key), d = s.share - p.value; return el('li', {}, el('div', { class: 'row' }, medal(p.name, p.value, p.share ? s.share : 0, 's'), el('div', { class: 'grow' }, el('b', {}, p.name + (p.key === you ? ' (you)' : '')), el('span', { class: 'soft small line' }, p.ready ? '✓ Done' : s.turn && s.turn.key === p.key ? '▶ Takes now' : s.step === 'take' ? 'Not done yet' : '')), el('div', { class: 'sum' }, el('b', { class: 'num' }, full(p.value)), el('span', { class: 'soft small line' }, !p.share ? 'no share' : Math.abs(d) < 1 ? 'exactly a share' : d > 0 ? full(d) + ' left to take' : full(-d) + ' too much'))),
      mine.length ? el('ul', { class: 'took' }, mine.map(x => el('li', {}, el('span', { class: 'grow' }, (x.n > 1 ? x.n + ' × ' : '') + x.name + (x.sure === false ? ' (a guess)' : '')), el('span', { class: 'num' }, full(x.value))))) : el('p', { class: 'soft small' }, 'Nothing taken yet.')); })),
    un.length ? el('p', { class: 'note ask small' }, 'Nobody has a name on ' + n(un) + (n(un) === 1 ? ' item' : ' items') + ' yet: ' + un.map(x => (x.n > 1 ? x.n + ' × ' : '') + x.name).join(', ')) : null];
}
/* MESSAGES on the party page. The ready-made ones are only a kind on the way: these are their words */
const SAID = { first: '🙋 I want to go first', last: '🐢 I can go last', done: '✓ I am done', wait: '✋ Wait for me, please', swap: '🔄 Does anybody want to swap?', pass: '🕊 Go on without me, I take nothing more', nice: '🎉 Nice loot!', thanks: '🙏 Thank you' };
const QUICK = [['first', 'Go first', 'Asks to take first. The host can say yes with one press.'], ['last', 'Go last', 'Says that you do not mind to be last.'], ['done', 'I am done', 'Says that you have all your loot, and your turn ends.'], ['wait', 'Wait for me', 'Asks the others to wait a moment.'], ['swap', 'Swap?', 'Asks if somebody wants to swap something.'], ['pass', 'I pass', 'Says that you take nothing more.'], ['nice', 'Nice loot!', 'Says that you like the loot.'], ['thanks', 'Thank you', 'Says thank you.']];
let draft = '', chatOpen = null, chatSaid = ''; const muted = new Set(), agreed = new Set();   // agreed: wishes to go first or last that got a yes
/* o: { you, split, lead, host, say(message), press(act), off(), redraw() } */
function chatBox(c, o) {
  if (!c || !c.on && !o.host) return []; const s = o.split, name = k => (s && s.people.find(p => p.key === k) || {}).name || '', take = s && s.step === 'take', t = s && s.turn || {}, before = s && (s.step === 'party' || s.step === 'scan'), told = m => { chatSaid = ''; return Promise.resolve(o.say(m)).catch(e => { chatSaid = e.message; o.redraw(); throw e; }); };
  if (!c.on) return [el('div', { class: 'row' }, el('h3', { class: 'grow' }, 'Messages'), el('button', { type: 'button', class: 'tiny', 'data-k': 'chaton', tip: 'Everybody on your party page can write to each other again.', onclick: () => o.off(true) }, 'Switch on')), el('p', { class: 'small soft' }, 'Off. Nobody on the party page can write.')];
  const send = async () => { const x = draft.trim(); if (!x) { chatSaid = 'Write something first.'; return o.redraw(); } draft = ''; try { await told({ text: x }); } catch (e) { draft = x; } o.redraw(); };
  const inn = s ? s.people.filter(p => p.share).map(p => p.key) : [];   // already first or last: nothing to say yes to
  const line = m => { const mine = m.key === c.me, quiet = muted.has(m.key); return el('li', { class: mine ? 'mine' : '' }, el('div', { class: 'row small soft' }, el('span', { class: 'grow' }, mine ? 'You' : m.name || name(m.key)), mine ? null : el('button', { type: 'button', class: 'mute', 'data-k': 'mu' + m.i, 'aria-label': (quiet ? 'Hear ' : 'Mute ') + m.name, tip: quiet ? 'Shows the messages of ' + m.name + ' again.' : 'Hides everything ' + m.name + ' writes. Only for you, and nobody is told.', onclick: () => { if (quiet) muted.delete(m.key); else muted.add(m.key); o.redraw(); } }, quiet ? 'Muted. Show again' : 'Mute')),
    quiet ? null : el('p', { class: m.kind ? 'ready' : '' }, m.kind === 'nudge' ? '👋 ' + (m.to === o.you ? 'You' : name(m.to) || 'Somebody') + ', it is your turn' : m.kind ? SAID[m.kind] || '' : m.text),
    !quiet && o.lead && !mine && (m.kind === 'first' || m.kind === 'last') && !agreed.has(m.i) && !c.list.some(x => x.key === m.key && x.i !== m.i && (x.kind === 'first' || x.kind === 'last') && c.list.indexOf(x) > c.list.indexOf(m)) && s && s.people.some(p => p.key === m.key && p.share && !p.ready) && !s.noTurns && t.key !== m.key && !(m.kind === 'first' && s.upNext === m.key) && !(before && inn[m.kind === 'first' ? 0 : inn.length - 1] === m.key) ? el('button', { type: 'button', class: 'tiny', 'data-k': 'ok' + m.i, tip: m.kind === 'first' ? before ? 'Puts ' + m.name + ' first in the order.' : 'Puts ' + m.name + ' right after the one who takes now.' : 'Puts ' + m.name + ' last in the order.', onclick: () => { agreed.add(m.i); o.press({ do: 'move', key: m.key, to: m.kind === 'first' ? 'next' : 'last' }); o.redraw(); } }, m.kind === 'first' ? before ? '✓ Yes, ' + m.name + ' goes first' : '✓ Yes, ' + m.name + ' is next' : '✓ Yes, ' + m.name + ' goes last') : null); };
  const quick = QUICK.filter(([k]) => ({ first: before || take, last: before || take, done: false, pass: false })[k] !== false && !(o.host && (k === 'first' || k === 'last')));
  const box = el('textarea', { rows: 1, maxLength: 160, 'aria-label': 'Write a message', placeholder: 'Write a message', 'data-k': 'chatbox', class: 'grow', oninput: e => { draft = e.target.value; }, onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } } }, draft);
  const list = el('ul', { class: 'talk', 'aria-live': 'polite', tabindex: 0 }, c.list.length ? c.list.map(line) : el('li', {}, el('p', { class: 'soft small' }, 'Nobody has written yet.'))); setTimeout(() => { list.scrollTop = list.scrollHeight; });
  return [el('div', { class: 'row' }, el('h3', { class: 'grow' }, 'Messages'), o.host ? el('button', { type: 'button', class: 'tiny', 'data-k': 'chatoff', tip: 'Nobody can write any more, and what was written is deleted.', onclick: () => o.off(false) }, 'Switch off') : null), list,
    take && t.key && t.key !== o.you && o.lead && !s.people.some(p => p.key === t.key && p.ready) ? el('div', {}, el('button', { type: 'button', class: 'tiny', 'data-k': 'nudge', tip: 'Shows ' + t.name + ' that it is their turn, with a sound if they have that on.', onclick: () => told({ kind: 'nudge', to: t.key }).catch(() => {}) }, '👋 Nudge ' + t.name)) : null,
    el('div', { class: 'quick' }, quick.map(([k, w, tip]) => el('button', { type: 'button', class: 'tiny', 'data-k': 'q' + k, tip, onclick: () => told({ kind: k }).then(() => k === 'done' && o.done && o.done()).catch(() => {}) }, SAID[k].split(' ')[0] + ' ' + w))),
    el('div', { class: 'write' }, box, el('button', { type: 'button', 'data-k': 'chatsend', tip: 'Everybody on the party page sees it.', onclick: send }, 'Send')), chatSaid ? el('p', { class: 'small ask', role: 'alert' }, chatSaid) : null, el('p', { class: 'small soft' }, 'Only people on the party page see this. It is deleted when the page closes.')];
}
function helm(s, press) {
  const go = a => press({ ...a, see: seeOf(s) }), b = (t, a, k, cls, tip) => el('button', { type: 'button', class: cls || '', 'data-k': 'h' + k, tip, onclick: () => go(a) }, t), nm = x => x.name + (x.n > 1 ? ' × ' + x.n : ''), t = s.turn || {};
  const pickWho = (label, k, at, blank, f, tip) => el('select', { 'aria-label': label, tip, 'data-k': 'h' + k, onchange: e => e.target.value && f(e.target.value) }, blank ? el('option', { value: '' }, blank) : null, s.people.map(p => el('option', { value: p.key, selected: p.key === at }, p.name)));
  const given = s.takes.filter(x => x.by && !x.sure), now = s.step === 'take' && !s.closing && t.key && s.people.find(p => p.key === t.key && !p.ready);
  return el('section', { class: 'panel stack helm' }, el('div', { class: 'row' }, el('h3', { class: 'grow' }, '👑 You are the party leader'), s.leadAsk === undefined ? null : pickWho('Pass the lead on', 'pass', null, 'Pass the lead on…', k => go({ do: 'control', key: k }), 'Somebody else gets these buttons. You no longer have them.')),
    s.step === 'scan' ? [el('p', {}, s.canLock ? 'The host has opened chests worth ' + full(s.total) + '. Is that everything?' : (s.hostName || 'The host') + ' scans the chests first, as the only one. Then you lock them in here.'), s.canLock ? el('div', {}, b('🔒 Lock it in', { do: 'lock' }, 'lock', 'main', TIP.lock)) : null] : null,
    s.loose.length ? el('div', { class: 'note ask stack' }, el('b', {}, 'Who took this?'), el('ul', { class: 'list' }, s.loose.map((x, i) => { const w = pickWho('Who took ' + x.name, 'l' + x.key, null, 'Choose…', k => go({ do: 'took', take: x.key, key: k }), TIP.took); if (!i) w.className = 'pick'; return el('li', {}, el('span', { class: 'grow' }, nm(x)), w); }))) : null,
    s.step === 'party' ? el('p', {}, 'The split starts when ' + (s.hostName || 'the host') + ' opens the loot chest in the game.') : null,
    s.step !== 'done' ? turnRow(s, s.you, p => go({ do: 'turn', key: p.key }), go) : null, now && now.key !== s.you ? el('div', { class: 'row' }, b(doneText(s, now.name), { do: 'ready', key: now.key, on: true }, 'next', 'main', 'Marks ' + now.name + ' as done. The next person takes then.'), passBtn(s, s.you, () => go({ do: 'later', key: t.key }))) : null,
    s.step === 'take' ? [el('details', { open: !!helmOpen.done || !t.key, ontoggle: e => { helmOpen.done = e.target.open; } }, el('summary', {}, 'Who is done, and how we split'), el('div', { class: 'stack' }, el('ul', { class: 'list' }, s.people.filter(p => p.share).map(p => el('li', {}, medal(p.name, p.value, s.share, 's'), el('span', { class: 'grow' }, el('b', {}, p.name), el('span', { class: 'soft small' }, p.ready ? ' · ✓ Done' : t.key === p.key ? ' · ▶ Takes now' : '')), b(p.ready ? '↩ Undo done' : 'Mark as done', { do: 'ready', key: p.key, on: !p.ready }, 'd' + p.key, 'tiny same', TIP.ready(p))))),
      el('label', { class: 'row', tip: TIP.turns(!s.noTurns && !!s.turn) }, el('input', { type: 'checkbox', class: 'switch', checked: !s.noTurns && !!s.turn, 'data-k': 'hturns', onchange: e => go({ do: 'turns', on: e.target.checked }) }), ' Take turns'))),
      s.closing ? el('p', { class: 'note' }, 'The last names are coming in. Then it settles up by itself.') : null, el('div', { class: 'row' }, s.closing ? [b('Settle up without checking', { do: 'finish', sure: true }, 'sure', '', TIP.sure), b('← Back, somebody still takes loot', { do: 'back' }, 'back', 'quiet', TIP.notYet)] : b(s.people.every(p => p.ready || !p.share) ? '✓ Everybody has their loot, settle up' : 'Settle up now', { do: 'finish' }, 'finish', s.people.every(p => p.ready || !p.share) ? 'main' : 'quiet', TIP.finish))] : null,
    s.step === 'done' ? [s.rest ? el('div', { class: 'row' }, el('span', { class: 'grow' }, 'Left in the chests: ', el('b', { class: 'num' }, full(s.rest.n))), el('select', { class: s.rest.keeper || s.loose.length ? '' : 'pick', 'aria-label': 'Who keeps the rest', tip: TIP.rest, 'data-k': 'hrest', onchange: e => e.target.value && go({ do: 'rest', key: e.target.value }) }, el('option', { value: '', selected: !s.rest.keeper }, 'Choose here…'), s.people.map(p => el('option', { value: p.key, selected: p.key === s.rest.keeper }, p.name + ' keeps or sells it')), el('option', { value: '-', selected: s.rest.keeper === '-' }, 'Leave it out of the split'))) : null,
      payRows(s, p => el('input', { type: 'checkbox', checked: p.done, 'data-k': 'hp' + p.id, onchange: e => go({ do: 'paid', pay: p.id, n: p.n, on: e.target.checked }) })), el('div', {}, b('← Back, somebody still takes loot', { do: 'back' }, 'back2', 'quiet', TIP.stillTakes))] : null,
    given.length ? el('details', { open: !!helmOpen.wrong, ontoggle: e => { helmOpen.wrong = e.target.open; } }, el('summary', {}, 'Wrong person on something?'), el('ul', { class: 'list' }, given.map(x => el('li', {}, el('span', { class: 'grow' }, nm(x)), pickWho('Who took ' + x.name, 'w' + x.key, x.by, '', k => go({ do: 'took', take: x.key, key: k }), TIP.took))))) : null);
}
/* the invite as somebody pastes it: the whole link, perhaps with words around it, or only a piece of it */
function invite(text) {
  const t = String(text || '').trim(), m = /https?:\/\/[^/\s]+\/p\/[\w-]{22}(?![\w-])\/?(?:#([A-Za-z0-9]{4,8}))?/.exec(t);
  if (m) return m[1] ? { ok: true, code: m[1], say: '✓ That is the whole link.' } : { say: 'The end is missing: the # and the code after it. Copy the whole link once more.' };
  if (!t) return { say: 'The whole link, from https to the last letter. Not only the code at the end.' };
  return /^#?[A-Za-z0-9]{4,8}$/.test(t) ? { code: t.replace('#', ''), say: 'That is only the code. Paste the whole link.' } : { say: 'That is not the whole link yet. It starts with https.' };
}
/* said in the program, before it is used for the first time, and at the foot of every page. The installer says the same (windows/program/notice.txt) */
const NOTICE = ['Loot Split is an independent fan project. It is not affiliated with, endorsed by or sponsored by Sandbox Interactive GmbH or Albion Online.', 'Use it at your own risk. Loot Split reads the game\'s network traffic, which Albion Online\'s terms may not allow, and that could affect your account.'];
const credit = () => el('footer', {}, el('span', {}, 'Made by ', el('a', { href: 'https://www.twitch.tv/snurrgos', target: '_blank', rel: 'noopener' }, 'Snurrgos'), ', who plays Albion live on Twitch.'), el('span', {}, NOTICE.join(' ')));
async function send(url, data) { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) }).catch(() => { throw new Error('No connection to Loot Split right now. Try again in a moment.'); }), j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'That did not work. Try again.'), { status: r.status, body: j }); return j; }
