---
title: Sicherheit
description: Was du für die Sicherheit deines Vereinsboten tust, was er selbst tut, und was ein neues APP_SECRET bedeutet.
---

## Was du tust

- **Geheimnisse geheim halten:** `APP_SECRET`, `CRON_SECRET`, `DATABASE_URL` und die Secrets der Anbieter gehören nur in die Variablen deiner Plattform, nie ins Repository, in eine Mail oder einen Chat.
- **`SETUP_TOKEN` entfernen**, sobald die Anmeldung per Link oder mit Microsoft funktioniert (siehe [Erster Start](/install/first-start/)).
- **Mit Docker nur hinter einem Reverse Proxy:** Er übernimmt HTTPS und setzt `X-Forwarded-For` auf die Adresse des Clients (bei nginx `proxy_set_header X-Forwarded-For $remote_addr;`). Anfragen nach Anmelde-Links sind je IP-Adresse begrenzt; ohne den Header teilen sich alle eine Grenze. Vercel und Cloudflare setzen die Adresse selbst.
- **Zwei Anfragen ohne Cookies durchlassen:** das Abmelden mit einem Klick im Postfach (`POST` auf die Abmeldeseite) und den Webhook von Resend. Ein Proxy oder eine Firewall vor dem Vereinsboten darf sie nicht mit einer Anmeldung oder einer Bot-Prüfung (Challenge) aufhalten.
- **Die Rechte beim Anbieter klein halten:** bei Microsoft nur `Mail.Send` und `Mail.Read` auf die Absenderpostfächer ([Microsoft Entra](/providers/entra/)), bei Resend ein Key nur zum Senden ([Resend](/providers/resend/)).
- **Admins sparsam vergeben:** Die Rolle Admin richtet die Instanz ein, sieht aber keine Kontakte. Wer was sieht und verschickt, regeln die Stufen je Bereich.
- **Updates einspielen** (siehe [Updates](/install/updates/)).

## Was der Vereinsbote tut

- **Keine Passwörter:** Anmelden geht nur per Link oder mit Microsoft, und nur, wer eingeladen ist.
- **Zugangsdaten der Anbieter** (Graph-Secrets, Resend-Keys und Webhook-Secrets) speichert er verschlüsselt (AES-GCM) mit einem Schlüssel, den er aus `APP_SECRET` ableitet. Gespeichert zeigt er sie nie wieder an: Ein leeres Feld behält das gespeicherte Secret.
- **Die Zeitsteuerung** (`/api/tick`) läuft nur mit `CRON_SECRET`.
- **Kopfzeilen:** Jede Seite schickt eine Content Security Policy mit einer Nonce je Anfrage (Skripte nur mit dieser Nonce, kein `unsafe-eval`, keine Einbettung in fremde Seiten), dazu `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` und `Referrer-Policy: strict-origin-when-cross-origin`. Bilder unter `/media/` laufen in einer Sandbox ohne Skripte.
- **Tokens in Adressen:** Die Seiten der Anmelde-Links und der Abmeldung schicken die Adresse mit dem Token nicht als `Referer` weiter.
- **Logs:** nur Codes, nie Nachrichten, Adressen oder Tokens; an [Sentry](/providers/sentry/) gehen keine personenbezogenen Daten.
- **Die Lieferkette:** Abhängigkeiten nur in geprüften, mindestens einen Tag alten Versionen, GitHub Actions und Container-Images auf feste Stände gepinnt.

## Ein neues `APP_SECRET`

Wechsle `APP_SECRET` nur, wenn es nötig ist, etwa weil es jemand Unbefugtes gesehen hat. Ein neues Secret:

1. meldet alle ab, denn die Sitzungen lassen sich nicht mehr prüfen, und setzt die Zeitfenster der Anmelde-Links zurück;
2. macht die gespeicherten Zugangsdaten der Anbieter unlesbar, wenn du sie nicht neu verschlüsselst (der Befehl unten). Dann geht **kein Anmelde-Link mehr hinaus**, bis ein Admin sie neu eingibt. Die Mails warten so lange in der Warteschlange;
3. macht die Abmeldelinks in schon verschickten Mails ungültig, wenn du das bisherige Secret nicht als `APP_SECRET_PREVIOUS` setzt.

Der Weg ohne Mail ist die **Anmeldung mit Microsoft**. Der Weg über `/setup` ist in einem laufenden Verein geschlossen. So behältst du Zugangsdaten und Abmeldelinks.

Der Befehl `secrets:rekey` läuft aus einem Klon des Repositorys (Node 26 und `pnpm install`; der Klon, aus dem du installiert hast, genügt) und braucht eine `DATABASE_URL`, die die Datenbank von dort aus erreicht. Auf Vercel und Cloudflare ist das die Adresse deiner Neon-Datenbank. Beim [Docker](/install/docker/)-Setup veröffentlicht PostgreSQL keinen Port, siehe unten.

1. Prüfe vorher, dass die Anmeldung mit Microsoft funktioniert. Ohne sie wechsle das Secret nicht.
2. Erzeuge das neue Secret (`openssl rand -base64 32`).
3. Setze in deiner Shell `DATABASE_URL`, `APP_SECRET` (das neue Secret) und `APP_SECRET_PREVIOUS` (das bisherige) und führe `vp run --filter web secrets:rekey` aus. Der Befehl verschlüsselt die Zugangsdaten aller Anbindungen mit dem neuen Secret neu und gibt nur Zahlen aus, nie ein Secret. Meldet er beim ersten Lauf, er habe nichts neu verschlüsselt, hast du die beiden Variablen vertauscht: `APP_SECRET` ist das neue Secret.
4. Setze sofort danach in den Variablen deiner Plattform erst `APP_SECRET` auf das neue und dann `APP_SECRET_PREVIOUS` auf das bisherige Secret und liefere aus. Die Reihenfolge zählt dort, wo jede Änderung sofort ausliefert (auf Cloudflare tut das jedes `wrangler secret put`): Wären beide Werte einen Moment gleich, startet die App nicht. Bis zur Auslieferung kann die laufende App die Zugangsdaten nicht lesen, die Mails warten.
5. Führe den Befehl nach der Auslieferung noch einmal aus, mit denselben Variablen. Ein Admin kann zwischen dem ersten Lauf und der Auslieferung eine Anbindung gespeichert oder angelegt haben; die alte App hat sie noch mit dem alten Secret versiegelt. Der Befehl ändert nichts, was schon fertig ist: „0 neu verschlüsselt“ ist dann in Ordnung.
6. Melde dich mit Microsoft an (das gibt dir eine neue Sitzung). Meldet der Befehl Zugangsdaten, die er nicht lesen konnte, trag sie unter **Verwaltung → Versand** neu ein; die Versandwarnungen nennen sie.
7. Lass `APP_SECRET_PREVIOUS` gesetzt, solange die Abmeldelinks in älteren Mails funktionieren sollen. Entfernst du die Variable, öffnen diese Links nicht mehr: Die Seite zeigt „Link ungültig“, und der Abmelde-Knopf des Mailprogramms schlägt fehl. Solange sie gesetzt ist, kann jemand, der das frühere Secret kennt, die alten Links lesen (sie enthalten Mitgliedsnummern und Adressen) und fälschen. Wechselst du ein zweites Mal, gilt nur das letzte frühere Secret.

### Docker: die Datenbank erreichbar machen

Das Compose-Setup veröffentlicht den PostgreSQL-Port nicht. Veröffentliche ihn für die Dauer des Befehls nur auf `localhost`. Lege dazu die Datei `docker/compose.rekey.yml` an:

```yaml
services:
  postgres:
    ports:
      - '127.0.0.1:5432:5432'
```

Starte die Datenbank damit neu:

```sh
docker compose -f docker/compose.yml -f docker/compose.rekey.yml up -d postgres
```

Dann ist die `DATABASE_URL` `postgres://vereinsbote:<POSTGRES_PASSWORD>@127.0.0.1:5432/vereinsbote`; das Passwort steht in `docker/.env`. Nach dem zweiten Lauf des Befehls lösche die Datei und führe `docker compose -f docker/compose.yml up -d postgres` noch einmal aus: Compose erstellt den Container ohne den Port neu, die Daten bleiben im Volume.

## Eine Lücke melden

Sicherheitslücken meldest du vertraulich, wie in der [Sicherheitsrichtlinie](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md) beschrieben, nicht als öffentliches Issue.
