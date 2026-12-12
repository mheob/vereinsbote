import { defineConfig } from 'vite-plus';

// The package has no build step: the app and the website import `src/index.ts` and compile it
// themselves. This file only makes the folder a test project of the root config.
export default defineConfig({ test: { name: 'privacy' } });
