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
2. macht die gespeicherten Zugangsdaten der Anbieter unlesbar. Dann geht **kein Anmelde-Link mehr hinaus**, bis ein Admin sie neu eingibt. Die Mails warten so lange in der Warteschlange.

Der einzige Weg zurück ohne Mail ist die **Anmeldung mit Microsoft**. Der Weg über `/setup` ist in einem laufenden Verein geschlossen. Also:

1. Prüfe vorher, dass die Anmeldung mit Microsoft funktioniert. Ohne sie wechsle das Secret nicht.
2. Erzeuge das neue Secret (`openssl rand -base64 32`), trag es ein und liefere neu aus.
3. Melde dich sofort mit Microsoft an (das gibt dir eine neue Sitzung) und trag unter **Administration → Versand** bei jeder Anbindung die Secrets neu ein. Danach geht der Versand weiter.

## Eine Lücke melden

Sicherheitslücken meldest du vertraulich, wie in der [Sicherheitsrichtlinie](https://github.com/mheob/vereinsbote/blob/main/SECURITY.md) beschrieben, nicht als öffentliches Issue.
