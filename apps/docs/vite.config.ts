import { defineConfig } from 'vite-plus';

// Astro builds the website from `astro.config.ts` and never reads this file. It only makes the
// folder a test project of the root config (the logic in `src/lib/*.ts`).
export default defineConfig({ test: { name: 'docs' } });
