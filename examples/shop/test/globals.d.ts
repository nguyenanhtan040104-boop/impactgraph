declare function describe(name: string, fn: () => void): void;
declare function it(name: string, fn: () => void | Promise<void>): void;
declare function expect(value: unknown): { toBe(expected: unknown): void };
declare const jest: { mock(path: string): void };
