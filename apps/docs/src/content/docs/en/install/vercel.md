---
title: Vercel
description: Set up Vereinsbote from the fork at Vercel, with the database at Neon and images in Vercel Blob.
---

Vercel builds Vereinsbote from your [fork](/en/install/fork/) and runs the scheduling every 15 minutes through Vercel Cron.

## Requirements

- **Pro or Enterprise plan.** Vercel's data processing agreement (Data Processing Addendum) applies only to these plans. The scheduling also runs every 15 minutes; on the Hobby plan, cron jobs run at most once a day, and a more frequent schedule makes the deployment fail.
- **A PostgreSQL database**, best a Neon project in AWS Europe (Frankfurt), `aws-eu-central-1`. You cannot change the region of a Neon project later. How to create it: [Database](/en/providers/database/).
- The fork with `release` as the default branch.

## 1. Import, without variables

1. At Vercel, create a new project and import your fork.
2. During the import, set **Root Directory** to `apps/web` (through **Edit** next to the setting).
3. **Do not enter any environment variables during the import** and start the deployment.

Vercel takes `main` as the production branch as long as it exists, not the fork's default branch. So the first deployment builds `main`. Without `DATABASE_URL`, it stops at the migration step with `DATABASE_URL is not set.` and touches no database. This is intended: if it already had the real database, the unpublished migrations from `main` would run against it.

## 2. Configure the project

1. **Production branch:** Settings → Environments → **Production** → Branch Tracking: `release`, then Save.
2. **Node.js:** Settings → Build and Deployment → Node.js Version: **26.x**.
3. **Function region:** Settings → Functions → Function Regions: **Frankfurt, Germany (`fra1`)**. Without this setting, new projects run in Washington, D.C. (`iad1`).
4. **Images:** Create a Blob store as described under [Image storage](/en/install/media-storage/) (region `fra1`, access Private, with the read-write token).
5. **Variables:** Enter the [environment variables](/en/install/environment-variables/) for **Production**. Leave "Automatically expose System Environment Variables" switched on (this is the default): without `VERCEL_ENV`, the build stops instead of going live with the old schema.

Preview deployments (other branches) get no variables. They skip the migrations and never reach the real database. If you want to use previews, give them their own database, for example a branch at Neon, and also set `MIGRATE_ON_PREVIEW=1` for Preview. Without that variable, a preview runs on whatever schema its database has, without the new migrations.

## 3. Deploy `release`

1. Under **Deployments**, choose **Create Deployment** and enter the `release` branch.
2. The build log shows `pnpm v12`, the build and then `Migrations applied.`
3. Check that the deployment counts as **Production**. If it is a preview, choose **Promote to Production** on it; this rebuilds it for production, with `Migrations applied.` in the log.
4. Under Settings → Cron Jobs, the job `/api/tick` is listed.
5. Connect your domain to the project. `APP_URL` must be exactly this address.

Before the first real use, go through the [smoke test](/en/install/smoke-test/), then the [first start](/en/install/first-start/).

## Good to know

- **Migrations** run only in production builds, after the build (`apps/web/vercel.json`). A build that fails never touches the database.
- **pnpm 12:** Vercel supports pnpm up to version 12 and detects pnpm from the lockfile; pnpm then switches by itself to the version in `packageManager`. If the build log does not show `pnpm v12`, set `ENABLE_EXPERIMENTAL_COREPACK=1`; this needs Corepack in the selected Node version.
- **Updates** are built by Vercel by itself as soon as `release` in the fork has new commits; see [Updates](/en/install/updates/).

## Sources

- [Data Processing Addendum](https://vercel.com/legal/dpa) (Vercel), read on 2026-12-12
- [Usage & Pricing for Cron Jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing) (Vercel Docs), read on 2026-12-14
- [Git: Production branch](https://vercel.com/docs/git) (Vercel Docs), read on 2026-12-14
- [Monorepos](https://vercel.com/docs/monorepos) (Vercel Docs), read on 2026-12-14
- [Configure a build](https://vercel.com/docs/builds/configure-a-build) (Vercel Docs), read on 2026-12-14
- [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) (Vercel Docs), read on 2026-12-14
- [Configuring regions for Vercel Functions](https://vercel.com/docs/functions/configuring-functions/region) (Vercel Docs), read on 2026-12-14
- [Package managers](https://vercel.com/docs/package-managers) (Vercel Docs), read on 2026-12-14
- [Managing deployments](https://vercel.com/docs/deployments/managing-deployments) (Vercel Docs), read on 2026-12-14
- [Regions](https://neon.com/docs/introduction/regions) (Neon Docs), read on 2026-12-12
