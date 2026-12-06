// AC-26. Changing `c` reaches step S by a confirmed chain of 5 calls (c, f1, f2, f3, f4, S)
// and also by a strongly_supported path of 2 steps (c is referenced by r1, r1 is referenced by S).
// Step T is reached only by a confirmed chain of 5 calls (c, h1, h2, h3, h4, T).
export function c(): number {
  return 1;
}

export function f1(): number { return c(); }
export function f2(): number { return f1(); }
export function f3(): number { return f2(); }
export function f4(): number { return f3(); }

export function r1(): () => number {
  return c;
}

export function S(): number {
  const keep = r1;
  void keep;
  return f4();
}

export function h1(): number { return c(); }
export function h2(): number { return h1(); }
export function h3(): number { return h2(); }
export function h4(): number { return h3(); }

export function T(): number {
  return h4();
}
