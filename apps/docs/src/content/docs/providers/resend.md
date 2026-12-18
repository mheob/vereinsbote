---
title: Resend
description: Mails über Resend verschicken, mit eigener Domain, einem API-Key nur zum Senden und einem Webhook für Rückläufer und Beschwerden.
---

Resend ist ein Dienst nur für den Versand. Er passt, wenn dein Verein kein Microsoft 365 hat oder nicht aus dessen Postfächern verschicken will.

:::note
Die Schritte wurden am 2026-12-18 mit einem echten Resend-Konto, einer Sende-Subdomain und dem Free-Tarif geprüft: Versand, Webhook, Abmeldelink und Kalendereintrag ([#50](https://github.com/mheob/vereinsbote/issues/50)).
:::

## Tarif und Grenzen

- **Free:** 100 Mails am Tag und 3.000 im Monat, 3 Domains und 1 Webhook-Endpunkt. Das Tageskontingent beginnt um Mitternacht UTC neu und zählt gesendete und empfangene Mails ([Pricing](https://resend.com/pricing), [Quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)).
- **Rate-Limit:** 10 Anfragen pro Sekunde je Team, in jedem Tarif ([API](https://resend.com/docs/api-reference/introduction)).
- Ist das Kontingent erschöpft, lehnt Resend die Mail ab und stellt sie nicht zurück. Der Vereinsbote pausiert die Anbindung dann für mindestens eine Stunde und versucht es danach erneut.
- Resend verlangt eine Quote an Rückläufern unter 4 % und an Spam-Beschwerden unter 0,08 %.

Trag das Kontingent als **Tageslimit** der Anbindung ein (Free: 100). Drosselung und Tageslimit gelten bei Resend für alle Absender einer Anbindung zusammen.

## Daten und Vertrag

Die Region einer Domain bestimmt, von wo Resend die Mails verschickt, nicht, wo es Daten speichert: Die Daten des Kontos liegen in den USA, gleich welche Region ([Regions](https://resend.com/docs/dashboard/domains/regions)). Der Vertrag zur Auftragsverarbeitung ist Teil der Nutzungsbedingungen und gilt mit ihrer Annahme ([DPA](https://resend.com/legal/dpa)).

## 1. Die Domain

1. Unter **Domains** die Domain hinzufügen, von der dein Verein verschickt, und die Region **Ireland (eu-west-1)** wählen. Die Region lässt sich später nicht ändern; dafür müsstest du die Domain löschen und neu anlegen ([Regions](https://resend.com/docs/dashboard/domains/regions)). Eine Subdomain wie `bote.<deine-domain>` geht auch und lässt die Mails deiner Hauptdomain (etwa Microsoft 365) unberührt. Lass unter den erweiterten Optionen **Click Tracking** und **Open Tracking** aus: Click Tracking würde den Abmeldelink in jeder Mail umschreiben.
2. Die DNS-Einträge für DKIM und SPF (`TXT` und `MX`) genau so beim DNS-Anbieter eintragen, wie Resend sie im Reiter **Records** zeigt. Der Return-Path liegt auf `send.<deine-domain>`. Resend zeigt die Namen relativ zur Zone, die du verwaltest: Bei der Domain `bote.<zone>` erscheint der Return-Path als `send.bote`, und genau das erwartet ein DNS-Anbieter wie IONOS im Feld für den Host. Liegt deine Domain bei Cloudflare, schalte bei den Einträgen den Proxy aus ([Add a domain](https://resend.com/docs/add-a-domain)).
3. Die Prüfung dauert oft 15 Minuten, selten bis zu 72 Stunden.
4. **DMARC:** Resend rät, mit einer zurückhaltenden Regel zu beginnen und Berichte anzufordern, etwa einem `TXT`-Eintrag auf `_dmarc.<deine-domain>` (für die Subdomain `bote.<zone>`: `_dmarc.bote`; das `_dmarc` ohne den Zusatz, das Resend zeigt, wäre der Eintrag der Hauptdomain) mit `v=DMARC1; p=none; rua=mailto:<dmarc@deine-domain>;`, und später auf `p=quarantine` zu gehen ([DMARC](https://resend.com/docs/dashboard/domains/dmarc)).

Verschickt der Vereinsbote, bevor die Domain bestätigt ist, lehnt Resend ab, und die Anbindung gilt als gestört.

## 2. Der API-Key

Unter **API Keys** einen Key mit der Berechtigung **Sending access** anlegen und auf deine Domain beschränken ([API keys](https://resend.com/docs/dashboard/api-keys/introduction), [Create API key](https://resend.com/docs/api-reference/api-keys/create-api-key)). Mehr braucht der Vereinsbote nicht. Kopiere den Key sofort: Resend zeigt ihn danach nicht mehr.

## 3. Die Anbindung im Vereinsboten

1. Unter **Verwaltung → Versand** → **Anbindung anlegen** die Art **Resend** wählen und den **API-Key** eintragen, dazu **Mails pro Minute** und **Tageslimit**.
2. Einen Absender mit einer Adresse deiner Domain anlegen. Ob der Key stimmt, zeigt erst die Testmail des Selbsttests: Resend lässt sich ohne Versand nicht prüfen.
3. Resend ersetzt die `Message-ID` einer Mail durch eine eigene (`…@eu-west-1.amazonses.com`). Das schadet nicht: Der Vereinsbote ordnet Rückläufer und Beschwerden über Resends Mail-ID zu. Jede Mail trägt die Kopfzeilen `List-Unsubscribe` und `List-Unsubscribe-Post` (Ein-Klick), wenn der Anlass einen Abmeldelink hat; ob ein Mailprogramm wie Gmail einen eigenen Abmelde-Knopf anbietet, entscheidet es selbst, und neue Absender bekommen ihn anfangs oft nicht.

## 4. Der Webhook für Rückläufer und Beschwerden

Resend meldet Rückläufer und Beschwerden per Webhook. Ohne ihn erfährt der Vereinsbote nichts davon.

1. Die ID der Anbindung ist der letzte Teil der Adresse ihrer Seite unter **Verwaltung → Versand**.
2. In Resend unter **Webhooks** → **Add Webhook** diese Adresse eintragen ([Create webhook](https://resend.com/docs/webhooks/create-webhook)):

   ```text
   https://<deine-adresse>/api/webhooks/resend/<ID-der-Anbindung>
   ```

3. Die Ereignisse `email.bounced` und `email.complained` wählen ([Event types](https://resend.com/docs/webhooks/event-types)).
4. Das Signing Secret von der Detailseite des Webhooks kopieren ([Verify webhooks](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests)) und in der Anbindung als **Webhook-Signing-Secret** eintragen. Es beginnt mit `whsec_`.

Danach markiert ein Rückläufer den Kontakt als „E-Mail ungültig“. Eine Beschwerde (die Person hat die Mail als Spam markiert) meldet jeden Kontakt, an den die Mail ging, vom Bereich des Anlasses ab. Ohne Secret lehnt der Vereinsbote die Meldungen ab und markiert nichts. Steht ein Proxy oder eine Firewall vor dem Vereinsboten, muss sie den Webhook ohne Cookies und ohne Bot-Prüfung durchlassen.

## Quellen

- [Pricing](https://resend.com/pricing) (Resend), gelesen am 2026-12-14
- [Account quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits) (Resend Docs), gelesen am 2026-12-14
- [API reference: Introduction](https://resend.com/docs/api-reference/introduction) (Resend Docs, Rate limit), gelesen am 2026-12-14
- [Domains](https://resend.com/docs/dashboard/domains/introduction), [Regions](https://resend.com/docs/dashboard/domains/regions) und [Add a domain](https://resend.com/docs/add-a-domain) (Resend Docs), gelesen am 2026-12-14
- [DMARC](https://resend.com/docs/dashboard/domains/dmarc) (Resend Docs), gelesen am 2026-12-14
- [API keys](https://resend.com/docs/dashboard/api-keys/introduction) und [Create API key](https://resend.com/docs/api-reference/api-keys/create-api-key) (Resend Docs), gelesen am 2026-12-14
- [Webhooks](https://resend.com/docs/dashboard/webhooks/introduction), [Create webhook](https://resend.com/docs/webhooks/create-webhook), [Event types](https://resend.com/docs/webhooks/event-types) und [Verify webhooks](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests) (Resend Docs), gelesen am 2026-12-14
- [Data Processing Addendum](https://resend.com/legal/dpa) (Resend, Stand 2025-12-31), gelesen am 2026-12-14
