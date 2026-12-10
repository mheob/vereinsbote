# Stack and toolchain

Read this when you touch dependencies, the toolchain, the catalog or add a library.

- **Vite+ is the only toolchain** (`vite-plus`, CLI `vp`): `vp dev`, `vp build`, `vp check` (format, lint, types), `vp fmt`, `vp lint`, `vp test`, `vp run …`.
  - Configure only in `vite.config.ts`: the `fmt`, `lint`, `staged` and `test` blocks are in the root file, the app's plugins in `apps/web/vite.config.ts`.
  - Do not add `vitest.config.ts`, `oxlint.config.ts`, `.oxlintrc.json`, `.oxfmtrc.json`, Husky or lefthook.
  - Tests import from `vite-plus/test`, Vite APIs from `vite-plus` (lint rule `vite-plus/prefer-vite-plus-imports`).
- **pnpm 12** with `catalogMode: strict` in `pnpm-workspace.yaml`.
  - Every external dependency is `"catalog:"` in every `package.json`. Versions live only in the catalog.
  - Run `pnpm check:catalog` and `pnpm check:vite-plus` after touching dependencies. The Vite+ versions (`vite-plus`, `vite`, `vitest`, `@vitest/coverage-v8`) move together.
- **Always the newest stable version** of Node (26, see `.node-version`), pnpm, TypeScript, every dependency and every image. An older version needs a proven reason, written as a comment at the catalog entry.
- Mail and images: `@react-email/render` and React render the mails, `simple-icons` (CC0, dev only) is the source of the social icons, `s3mini` (S3), `@vercel/blob` and the R2 binding are the image storages. Images are processed in the browser with the platform's own APIs.
- App: TanStack Start, React, React Aria Components (dates through `@internationalized/date`), Tailwind CSS v4, Drizzle ORM, Better Auth, zod. Import files: `read-excel-file` (XLSX), `papaparse` (CSV) and `fflate`, which unzips XLSX synchronously because its asynchronous unzip starts a `blob:` Worker that a CSP without `worker-src blob:` blocks. Before `unzipSync` reads a workbook, `checkZipEntryCount` (`components/contacts/import/zip-entries.ts`) refuses an archive whose end record claims more entries than its bytes can hold: fflate loops over every claimed entry (Snyk SNYK-JS-FFLATE-23401432, no fixed version, ignored in `apps/web/.snyk`). Invoices: the browser's own `DOMParser` reads XRechnung (UBL, CII) and `unpdf` (pdf.js built to run without a Worker) takes the XML out of a ZUGFeRD / Factur-X PDF, opened with `getDocument({ useWasm: false })`, since the CSP has no `wasm-unsafe-eval` (unpdf's own `getDocumentProxy` probes WebAssembly, which the CSP reports). Tests: Vite+ (Vitest), PGlite, Playwright with axe, `write-excel-file` for XLSX test files, `@xmldom/xmldom` as the XML parser of the invoice reader.
- A library must not need Node modules that the browser or Workers lack (`nodemailer` and `pg` are the Node-only exceptions, see Cloudflare below), nor `eval` or `new Function`: the CSP has no `unsafe-eval`. zod therefore runs with `jitless` (`apps/web/src/zod-config.ts`, the first import of `router.tsx` and `start.ts`).
