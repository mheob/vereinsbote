---
title: Vercel
description: Den Vereinsboten aus dem Fork bei Vercel einrichten, mit der Datenbank bei Neon und Bildern in Vercel Blob.
---

Vercel baut den Vereinsboten aus deinem [Fork](/install/fork/) und führt die Zeitsteuerung alle 15 Minuten über Vercel Cron aus.

## Voraussetzungen

- **Tarif Pro oder Enterprise.** Vercels Vertrag zur Auftragsverarbeitung (Data Processing Addendum) gilt nur für diese Tarife. Außerdem läuft die Zeitsteuerung alle 15 Minuten; im Tarif Hobby laufen Cron Jobs höchstens einmal am Tag, und ein häufigerer Zeitplan lässt das Deployment scheitern.
- **Eine PostgreSQL-Datenbank**, am besten ein Neon-Projekt in AWS Europe (Frankfurt), `aws-eu-central-1`. Die Region eines Neon-Projekts lässt sich später nicht ändern. Wie du es anlegst: [Datenbank](/providers/database/).
- Der Fork mit `release` als Standard-Branch.

## 1. Importieren, ohne Variablen

1. Lege bei Vercel ein neues Projekt an und importiere deinen Fork.
2. Stelle beim Import **Root Directory** auf `apps/web` (über **Edit** neben der Einstellung).
3. **Trag beim Import keine Umgebungsvariablen ein** und starte das Deployment.

Vercel nimmt als Produktions-Branch `main`, solange es ihn gibt, nicht den Standard-Branch des Forks. Das erste Deployment baut also `main`. Ohne `DATABASE_URL` bricht es beim Schritt der Migrationen mit `DATABASE_URL is not set.` ab und berührt keine Datenbank. Das ist gewollt: Hätte es schon die echte Datenbank, liefen die unveröffentlichten Migrationen von `main` gegen sie.

## 2. Das Projekt einstellen

1. **Produktions-Branch:** Settings → Environments → **Production** → Branch Tracking: `release`, dann Save.
2. **Node.js:** Settings → Build and Deployment → Node.js Version: **26.x**.
3. **Region der Functions:** Settings → Functions → Function Regions: **Frankfurt, Germany (`fra1`)**. Ohne diese Einstellung laufen neue Projekte in Washington, D.C. (`iad1`).
4. **Bilder:** Lege einen Blob-Store an, wie unter [Bilder-Speicher](/install/media-storage/) beschrieben (Region `fra1`, Zugriff Private, mit dem Read-Write-Token).
5. **Variablen:** Trag die [Umgebungsvariablen](/install/environment-variables/) für **Production** ein. Lass „Automatically expose System Environment Variables“ eingeschaltet (das ist der Standard): Ohne `VERCEL_ENV` bricht der Build ab, statt mit dem alten Schema live zu gehen.

Vorschau-Deployments (andere Branches) bekommen keine Variablen. Sie überspringen die Migrationen und erreichen nie die echte Datenbank. Willst du Vorschauen nutzen, gib ihnen eine eigene Datenbank, etwa einen Branch bei Neon, und setze für Preview zusätzlich `MIGRATE_ON_PREVIEW=1`. Ohne diese Variable läuft eine Vorschau mit dem Schema, das ihre Datenbank gerade hat, ohne die neuen Migrationen.

## 3. `release` ausliefern

1. Unter **Deployments** wählst du **Create Deployment** und gibst den Branch `release` an.
2. Das Build-Log zeigt `pnpm v12`, den Build und danach `Migrations applied.`
3. Prüfe, dass das Deployment als **Production** gilt. Ist es eine Vorschau, wähle bei ihm **Promote to Production**; das baut es für die Produktion neu, mit `Migrations applied.` im Log.
4. Unter Settings → Cron Jobs steht der Job `/api/tick`.
5. Verbinde deine Domain mit dem Projekt. `APP_URL` muss genau diese Adresse sein.

Vor dem ersten echten Einsatz geh den [Rauchtest](/install/smoke-test/) durch, dann den [ersten Start](/install/first-start/).

## Gut zu wissen

- **Migrationen** laufen nur in Produktions-Builds, nach dem Build (`apps/web/vercel.json`). Ein Build, der scheitert, berührt die Datenbank nie.
- **pnpm 12:** Vercel unterstützt pnpm bis Version 12 und erkennt pnpm am Lockfile; pnpm wechselt dann selbst zu der Version aus `packageManager`. Steht im Build-Log nicht `pnpm v12`, setze `ENABLE_EXPERIMENTAL_COREPACK=1`; das braucht Corepack in der gewählten Node-Version.
- **Updates** baut Vercel von selbst, sobald `release` im Fork neue Commits hat; siehe [Updates](/install/updates/).

## Quellen

- [Data Processing Addendum](https://vercel.com/legal/dpa) (Vercel), gelesen am 2026-12-12
- [Usage & Pricing for Cron Jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing) (Vercel Docs), gelesen am 2026-12-14
- [Git: Production branch](https://vercel.com/docs/git) (Vercel Docs), gelesen am 2026-12-14
- [Monorepos](https://vercel.com/docs/monorepos) (Vercel Docs), gelesen am 2026-12-14
- [Configure a build](https://vercel.com/docs/builds/configure-a-build) (Vercel Docs), gelesen am 2026-12-14
- [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) (Vercel Docs), gelesen am 2026-12-14
- [Configuring regions for Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region) (Vercel Docs), gelesen am 2026-12-14
- [Package managers](https://vercel.com/docs/package-managers) (Vercel Docs), gelesen am 2026-12-14
- [Managing deployments](https://vercel.com/docs/deployments/managing-deployments) (Vercel Docs), gelesen am 2026-12-14
- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), gelesen am 2026-12-12
