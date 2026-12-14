---
title: Überblick
description: Was du für einen eigenen Vereinsboten brauchst und welche Plattform zu deinem Verein passt.
---

Jeder Verein betreibt seinen eigenen Vereinsboten: eine Instanz, eine Datenbank, eine Adresse. Diese Anleitung führt dich vom Fork bis zur ersten Anmeldung.

:::note
Der Branch `release`, aus dem du installierst, entsteht mit dem ersten Release 1.0.0. Bis dahin gibt es noch keine freigegebene Version zum Installieren.
:::

## Was du brauchst

- **Ein Konto bei GitHub** für den Fork. Für Docker ist der Fork freiwillig.
- **Eine PostgreSQL-Datenbank.** Für Vercel und Cloudflare empfiehlt der Vereinsbote ein Projekt bei Neon in Frankfurt (AWS Europe, `aws-eu-central-1`); Docker Compose bringt PostgreSQL selbst mit (siehe [Datenbank](/providers/database/)).
- **Einen Mail-Anbieter** für den Versand: ein Postfach in Microsoft 365 (über Microsoft Graph) oder ein Konto bei Resend. Ohne ihn verschickt der Vereinsbote nichts, auch keine Anmelde-Links.
- **Eine Adresse** mit HTTPS, unter der die Ehrenamtlichen den Vereinsboten öffnen, etwa `https://post.example.org`.

## Welche Plattform?

| Plattform | Passt, wenn … | Kosten und Voraussetzungen |
| --- | --- | --- |
| [Vercel](/install/vercel/) | ihr nichts selbst betreiben wollt | Tarif Pro oder Enterprise (Vertrag zur Auftragsverarbeitung, Zeitsteuerung alle 15 Minuten), Neon, Vercel Blob für Bilder |
| [Cloudflare](/install/cloudflare/) | ihr nichts selbst betreiben wollt und es günstig sein soll | Workers Paid, Neon, R2 für Bilder |
| [Docker](/install/docker/) | ihr einen eigenen Server habt | ein Server mit Docker, ein Reverse Proxy mit HTTPS, Sicherungen in eigener Hand |

Alle drei Wege liefern denselben Vereinsboten. Die Migrationen der Datenbank laufen bei jedem Deployment von selbst, bevor die neue Version Anfragen beantwortet.

## Die Schritte

1. [Fork anlegen](/install/fork/) (für Vercel und Cloudflare).
2. Die Plattform einrichten: [Vercel](/install/vercel/), [Cloudflare](/install/cloudflare/) oder [Docker](/install/docker/), mit den [Umgebungsvariablen](/install/environment-variables/) und dem [Bilder-Speicher](/install/media-storage/).
3. Vor dem ersten Deployment in die Produktion: der [Rauchtest](/install/smoke-test/).
4. Der [erste Start](/install/first-start/) mit dem ersten Admin.
5. Später: [Updates](/install/updates/).
