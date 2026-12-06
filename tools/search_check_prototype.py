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
