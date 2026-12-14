---
title: Image storage
description: Where your Vereinsbote keeps the logos and the images of the templates, per platform.
---

Logos and the images of the templates are stored privately in your platform's storage. Vereinsbote serves them itself under `/media/<id>.<ext>`. The address is the only protection: an ID of 22 random characters, because the images appear in mails, and a mailbox sends no session along.

Vereinsbote also runs without storage; it then refuses uploads with a notice.

## Cloudflare: R2

An R2 bucket with the `MEDIA_BUCKET` binding (it is in `apps/web/wrangler.jsonc`). Create it once, before the first deployment:

```sh
pnpm --filter web exec wrangler r2 bucket create vereinsbote-media --jurisdiction eu
```

Cloudflare fixes the jurisdiction when the bucket is created; `eu` keeps the images in the EU. The bucket stays private: no public bucket URL, no custom domain.

## Vercel: Vercel Blob

1. In the project, go to **Storage** → **Create Storage** → **Blob**.
2. Region **`fra1`** (Frankfurt), access **Private**. You cannot change either after creating the store.
3. When you connect it to the project, choose **"Add a read-write token env var to this connection"**. Vereinsbote reads `BLOB_READ_WRITE_TOKEN`; without the option, Vercel connects the store only through OIDC, and uploads stay off.

Vereinsbote requests private access on every access. So a public store fails instead of exposing images.

## Docker: an S3 service

Any S3-compatible service, with the five variables `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in `docker/.env` (all or none). You create the bucket beforehand. `http://` works only for `localhost` and `127.0.0.1`.

## Good to know

- **Uploading:** The browser shrinks an image to at most 1200 pixels wide; the server checks type and size once more (at most 1200 × 4000 pixels and 2 MB).
- **Caching:** `/media` allows caches one day. A deleted image can therefore stay visible for up to a day, and longer in mails that were already sent.

## Sources

- [Data location](https://developers.cloudflare.com/r2/reference/data-location/) (Cloudflare R2 Docs, Jurisdictional Restrictions), read on 2026-12-12
- [Vercel Blob](https://vercel.com/docs/vercel-blob) (Vercel Docs), read on 2026-12-14
- [Private storage](https://vercel.com/docs/vercel-blob/private-storage) (Vercel Docs), read on 2026-12-14
