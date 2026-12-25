/* npm run demo: a made-up party of five. You host as Hollowmere; the chest opens by itself after some
   seconds. Press the buttons yourself, and the others take things and put something back. Three of them run the program and
   come in through the party page like anybody would; Quillon does not have it. */
'use strict';
const { World } = require('./world'), { Own } = require('../lib/own'), { MemberLink } = require('./link');
const wait = ms => new Promise(r => setTimeout(r, ms));
const LOOT = [
  ['Party loot', [['T8_MAIN_SWORD@1', 1, 1840000], ['T6_BAG@2', 1, 412000], ['T7_CAPE', 2, 96000], ['T6_RUNE', 60, 310], ['T5_HEAD_PLATE_SET1@3', 1, 268000], ['T4_POTION_HEAL', 25, 900], ['T7_ARMOR_CLOTH_SET2', 1, 233000]]],
  ['More loot', [['T8_2H_BOW', 1, 905000], ['T6_SOUL', 40, 1150], ['T5_BAG@1', 2, 74000], ['T7_OFF_SHIELD', 1, 158000], ['T6_MOUNT_HORSE', 1, 187000], ['T7_SHOES_LEATHER_SET3', 1, 201000]]],
  ['Bank', [['T8_BAG', 3, 990000]]]
];
function start({ split, host, items, feed }) {
  const w = new World(items), me = w.player('Hollowmere'); me.to.push(split); split.me = 'Hollowmere'; split.fresh();
  const crew = ['Brannoc', 'Isolde77', 'Tamsin', 'Quillon'].map((n, i) => { const p = w.player(n), own = i < 3 ? new Own({ items }) : null; if (own) p.to.push(own); return { p, own, link: own && new MemberLink() }; });
  const beat = setInterval(() => { feed.state.heard = Date.now(); }, 5000); beat.unref(); feed.state.heard = Date.now();
  const fill = () => { LOOT.forEach((c, i) => w.chest(i + 1, c[0], c[1].filter(x => items.index(x[0]) !== undefined))); w.players.forEach(p => { p.bag = []; p.arrive(); }); };
  let begins = 0; const arrives = () => { const my = ++begins; setTimeout(() => { if (my === begins && split.step === 'party') me.openChest(1); }, 7000); };
  setTimeout(() => { fill(); me.party(w.players.map(p => p.name)); arrives(); }, 1500);
  setInterval(() => crew.forEach(c => { if (!c.link || c.busy) return; if (c.link.on) return c.link.sync(c.own); if (host.on && !host.locked && host.room !== c.had) { c.busy = true; setTimeout(() => c.link.join(host.url(), host.code, c.p.name).then(() => { c.had = host.room; }).catch(() => {}).finally(() => { c.busy = false; }), 1500 + 1500 * crew.indexOf(c)); } }), 1000);
  let was = 'party', run = 0;
  setInterval(async () => {
    const step = split.step; if (step === was) return; was = step; const my = ++run, go = () => my === run;
    if (step === 'scan') { await wait(1500); for (const no of [1, 2, 3]) { if (!go()) return; me.closeChest(no - 1); me.openChest(no); await wait(1800); } me.closeChest(3); }
    if (step === 'take') {
      const [b, i, t, q] = crew.map(c => c.p); await wait(2500); if (!go()) return; me.openChest(1); [b, i, q].forEach(p => p.openChest(1)); t.openChest(2);
      const plan = [() => b.take(1, 0), () => t.take(2, 0), () => i.take(1, 1), () => i.take(1, 2), () => t.take(2, 1), () => me.take(1, 4), () => { me.closeChest(1); me.openChest(2); me.take(2, 4); }, () => { me.closeChest(2); me.openChest(1); }, () => q.take(1, 6), () => q.take(1, 3), () => t.putBack(2, 'T6_SOUL'), () => { i.closeChest(1); i.openChest(2); i.take(2, 1); }, () => { q.closeChest(1); q.openChest(2); q.take(2, 5); }, () => { me.closeChest(1); me.openChest(2); }, () => me.take(2, 2), () => b.say('done'), () => i.say('done'), () => t.say('done')];
      for (const f of plan) { await wait(1700); if (!go()) return; f(); }
    }
    if (step === 'party') { w.players.forEach(p => p.zone()); fill(); arrives(); }
  }, 300);
}
module.exports = { start };
