'use strict';
/* MESSAGES between the people on one party page. Strangers use this too, so it is small on purpose: only who is in can
   read and write, a message is short and plain text, nobody can flood it, and only the last ones are kept, in memory.
   They are gone with the page. Never in a file, a log, a report or on a stream. A ready-made one is only its kind: the
   words stand in common/ui.js, so nobody can put other words behind it */
const KINDS = ['', 'first', 'last', 'done', 'wait', 'swap', 'pass', 'nice', 'thanks', 'nudge'], LONG = 160, KEPT = 30, FAST = 5, WINDOW = 10e3;
const words = t => String(t === undefined || t === null ? '' : t).slice(0, 2000).normalize('NFC').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/[\p{C}\p{Zl}\p{Zp}\s]+/gu, ' ').trim();
/* what somebody sent, in the shape it should have. null: nothing to say */
function message(b) {
  if (!b || typeof b !== 'object') return null; const kind = b.kind === undefined ? '' : b.kind; if (!KINDS.includes(kind)) return null;
  if (kind) return { kind, ...(kind === 'nudge' ? { to: String(b.to || '').slice(0, 40) } : {}) }; const text = [...words(b.text)].slice(0, LONG).join(''); return text ? { kind: '', text } : null;
}
/* times: when this person wrote last. false: too fast */
function mayTalk(times, t) { while (times.length && t - times[0] > WINDOW) times.shift(); if (times.length >= FAST) return false; times.push(t); return true; }
module.exports = { message, mayTalk, KINDS, LONG, KEPT };
