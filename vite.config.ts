import { baseConfig as fmtBaseConfig } from '@mheob/oxfmt-config';
import { baseConfig, baseJsConfig, reactConfig, tailwindcssConfig } from '@mheob/oxlint-config';
import { defineConfig } from 'vite-plus';

export default defineConfig({
	defaultPackage: './apps/web',
	fmt: {
		...fmtBaseConfig,
		// Plans and specs keep their code samples as written, `vp fmt` would rewrite them. Changesets
		// writes the changelog.
		ignorePatterns: [
			'**/CHANGELOG.md',
			'**/drizzle/**',
			'apps/web/src/routeTree.gen.ts',
			'docs/superpowers/**',
		],
		// The app's stylesheet defines the theme's tokens (`bg-surface`, `text-fg-muted` …); without it
		// the sort would treat them as unknown classes and put them first, against the lint rule.
		sortTailwindcss: { stylesheet: './apps/web/src/styles.css' },
	},
	lint: {
		extends: [
			baseConfig,
			baseJsConfig,
			reactConfig,
			tailwindcssConfig({ options: { entryPoint: './apps/web/src/styles.css' } }),
		],
		ignorePatterns: [
			// The skills' helper scripts are standalone agent tooling, not part of the product.
			'.claude/skills/**',
			'**/drizzle/**',
			'**/dist/**',
			'**/.vercel/**',
			'apps/web/src/routeTree.gen.ts',
		],
		jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
		options: { typeAware: true, typeCheck: true },
		overrides: [
			{
				// The React rules come from an override of `reactConfig`; an override changes them only
				// when it names the plugin as well.
				files: ['**/*.tsx'],
				plugins: ['react'],
				rules: {
					// React Aria components are styled with Tailwind through `className`; `style` stays forbidden.
					'react/forbid-component-props': ['warn', { forbid: ['style'] }],
				},
			},
			{
				// Mail components render once to an HTML string for mail clients: inline styles are the
				// only styling every client reads, nothing re-renders, and their classes belong to the
				// mail's own `<style>`, not to Tailwind.
				files: ['apps/web/src/mail/**/*.tsx'],
				plugins: ['react', 'react-perf'],
				rules: {
					'better-tailwindcss/no-unknown-classes': 'off',
					'react/no-array-index-key': 'off',
					'react-perf/jsx-no-new-object-as-prop': 'off',
				},
			},
			{
				// TanStack Router names a path parameter after its file, e.g. `$contactId.tsx`.
				files: ['apps/web/src/routes/**/$*.tsx'],
				rules: { 'unicorn/filename-case': 'off' },
			},
			{
				// `expectStorageFailures` asserts for the tests that call it, and `describeStorageContract`
				// registers the cases every storage implementation must pass.
				files: ['**/*.test.ts'],
				plugins: ['vitest'],
				rules: {
					'vitest/expect-expect': [
						'error',
						{ assertFunctionNames: ['expect', 'expectStorageFailures'] },
					],
					'vitest/require-hook': ['warn', { allowedFunctionCalls: ['describeStorageContract'] }],
				},
			},
		],
		rules: {
			// oxfmt (`sortTailwindcss`) owns the formatting of class lists and joins wrapped lines again.
			'better-tailwindcss/enforce-consistent-line-wrapping': 'off',
			// JSDoc here writes `@param name Description` without a hyphen; oxlint 1.97 asks for one by default.
			'jsdoc/require-hyphen-before-param-description': ['warn', 'never'],
			// Imports inside `apps/web/src` go through the `@/` alias (→ `apps/web/src`); `./` stays allowed.
			// `../**`, not `../*`: in a group pattern `*` stops at `/`, so `../*` would miss `../db/client`.
			'no-restricted-imports': [
				'error',
				{ patterns: [{ group: ['../**'], message: 'Use the @/ alias' }] },
			],
			// Strict for plain data. The allowed types are opaque or mutable by design and cannot be made
			// deeply readonly: DOM/platform handles, the Drizzle client, Better Auth's instance, zod's
			// refinement context, React nodes, the app's service bundles and the storage clients (the R2
			// binding, `s3mini`, `@vercel/blob`) that hold such objects.
			// Names are matched as written, so a parameter typed `Readonly<Env>` is not covered: write `Env`.
			'typescript/prefer-readonly-parameter-types': [
				'error',
				{
					allow: [
						{
							from: 'lib',
							name: ['CryptoKey', 'Uint8Array', 'Request', 'Response', 'Headers', 'URL'],
						},
						'$RefinementCtx',
						'Auth',
						'AuthDeps',
						'Db',
						'Env',
						'IsolateServices',
						'R2BucketLike',
						'ReactNode',
						'ReadableStream',
						'RefinementCtx',
						'S3ClientLike',
						'VercelBlobClient',
					],
					// Callbacks whose parameter types come from a library (Drizzle builders, hooks, handlers).
					ignoreInferredTypes: true,
					// `ReadonlyMap`, `ReadonlySet` and `Principal`: their methods are not mutation.
					treatMethodsAsReadonly: true,
				},
			],
			'vite-plus/prefer-vite-plus-imports': 'error',
		},
	},
	staged: {
		'*': 'vp check --fix',
		'**/package.json': 'pnpm check:catalog',
	},
	test: {
		// Reported to SonarQube Cloud through `coverage/lcov.info` (see `sonar-project.properties`).
		coverage: {
			exclude: [
				'apps/web/src/routeTree.gen.ts',
				'apps/web/src/**/*.d.ts',
				'apps/web/src/**/*.test.{ts,tsx}',
				'apps/docs/src/**/*.test.ts',
				'packages/*/src/**/*.test.ts',
			],
			include: ['apps/web/src/**/*.{ts,tsx}', 'apps/docs/src/**/*.ts', 'packages/*/src/**/*.ts'],
			provider: 'v8',
			reporter: ['text', 'lcov'],
			reportsDirectory: 'coverage',
		},
		projects: ['apps/web', 'apps/docs', 'packages/*', 'scripts'],
	},
});
