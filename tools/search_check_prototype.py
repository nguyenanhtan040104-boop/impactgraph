import random, heapq
from collections import deque

def brute(n, edges, src):
    # edges: list of (u,v,lvl); best (max level, min length) over simple paths
    adj = {i: [] for i in range(n)}
    for u, v, l in edges: adj[u].append((v, l))
    best = {src: (3, 0)}
    def dfs(u, seen, lvl, d):
        for v, l in adj[u]:
            if v in seen: continue
            nl = min(lvl, l); nd = d + 1
            cur = best.get(v)
            if cur is None or (nl, -nd) > (cur[0], -cur[1]): best[v] = (nl, nd)
            dfs(v, seen | {v}, nl, nd)
    dfs(src, {src}, 3, 0)
    return best

def old_dijkstra(n, edges, src):
    adj = {i: [] for i in range(n)}
    for u, v, l in edges: adj[u].append((v, l))
    lab = {src: (3, 0)}; done = set(); pq = [(-3, 0, src)]
    while pq:
        nl, d, u = heapq.heappop(pq)
        if u in done: continue
        done.add(u)
        for v, l in adj[u]:
            c = (min(-nl, l), d + 1)
            cur = lab.get(v)
            if v not in done and (cur is None or (c[0], -c[1]) > (cur[0], -cur[1])):
                lab[v] = c; heapq.heappush(pq, (-c[0], c[1], v))
    return lab

def new_algo(n, edges, src):
    adj = {i: [] for i in range(n)}
    for u, v, l in edges: adj[u].append((v, l))
    # phase 1: widest path levels (Dijkstra on level only)
    lvl = {src: 3}; done = set(); pq = [(-3, src)]
    while pq:
        nl, u = heapq.heappop(pq)
        if u in done: continue
        done.add(u)
        for v, l in adj[u]:
            c = min(-nl, l)
            if v not in done and c > lvl.get(v, -1):
                lvl[v] = c; heapq.heappush(pq, (-c, v))
    # phase 2: shortest distance using only hops >= threshold
    dist = {}
    for t in (3, 2, 1, 0):
        d = {src: 0}; q = deque([src])
        while q:
            u = q.popleft()
            for v, l in adj[u]:
                if l >= t and v not in d:
                    d[v] = d[u] + 1; q.append(v)
        dist[t] = d
    return {v: (lvl[v], dist[lvl[v]][v]) for v in lvl}

random.seed(7)
bad_old = bad_new = 0; example = None
for _ in range(20000):
    n = random.randint(3, 7)
    edges = [(random.randrange(n), random.randrange(n), random.randint(0, 3)) for _ in range(random.randint(3, 12))]
    edges = [(u, v, l) for u, v, l in edges if u != v]
    b = brute(n, edges, 0)
    o = old_dijkstra(n, edges, 0); w = new_algo(n, edges, 0)
    if o != b:
        bad_old += 1
        if example is None: example = (n, edges, b, o)
    if w != b: bad_new += 1
print("random graphs: 20000")
print("old (single Dijkstra on level,distance) wrong:", bad_old)
print("new (levels then per-threshold BFS) wrong:   ", bad_new)
print("smallest-looking counterexample for old:", example)


# ---------------------------------------------------------------------------
# Part 2: maxDepth policy and edge-id determinism (revision 2.2)
# ---------------------------------------------------------------------------
def engine(n, edges, src):
    """edges: list of (id, u, v, level). Returns per node: global best (level, dist, path ids)
    and the best within-limit options, using canonical tie-break (adjacency sorted by id, FIFO)."""
    adj = {i: [] for i in range(n)}
    for eid, u, v, l in edges: adj[u].append((eid, v, l))
    for u in adj: adj[u].sort()
    lvl = {src: 3}; done = set(); pq = [(-3, src)]
    while pq:
        nl, u = heapq.heappop(pq)
        if u in done: continue
        done.add(u)
        for eid, v, l in adj[u]:
            c = min(-nl, l)
            if v not in done and c > lvl.get(v, -1):
                lvl[v] = c; heapq.heappush(pq, (-c, v))
    bfs = {}
    for t in (3, 2, 1, 0):
        d = {src: (0, ())}; q = deque([src])
        while q:
            u = q.popleft()
            for eid, v, l in adj[u]:
                if l >= t and v not in d:
                    d[v] = (d[u][0] + 1, d[u][1] + (eid,)); q.append(v)
        bfs[t] = d
    out = {}
    for v in lvl:
        L = lvl[v]; dist, path = bfs[L][v]
        out[v] = {"level": L, "distance": dist, "path": path,
                  "perThreshold": {t: bfs[t][v][0] for t in bfs if v in bfs[t]}}
    return out

def within_limit(res_v, M):
    ok = [t for t, d in res_v["perThreshold"].items() if d <= M]
    if not ok: return None
    t = max(ok)
    return (t, res_v["perThreshold"][t])

def brute_limited(n, edges, src, M):
    adj = {i: [] for i in range(n)}
    for eid, u, v, l in edges: adj[u].append((v, l))
    best = {}
    def dfs(u, seen, lvl, d):
        if d == M: return
        for v, l in adj[u]:
            if v in seen: continue
            nl = min(lvl, l); nd = d + 1
            cur = best.get(v)
            if cur is None or (nl, -nd) > (cur[0], -cur[1]): best[v] = (nl, nd)
            dfs(v, seen | {v}, nl, nd)
    dfs(src, {src}, 3, 0)
    return best

random.seed(11)
shuffle_bad = depth_bad = 0
for _ in range(5000):
    n = random.randint(3, 8)
    raw = [(random.randrange(n), random.randrange(n), random.randint(0, 3)) for _ in range(random.randint(3, 14))]
    # content-derived ids: type/from/to/level/"site" -> unique string, independent of list order
    edges = []; seen_ids = set()
    for k, (u, v, l) in enumerate(raw):
        if u == v: continue
        eid = f"e:{u:02d}>{v:02d}@{random.randint(0, 99999):05d}"
        if eid in seen_ids: continue
        seen_ids.add(eid); edges.append((eid, u, v, l))
    base = engine(n, edges, 0)
    for _s in range(4):
        sh = edges[:]; random.shuffle(sh)
        if engine(n, sh, 0) != base: shuffle_bad += 1
    M = random.randint(1, 4)
    lim = brute_limited(n, edges, 0, M)
    for v, r in base.items():
        if v == 0: continue
        got = within_limit(r, M)
        exp = lim.get(v)
        if got != exp: depth_bad += 1
print("shuffle determinism mismatches (5000 graphs x 4 shuffles, paths included):", shuffle_bad)
print("within-maxDepth best vs brute force mismatches:", depth_bad)
