// Hook-boundary probe (PROTOCOL_hook_boundary_and_borrow.md, Part A1). No Vendure server. Hooks are registered in the order written here.
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from 'vitest';
import { M1, M2, M3, M4, M5, M6, M7, M8, M9, MT0, MT1, MT2 } from './probe-markers.mjs';

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

beforeAll(() => {
    M1();
    void sleep(20).then(() => M8()); // late work started by the file-level beforeAll, not awaited
});
beforeEach(() => {
    M2();
});
afterEach(() => {
    M3();
});
afterAll(() => {
    M4();
});

it('T0', async () => {
    MT0();
    await sleep(100); // M8 runs during this test
});

describe('nested', () => {
    beforeAll(() => {
        M5();
    });
    beforeEach(() => {
        M6();
    });
    afterEach(() => {
        M7();
    });
    it('T1', () => {
        MT1();
        void sleep(20).then(() => M9()); // late work started by a test, not awaited; the test returns at once
    });
    it('T2', () => {
        MT2();
    });
});
