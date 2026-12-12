/** Build constant set by the `build:*` scripts, see `vite.config.ts`. Unset under `vp dev`. */
interface ImportMetaEnv {
	readonly VITE_VB_PLATFORM?: 'cloudflare' | 'node' | 'vercel';
	/** The version of `apps/web/package.json`, defined in `vite.config.ts` (build and tests). */
	readonly VITE_VB_VERSION: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
