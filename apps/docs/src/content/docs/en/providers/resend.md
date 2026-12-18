---
title: Resend
description: Send mails through Resend, with your own domain, an API key for sending only, and a webhook for bounces and complaints.
---

Resend is a service for sending only. It fits if your club has no Microsoft 365 or does not want to send from its mailboxes.

:::note
The steps were checked on 2026-12-18 with a real Resend account, a sending subdomain and the Free plan: sending, the webhook, the unsubscribe link and a calendar entry ([#50](https://github.com/mheob/vereinsbote/issues/50)).
:::

## Plan and limits

- **Free:** 100 mails a day and 3,000 a month, 3 domains and 1 webhook endpoint. The daily quota starts over at midnight UTC and counts sent and received mails ([Pricing](https://resend.com/pricing), [Quotas](https://resend.com/docs/knowledge-base/account-quotas-and-limits)).
- **Rate limit:** 10 requests per second per team, in every plan ([API](https://resend.com/docs/api-reference/introduction)).
- If the quota is used up, Resend refuses the mail and does not hold it back. Vereinsbote then pauses the connection for at least an hour and tries again after that.
- Resend requires a bounce rate under 4% and a spam complaint rate under 0.08%.

Enter the quota as the **Daily limit** of the connection (Free: 100). With Resend, throttling and the daily limit apply to all senders of a connection together.

## Data and agreement

A domain's region determines where Resend sends the mails from, not where it stores data: the account's data is in the USA, whichever region you pick ([Regions](https://resend.com/docs/dashboard/domains/regions)). The data processing agreement is part of the terms of use and applies once you accept them ([DPA](https://resend.com/legal/dpa)).

## 1. The domain

1. Under **Domains**, add the domain your club sends from, and choose the region **Ireland (eu-west-1)**. You cannot change the region later; you would have to delete the domain and create it again ([Regions](https://resend.com/docs/dashboard/domains/regions)). A subdomain such as `bote.<your-domain>` works too and leaves the mail of your main domain (for example Microsoft 365) untouched. Under the advanced options, leave **click tracking** and **open tracking** off: click tracking would rewrite the unsubscribe link in every mail.
2. Enter the DNS records for DKIM and SPF (`TXT` and `MX`) at your DNS provider exactly as Resend shows them on the **Records** tab. The return path is on `send.<your-domain>`. Resend shows the names relative to the zone you manage: for a domain `bote.<zone>`, the return path appears as `send.bote`, and a DNS provider such as IONOS expects exactly that in its host field. If your domain is at Cloudflare, turn off the proxy for the records ([Add a domain](https://resend.com/docs/add-a-domain)).
3. The verification often takes 15 minutes, rarely up to 72 hours.
4. **DMARC:** Resend advises starting with a cautious policy and requesting reports, for example a `TXT` record on `_dmarc.<your-domain>` (for the subdomain `bote.<zone>`: `_dmarc.bote`; the `_dmarc` that Resend shows without it would be the main domain's record) with `v=DMARC1; p=none; rua=mailto:<dmarc@your-domain>;`, and moving to `p=quarantine` later ([DMARC](https://resend.com/docs/dashboard/domains/dmarc)).

If Vereinsbote sends before the domain is verified, Resend refuses, and the connection counts as faulty.

## 2. The API key

Under **API Keys**, create a key with the permission **Sending access** and restrict it to your domain ([API keys](https://resend.com/docs/dashboard/api-keys/introduction), [Create API key](https://resend.com/docs/api-reference/api-keys/create-api-key)). Vereinsbote needs nothing more. Copy the key right away: Resend does not show it again.

## 3. The connection in Vereinsbote

1. Under **Administration → Sending** → **Add a connection**, choose the type **Resend** and enter the **API key**, plus **Mails per minute** and **Daily limit**.
2. Create a sender with an address of your domain. Only the test mail of the self test shows whether the key is correct: Resend cannot be checked without sending.
3. Resend replaces the `Message-ID` of a mail with its own (`…@eu-west-1.amazonses.com`). That does no harm: Vereinsbote matches bounces and complaints by Resend's mail ID. Every mail carries the headers `List-Unsubscribe` and `List-Unsubscribe-Post` (one-click) when the occasion has an unsubscribe link; whether a mail program such as Gmail offers its own unsubscribe button is up to it, and new senders often do not get one at first.

## 4. The webhook for bounces and complaints

Resend reports bounces and complaints by webhook. Without it, Vereinsbote learns nothing about them.

1. The ID of the connection is the last part of the address of its page under **Administration → Sending**.
2. In Resend, under **Webhooks** → **Add Webhook**, enter this address ([Create webhook](https://resend.com/docs/webhooks/create-webhook)):

   ```text
   https://<your-address>/api/webhooks/resend/<connection-id>
   ```

3. Choose the events `email.bounced` and `email.complained` ([Event types](https://resend.com/docs/webhooks/event-types)).
4. Copy the signing secret from the webhook's detail page ([Verify webhooks](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests)) and enter it in the connection as **Webhook signing secret**. It starts with `whsec_`.

After that, a bounce marks the contact as "Invalid e-mail". A complaint (the person marked the mail as spam) opts every contact the mail went to out of the occasion's area. Without the secret, Vereinsbote refuses the reports and marks nothing. If a proxy or firewall sits in front of Vereinsbote, it must let the webhook through without cookies and without a bot check.

## Sources

- [Pricing](https://resend.com/pricing) (Resend), read on 2026-12-14
- [Account quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits) (Resend Docs), read on 2026-12-14
- [API reference: Introduction](https://resend.com/docs/api-reference/introduction) (Resend Docs, Rate limit), read on 2026-12-14
- [Domains](https://resend.com/docs/dashboard/domains/introduction), [Regions](https://resend.com/docs/dashboard/domains/regions) and [Add a domain](https://resend.com/docs/add-a-domain) (Resend Docs), read on 2026-12-14
- [DMARC](https://resend.com/docs/dashboard/domains/dmarc) (Resend Docs), read on 2026-12-14
- [API keys](https://resend.com/docs/dashboard/api-keys/introduction) and [Create API key](https://resend.com/docs/api-reference/api-keys/create-api-key) (Resend Docs), read on 2026-12-14
- [Webhooks](https://resend.com/docs/dashboard/webhooks/introduction), [Create webhook](https://resend.com/docs/webhooks/create-webhook), [Event types](https://resend.com/docs/webhooks/event-types) and [Verify webhooks](https://resend.com/docs/dashboard/webhooks/verify-webhooks-requests) (Resend Docs), read on 2026-12-14
- [Data Processing Addendum](https://resend.com/legal/dpa) (Resend, as of 2025-12-31), read on 2026-12-14
