/* The three Albion servers. Which one somebody plays on is known from the address the game's
   messages come from (the same ranges the Albion Online Data Project's client uses). The Americas got a second range on 29 November 2026. */
'use strict';
const REGIONS = { west: { name: 'Americas', net: '5.188.125.', also: '85.234.70.' }, east: { name: 'Asia', net: '5.45.187.' }, europe: { name: 'Europe', net: '193.169.238.' } };
const regionOf = ip => Object.keys(REGIONS).find(k => [REGIONS[k].net, REGIONS[k].also].some(n => n && String(ip).startsWith(n))) || '';

/* WHICH SERVER IS PLAYED ON. Until 2026-12-22 every single packet decided it, so whenever the PC also
   talked to another server it jumped there and back. Now another server has to be
   the only one that sends or gets real game messages, MANY of them over LONG, before it counts. One message
   from the known server starts that over. Never during a split, because the prices depend on it (`busy`), and
   never when it was picked by hand (`picked`). What was not known yet may be filled in at any time.
   Where it may not follow, it is still said (`heard`), so nobody splits with another server's prices without knowing it (27 December 2026). */
const MANY = 20, LONG = 5e3;
function follow({ get, set, busy = () => false, picked = () => false, heard = () => {}, now = Date.now }) {
  let other = '', n = 0, since = 0;
  return k => {
    const known = get(); if (!Object.hasOwn(REGIONS, k)) return; if (k === known) { other = ''; heard(''); return; }
    if (other !== k) { other = k; n = 0; since = now(); } n++;
    if (n < MANY || now() - since < LONG) return; if (known && (picked() || busy())) return heard(k); other = ''; heard(''); set(k);
  };
}
module.exports = { REGIONS, regionOf, follow };
