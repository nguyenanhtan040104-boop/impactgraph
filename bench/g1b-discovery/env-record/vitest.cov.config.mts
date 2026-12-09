import { mergeConfig } from 'vitest/config';
import base from '../vendure/e2e-common/vitest.config.mts';
export default mergeConfig(base, { test: { setupFiles: ['<downloads>/g1b-env/records/coverage-hook.mjs'] } });
