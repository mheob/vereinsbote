<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/docs/src/assets/logo-dark.svg">
    <img src="apps/docs/src/assets/logo-light.svg" alt="" width="96" height="96">
  </picture>
</p>

# Vereinsbote

Vereinsbote is an open-source web app a club uses to send e-mails to its members and partners. One instance serves one club. The interface is available in German (default) and English, in light and dark mode.

It runs on Vercel, Cloudflare Workers or Node/Docker. Admins design the club's mails once (logo, colors, layout); volunteers send circulars, invitations and invoices to the right people, and automatic mails such as birthday greetings go out on their own. Members can unsubscribe at any time.

## Documentation

Everything about using and running Vereinsbote is on **[vereinsbote.de](https://vereinsbote.de)**, in German and English:

- **[Installation](https://vereinsbote.de/en/install/overview/):** set up an instance on Vercel, Cloudflare Workers or Docker, with the environment variables, the image storage and updates.
- **[Providers](https://vereinsbote.de/en/providers/entra/):** connect Microsoft Entra or Resend for sending mail, plus Sentry and Better Stack for monitoring.
- **[Handbook](https://vereinsbote.de/en/handbook/sign-in/):** for the volunteers who use the app every day.
- **[Operations](https://vereinsbote.de/en/operations/running/):** running an instance, security and privacy.
- **[Developers](https://vereinsbote.de/en/developers/architecture/):** the architecture and how releases work.

## Contributing

Developer documentation (local setup, tests, CI, releases and conventions) is in [CONTRIBUTING.md](CONTRIBUTING.md). The rules for code, also for coding agents, are in [AGENTS.md](AGENTS.md).

Quick start (Node.js 26, pnpm 12, [Vite+](https://viteplus.dev) and Docker are required):

```sh
pnpm install
docker compose -f docker/compose.dev.yml up -d
cp apps/web/.env.example apps/web/.env   # fill in, see CONTRIBUTING.md
set -a; . apps/web/.env; set +a
vp run --filter web db:migrate
vp dev                                   # http://localhost:3000
```

## Security

Please report vulnerabilities privately, not in a public issue: see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
