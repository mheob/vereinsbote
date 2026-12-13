# Vereinsbote – Teilplan 7a: Fehlerüberwachung mit Sentry (Design)

Stand: 2026-12-12 · Status: Freigegeben 2026-12-12

Ergänzt die Spec `2026-11-23-vereinsbote-design.md` (Abschnitt 6.10, Betriebsüberwachung) um den kleinen Teilplan, den der Fahrplan unter „Betriebsüberwachung“ vor Teilplan 8 gelegt hat (Epic #43, Issues #44 und #45). Wo dieses Dokument von der Spec oder von #44 abweicht, gilt dieses Dokument; die Spec wird im selben Schritt angepasst (siehe 13). Es baut auf dem Code der Teilpläne 1 bis 7 auf, besonders auf `errorLabel` (`apps/web/src/server/error-label.ts`), dem Request-Scope auf Cloudflare (`apps/web/src/platform/context.ts`, `request-scope.ts`), `platform.waitUntil` (`createBackgroundRunner`) und dem Paket `packages/privacy`.

Markierung **[Claude]** = Vorgabe, die im Gespräch nicht ausdrücklich abgestimmt wurde. Diese Punkte stehen am Ende gesammelt.

---

## 1. Worum es geht und warum

Fällt in einer Instanz etwas aus, erfährt der Betreiber es heute nur aus den Logs seiner Plattform oder aus der Startseite (Betrieb: der letzte Tick, gestörte Anbindungen). Ein Fehler beim Laden einer Seite, beim Speichern oder im Browser eines Benutzers bleibt unbemerkt, bis sich jemand meldet. Die Logs tragen bewusst nur Fehlercodes (`errorLabel`), nie Meldungstexte, Adressen oder Tokens.

Teilplan 7a bringt eine **optionale Fehlerüberwachung mit Sentry**: Setzt der Betreiber eine DSN eines Sentry-Projekts in der **EU-Region**, meldet die Instanz unerwartete Fehler von Server und Browser an Sentry, auf Node/Docker, Vercel und Cloudflare Workers. Die Meldungen tragen dieselbe Linie wie die Logs: Fehlerart, Fehlercode und die Stelle im Code, **keine personenbezogenen Daten**. Ohne DSN ändert sich nichts.

**Warum jetzt:** Vor der Veröffentlichung am 2027-01-03, damit Teilplan 8 die Umgebungsvariablen und den Auftragsverarbeiter in Anleitung und Datenschutz-Vorlagen beschreiben kann (Fahrplan, „Betriebsüberwachung“, entschieden am 2026-11-26).

**Erfolg:** Ein Admin des Vereins legt in Sentry eine Organisation in der EU-Region an, nimmt dort den Vertrag zur Auftragsverarbeitung an und trägt die DSN als `SENTRY_DSN` ein. Bricht danach das Speichern eines Partners mit einem Datenbankfehler ab, steht in Sentry ein Event „server function failed“ mit `23505`, der Stelle im Server-Bundle, Plattform, Version und Umgebung, aber ohne Partnernamen, Adresse oder Anfrage. Stürzt im Browser eines Benutzers die Vorschau ab, steht dort ein Event mit `TypeError` und dem Routenmuster `/templates/$templateId`, ohne Meldungstext und ohne die IP-Adresse des Benutzers. Die Datenschutz-Seite der Instanz nennt Sentry als Auftragsverarbeiter.

---

## 2. Ziele, Nicht-Ziele, Anti-Ziele

### Ziele

- Optional pro Instanz über `SENTRY_DSN` (und optional `SENTRY_ENVIRONMENT`); nur DSNs der EU-Region werden angenommen.
- Server meldet jeden unerwarteten Fehler (einen geworfenen Fehler aus dem Code), den er heute mit `console.error` und Label loggt, über eine einzige Tür, auf allen drei Plattformen. Bekannte Betriebszustände, die Startseite oder Warn-Mails schon zeigen, gehen durch dieselbe Tür nur ins Log (Entscheidung 5).
- Browser meldet unbehandelte Fehler, abgewiesene Promises und Fehler, die der Router abfängt, an eine Route der eigenen Instanz (Tunnel); der Server prüft, bereinigt und leitet weiter.
- Jedes Event wird nach einer Positivliste neu gebaut; nichts außerhalb der Liste erreicht Sentry.
- Sentry als Auftragsverarbeiter in `packages/privacy`, mit Quelle und Lesedatum in `packages/privacy/src/sources.md`; die Datenschutz-Seite der App zeigt ihn, wenn die Instanz eine DSN hat.
- Ein CI-Rauchtest der Cloudflare-Laufzeit (#45), der auch belegt, dass ein Worker bereinigte Events sendet.

### Nicht-Ziele (für Teilplan 7a)

- Tracing, Performance, Profiling, Session Replay, User Feedback, Logs an Sentry, Release Health.
- Source Maps hochladen. Browser-Frames bleiben Positionen im minifizierten Bundle (Entscheidung 3); der Upload wird ein eigenes Issue nach v1. Der Server-Build ist nicht minifiziert, seine Frames sind lesbar.
- Selbst gehostetes Sentry oder andere Dienste mit Sentry-Protokoll (GlitchTip, Bugsink).
- Die Anleitung für Sentry und für Better Stack über `HEARTBEAT_URL` und alle Texte der Doku-Website: Teilplan 8 (#46). Dieses Design nennt dafür die Fakten (Abschnitt 10.4).
- Warnungen (`console.warn`) melden.

### Anti-Ziele (Fehlschlag, auch wenn technisch alles läuft)

- Ein Event enthält eine E-Mail-Adresse, einen Namen, einen Feldwert, ein Token, eine URL mit Token oder ID, einen Meldungstext, ein Cookie, einen Header oder die IP-Adresse einer Person.
- Eine Instanz ohne DSN verhält sich anders als heute: andere Logs, eine neue Route, zusätzliche Skripte oder Anfragen im Browser.
- Ein Fehler beim Melden (Sentry nicht erreichbar, Kontingent erschöpft) bricht eine Anfrage, einen Tick oder eine Seite ab oder verzögert die Antwort.
- Das Workers-Bundle enthält Node-Module, OpenTelemetry oder Code mit `eval`/`new Function`; die CSP braucht eine Lockerung.
- Eine Fehlerschleife (ein Tick, der bei jedem Lauf scheitert; ein Browser, der in einer Schleife wirft) verbraucht das Sentry-Kontingent des Vereins.

---

## 3. Rahmen

- Es gelten `AGENTS.md` und die Dateien in `docs/agents/` (besonders `server-platform.md`: Request-Scope auf Cloudflare, `platform.waitUntil`, keine Node-Module im Workers-Bundle, Logs nur über `errorLabel`; `frontend.md`: CSP mit Nonce, kein `eval`; `privacy.md`: Fakten der Anbieter nur von ihren eigenen Seiten, mit Datum).
- Neueste stabile Versionen (Catalog, `catalogMode: strict`, danach `pnpm check:catalog` und `pnpm check:vite-plus`). Stand 2026-12-12: `@sentry/core` und `@sentry/browser` 11.27.0.
- Zeitplan: Der Fahrplan sah 2026-12-18 bis 12-21 vor; Teilplan 7 war am 2026-12-12 fertig, 7a beginnt am selben Tag. Die Veröffentlichung ist am 2027-01-03.

---

## 4. Abgestimmte Entscheidungen

1. **Browser über die eigene Instanz (Tunnel), nicht direkt (2026-12-12):** Der Browser sendet an eine Route der Instanz, der Server bereinigt und leitet weiter. Sentry sieht keine IP-Adresse eines Benutzers oder Mail-Empfängers, Werbeblocker greifen nicht, und **die CSP ändert sich nicht** (`connect-src 'self'` reicht). Das weicht vom Text von #44 („CSP release for the Sentry endpoint“) ab und ersetzt ihn.
2. **#45 gehört dazu (2026-12-12):** Der CI-Rauchtest der Cloudflare-Laufzeit wird ein eigener PR nach den Sentry-PRs und prüft auch das Melden auf workerd.
3. **Keine Source Maps in diesem Teilplan (2026-12-12):** Kein `@sentry/vite-plugin`, kein Build-Secret. Der optionale Upload wird ein Issue nach v1.
4. **Bauweise S1 + C1 (2026-12-12):** Server mit `@sentry/core` allein (`ServerRuntimeClient`, Transport über `fetch`, keine Integrationen) auf allen drei Plattformen; Browser mit einem eigenen kleinen Melder ohne Sentry-Code, der Server zerlegt den Stack mit `defaultStackParser` aus `@sentry/browser` (siehe 5).
5. **Wiederkehrende Fehler (2026-12-12):** Zustände, die Startseite oder Warn-Mails schon zeigen (gestörte Anbindung, HTTP-Status von Heartbeat und Tick-Kette, abgewiesene Webhooks und ähnliche), gehen nur ins Log, nicht an Sentry. Geworfene Fehler aus dem Code gehen an Sentry, pro Isolate derselbe Schlüssel höchstens einmal pro Stunde. Die Anleitung in Teilplan 8 empfiehlt ein Rate-Limit auf dem DSN-Schlüssel in Sentry als Grenze über alle Isolates. Verworfen: jeden Tick melden (eine Störung kann das Kontingent des Vereins aufbrauchen, etwa 96 Events am Tag pro Quelle) und Tick-Schritte nur beim Übergang melden (mehr Code für einen Fall, den das Rate-Limit in Sentry abdeckt).

---

## 5. Bauwege

**Server:**

- **S1 – `@sentry/core` allein (gewählt):** `ServerRuntimeClient` mit einem Transport aus `createTransport` über `fetch`, ohne Integrationen, mit `nodeStackLineParser` für V8-Stacks (Node und workerd). Ein Codepfad für drei Plattformen; `@sentry/core` hat nur `@sentry/conventions` als Abhängigkeit, kein Node-Modul, kein `eval` (geprüft an 11.27.0). Envelope, DSN-Auswertung und Rate-Limits (429, `Retry-After`) bleiben bei Sentry.
- **S2 – Plattform-SDKs:** `@sentry/tanstackstart-react` (serverseitig `@sentry/node`: OpenTelemetry, `--import`-Hook, auf Workers nicht lauffähig) plus `@sentry/cloudflare` (OpenTelemetry, `@sentry/server-utils`, AsyncLocalStorage). Verworfen: drei Konfigurationen, automatische Instrumentierung mit vielen Quellen personenbezogener Daten (Request, Header, Breadcrumbs), die einzeln abzuschalten wären.
- **S3 – ohne Sentry-Paket:** DSN-Parser, Envelope und Transport selbst (~150 Zeilen). Verworfen: Wir pflegten ein fremdes Protokoll samt Rate-Limit-Verhalten.

**Browser:**

- **C1 – eigener Melder (gewählt):** etwa 40 Zeilen ohne Fremdcode; schickt Fehlertyp, Stack-Text ohne Meldung und Routenmuster als JSON an die eigene Route. Die einzige Eingabe von außen ist ein kleines, mit zod geprüftes JSON; die Bereinigung gibt es einmal, auf dem Server.
- **C2 – `@sentry/browser` mit `tunnel`:** nachgeladen etwa 25 KB gzip, mit Duplikat-Erkennung und `cause`-Ketten. Verworfen: Der Server müsste fremde Envelopes parsen, und es gäbe zwei Bereinigungen.

**Stack des Browsers zerlegen:** `defaultStackParser` aus `@sentry/browser` (Chrome/V8, Gecko, WebKit, WinJS) wird nur auf dem Server importiert. Geprüft am 2026-12-12 mit esbuild (`--platform=neutral`, Bedingungen `workerd`, `worker`, `import`, minifiziert): Der Import allein ergibt 2,1 KB, ohne Replay-, Feedback- oder DOM-Teile; der Client aus `@sentry/core` (`ServerRuntimeClient` und `nodeStackLineParser` aus `@sentry/core/server`, `createTransport` und `createStackParser` aus `@sentry/core`) ergibt 64 KB (22 KB gzip), ohne `node:`-Import, `eval` oder `new Function`. Die CI-Prüfung des Bundles hält das fest (7.3). Bricht ein späteres Update das, schreibt der Builder die Parser für V8 und Gecko/WebKit selbst.

---

## 6. Einstellungen

| Variable | Pflicht | Bedeutung |
|---|---|---|
| `SENTRY_DSN` | nein | Die DSN eines Sentry-Projekts in der EU-Region. Ohne sie ist die Fehlerüberwachung aus. |
| `SENTRY_ENVIRONMENT` | nein | Die Umgebung in Sentry, z. B. `production` oder `preview`; Standard `production`. |

- **Nur EU:** `parseEnv` nimmt eine DSN nur an, wenn sie `https://<public key>@o<number>.ingest.de.sentry.io/<project id>` ist: Schema `https`, Host genau `o` + Ziffern + `.ingest.de.sentry.io` (Sentry: „Organizations in the EU Data Storage Location … must use `o<number>.ingest.de.sentry.io`“, Seite „IP Ranges“, Abschnitt „Event Ingestion“), ein öffentlicher Schlüssel ohne Passwort (kein geheimer Schlüssel), Pfad nur die Projekt-ID, keine Query, kein Fragment, kein Port. Alles andere (US-Region, `sentry.io`, selbst gehostet) gibt einen `EnvError`, der wie bei jeder Variable nur `SENTRY_DSN` nennt, nie den Wert.
- **Ausnahme für Entwicklung und Tests:** `http://<key>@localhost:<port>/<path>/<project id>` (auch `127.0.0.1`) nur bei einer lokalen `http://`-`APP_URL`, auf allen Plattformen (wie `DEV_NEON_WS_PROXY`), damit E2E (Node) und der Rauchtest auf workerd (#45) einen Nachbau des Endpunkts im Fake-Server erreichen (`DEV_PROVIDERS_URL`, siehe 14).
- **`SENTRY_ENVIRONMENT`:** **[Claude]** 1–64 Zeichen aus `[a-z0-9_.-]`, sonst `EnvError`. Ohne DSN wird es nicht geprüft, aber auch nicht verwendet.
- **Release:** `vereinsbote@<version>`, die Version aus `apps/web/package.json`, beim Build als Konstante eingesetzt (dieselbe in Server und Browser). Vor dem ersten Release ist das `0.0.0`.
- **Die DSN bleibt auf dem Server.** Der Browser erfährt nur, *ob* er melden soll (Abschnitt 8). Sie steht nie in Logs, Fehlermeldungen, im Profil der Datenschutz-Seite oder in einer Antwort.
- In `Env` als `sentry: { dsn: string; environment: string } | null` **[Claude]**; `apps/web/.env.example`, die Tabelle „Environment variables“ im README und die E2E-Umgebung (`apps/web/e2e/env.ts`) bekommen beide Variablen.

---

## 7. Server: die Tür und das Senden

### 7.1 Eine Tür für Fehler

- Ein Modul unter `apps/web/src/server/monitoring/` **[Claude]** bietet `reportError(source, error)`: `source` ist der feste Text, den der Aufrufer heute als erstes Argument loggt (`'server function failed'`, `'tick step failed'`), `error` das Geworfene oder ein Code (`'connection.disturbed'`, `'HTTP 503'`).
- **Ohne DSN** schreibt `reportError` genau die Logzeile von heute, Zeichen für Zeichen; weitere Log-Argumente (ein Schrittname, eine ID) gibt der Aufrufer wie bisher mit, sie gehen nur ins Log, nie ins Event.
- **Mit DSN** loggt es ebenso und baut zusätzlich ein Event (7.2) und sendet es (7.3).
- Jede heutige Stelle mit `console.error` (etwa 40, u. a. `publicError`, `createBackgroundRunner`, der Cron-Handler in `cloudflare-worker.ts`, die Migrationen in `node-server.ts`, Tick, Tick-Schritte, Postausgang, Rückläufer, Webhook, Medien, Vorschau, der Logger von Better Auth auf Stufe `error`, `loadFrame`) geht durch diese Tür. Ein neuer Test hält fest, dass außerhalb der Tür kein `console.error` mehr steht (Ausnahme: die Tür selbst und Skripte, die nicht in der App laufen, z. B. `*-cli.ts`).
- **Zwei Arten (Entscheidung 5):** Eine Stelle, die einen **geworfenen Fehler** fängt, meldet (`reportError`). Eine Stelle, die einen **bekannten Betriebszustand** loggt, den Startseite oder Warn-Mails schon zeigen, loggt nur, durch dieselbe Tür mit einer eigenen Funktion (z. B. `logCondition(source, code)`), die nie sendet. Dazu gehören mindestens: `graph bounces skipped` (`connection.disturbed` und Codes), `tick heartbeat failed` und `tick chain failed` mit HTTP-Status, `resend webhook refused`, `better auth HTTP <status>`. Der Plan legt die vollständige Liste fest, Stelle für Stelle, und ein Test hält sie fest; im Zweifel meldet eine Stelle.
- Fehler, die der Router beim Laden einer Seite auf dem Server abfängt, ohne dass eine Server-Funktion sie meldet, meldet der Server ebenfalls (Weg dem Builder überlassen, siehe 15); Weiterleitungen und Not-Found sind keine Fehler.
- `reportError` wirft nie und wartet nie: Ein Fehler beim Bauen oder Senden des Events wird verschluckt und höchstens einmal pro Isolate als Code geloggt (`monitoring send failed`, ohne erneutes Melden).

### 7.2 Das Event (Positivliste)

Das Event wird aus dem Fehler neu gebaut; was nicht in dieser Liste steht, fehlt:

| Feld | Inhalt |
|---|---|
| `exception.values[0].type` | `error.name` (z. B. `TypeError`, `DrizzleQueryError`); bei einem Code ohne Fehler `Report` **[Claude]** |
| `exception.values[0].value` | das Label: `errorLabelWithCause(error)` bzw. der Code; beim Browser der Fehlertyp aus dem Bericht **[Claude]**; **nie die Meldung** |
| `exception.values[0].stacktrace.frames` | je Frame nur `filename`, `function`, `lineno`, `colno`, `in_app`; Dateiname ohne Origin, Query und Fragment und ohne Verzeichnisse außerhalb der Build-Ausgabe (aus `/home/alice/vb/apps/web/dist/node/server/_chunks/x.mjs` wird `dist/node/server/_chunks/x.mjs` **[Claude]**); höchstens 50 Frames |
| `exception.values[0].mechanism` | `{ type: 'generic', handled: true }` (Browser: `handled: false` für unbehandelte) |
| `level` | `error` |
| `platform` | `node` (Server) bzw. `javascript` (Browser) |
| `release`, `environment` | aus Abschnitt 6 |
| `tags` | `source` (der feste Text), `runtime` (`node`, `vercel`, `cloudflare`, `browser`), beim Browser `route` (das Routenmuster wie `/contacts/$contactId`, nie der echte Pfad) |
| `fingerprint` | `['{{ default }}', source]`, damit gleiche Stacks aus verschiedenen Quellen getrennt bleiben **[Claude]** |
| `event_id`, `timestamp` | von Sentry |

- **Nie im Event:** `message`, `request` (URL, Methode, Header, Cookies, Query, Body), `user` (auch keine IP), `breadcrumbs`, `contexts`, `extra`, `server_name`, `modules`, Quelltextzeilen (`pre_context`, `context_line`, `post_context`), `vars`, `transaction`, Spans.
- Der Client wird **ohne Integrationen** angelegt (`integrations: []`, `defaultIntegrations` aus), `sendDefaultPii: false`, kein Tracing (`tracesSampleRate` nicht gesetzt). `beforeSend` gibt das Event der Positivliste zurück, egal was Sentry vorher ergänzt hat; ein Test prüft den Envelope, den der Transport wirklich sendet.
- Auch die Envelope-Kopfzeilen (DSN, SDK-Name, `trace` mit `public_key`, `release`, `environment`) enthalten keine Daten einer Person; der Test prüft sie mit.

### 7.3 Senden auf den drei Plattformen

- **Ein Client pro Isolate**, angelegt beim ersten `reportError` mit DSN aus dem geprüften `Env` (`configureMonitoring` an den Stellen, die heute `parseEnv` aufrufen: `createSharedContext`, `createIsolateServices`, `node-server.ts`, `handleCronEvent`) **[Claude]**. Er hält keine I/O-Objekte (jede Sendung ist ein eigenes `fetch`) und keinen Zustand pro Anfrage: Alles, was ein Event braucht, steht im Event selbst, nichts im Scope. Vor `configureMonitoring` (z. B. bei einem `EnvError`) loggt die Tür nur.
- **Node/Docker:** Senden im Hintergrund; der Prozess lebt weiter. Beim Herunterfahren (`close`-Hook des Nitro-Plugins) wartet `flush` höchstens 2 Sekunden **[Claude]**.
- **Vercel:** Die Sendung geht an `platform.waitUntil` (Vercels `waitUntil` über `createBackgroundRunner`).
- **Cloudflare:** Die Sendung geht an `platform.waitUntil` der Anfrage (`cloudflare:workers`), im Cron-Handler an `ctx.waitUntil` des Events. Sie nutzt keine Datenbank und kein Objekt einer anderen Anfrage. Jede Sendung ist ein Subrequest; die Tür respektiert das Budget der Tick-Subrequests nicht eigens, aber die Drosselung (7.4) hält die Zahl klein.
- **Kein Node-Modul, kein `eval`** im Workers-Bundle: Die CI-Prüfung des Bundles (`build`-Job) bekommt Sentry-Pakete, die nicht hineingehören (`@sentry/node`, `@opentelemetry`, Replay, Feedback), als verbotene Muster dazu.

### 7.4 Drosselung

- Pro Isolate geht derselbe Schlüssel höchstens einmal pro Stunde an Sentry (Entscheidung 5). Über alle Isolates begrenzt das Rate-Limit des DSN-Schlüssels in Sentry, das die Anleitung empfiehlt (10.4). Der Schlüssel ist beim Server `source` + Label + erster Frame aus dem Code der App (Datei und Funktion), beim Browser `source` + Fehlertyp + Routenmuster + erster Frame; so bleiben verschiedene Fehler mit gleichem Label getrennt sichtbar. Dazu zwei getrennte Grenzen pro Isolate: höchstens 30 Server-Events und höchstens 30 Browser-Events pro Minute, damit Berichte an die öffentliche Route (8.3) die Meldungen des Servers nie verdrängen. Was darüber liegt, wird beim Server nur geloggt, beim Browser verworfen. Sentrys eigene Rate-Limits (429 mit `Retry-After`) hält der Transport von `@sentry/core` ein.

---

## 8. Browser: der Melder und die Route

### 8.1 Ob gemeldet wird

- Der Root-Loader (`loadFrame` in `routes/__root.tsx`) gibt zusätzlich `reportErrors: boolean` zurück: wahr, wenn die Instanz eine DSN hat; auch auf der Abmeldeseite (ohne Sitzung), denn über den Tunnel erfährt Sentry nichts über den Empfänger. Ohne DSN ist es `false`, und im Browser passiert nichts.

### 8.2 Der Melder

- Ein kleines Modul im Client (`apps/web/src/components/monitoring/` **[Claude]**), statisch importiert (kein schweres Paket). Bei `reportErrors` hängt es sich einmal pro Dokument an `window` `error` und `unhandledrejection` und an die Fehler, die der Router abfängt (Fehlerseite, `defaultOnCatch`).
- **Ein Bericht** ist JSON: `kind` (`error`, `rejection`, `route`), `name` (der Fehlertyp, z. B. `TypeError`), `stack` (der Stack-Text **ohne die Zeilen vor dem ersten Frame**, also ohne die Meldung; höchstens 8 KB) und `route` (die Routen-ID des aktiven Treffers, z. B. `/contacts/$contactId`). Nie die Meldung, die URL, Query, Formular- oder Feldwerte.
- **Gesendet** mit `fetch(…, { method: 'POST', keepalive: true, credentials: 'same-origin' })` an die Route aus 8.3; eine fehlgeschlagene Sendung wird verworfen, nie wiederholt, nie geloggt.
- **[Claude]** Pro Dokument höchstens 10 Berichte, derselbe (`name` + erste Frame-Zeile) nur einmal.
- **Kein Doppelbericht:** Ein `ServerFunctionError` im Browser hat der Server schon gemeldet (`publicError`); der Melder lässt ihn aus. Ebenso Weiterleitungen und Not-Found.
- Fehler beim Laden der Seite, bevor React läuft, gehen verloren (bewusst: kein Inline-Skript vor React). Fehler, die der Router abfängt, bevor der Melder läuft (erstes Rendern, Hydration), hält der Client fest (höchstens 10, mit der Routen-ID von damals) und meldet sie, sobald der Melder läuft; ohne DSN verwirft er sie (Nacharbeit #104).

### 8.3 Die Route

- **`POST /api/errors`** **[Claude]** (Name ohne „sentry“, damit Filterlisten sie nicht treffen), eine öffentliche Route ohne Sitzung (Fehler auf der Anmelde- und Abmeldeseite zählen mit).
- **Ohne DSN** antwortet sie `404`, wie eine unbekannte Adresse.
- **Prüfungen**, in dieser Reihenfolge, bevor etwas gesendet wird:
  1. Gleiche Herkunft: `Origin` gleich dem Origin von `APP_URL` oder `Sec-Fetch-Site: same-origin`, sonst `403` (dieselbe Regel wie die CSRF-Prüfung der Server-Funktionen).
  2. `Content-Type: application/json` und höchstens 16 KB **[Claude]** (am Strom gezählt, nicht nur am `Content-Length`), sonst `413` bzw. `400`.
  3. zod: die Felder aus 8.2 mit Längen und Mustern (`name` nur `[A-Za-z0-9_.$]`, höchstens 100 Zeichen; `route` ein Routenmuster aus `/`, Buchstaben, Ziffern, `$`, `_`, `-`, `.`, höchstens 200 Zeichen), sonst `400`.
- Der Server **zerlegt den Stack** mit `defaultStackParser`; nur Zeilen, die als Frame erkannt werden, bleiben (eine Meldung, die doch im Text steht, fällt so heraus). Er baut das Event nach 7.2 mit `runtime: browser`, `source: browser error` / `browser rejection` / `route error` und `route` und gibt die Sendung an `platform.waitUntil`.
- Die Drosselung aus 7.4 gilt auch hier (pro Isolate); danach antwortet die Route `204` ohne Senden.
- Antwort bei Erfolg und bei Drosselung: `204` ohne Body. Die Route schreibt nichts in die Datenbank und loggt keinen Bericht.
- Die Sicherheitsheader gelten wie für jede API-Antwort (Request-Middleware in `start.ts`).

---

## 9. CSP und Sicherheit

- **Die CSP ändert sich nicht.** `connect-src 'self'` deckt `/api/errors`; der Browser lädt keinen Sentry-Code und spricht keinen fremden Host an. Ein Test in `security-headers.test.ts` hält fest, dass keine Policy einen Sentry-Host nennt.
- Die Route ist öffentlich und kann von jedem mit `curl` beschickt werden. Folgen: Sie kann das Sentry-Kontingent des Vereins belasten (Drosselung 7.4 und Sentrys Spike-Schutz begrenzen das), aber nichts in die Instanz schreiben und nichts außerhalb der Positivliste nach Sentry bringen. Inhalt aus `name` und `route` ist auf harmlose Zeichen beschränkt.
- Keine Secrets im Event: die DSN steht nur im Envelope-Kopf, den Sentry ohnehin kennt.

---

## 10. Datenschutz-Vorlagen

### 10.1 Profil

- `PrivacyProfile` bekommt `errorMonitoring: boolean | null` (ob `SENTRY_DSN` gesetzt ist, nie die DSN); `GENERIC_PROFILE` setzt `null`. `instanceProfile` (`server/privacy/profile.ts`) liest es aus `env.sentry`; `profile.test.ts` prüft, dass die DSN und `ingest.de.sentry.io` nicht im JSON stehen.

### 10.2 Auftragsverarbeiter

- Eine neue Zeile **Sentry** nach der Heartbeat-Zeile, mit dem Zweck `errorMonitoring` („Fehlerüberwachung (Sentry)“), „falls genutzt“, wenn das Profil es nicht weiß.
- **Daten** **[Claude]**: „Fehlerberichte ohne Kontakt- und Benutzerdaten: Fehlerart, Fehlercode, Stelle im Code (Datei, Funktion, Zeile), Routenmuster, Plattform, Version und Umgebung; die IP-Adresse des Servers. Meldungen aus dem Browser laufen über den Server, Sentry erhält keine IP-Adresse eines Benutzers oder Empfängers.“
- **Ort:** EU-Datenregion Frankfurt (Deutschland), bei Anlegen der Organisation gewählt und nicht änderbar; die App nimmt nur DSNs dieser Region an. Laut Sentry liegen Benutzerkonten, Organisationseinstellungen, Projekt-Metadaten und DSN-Schlüssel unabhängig davon in den USA, und Sentry darf Daten in den USA verarbeiten.
- **Vertrag:** Data Processing Addendum von Sentry, Version 5.1.0 vom 29.05.2024, gilt ab der elektronischen Annahme; anzunehmen in den Organisationseinstellungen unter „Legal & Compliance“ von einem Mitglied mit der Rolle Owner oder Billing; laut Sentry für alle Tarife.
- **Drittlandübermittlung:** Zertifizierung nach dem EU-U.S. Data Privacy Framework (im Vertrag genannt); für Übermittlungen, die nicht darunter fallen, die Standardvertragsklauseln (2021/914), Module 2 und 3, im Vertrag geregelt.
- Das Verzeichnis (Art. 30) übernimmt die Zeile wie jede andere (Empfänger, Übermittlung in Drittländer mit Sitz USA). **[Claude]** Unter den technischen und organisatorischen Maßnahmen kommt „Fehlerüberwachung ohne personenbezogene Daten“ dazu (falls genutzt): Positivliste, keine Meldungstexte, Browser über den Server, nur EU-Region.
- Die bekannten Grenzen ändern sich nicht **[Claude]**.

### 10.3 Fakten und Quellen (gelesen am 2026-12-12)

| Fakt | Wert | Quelle |
|---|---|---|
| Firma und Sitz | Functional Software, Inc. d/b/a Sentry, 45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA | <https://sentry.io/legal/dpa/> (Präambel; Schedule 1, „Data importer(s)“) |
| Vertrag | Data Processing Addendum; Versionsliste: „5.1.0 (Latest version - May 29, 2024)“; „effective as of the date electronically agreed and accepted by you“ | <https://sentry.io/legal/dpa/>, <https://sentry.io/legal/dpa/5.0.0/> |
| Annahme | „Legal & Compliance section of your organization's navigation menu“; annehmen nur Owner oder Billing; „Applies To: All Plans“ (Artikel vom 16.09.2026) | <https://www.sentry.help/en/articles/13965008-how-do-i-sign-your-data-processing-addendum>, <https://docs.sentry.io/security-legal-pii/security/terms/> |
| Ohne Vertrag | „Unless Customer and Sentry have entered into a DPA, Customer will not submit any Personal Data to the Service.“ | <https://sentry.io/terms/> (4.4) |
| Drittland | „Sentry complies with the Data Privacy Framework …“; Standardvertragsklauseln 2021/914, Module 2 und 3, wenn das DPF nicht gilt | <https://sentry.io/legal/dpa/> (Schedule 3, 1 und 2) |
| EU-Region | „European Union (EU) \| EU \| Frankfurt, Germany“; nach der Wahl nicht änderbar; Fehler-Events in der gewählten Region; u. a. Benutzerkonten, Organisationseinstellungen, Projekt-Metadaten und DSN-Schlüssel in den USA | <https://docs.sentry.io/organization/data-storage-location/> |
| Verarbeitung | Sentry „may process Service Data in the United States or in countries where its Affiliates and third-party sub-processors are located“ | <https://sentry.io/terms/> (4.6) |
| Ingest-Host der EU | „You must use `o<number>.ingest.de.sentry.io` instead.“ | <https://docs.sentry.io/security-legal-pii/security/ip-ranges/> („Event Ingestion“) |

- Das Datum der Fakten ist `AS_OF` (bleibt 2026-12-12, wenn die Umsetzung am selben Tag liest; sonst liest der Builder die Seiten neu und setzt `AS_OF`, `sources.md` und alle Fakten zusammen, wie `privacy.md` es verlangt).
- Lücken bleiben Lücken: Was die Seiten nicht sagen (ein EU-Vertreter nach Art. 27, die Unterauftragsverarbeiter für die EU-Region im Einzelnen), steht nicht in den Vorlagen.

### 10.4 Für Teilplan 8 (Anleitung, nicht hier)

Die Anleitung sagt: Organisation in Sentry mit Datenregion EU anlegen (nicht nachträglich änderbar), DPA unter „Legal & Compliance“ annehmen (Owner oder Billing), Projekt „JavaScript“ anlegen, die DSN als `SENTRY_DSN` setzen (Vercel: Umgebungsvariable; Cloudflare: `wrangler secret put SENTRY_DSN`; Docker: `.env`), optional `SENTRY_ENVIRONMENT`; die App nimmt nur DSNs `o<number>.ingest.de.sentry.io` an. Ohne angenommenen DPA dürfen laut Sentrys Bedingungen keine personenbezogenen Daten gesendet werden; die App sendet keine, die IP-Adresse des Servers ausgenommen. Die Anleitung empfiehlt ein Rate-Limit auf dem DSN-Schlüssel (Client Keys), damit ein Fehler, der auf vielen Isolates wiederkommt, das Kontingent nicht aufbraucht (Entscheidung 5); ob Sentry das in jedem Tarif anbietet, prüft Teilplan 8 auf Sentrys Seiten.

---

## 11. Rechte, Protokoll, Logs

- Keine neue Seite, kein neues Recht, kein Eintrag im Aktivitätsprotokoll.
- Logs bleiben, wie sie sind (7.1); die Route `/api/errors` loggt keinen Bericht.

---

## 12. Lieferung

Ein Design, drei Pull Requests, jeder mit eigenem Issue und eigenem Changeset:

| PR | Inhalt | Issue | braucht |
|---|---|---|---|
| 1 | Variablen und EU-Prüfung, Client und Positivliste, die Tür an allen Stellen, Senden auf drei Plattformen, Drosselung; Sentry in `packages/privacy` und im Profil der Instanz; Fake-Endpunkt und E2E für Server-Events; Doku | neues Sub-Issue von #44 | – |
| 2 | Melder im Browser, Route `/api/errors`, Zerlegen des Stacks auf dem Server; E2E für Browser-Events; Doku | neues Sub-Issue von #44 | 1 |
| 3 | CI-Rauchtest der Cloudflare-Laufzeit (README-Rauchtest als Job, workerd, Compose-Profil `cloudflare`, gepinnt), mit einem Server- und einem Browser-Event am Fake-Endpunkt | #45 | 1, 2 |

- #44 schließt, wenn PR 1 und 2 gemergt sind; #43, wenn #44 und #45 geschlossen sind.
- **[Claude]** Changesets: `minor` für 1 und 2; `--empty` für 3 (nur CI).
- **[Claude]** Vor PR 1 ein Commit `docs: add design and plan of sub-plan 7a` mit Design, Plan und den Änderungen aus 13; außerdem ein Issue „Upload source maps to Sentry (optional)“ als Sub-Issue von „After v1“ (#55), Status Backlog.
- README (Umgebungsvariablen, Betrieb, CI), AGENTS (`docs/agents/server-platform.md`: die Tür statt `console.error`; neuer Abschnitt oder neue Datei für Monitoring), CONTRIBUTING werden in jedem PR mitgezogen, wo er sie berührt.

---

## 13. Änderungen an Spec und Fahrplan

Im selben Schritt wie dieses Design:

- **Spec 6.10:** optionale Fehlerüberwachung mit Sentry: nur EU-Region, Browser über die eigene Instanz, Positivliste ohne personenbezogene Daten, kein Tracing; Sentry als Auftragsverarbeiter in den Vorlagen. In der Liste der Funktionen ein Punkt „Optionale Fehlerüberwachung mit Sentry“.
- **Fahrplan:** Teilplan 7a in der Tabelle der Teilpläne (zwischen 7 und 8) mit Design, Plan und den drei PRs; der Zeitplan rückt die Zeile „Sentry-Teilplan“ auf ab 2026-12-12; der Punkt „Betriebsüberwachung“ unter „Offene Punkte“ nennt die Entscheidungen 1 bis 4 und wird erledigt, wenn PR 3 gemergt ist; für Teilplan 8 kommt die Anleitung aus 10.4 dazu, und die Doku-Website zeigt Sentry in den Vorlagen mit dem allgemeinen Profil.

---

## 14. Tests (Pflicht)

- **Unit:**
  - `parseEnv`: EU-DSN angenommen; US (`o1.ingest.us.sentry.io`), `sentry.io`, fremder Host, `http`, Port, Query, geheimer Schlüssel, fehlender Schlüssel oder Projekt-ID abgelehnt mit `EnvError(['SENTRY_DSN'])` ohne Wert in der Meldung; lokale DSN nur mit lokaler `APP_URL`; `SENTRY_ENVIRONMENT` mit Standard und Muster.
  - Event-Bau (Positivliste): ein Fehler mit E-Mail-Adresse, Token und Name in Meldung, `cause`, eigenen Feldern und einer URL im Stack, dazu ein Sentry-Event mit `request`, `user`, `breadcrumbs`, `contexts`, `extra`, `server_name`: der gesendete Envelope (über einen Test-Transport, der die Bytes festhält) enthält keinen dieser Werte, keine Origin, keinen Home-Pfad, nur die Felder aus 7.2.
  - Die Tür: ohne DSN genau die Logzeile von heute und kein Senden; mit DSN Log und Senden; ein Betriebszustand (`logCondition`) loggt und sendet nie, auch mit DSN; Senden scheitert → kein Wurf, keine Verzögerung; Drosselung (gleicher Schlüssel einmal pro Stunde, getrennte Grenzen für Server und Browser).
  - Die Liste der Betriebszustände: jede Stelle aus dem Plan nutzt `logCondition`, keine andere.
  - Kein `console.error` außerhalb der Tür (Quelltext-Test über `apps/web/src`, ohne Tests und CLI-Skripte).
  - Melder: Stack ohne Meldungszeilen, Routen-ID statt Pfad, Grenze pro Dokument, Duplikate, `ServerFunctionError` ausgelassen, ohne `reportErrors` keine Listener.
  - Route `/api/errors`: 404 ohne DSN, 403 fremde Herkunft, 413 zu groß (auch ohne `Content-Length`), 400 falsches JSON und falsche Felder, 204 mit Senden, 204 gedrosselt ohne Senden; ein Stack mit Meldungstext und Adresse ergibt ein Event ohne beides.
  - Stack-Parser: Stacks aus Chrome, Firefox und Safari ergeben Frames ohne Origin und Query.
  - CSP: keine Policy nennt einen Sentry-Host.
  - Paket: die Sentry-Zeile je nach Profil (`true`, `false`, `null`), beide Sprachen gleich gebaut, Fakten aus `PROVIDERS`, jede URL in `sources.md`; Verzeichnis mit Sentry unter den Empfängern, in den Drittländern (Sitz USA) und bei den Maßnahmen.
  - Profil der Instanz: `errorMonitoring` aus `env.sentry`, keine DSN im JSON.
- **Bundle (CI, `build`-Job):** Das Workers- und das Vercel-Bundle enthalten kein `@sentry/node`, kein `@opentelemetry`, keine Replay- oder Feedback-Teile; das Client-Bundle enthält gar keinen Sentry-Code.
- **E2E (Node):**
  - Die E2E-Umgebung setzt `SENTRY_DSN` auf den Nachbau im Fake-Server (`DEV_PROVIDERS_URL`, z. B. `/sentry/api/<id>/envelope/`), der Envelopes sammelt und über eine Kontrollroute herausgibt.
  - Ein geworfener Fehler auf dem Server (Auslöser dem Builder überlassen, z. B. über die Fake-Anbieter; kein Betriebszustand aus 7.1) erscheint als Event mit Quelle und Label (PR 1).
  - Ein Fehler, den ein Test im Browser wirft (`TypeError` mit einer Test-Adresse in der Meldung), erscheint als Event mit `runtime: browser` und Routenmuster, ohne die Adresse (PR 2).
  - Am Ende des Laufs: Kein gesammelter Envelope enthält eine der Test-Adressen, Namen, Tokens oder `APP_SECRET` des Laufs.
  - Die Datenschutz-Seite zeigt die Sentry-Zeile (die E2E-Instanz hat eine DSN).
  - Keine CSP-Verletzung (Fixture), axe unverändert.
- **Rauchtest auf workerd (PR 3):** Ein Bericht an `/api/errors` und ein scheiternder Cron-Lauf (z. B. Datenbank nicht erreichbar) ergeben je ein bereinigtes Event am Fake-Endpunkt; dazu die Prüfungen des README-Rauchtests.

---

## 15. Dem Builder überlassen

- Modul- und Funktionsnamen, Aufbau von Client und Transport, wie `configureMonitoring` an die Stellen kommt, ob der Client pro Isolate oder pro Sendung entsteht (Bedingung: kein I/O-Objekt über Anfragen hinweg auf Cloudflare).
- Wie Fehler beim Laden einer Seite auf dem Server gemeldet werden, die keine Server-Funktion meldet (Route-`onError`, ein Request-Middleware-Wrapper um `next()`, eigener Server-Entry), solange Weiterleitungen und Not-Found nicht zählen und nichts doppelt kommt.
- Wie der Melder an die Fehler des Routers kommt (`defaultOnCatch`, die Fehlerseite) und die aktive Routen-ID bestimmt.
- Wie die Dateinamen der Frames auf die Build-Ausgabe gekürzt werden, solange keine Origin, keine Query und kein Pfad außerhalb des Builds bleibt.
- Pfad und Form des Fake-Endpunkts, Auslöser der Fehler im E2E und im Rauchtest.
- Eigene Parser statt `defaultStackParser`, falls ein Update die Bundle-Prüfung bricht (5).

---

## 16. [Claude]-Entscheidungen zur Prüfung

1. `SENTRY_ENVIRONMENT` optional, Standard `production`, Muster `[a-z0-9_.-]{1,64}`; Release `vereinsbote@<version>` aus `apps/web/package.json`.
2. Lokale `http://localhost`-DSN nur bei lokaler `APP_URL`, auf allen Plattformen (für E2E und workerd).
3. `Env.sentry` als `{ dsn, environment } | null`.
4. Die Tür unter `apps/web/src/server/monitoring/` mit `reportError` und `logCondition`, jede heutige `console.error`-Stelle geht hindurch, Logzeilen bleiben gleich; ein Test verbietet `console.error` außerhalb.
5. Event-Typ `Report` für Codes ohne Fehlerobjekt; Fingerprint `['{{ default }}', source]`; Dateinamen ab der Build-Ausgabe; höchstens 50 Frames.
6. Ein Client pro Isolate, gesetzt an den Stellen, die `parseEnv` aufrufen; `flush` beim Herunterfahren unter Node höchstens 2 Sekunden.
7. Drosselungsschlüssel aus Quelle, Label bzw. Fehlertyp und Route und dem ersten Frame der App (das Fenster von einer Stunde ist Entscheidung 5); getrennte Grenzen von je 30 Events pro Minute für Server und Browser; Browser-Events tragen den Fehlertyp als Wert.
8. Route `POST /api/errors`, 16 KB, gleiche Herkunft, 404 ohne DSN, 204 sonst; Melder im Browser mit höchstens 10 Berichten pro Dokument.
9. Melden auch auf der Abmeldeseite und der Anmeldeseite.
10. Sentry-Zeile nach der Heartbeat-Zeile; Daten-Text wie in 10.2; neue Maßnahme im Verzeichnis; bekannte Grenzen unverändert.
11. Drei PRs mit den Changesets aus 12; Issue für den Source-Map-Upload unter „After v1“ (#55).
12. Dateiname des Teilplans `07a-fehlerueberwachung` (zwischen 7 und 8).
