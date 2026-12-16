# Vereinsbote – Teilplan 8: Doku-Website und Release (Design)

Stand: 2026-12-14 · Status: Freigegeben 2026-12-14

Konkretisiert Abschnitt 8 der Spec `2026-11-23-vereinsbote-design.md` (Auslieferung und Dokumentation) für Teilplan 8 (Epic #46). Wo dieses Dokument von der Spec abweicht, gilt dieses Dokument; die Spec wird im selben Schritt angepasst (siehe 13). Es baut auf dem Code der Teilpläne 1 bis 7a auf, besonders auf dem Release-Ablauf (`.github/workflows/release.yml`, Changesets), den drei Build-Zielen (`apps/web`), den E2E-Tests (`apps/web/playwright.config.ts`) und dem Paket `packages/privacy`.

Markierung **[Claude]** = Vorgabe, die im Gespräch nicht ausdrücklich abgestimmt wurde. Diese Punkte stehen am Ende gesammelt.

---

## 1. Worum es geht und warum

Der Vereinsbote ist fertig gebaut, aber nur jemand, der das Repo liest, kann ihn installieren. Die README mischt heute Betrieb (Umgebungsvariablen, Deployment, Speicher, Betrieb, Sentry) mit Entwicklung, nur auf Englisch, und es gibt weder eine Anleitung für Entra und Resend noch ein Handbuch für Ehrenamtliche. Ein Release gab es noch nicht.

Teilplan 8 bringt:

- **Die Doku-Website `vereinsbote.de`** auf Deutsch und Englisch: Installation, Updates, Anbieter, Betrieb, die Datenschutz-Vorlagen, ein Handbuch mit Screenshots und eine kurze Entwickler-Doku.
- **Einen Update-Weg für Vereine:** Fork mit allen Branches, Import in Vercel oder Cloudflare oder ein Docker-Build, alles vom Branch `release`, der nur bei einem Release weiterrückt.
- **Das erste Release 1.0.0.**

**Warum jetzt:** Die Veröffentlichung ist am 2027-01-03 (Fahrplan). Ohne Website und Release kann kein Verein den Vereinsbote betreiben.

**Erfolg:**

- Eine technisch versierte Person eines Vereins kommt nur mit `vereinsbote.de` vom Fork bis zur ersten Anmeldung, auf einer der drei Plattformen, ohne die README zu lesen.
- Nach dem nächsten Release synchronisiert sie in ihrem Fork den Branch `release`, und die Instanz aktualisiert sich samt Migrationen selbst (Docker: ein `git pull` und ein Neubau).
- Eine Ehrenamtliche findet im Handbuch, wie sie eine Einladung verschickt, mit Screenshots in ihrer Sprache, die zur veröffentlichten Version passen.
- Die Website setzt kein Cookie, lädt nichts von Dritten, besteht die axe-Prüfung, und die Datenschutz-Vorlagen zeigen ihre Lücken deutlich.
- Der Tag `web@1.0.0` existiert, `release` zeigt auf denselben Commit, und `vereinsbote.de` zeigt die Doku dieses Stands.

---

## 2. Ziele, Nicht-Ziele, Anti-Ziele

### Ziele

- `apps/docs` mit Astro und Starlight im Monorepo, statisch gebaut, Deutsch unter `/`, Englisch unter `/en/`, jede Seite in beiden Sprachen.
- Betrieb als Cloudflare Worker nur mit statischen Assets, gebaut und ausgeliefert über Workers Builds, unter `vereinsbote.de` (kostenfrei).
- Installationsanleitungen für Vercel, Cloudflare und Docker nach „Fork plus Import“, Updates über den Branch `release`, Upgrade-Hinweise pro Major.
- Anleitungen für Microsoft Entra, Resend, Sentry, Better Stack, Vercel, Neon und Cloudflare.
- Die Datenschutz-Vorlagen aus `packages/privacy` mit `GENERIC_PROFILE` in beiden Sprachen.
- Ein Handbuch für Ehrenamtliche mit Screenshots, die Playwright aus den E2E-Daten erzeugt.
- Eine kurze Entwickler-Doku (Architektur, Mitwirken, Release), die für Details aufs Repo verweist.
- Impressum und Datenschutzerklärung der Website.
- `release.yml` rückt `release` nach jedem Release vor; das erste Release ist 1.0.0.
- Die README wird zum englischen Einstieg für Entwickler; die Betreiber-Inhalte ziehen auf die Website um.

### Nicht-Ziele (für Teilplan 8)

- Deploy-Buttons und Template-Repos (Entscheidung 1).
- Doku für ältere Versionen (versionierte Doku). Die Website zeigt immer den Stand des letzten Releases.
- Weitere Sprachen.
- Screenshots in der Entra-Anleitung (Entscheidung 6).
- Screenshots in der CI erzeugen.
- Externe Links in der CI prüfen (Netz macht die Prüfung unzuverlässig) **[Claude]**.
- Eine Demo-Instanz oder ein gehosteter Vereinsbote.
- Statistik, Kommentare oder Feedback-Widgets auf der Website.
- Source Maps an Sentry (#100) und der Umzug auf `@cloudflare/vite-plugin` 2 (#111).

### Anti-Ziele (Fehlschlag, auch wenn technisch alles läuft)

- Ein Update verlangt im Fork einen Merge oder das Lösen eines Konflikts, weil die Anleitung Änderungen an Dateien verlangt. Alles Vereinsspezifische steht in Umgebungsvariablen und Plattform-Einstellungen.
- Die Website setzt ein Cookie, trackt oder lädt etwas von Dritten (Schriften, Skripte, Bilder, Suche).
- `vereinsbote.de` beschreibt ab 1.0.0 Verhalten, das die veröffentlichte Version nicht hat (Doku von `main` vor dem Release live).
- Ein Screenshot zeigt echte Personendaten.
- Für das Deployment der Website liegt ein Cloudflare-Token in GitHub oder im Repo.
- Ein Vorschau-Build der App eines Vereins läuft mit den Secrets und Bindungen der Produktion.
- Jemand außer dem Release-Workflow bewegt `release`, oder `release` wird per Force-Push umgeschrieben.
- README und Website beschreiben denselben Betriebsinhalt doppelt und laufen auseinander.

---

## 3. Rahmen

- Es gelten `AGENTS.md` und die Dateien in `docs/agents/`, besonders `supply-chain-releases.md` (Pins, Changesets, Release-Workflow), `privacy.md` (Fakten der Anbieter nur von ihren eigenen Seiten, mit Datum) und `testing.md` (Playwright-Projekte).
- Neueste stabile Versionen über den Catalog, Stand 2026-12-14: `astro` 7.5.1 (braucht Vite `^8.4.2`, das Repo bringt mit Vite+ 1.10.0 `@voidzero-dev/vite-plus-core` 8.4.2000), `@astrojs/starlight` 0.43.3 (bringt Pagefind mit), `starlight-links-validator` 0.27.2. `sharp` 0.35.6 kommt ohne Install-Skript aus, `allowBuilds` bleibt unverändert. `@astrojs/check` 0.9.12 verlangt TypeScript 5 oder 6, der Catalog hat 7.0 (siehe 7.1).
- WCAG 2.2 AA gilt auch für die Website.
- Zeitplan laut Fahrplan: Teilplan 8 vom 2026-12-21 bis 12-29, der Entwurf beginnt früher; Release-PR am 2027-01-02 (#54), Veröffentlichung am 2027-01-03.
- Owner-Issues, die schon existieren und hier hineinspielen: #49 (echter Entra-Tenant), #50 (echtes Resend-Konto), #51 (CPU-Zeit eines Imports auf Workers), #52 (Rauchtest der Vercel-Vorschau und des Cloudflare-Deployments), #54 (Release-PR freigeben).

---

## 4. Abgestimmte Entscheidungen

1. **Fork plus Import, keine Deploy-Buttons (2026-12-14):** Ein Verein forkt das Repo und importiert den Fork in Vercel oder Cloudflare, oder baut das Docker-Image aus dem Fork. Die Buttons von Vercel und Cloudflare legen eine unabhängige Kopie an, keinen Fork; damit gäbe es kein „Sync fork“. Das ersetzt „wo möglich mit Deploy-Button“ aus Spec 8.
2. **Doku auf Cloudflare, Domain `vereinsbote.de` (2026-12-14, #47):** unter der Bedingung, dass es kostenfrei ist. Geprüft: Anfragen an statische Assets sind auf dem Free-Plan kostenlos und unbegrenzt; eine Custom Domain braucht eine aktive Zone bei Cloudflare, der Free-Plan der Zone reicht. Der Owner hat die Domain gekauft.
3. **Forks synchronisieren den Branch `release` (2026-12-14):** Er zeigt immer auf das letzte Release. Plattformen nehmen ihn als Produktions-Branch; ein Update ist ein Sync dieses Branches.
4. **Die Doku geht über Workers Builds live (2026-12-14):** Cloudflare baut aus dem Repo, ohne Token in GitHub. Produktion kommt von `release`.
5. **Das erste Release ist 1.0.0 (2026-12-14, #48):** über einen `major`-Changeset für `web`.
6. **Entra nur als Text mit Links auf Microsoft Learn (2026-12-14):** Screenshots von Microsofts Oberfläche veralten schnell und wären fremde Inhalte. Das ersetzt „mit Screenshots“ aus Spec 8 für Entra. Die Screenshots der App erzeugt Playwright.
7. **Cloudflare nur mit Workers Paid (2026-12-14, #51):** Die CPU-Zeit eines Imports wird nicht gegen Workers Free gemessen; die Anleitung nennt Workers Paid als Voraussetzung (wie Spec, Entscheidung 15). #51 wird mit dem PR geschlossen, der das dokumentiert.
8. **Teil 1 (Installation, Updates, Release) und Teil 2 (Website) bestätigt (2026-12-14),** so wie in den Abschnitten 6 und 7 beschrieben.
9. **Die App `mheob-helper` schiebt `release` vor (2026-12-14):** Sie bekommt dafür zusätzlich die Berechtigung „Workflows: write“, genutzt nur im eigenen Job `release-branch` (6.4). Verworfen: ein Deploy-Key, langlebig und ein weiteres Secret.
10. **Bis 1.0.0 zeigt `vereinsbote.de` die Doku von `main` (2026-12-14):** Der Doku-Worker nimmt bis zum ersten Release `main` als Produktions-Branch, mit Domain. So laufen Domain, Kopfzeilen, CSP und die Weiterleitung von `www` lange vor dem Release. Am Release-Tag stellt der Owner auf `release` um. Vorher gibt es keine Version, der die Doku widersprechen könnte. Verworfen: die Website erst ab 1.0.0 online.

---

## 5. Bauwege

**Installation:**

- **Fork plus Import (gewählt):** Ein Fork bleibt mit dem Original verbunden, Updates sind ein Sync. Vercel und Cloudflare bauen aus dem Fork bei jedem Push.
- **Deploy-Button:** ein Klick bis zur laufenden Instanz. Verworfen: Die Kopie hat keine Verbindung zum Original, Updates gingen nur von Hand.
- **Template-Repo:** wie der Button ohne Sync. Verworfen.

**Update-Kanal:**

- **Branch `release` (gewählt):** Plattformen bauen Branches, nicht Tags; der Sync-Knopf arbeitet auf Branches. `release` bekommt nur veröffentlichte Stände.
- **`main`:** Verworfen, ein Verein bekäme unveröffentlichten Code und Migrationen.
- **Tags:** Verworfen, weder Vercel noch Workers Builds deployen einen Tag als Produktion, und ein Fork-Sync holt keine Tags.

**Hosting der Doku:**

- **Cloudflare Worker mit statischen Assets über Workers Builds (gewählt):** kostenlos, kein Secret in GitHub, Vorschau-Builds mit PR-Kommentar.
- **Deploy aus GitHub Actions mit `wrangler` und API-Token:** Verworfen, ein Cloudflare-Token läge als Secret im Repo.
- **GitHub Pages oder Vercel:** Verworfen durch Entscheidung 2.

**Screenshots:**

- **Playwright aus den E2E-Daten (gewählt):** mit erfundenen Daten, in beiden Sprachen, bei jedem Release neu.
- **Von Hand:** Verworfen, veralten mit jeder Änderung und gibt es nur in einer Sprache.

---

## 6. Installation, Updates und Release

### 6.1 Fork

- Der Verein forkt `mheob/vereinsbote` **mit allen Branches**: Im Dialog von GitHub wird „Copy the `main` branch only“ abgewählt, sonst fehlt `release`.
- **Direkt danach stellt er den Standard-Branch des Forks auf `release`** (Settings → General), noch vor dem Import **[Claude]**. Vercel baut beim Import sofort den Standard-Branch für die Produktion, Workers Builds vermutlich ebenso. Ohne die Umstellung liefe `main` mit seinen unveröffentlichten Migrationen gegen die echte Datenbank.
- Die Anleitung sagt ausdrücklich: **im Fork keine Dateien ändern.** Alles Vereinsspezifische steht in Umgebungsvariablen und Plattform-Einstellungen. Der Worker-Name `vereinsbote` und der Bucket `vereinsbote-media` aus `apps/web/wrangler.jsonc` gelten pro Cloudflare-Konto und stoßen nicht mit anderen Vereinen zusammen.
- In einem Fork laufen die Workflows erst, wenn der Verein Actions einschaltet. `release.yml` läuft trotzdem nur im Original: Der Job bekommt `if: github.repository == 'mheob/vereinsbote'` **[Claude]**, weil ein Fork die Secrets der Release-App nicht hat.

### 6.2 Plattformen

- **Vercel:** Import des Forks, Root Directory `apps/web`, Produktions-Branch `release`, Node.js 26.x. Dazu die Hinweise, die heute in der README stehen (Migrationen nur in Produktions-Builds, `VERCEL_ENV`, pnpm 12, `vp`) und die aus Teilplan 7: Vertrag zur Auftragsverarbeitung erst ab Pro, Region der Functions `fra1`, Blob-Store privat in `fra1`, Neon in Frankfurt. Ob beim Weg über den Vercel Marketplace der Vertrag mit Neon oder mit Vercel gilt, recherchiert der Builder auf den Seiten der Anbieter (Fahrplan, „Aus Teilplan 7“).
- **Cloudflare:** Workers Paid ist Voraussetzung (Entscheidung 7). Import des Forks über Workers Builds, Produktions-Branch `release`. Der Name des Workers im Dashboard muss `vereinsbote` sein, wie `name` in `apps/web/wrangler.jsonc`. Der Deploy-Befehl ist der heutige Ablauf `deploy:cloudflare` (bauen, migrieren, ausliefern), `DATABASE_URL` steht dafür als Build-Secret bereit; die übrigen Variablen sind Secrets des Workers. Der R2-Bucket wird vor dem ersten Deploy in der EU-Jurisdiktion angelegt.
  - **Builds für andere Branches bleiben aus** **[Claude]**: Eine Vorschau-Version des Workers liefe mit den Secrets und Bindungen der Produktion, also gegen die echte Datenbank und den echten Bucket (Anti-Ziel).
  - Welche Root Directory und welche Befehle Workers Builds im pnpm-Workspace braucht, klärt der Builder zuerst am Worker der Doku (7.2) und übernimmt das Ergebnis in die Anleitung. #52 prüft die Anleitung am echten Cloudflare-Deployment.
- **Docker:** Klon des Forks (oder direkt des Originals), `git checkout release`, dann der heutige Ablauf mit `docker/compose.yml`. Ein Update ist `git pull` auf `release` und `docker compose … up -d --build`. Für Docker ist der Fork optional **[Claude]**.
- Für alle drei: der manuelle Rauchtest vor dem ersten Deploy (heute README, „Manual smoke test before the first deploy“) und der erste Start über `/setup` mit `SETUP_TOKEN`, das danach entfernt wird.

### 6.3 Updates

- **Sync:** `gh repo sync <besitzer>/<fork> -b release`, oder auf GitHub der Knopf „Sync fork“ auf der Startseite des Forks (Standard-Branch `release`, 6.1). Danach baut die Plattform von selbst; die Migrationen laufen beim Deploy.
- **Geprüft (Owner-Schritt 4, #122, 2026-12-16):** Der Knopf gleicht den Standard-Branch des Forks mit dem **gleichnamigen** Branch des Originals ab, nicht mit dessen `main`. Gemessen an einem Test-Fork mit dem Stand-in-Branch `sync-test` (der Name `release` ging nicht, weil nur die App ihn anlegen darf). Der Fork braucht dafür einen eigenen `release` (Forken ohne „Copy the `main` branch only“). Die Anleitung nennt den Knopf deshalb neben `gh repo sync … -b release` **[Claude]**.
- **Upgrade-Hinweise:** eine Seite „Updates“ mit dem Ablauf und einem Abschnitt pro Major-Version (was ein Betreiber vor oder nach dem Update tun muss). Bei 1.0.0 gibt es noch keinen. Das Änderungsprotokoll verlinkt sie auf die GitHub Releases.

### 6.4 Der Branch `release` im Release-Workflow

- **Ein eigener Job `release-branch`** in `release.yml`, nach dem Job `release`, bei jedem Lauf (Push auf `main` und `workflow_dispatch`) **[Claude]**:
  - Er holt die Tags und bestimmt den neuesten `web@*`-Tag.
  - Fehlt `release` oder liegt er dahinter, schiebt er ihn per `git push` **ohne** `--force` auf diesen Tag, also nur als Fast-Forward. Beim ersten Release legt der Push den Branch an.
  - Steht `release` schon dort, tut er nichts. Ein fehlgeschlagener Push wird damit durch einen erneuten Lauf (`workflow_dispatch`) repariert, ohne dass jemand `release` von Hand bewegt.
- **Warum ein eigener Job:** GitHub lehnt den Push einer App ab, wenn er Dateien unter `.github/workflows/` ändert und die App die Berechtigung „Workflows“ nicht hat. Ein Fast-Forward über Commits von `main` ändert diese Dateien fast immer (Renovate pflegt die Pins wöchentlich). Beim ersten Release fiele das noch nicht auf, erst beim zweiten.
  - Den Push macht die App `mheob-helper` (Entscheidung 9). Ihr Token mit `contents: write` und `workflows: write` entsteht erst in diesem Job, direkt vor dem Push. Der Job `release` behält sein Token mit `contents: write` und `pull-requests: write`.
  - In diesem Job läuft sonst nur `actions/checkout`, ohne Installation und ohne fremde Skripte.
- **Ruleset für `release`** (Owner-Schritt): Anlegen, Ändern und Löschen eingeschränkt, Force-Push gesperrt, als einzige Ausnahme die App `mheob-helper`. Es muss vor dem ersten Release stehen.
- README, Abschnitt „Releases“ (auch „Setup by the owner“: die zusätzliche Berechtigung der App), und `docs/agents/supply-chain-releases.md` (die Regel zu den Rechten der Workflows) beschreiben den Branch, den Job, das Ruleset und den Schutz vor Läufen in Forks.
- **Vor 1.0.0** gibt es `release` noch nicht. Der Rauchtest am echten Deployment (#52) nimmt bis dahin `main` als Produktions-Branch und weicht nur darin von der Anleitung ab.

### 6.5 Das erste Release 1.0.0

- Ein `major`-Changeset für `web` mit dem Text „First stable release.“ **[Claude]**. Die vorhandenen `minor`-Changesets bleiben und landen im Änderungsprotokoll; der höchste Sprung gewinnt, aus `0.0.0` wird `1.0.0`.
- Er kommt mit dem letzten PR dieses Teilplans (12), damit der Release-PR (#11, freigegeben in #54) erst dann auf 1.0.0 springt.
- Der Satz „the initial changeset (`minor`) turns `0.0.0` into `0.1.0`“ in der README wird ersetzt.

---

## 7. Die Doku-Website

### 7.1 Ort und Technik

- `apps/docs`, Paket `docs`, privat, ohne `version` (wie `packages/privacy`; Changesets versioniert es nicht). Abhängigkeiten nur über den Catalog.
- Astro mit Starlight, rein statisch (`output: 'static'`), `site: 'https://vereinsbote.de'` (kanonische Adressen, Sitemap).
- **Sprachen:** Deutsch ist die Wurzel (`/`), Englisch liegt unter `/en/`. Jede Seite gibt es in beiden Sprachen. Ein Test vergleicht die Seiten unter `src/content/docs/` mit denen unter `src/content/docs/en/` und schlägt fehl, wenn eine fehlt **[Claude]**.
- **Suche:** Pagefind aus Starlight, läuft im Browser, ohne Dritte.
- **Schriften:** der System-Font-Stack von Starlight, keine Webfonts.
- **Befehle:** `vp run --filter docs dev`, `build` und `preview` (wie im Fahrplan, „Teilplan 8 (Astro)“). Der Build prüft die internen Links (`starlight-links-validator`) **[Claude]**.
- **Kein `astro check`** **[Claude]**: Es bräuchte ein zweites, älteres TypeScript neben 7.0. Logik steht deshalb in `.ts`-Dateien, die `vp check` und Vitest prüfen; `.astro`-Dateien bleiben dünne Vorlagen. `vp check` bleibt bei 0 Fehlern und 0 Warnungen.
- Ein neuer Bereich in `docs/agents/` (z. B. `docs-website.md`) mit Aufbau, Befehlen, Sprachregel, Screenshots und Deployment, verlinkt aus `AGENTS.md` **[Claude]**.

### 7.2 Betrieb

- **Worker `vereinsbote-docs`** nur mit statischen Assets (`apps/docs/wrangler.jsonc`: `assets.directory` auf die Build-Ausgabe, `not_found_handling: "404-page"`, kein `main`, keine Bindungen, keine Secrets). Die Custom Domain steht als Route mit `custom_domain: true` in derselben Datei, damit sie versioniert ist **[Claude]**.
- **Workers Builds** (Einstellungen im Dashboard, Owner-Schritt):
  - Repo `mheob/vereinsbote`; die GitHub-App von Cloudflare nur für dieses Repo installiert.
  - Produktions-Branch bis 1.0.0 `main`, danach `release` (Entscheidung 10).
  - **Builds für andere Branches** (Vorschau-URL, Kommentar im PR) nur, wenn Workers Builds keine PRs aus Forks baut **[Claude]**. Jeder Build bekommt ein API-Token des Cloudflare-Kontos, das deployen darf, und das Konto hält auch die Zone `vereinsbote.de`. Ein fremder PR könnte die Build-Skripte ändern und das Token nutzen. Baut Workers Builds Fork-PRs, oder sagt Cloudflares Doku nichts dazu, bleiben diese Builds aus; die CI baut die Doku ohnehin in jedem PR.
  - Build Watch Paths: `apps/docs/*`, `packages/privacy/*`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `package.json`, `.node-version`.
  - Build-Variable `VP_GIT_HOOKS=0`, wie in der CI.
  - **Bei Workers Builds noch ungeprüft:**
    - Nimmt das Build-Image Node 26 aus `.node-version` und pnpm 12 aus `packageManager`? Belegt sein Standard nur Node 24 und pnpm 9, installiert der Build mit `SKIP_DEPENDENCY_INSTALL=1` selbst (`pnpm install --frozen-lockfile`).
    - Welche Root Directory braucht der Workspace?
    - Baut Workers Builds auch PRs aus Forks (siehe oben)?

    Der Builder klärt das beim ersten Build und schreibt das Ergebnis in `docs/agents/` und in die Cloudflare-Anleitung (6.2).
- **Domain:** `vereinsbote.de` als Custom Domain des Workers. `www.vereinsbote.de` leitet mit 301 auf die Domain ohne `www` (eine Redirect Rule der Zone; `www` braucht dafür einen proxied DNS-Eintrag), Owner-Schritt.
- **Kopfzeilen** über `public/_headers` (Cloudflare wendet sie auf die Assets an):
  - `Content-Security-Policy` ohne `'unsafe-inline'` und ohne `'unsafe-eval'` für Skripte. Inline-Skripte von Starlight laufen über Hashes, etwa über die CSP-Unterstützung von Astro.
  - `'wasm-unsafe-eval'` ist erlaubt, weil Pagefind WebAssembly lädt; das erlaubt kein `eval` von JavaScript **[Claude]**. Styles bekommen `'unsafe-inline'` nur, wenn Starlight es nachweislich braucht.
  - `frame-ancestors 'none'`.
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`, ohne `preload` **[Claude]**.
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` ohne Freigaben.
- **Keine Cookies, kein Tracking:** Cloudflare Web Analytics bleibt aus, keine Einbettungen.
- **Was live ist:** Produktion zeigt ab 1.0.0 den Stand von `release`, vorher den von `main`. Eine Doku-Änderung auf `main` geht mit dem nächsten Release live; eine dringende Korrektur kommt mit einem `patch`-Release **[Claude]**. Vorschau-Builds zeigen `main` und PR-Branches.

### 7.3 Inhalte

Die Gliederung, auf beiden Sprachen gleich **[Claude]**:

- **Start:** was der Vereinsbote ist, für wen, was er kann und was nicht; Link zum Repo. Die Startseite hat als `splash` keine Seitenleiste, deshalb verlinken der Hero die Installation und das Handbuch und Karten am Ende die erste Seite jedes Abschnitts (#138).
- **Installation:**
  - Überblick: was man braucht (PostgreSQL, Mail-Anbieter, eine Domain), welche Plattform wofür.
  - Fork (6.1).
  - Je eine Seite für Vercel, Cloudflare und Docker (6.2).
  - Erster Start (`/setup`), Umgebungsvariablen (Referenz, heute README), Bilder-Speicher, Rauchtest vor dem ersten Deploy.
  - Updates und Upgrade-Hinweise (6.3).
- **Anbieter:**
  - **Microsoft Entra:** App-Registrierungen für Anmeldung und Versand, RBAC for Applications mit nur `Mail.Send` und `Mail.Read` auf die Absenderpostfächer, Ablaufdatum des Secrets. Nur Text mit Links auf Microsoft Learn (Entscheidung 6).
  - **Resend:** Domain und DNS-Einträge, Tarifgrenzen, API-Key mit „Sending access“, Webhook für Rückläufer.
  - **Sentry** nach Design 7a, Abschnitt 10.4: Organisation in der EU-Region, Vertrag unter „Legal & Compliance“, `SENTRY_DSN`, optional `SENTRY_ENVIRONMENT`, Rate-Limit auf dem DSN-Schlüssel.
  - **Better Stack:** Heartbeat über `HEARTBEAT_URL`.
  - **Vercel, Neon und Cloudflare:** Tarif, Vertrag, Region (6.2).
- **Betrieb:** was heute in der README unter „Operations“ für Betreiber steht, darunter `SETUP_TOKEN` entfernen, `APP_SECRET` wechseln, Reverse Proxy, Datenbank-Pools, Warn-Mails, Startseite „Betrieb“, Health, Sentry.
- **Datenschutz:** die drei Vorlagen (7.4) und ein Hinweis, dass die Datenschutz-Seite der App sie mit dem Profil der eigenen Instanz zeigt.
- **Handbuch** für Ehrenamtliche, mit Screenshots (7.5):
  - Anmelden, Startseite.
  - Kontakte: Import von Mitgliedern und Partnern, Sperren und Abmeldungen, verwaiste Einträge, Auskunft.
  - Gestaltung und Layouts; Vorlagen mit Editor, Vorschau, Bildern, HTML-Import und Startvorlagen.
  - Anlässe: manuell mit Terminen, mit Datumsregel und Sonntagsvorschau, Rechnungen.
  - Versand: Testmail, Wellen, Versandübersicht, Rückläufer.
  - Administration: Benutzer, Bereiche, Stufen, Absender, Datenschutz-Seite.
- **Entwickler:**
  - Architektur: Monorepo, Stack, drei Plattformen, „eine Tür pro Sache“.
  - Mitwirken: verweist auf `CONTRIBUTING.md` und `AGENTS.md`.
  - Release-Ablauf.
- **Rechtliches:**
  - Impressum.
  - Datenschutzerklärung der Website: Verantwortlicher, Hosting bei Cloudflare mit Server-Logs, keine Cookies, kein Tracking, Links zu GitHub.
  - Die Fakten zu Cloudflare kommen von Cloudflares eigenen Seiten, mit Quelle und Lesedatum wie in `packages/privacy/src/sources.md`.
  - Die englische Fassung ist eine Übersetzung, verbindlich ist die deutsche **[Claude]**.

**Fakten der Anbieter** (Tarife, Regionen, Verträge, Menüpfade) stammen von den Seiten der Anbieter und tragen ein Lesedatum, wie in `docs/agents/privacy.md`.

### 7.4 Die Datenschutz-Vorlagen auf der Website

- Eine Astro-Komponente rendert `privacyDocuments(GENERIC_PROFILE, locale)` beim Build, in beiden Sprachen **[Claude]**: kein React auf der Website.
- **Lücken** (`{ gap }`) wie auf der Datenschutz-Seite der App (`apps/web/src/components/privacy/privacy-document.tsx`): `<mark>` mit dem Text der Lücke, für Screenreader „Lücke:“ bzw. „Gap:“ davor, im Druck sichtbar.
- Die Quellen bleiben in `packages/privacy/src/sources.md`; die Website kopiert keine Fakten.

### 7.5 Screenshots

- Ein eigener Playwright-Lauf in `apps/web` **[Claude]**:
  - Er läuft nach den E2E-Projekten auf deren Daten (erfundene Daten, `example.org`), damit es Kontakte, Vorlagen, Wellen und Rechnungen zu zeigen gibt.
  - Er öffnet die Seiten des Handbuchs einmal auf Deutsch und einmal auf Englisch (über das Cookie `locale`), mit fester Größe (1280 × 800) und ohne Animationen.
  - Er schreibt PNGs nach `apps/docs/src/assets/screenshots/<de|en>/<name>.png`.
- Befehl z. B. `vp run --filter web screenshots`. Er läuft nicht im normalen E2E-Lauf und nicht in der CI, sondern lokal vor jedem Release; die Bilder werden committet. README, `CONTRIBUTING.md` und `docs/agents/` nennen den Schritt in der Release-Checkliste.
- Etwa 20 bis 30 Bilder pro Sprache **[Claude]**. Astro optimiert sie beim Build (`astro:assets`).
- Jedes Bild hat einen Alternativtext in der Sprache der Seite.
- Auch die englischen Bilder zeigen teils deutsche Beispieldaten: Die Startvorlagen sind bewusst deutsche Inhalte (`apps/web/src/mail/starters/`). Das passt zum Produkt.

### 7.6 README und Repo-Doku

- **README** (Englisch) ist ein kurzer Einstieg: was der Vereinsbote ist, Link auf `vereinsbote.de` mit den Bereichen der Website, ein Schnellstart für Entwickler, Sicherheit, Lizenz. Alles für die Entwicklung steht in `CONTRIBUTING.md`: lokale Entwicklung, Tests und E2E, den lokalen Rauchtest der Cloudflare-Build, die Fake-Provider, die Beispiel-Mails, CI, Security Scanning, Releases, Supply Chain, Pull Requests und Merge (so seit der Überarbeitung am 2026-12-16).
- **Auf die Website ziehen um**, in Deutsch und Englisch:
  - Environment variables, Builds and deployment (ohne den lokalen Rauchtest), Image storage, Operations, Error monitoring.
  - Der Teil von Brand, Templates, Contacts und Sending, der Verhalten für Benutzer beschreibt, geht ins Handbuch.
- **Nichts geht verloren:** Eine Implementierungs-Angabe aus diesen Abschnitten, die noch nicht in `docs/agents/` steht, kommt dorthin **[Claude]**.
- `AGENTS.md` und `CONTRIBUTING.md` bekommen die neuen Befehle und die Regel aus 7.7; die Spec und der Fahrplan werden angepasst (13).

### 7.7 Pflege und CI

- **Regel** in `AGENTS.md` und `CONTRIBUTING.md`: Wer Verhalten, Einstellungen oder Abläufe ändert, passt die Doku im selben PR an, in beiden Sprachen.
- **CI-Job `docs`** **[Claude]**:
  - baut die Website (Typen, interne Links) und führt den Test der Sprachen aus;
  - startet die gebaute Website so, wie Cloudflare sie ausliefert, mit `_headers` (z. B. `wrangler dev` im Paket `docs`);
  - prüft mit Playwright und axe je Seitentyp eine Seite in beiden Sprachen: Start, eine Anleitung mit Code und Tabelle, eine Handbuch-Seite mit Screenshot, die Datenschutz-Vorlagen, die geöffnete Suche, die 404-Seite;
  - lässt eine Seite scheitern, die eine CSP-Verletzung oder eine Anfrage an einen fremden Origin auslöst.
- **Changesets:** Ein PR, der nur die Doku ändert, bekommt einen leeren Changeset (wie heute für Doku und CI).

---

## 8. Owner-Schritte

Je ein Issue mit Label `ops 🛠️` und Fälligkeitsdatum, unter dem Epic #46 **[Claude]**:

1. **Cloudflare-Zone:** Zone `vereinsbote.de` im Free-Plan anlegen und beim Registrar die Nameserver auf Cloudflare umstellen.
2. **Worker der Doku:**
   - Die GitHub-App von Cloudflare nur für `mheob/vereinsbote` installieren.
   - Den Worker `vereinsbote-docs` per Import anlegen, mit den Einstellungen aus 7.2.
   - Die Custom Domain prüfen und die Redirect Rule für `www` anlegen.
   - Das braucht PR 2 (12).
3. **Ruleset für `release`** und die Berechtigung „Workflows: write“ für die Installation der App `mheob-helper` (6.4), vor dem ersten Release.
4. **Test-Fork:** Standard-Branch auf `release` stellen und prüfen, ob „Sync fork“ den Branch `release` des Originals holt und nicht `main` (6.3). Ein eigenes Repo lässt sich nicht ins selbe Konto forken; der Test braucht eine Organisation oder ein zweites Konto.
5. **Angaben fürs Impressum:** Name, Anschrift und eine Kontakt-Adresse. Die Adresse kann über Cloudflare Email Routing auf ein privates Postfach weiterleiten.
6. **Am Release-Tag:** Sobald `web@1.0.0` und `release` existieren, den Produktions-Branch des Doku-Workers von `main` auf `release` umstellen und prüfen, dass `vereinsbote.de` neu gebaut wurde (Entscheidung 10).

Schon vorhanden: #49, #50, #52 und #54. Nach den Erfahrungen aus #49 und #50 werden die Anleitungen für Entra und Resend nachgebessert.

---

## 9. Sicherheit und Datenschutz

- Die Website hat keine Secrets, keine Formulare, keine Cookies und lädt nichts von Dritten; die CSP aus 7.2 setzt das durch, der CI-Job prüft es.
- Workers Builds bekommt Zugriff nur auf `mheob/vereinsbote`; im Repo liegt kein Cloudflare-Token. Fremder Code läuft nie mit dem Token der Builds (7.2).
- `release` bewegt nur der Job `release-branch`, als Fast-Forward (6.4).
- Die Anleitungen geben nie echte Schlüssel, Tenant-IDs oder Adressen als Beispiel, nur erfundene (`example.org`, Platzhalter).
- Screenshots zeigen nur E2E-Daten.
- Die Cloudflare-Anleitung warnt vor Vorschau-Builds der App (6.2).

---

## 10. Tests (Pflicht)

- **Unit (Vitest):** der Test der Sprachen (7.1); das Rendern der Datenschutz-Vorlagen mit Lücken, wenn es Logik außerhalb von `.astro` gibt.
- **Docs-CI (7.7):** Build mit Typen und internen Links, axe pro Seitentyp in beiden Sprachen, keine CSP-Verletzung, keine fremden Origins.
- **Release-Workflow:** Den Job `release-branch` prüft der Builder mit `actionlint`, falls verfügbar, und am echten ersten Release (#54). Ein Fehler dort lässt Tag und GitHub Release bestehen; ein erneuter Lauf über `workflow_dispatch` holt `release` nach (6.4). Die README sagt das.
- **Screenshots:** Der Lauf schlägt fehl, wenn eine Seite nicht lädt oder ein erwartetes Element fehlt, statt ein leeres Bild zu speichern.
- **Anleitungen:** #52 prüft die Anleitungen für Vercel und Cloudflare am echten Deployment, #49 und #50 die für Entra und Resend.

---

## 11. Dem Builder überlassen

- Die Seitennamen und Slugs (englisch, wie aller Code), die Navigation von Starlight und die Texte.
- Wie die CSP die Inline-Skripte von Starlight erlaubt (Hashes über Astro oder in `_headers`).
- Die genauen Befehle von Workers Builds im Workspace (7.2) und wie der Fallback aussieht, falls Node 26 oder pnpm 12 fehlen.
- Wie der Screenshot-Lauf eingebunden wird (eigene Playwright-Config oder ein Projekt hinter einer Umgebungsvariable) und welche Seiten genau fotografiert werden.
- Wo die Tests von `apps/docs` laufen (Projekte in der Root-`vite.config.ts`).
- Wie die axe-Prüfung der Website organisiert ist; `apps/web/e2e/helpers/a11y.ts` kann als Vorbild dienen.

---

## 12. Lieferung

Ein Design, sechs PRs, je ein Issue unter dem Epic #46 (wie Teilplan 7) **[Claude]**:

1. **Branch `release`:** der Job `release-branch` in `release.yml`, der Schutz vor Läufen in Forks, README „Releases“, `supply-chain-releases.md`. Unabhängig von den anderen PRs; braucht vor dem ersten Release Owner-Schritt 3.
2. **Grundgerüst der Website:**
   - `apps/docs` mit Astro, Starlight, Sprachen, Suche, `wrangler.jsonc` und `_headers`; Startseite, Impressum und Datenschutzerklärung.
   - Test der Sprachen, CI-Job `docs`, Befehle in README, `AGENTS.md`, `CONTRIBUTING.md` und `docs/agents/`.
   - Braucht die Owner-Schritte 1 und 2 für den ersten Build. Bis die Angaben fürs Impressum da sind, stehen Lücken darin, und es geht kein Release raus.
3. **Installation, Updates, Anbieter, Betrieb:** zieht die Betreiber-Inhalte aus der README um, die Anleitungen aus 7.3, Workers Paid (schließt #51).
4. **Datenschutz-Vorlagen** auf der Website (7.4).
5. **Screenshots und Handbuch** (7.5).
6. **Entwickler-Doku, Upgrade-Hinweise, 1.0.0:** der `major`-Changeset (6.5), Anpassungen an Spec und Fahrplan (13).

Reihenfolge: PR 1 jederzeit; PR 2 vor 3 bis 6; PR 6 zuletzt. Jeder PR bekommt einen Changeset (leer, außer PR 6).

---

## 13. Änderungen an Spec und Fahrplan

- **Spec 8:**
  - „wo möglich mit Deploy-Button“ wird zu „Fork plus Import, Updates über den Branch `release`“ (Entscheidungen 1 und 3).
  - „Anleitung für Microsoft Entra mit Screenshots“ wird zu „nur Text mit Links auf Microsoft Learn“ (Entscheidung 6).
  - Dazu die Domain `vereinsbote.de` und Cloudflare als Hosting der Doku.
- **Fahrplan:** Teilplan 8 mit Verweis auf dieses Design, den PRs und Issues; #47 und #48 sind entschieden; „Aus Teilplan 2“ (#51) als erledigt durch die Doku von Workers Paid; „Aus Teilplan 7“ und „Betriebsüberwachung“ als erledigt, sobald die Anleitungen stehen.

---

## 14. [Claude]-Entscheidungen zur Prüfung

- `release.yml` läuft nur im Original (`github.repository`).
- Der Fork bekommt `release` als Standard-Branch, vor dem Import.
- Der Test-Fork (#122) hat den Sync-Knopf belegt: Er holt den gleichnamigen Branch des Originals. Die Anleitung nennt ihn neben `gh repo sync -b release`.
- Eigener Job `release-branch`, der bei jedem Lauf auf den neuesten Tag vorrückt; Reparatur per `workflow_dispatch`.
- Für Docker ist der Fork optional.
- Keine Builds für andere Branches beim Cloudflare-Worker der App.
- Vorschau-Builds der Doku nur, wenn Workers Builds keine Fork-PRs baut.
- Text des `major`-Changesets.
- Test, dass jede Seite in beiden Sprachen existiert.
- `starlight-links-validator` im Build; kein `astro check` (TypeScript 7); keine Prüfung externer Links in der CI.
- Ein eigener Bereich `docs/agents/docs-website.md`.
- Custom Domain als Route in `apps/docs/wrangler.jsonc`.
- `'wasm-unsafe-eval'` in der CSP für Pagefind; HSTS ohne `preload`.
- Doku-Änderungen gehen mit dem nächsten Release live; dringende Korrekturen mit einem `patch`-Release.
- Gliederung der Website (7.3).
- Datenschutzerklärung: Deutsch ist verbindlich.
- Datenschutz-Vorlagen als Astro-Komponente ohne React.
- Screenshot-Lauf: Ort, Größe, Anzahl, nur lokal vor dem Release.
- Implementierungs-Angaben aus der README wandern nach `docs/agents/`.
- Aufbau des CI-Jobs `docs` (Auslieferung wie bei Cloudflare, axe, CSP, fremde Origins).
- Owner-Schritte als eigene Issues; sechs PRs mit je einem Issue.

