// The drainage network (graph.json), walked in the browser. Every lake has at most one step downstream:
//   d = [next lake id, metres]  or  ["river:<name>", metres, confluence lon, lat]
// plus a = lake area m², ca = catchment area m², bb = catchment bounding box, dr = distance to the river (m),
// tr = the river it ends in, h = 1 for lakes inside HMDA. Same answers as the old /api/graph on Amruth's server.

let G = null, UP = null;

export function initNetwork(graph) {
  G = graph.lakes;
  UP = new Map();
  for (const [id, rec] of Object.entries(G)) {
    const t = rec.d && rec.d[0];
    if (t && !t.startsWith('river:')) {
      if (!UP.has(t)) UP.set(t, []);
      UP.get(t).push(id);
    }
  }
}

export const lake = (id) => G?.[id] || null;
export const isHmdaLake = (id) => !!G?.[id]?.h;
export const lakeCount = () => Object.values(G).filter((r) => r.h).length;
// HMDA lakes with a bounding box, for the search: {id: bbox}
export const hmdaLakes = () => Object.fromEntries(Object.entries(G).filter(([, r]) => r.h && r.bb).map(([id, r]) => [id, r.bb]));

// The lake's own name where the data has one (n, from the HMDA FTL sheets and the state list); otherwise its number:
// "lake_00928" → "Lake 928"
export const lakeName = (id) => { const m = /_(\d+)$/.exec(id || ''); return G?.[id]?.n || (m ? `Lake ${parseInt(m[1], 10)}` : id); };

// The network of HMDA's lakes in a few numbers: how many take water from another lake, how many sit at the top of a
// chain, the longest chain of lakes before the river, and the lake with the most lakes upstream.
export function networkStats() {
  const ids = Object.keys(G).filter((id) => G[id].h);
  const memo = new Map();
  const ups = (id) => {                                   // every lake upstream of this one
    if (memo.has(id)) return memo.get(id);
    memo.set(id, 0);
    let k = 0; for (const u of UP.get(id) || []) k += 1 + ups(u);
    memo.set(id, k); return k;
  };
  const len = (id) => { let k = 1, x = id; const seen = new Set([id]);   // lakes in a row from here to the river
    while (G[x]?.d && !G[x].d[0].startsWith('river:') && G[G[x].d[0]] && !seen.has(G[x].d[0])) { x = G[x].d[0]; seen.add(x); k++; } return k; };
  let fed = 0, top = 0, most = null, longest = null;
  for (const id of ids) {
    const u = ups(id);
    if (u) fed++; else top++;
    if (!most || u > most.n) most = { id, n: u };
    if (!u) { const l = len(id); if (!longest || l > longest.n) longest = { id, n: l }; }
  }
  return { fed, top, most, longest };
}

export function walk(id) {
  const rec = G[id];
  if (!rec) return null;
  // upstream: every lake whose water reaches this one
  const up = [], seen = new Set([id]), stack = [...(UP.get(id) || [])];
  while (stack.length) {
    const x = stack.pop();
    if (seen.has(x)) continue;
    seen.add(x); up.push(x);
    stack.push(...(UP.get(x) || []));
  }
  // downstream: the chain of lakes to the river
  const down = [], chain = [];
  let x = id, metres = 0, outlet = null, river = rec.tr || null;
  const guard = new Set([id]);
  while (G[x]?.d) {
    const [t, m, lon, lat] = G[x].d;
    metres += m || 0;
    if (t.startsWith('river:')) {
      river = t.slice(6);
      if (lon != null && lat != null) outlet = { lon, lat, river };
      chain.push({ river, metres });
      break;
    }
    if (guard.has(t)) break;                       // a loop in the data: stop rather than spin
    guard.add(t); down.push(t); chain.push({ id: t, metres });
    x = t;
  }
  return { id, up, down, chain, outlet, river, metres, toRiver: rec.dr ?? null, area: rec.a || 0, catchment: rec.ca || 0, bbox: rec.bb || null };
}
