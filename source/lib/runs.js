'use strict';
/* THE PARTY LEADER. One person runs the split: the host, or one member the host made the leader. That member may press these
   and nothing else: not adding or removing names (only switching a share on or off, since 25 December 2026), not the chests, not starting over, and never what
   is on stream. The host can always press everything too. The lead itself is only passed on by the leader: whoever wants it asks,
   the host as well (askLead in lib/split.js). Checked at both ends */
const RUNS = { order: ['list'], share: ['key', 'on'], move: ['key', 'to'], lock: [], later: ['key'], turns: ['on'], turn: ['key'], skip: ['key'], ready: ['key', 'on'], took: ['take', 'key'], tookAll: ['key'], given: ['key', 'list'], rest: ['key'], paid: ['pay', 'n', 'on'], finish: ['sure'], back: [], control: ['key'], leadYes: ['key'], leadNo: ['key'] }, LEAD = ['control', 'leadYes', 'leadNo'];
function runs(a) {   // only what is on the list, in the shape it should have. null: not allowed
  if (!a || typeof a !== 'object' || !Object.hasOwn(RUNS, a.do)) return null; const o = { do: a.do };
  for (const k of RUNS[a.do]) { const v = a[k]; if (v === undefined) continue; if (k === 'n' ? !Number.isFinite(v) : k === 'on' || k === 'sure' ? typeof v !== 'boolean' : typeof v !== 'string' || v.length > (k === 'list' ? 1700 : 80)) return null; o[k] = v; }
  if (LEAD.includes(a.do)) return o.key ? o : null;   // who leads has nothing to do with where the split is
  const s = a.see; if (!s || typeof s !== 'object') return null; o.see = { id: String(s.id).slice(0, 60), step: String(s.step).slice(0, 10), turn: String(s.turn || '').slice(0, 40) }; return o;
}
module.exports = { runs };
