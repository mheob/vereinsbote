# Sources of the provider facts

Every fact about a provider in `processors.ts` (company and seat, location of data, data processing agreement, basis of a third-country transfer) comes from the provider's own page below, retrieved on **2026-12-12**; that date is the `asOf` of the documents (`AS_OF` in `processors.ts`). What a page does not state is a gap in the documents, never a guess. When a fact changes, update this file, the table in `processors.ts` and `AS_OF` together.

The Vereinsbote's own setup is the source of what the app does: the R2 binding with `jurisdiction: "eu"` (`apps/web/wrangler.jsonc`), the Vercel Blob store in `fra1` (the docs website, `apps/docs/src/content/docs/en/install/media-storage.md`) and Neon in Frankfurt (master spec, section on the database) as the regions it recommends. The app cannot see the region a club chose for its Vercel project, Blob store, Neon project, Resend domain or Microsoft tenant, so the documents leave each of them as a gap with the recommended value as a hint.

## Vercel (hosting, Vercel Blob)

| Fact | Value | Source |
| --- | --- | --- |
| Company and seat | Vercel Inc., a Delaware corporation, 440 N Barranca Ave #4133, Covina, CA 91723, USA | <https://vercel.com/legal/dpa> (section 1; UK addendum, importer's details) |
| Data processing agreement | Data Processing Addendum, last updated 17 March 2026, effective 31 March 2026 | <https://vercel.com/legal/dpa> |
| Scope of the DPA | "This Addendum applies to Vercel's Processing of Personal Data as a Processor under the Agreement for Customers who are on Enterprise and Pro plans." | <https://vercel.com/legal/dpa> (section 1) |
| Location | "as of the Effective Date, Vercel's primary processing facilities are in the United States"; Customer Data may be processed wherever Vercel or its subprocessors operate | <https://vercel.com/legal/dpa> (section 13.1) |
| Third-country transfer | 2021 Standard Contractual Clauses (Decision 2021/914), Modules One, Two and Three; the DPA does not mention the EU-U.S. Data Privacy Framework | <https://vercel.com/legal/dpa> (section 13.3, schedule 3) |
| Function region | "By default, Vercel Functions execute in Washington, D.C., USA (iad1) for all new projects"; the project settings change the default region | <https://vercel.com/docs/functions/configuring-functions/region> |
| Blob store region | Each store lives in one region chosen at creation; "You cannot change the region once the store is created." `fra1` is Frankfurt, Germany | <https://vercel.com/docs/vercel-blob>, <https://vercel.com/docs/regions> |

## Cloudflare (Workers, R2)

| Fact | Value | Source |
| --- | --- | --- |
| Company and seat | Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, USA | <https://www.cloudflare.com/cloudflare-customer-dpa/> (preamble, annex 1) |
| Data processing agreement | Data Processing Addendum, version 6.4, effective 3 April 2026; part of the Enterprise or Self-Serve Subscription Agreement, effective from the date the customer signed or otherwise agreed to it | <https://www.cloudflare.com/cloudflare-customer-dpa/> |
| Third-country transfer | "Cloudflare complies with the Data Privacy Framework" (EU-U.S. DPF, UK extension, Swiss-U.S. DPF), transfers under it are no Restricted Transfer; for Restricted Transfers the EU SCCs, Module Two (customer is controller) or Three (customer is processor) | <https://www.cloudflare.com/cloudflare-customer-dpa/> (sections 6.2, 6.4) |
| Location of Workers | "By default, Workers run in a data center closest to where the request was received"; Workers run on Cloudflare's global network across hundreds of locations. The app sets no placement in `wrangler.jsonc` | <https://developers.cloudflare.com/workers/configuration/placement/>, <https://developers.cloudflare.com/workers/reference/how-workers-works/> |
| Location of the scheduled run | "Workers scheduled by Cron Triggers will run on underutilized machines", to use Cloudflare's capacity; with Green Compute only in data centers powered by renewable energy. The app's tick is such a Cron Trigger (`triggers.crons` in `apps/web/wrangler.jsonc`, `scheduled` in `apps/web/src/platform/cloudflare-worker.ts`); it runs the outbox, the date rules and the other tick steps | <https://developers.cloudflare.com/workers/configuration/cron-triggers/> |
| Location of R2 with jurisdiction `eu` | "Jurisdictional Restrictions guarantee objects in a bucket are stored within a specific jurisdiction"; `eu` is the European Union; "Once an R2 bucket is created, the jurisdiction cannot be changed." | <https://developers.cloudflare.com/r2/reference/data-location/> |

## Neon (database)

| Fact | Value | Source |
| --- | --- | --- |
| Company | Neon's terms are a Product Specific Schedule between "Databricks, Inc., the parent company of Neon, LLC" and the customer, last updated 14 October 2026, subject to the Databricks Master Cloud Services Agreement | <https://neon.com/dpa> |
| Seat | Databricks Inc., 1 Sansome St., Suite 2900, San Francisco, CA 94104 (address on the agreement's page); the agreement is entered into with Databricks, Inc. (last updated 20 February 2026) | <https://www.databricks.com/legal/mcsa> |
| Data processing agreement | The MCSA incorporates the DPA by reference (section 1.4.1); <https://www.databricks.com/legal/dpa> leads to the PDF "Databricks DPA v3 (2023-07-21)"; the Neon schedule amends its section 7 (audits) | <https://www.databricks.com/legal/mcsa>, <https://www.databricks.com/legal/dpa>, <https://neon.com/dpa> |
| Third-country transfer | Restricted Transfers are governed by the Standard Contractual Clauses of Implementing Decision 2021/914, Module Two (customer is controller) and Three (customer is processor); no Data Privacy Framework named | <https://www.databricks.com/legal/dpa> (sections 1.11, 8.1, annex B) |
| Location | "Each Neon project exists in exactly one region"; "You cannot change the region for an existing project"; AWS Europe (Frankfurt) is `aws-eu-central-1` | <https://neon.com/docs/introduction/regions> |

## Microsoft (Exchange Online through Graph, Entra ID)

| Fact | Value | Source |
| --- | --- | --- |
| Company and seat | Microsoft Corporation, One Microsoft Way, Redmond, Washington 98052 USA; "Microsoft Ireland Operations Limited is Microsoft's data protection representative for the European Economic Area and Switzerland", One Microsoft Place, South County Business Park, Leopardstown, Dublin 18, D18 P521, Ireland | Microsoft Products and Services DPA, English, November 2026 ("How to Contact Microsoft"), from <https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA> |
| Data processing agreement | Microsoft Products and Services Data Protection Addendum (DPA), last updated 1 November 2026 | same |
| Third-country transfer | All transfers out of the EU, EEA, UK and Switzerland "are subject to the terms of the 2021 Standard Contractual Clauses implemented by Microsoft"; "Microsoft is certified to the EU-U.S. and Swiss-U.S. Data Privacy Frameworks" | same ("Data Transfers") |
| Location | Core Online Services store Customer Data at rest in a Geo set in the Product Terms; "For EU Data Boundary Services, Microsoft will store and process Customer Data, Personal Data … within the European Union and the European Free Trade Association (EFTA)" | same ("Location of Customer Data") |
| EU Data Boundary Services | The Product Terms list Exchange Online (Microsoft 365) and Microsoft Entra ID (Azure) as EU Data Boundary Services | <https://www.microsoft.com/licensing/terms/product/PrivacyandSecurityTerms/MPSA> ("EU Data Boundary Services") |
| Who is in scope | "For Microsoft 365, customers with a sign-up location in a country or region in the EU or EFTA are in scope for the EU Data Boundary"; not with Multi-Geo; the tenant's country is shown in the Microsoft 365 admin center; limited transfers outside the boundary remain (page dated 21 July 2026) | <https://learn.microsoft.com/en-us/privacy/eudb/eu-data-boundary-learn> |

## Resend (sending)

| Fact | Value | Source |
| --- | --- | --- |
| Company and seat | Plus Five Five, Inc. ("Company" or "Resend"), 2261 Market Street #5039, San Francisco, CA 94114 | <https://resend.com/legal/dpa> (preamble, exhibit B) |
| Data processing agreement | Data Processing Addendum, updated 31 December 2025, "attached and incorporated" into the Terms of Service, binding "upon Customer entering into the Agreement" | <https://resend.com/legal/dpa> |
| Third-country transfer | Ex-EEA transfers under the EU SCCs (Decision 2021/914), Modules One, Two and Three; "The Company complies with the EU-U.S. Data Privacy Framework (EU-U.S. DPF)" | <https://resend.com/legal/dpa> (sections 6.2, 11.1) |
| Location | "Company's primary processing operations take place in the United States" | <https://resend.com/legal/dpa> (section 6.1) |
| Sending region | The region is chosen per domain (`us-east-1`, `eu-west-1` Ireland, `sa-east-1`, `ap-northeast-1`); "Region selection controls where your emails are routed and sent from. It does not control where customer data is stored. All account data, including email metadata, logs, and API records, is stored in the United States regardless of the sending region you select." | <https://resend.com/docs/dashboard/domains/regions> |

## Sentry (error monitoring)

| Fact | Value | Source |
| --- | --- | --- |
| Company and seat | Functional Software, Inc. d/b/a Sentry, 45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA | <https://sentry.io/legal/dpa/> (preamble; schedule 1, "Data importer(s)") |
| Data processing agreement | Data Processing Addendum; the version list names "5.1.0 (Latest version - May 29, 2024)"; "effective as of the date electronically agreed and accepted by you" | <https://sentry.io/legal/dpa/>, <https://sentry.io/legal/dpa/5.0.0/> |
| Acceptance | "Legal & Compliance section of your organization's navigation menu"; only an Owner or Billing member accepts it; "Applies To: All Plans" (article of 16 September 2026) | <https://www.sentry.help/en/articles/13965008-how-do-i-sign-your-data-processing-addendum>, <https://docs.sentry.io/security-legal-pii/security/terms/> |
| Without the agreement | "Unless Customer and Sentry have entered into a DPA, Customer will not submit any Personal Data to the Service." | <https://sentry.io/terms/> (4.4) |
| Third-country transfer | "Sentry complies with the Data Privacy Framework …"; the EU Standard Contractual Clauses (2021/914), Modules 2 and 3, where the Data Privacy Framework does not apply | <https://sentry.io/legal/dpa/> (schedule 3, 1 and 2) |
| EU region | "European Union (EU) \| EU \| Frankfurt, Germany"; not changeable once chosen; error events stay in the chosen region; among others user accounts, organization settings, project metadata and DSN keys are stored in the United States | <https://docs.sentry.io/organization/data-storage-location/> |
| Processing | Sentry "may process Service Data in the United States or in countries where its Affiliates and third-party sub-processors are located" | <https://sentry.io/terms/> (4.6) |
| Ingest host of the EU | "You must use `o<number>.ingest.de.sentry.io` instead." | <https://docs.sentry.io/security-legal-pii/security/ip-ranges/> ("Event Ingestion") |

## Gaps by design

- **Node/Docker hosting, own PostgreSQL, the S3 provider, the service behind the heartbeat URL:** the club chooses them, so company, location, agreement and transfer are gaps.
- **Regions a club chooses** (Vercel Functions and Blob store, Neon project, Resend domain, Microsoft tenant): gaps with the default or the recommended value as a hint.
- **Sentry:** the pages state no EU representative under Art. 27 GDPR and do not list the sub-processors for the EU region one by one, so the documents state neither.
- The heartbeat is a plain `GET` of the URL without a body (`pingHeartbeat` in `apps/web/src/server/tick/tick.ts`), which is what the documents say it sends.
