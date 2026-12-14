import { defineConfig } from 'vite-plus';

// Makes the folder a test project of the root config: the tests of the repository tooling, such
// as the step of the release workflow that moves the branch `release` (`release-branch.test.ts`).
export default defineConfig({ test: { name: 'scripts' } });
