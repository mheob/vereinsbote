---
title: Erster Start
description: Den ersten Admin über /setup anlegen, den Absender für Systemmails einrichten und SETUP_TOKEN entfernen.
---

Ein neuer Vereinsbote hat noch keinen Benutzer. Den ersten Admin legst du über `/setup` an, mit dem `SETUP_TOKEN` aus den [Umgebungsvariablen](/install/environment-variables/).

## 1. Den ersten Admin anlegen

1. Erzeuge das Token und trag es als `SETUP_TOKEN` ein:

   ```sh
   openssl rand -hex 16
   ```

2. Öffne `https://<deine-adresse>/setup`, gib das Token ein und leg dich als ersten Admin an.
3. Danach bist du angemeldet. Die Einrichtung legt die Bereiche „Mitglieder“ (für die Mitglieder) und „Finanzen“ (für die Partner) an; du kannst sie später umbenennen.

## 2. Einen Weg zur Anmeldung einrichten

Es gibt keine Passwörter. Wer sich anmeldet, bekommt einen Link per Mail, oder meldet sich mit Microsoft an, wenn das eingerichtet ist. Solange kein Absender für Systemmails festgelegt ist, geht kein Anmelde-Link hinaus. Deine Sitzung aus der Einrichtung gilt 7 Tage und verlängert sich, solange du den Vereinsboten nutzt.

1. Richte unter **Administration → Versand** eine Anbindung ein ([Microsoft Graph](/providers/entra/) oder [Resend](/providers/resend/)) und einen Absender, und leg ihn als Absender für Systemmails fest.
2. Melde dich einmal ab und mit einem Link wieder an. So weißt du, dass die Anmeldung klappt.

Die Anmeldung mit Microsoft schalten die drei Variablen `MS_LOGIN_*` frei (siehe [Umgebungsvariablen](/install/environment-variables/)); sie braucht keinen Absender.

## 3. `SETUP_TOKEN` entfernen

Sobald du dich auf einem anderen Weg angemeldet hast (Link oder Microsoft), ist `/setup` ohnehin geschlossen. Entferne `SETUP_TOKEN` trotzdem aus den Variablen:

- **Vercel:** die Variable löschen und neu ausliefern.
- **Cloudflare:** `pnpm --filter web exec wrangler secret delete SETUP_TOKEN`.
- **Docker:** die Zeile aus `docker/.env` löschen und `docker compose -f docker/compose.yml up -d` ausführen.

Entferne das Token erst, wenn die Anmeldung per Link oder mit Microsoft funktioniert. Ohne beides wäre die Sitzung aus der Einrichtung der einzige Weg hinein.

## Danach

Unter **Administration** lädst du die Ehrenamtlichen ein, legst Bereiche und Stufen fest und gestaltest das Erscheinungsbild der Mails.
