# Vereinsbote: Meldungen fehlgeschlagener Server-Renders aus den Logs halten (Design, #107)

Stand: 2026-12-15. Issue: #107 (Nacharbeit aus Teilplan 7a, Teil von #33). Das Design ist mit dem Auftraggeber abgestimmt („Ja, C“, Wächter in der Tür); dieses Dokument wartet auf die Freigabe.

## 1. Anlass

Scheitert der Server-Render einer Seite, meldet die App das einmal durch die Tür (`page render failed` mit einem Code, `platform/render-report.ts`). Das Framework loggt denselben Fehler zusätzlich selbst, mit `console.error` und damit außerhalb der Tür: mit Meldung und Stack. Beide können personenbezogene Daten tragen (ein Name aus der Datenbank, eine Adresse in einer SQL-Meldung). Die Betriebsdoku sagt dagegen: „Das Log enthält nur Codes, nie Nachrichten, Adressen oder Tokens.“

Gelesen im installierten TanStack (react-router 1.171, start-server-core 1.169, router-core 1.172): Auf dem Weg einer Seite loggt es den Roh-Fehler an mindestens fünf Stellen, und keine ist einstellbar:

- React-`onError` beim Rendern (`Error in renderToReadableStream:`, Fehler und React-Info),
- der Stream-Fehler und die Serialisierung der Daten (`Error processing appStream:`, `Serialization error:`), dazu Fehler der Listener beim Aufräumen und bei der Hydration, alle in `router-core`,
- Starts eigenes `console.error(error)` für jeden unerwarteten Fehler ohne HTTP-Status. Diese Zeile löst die App selbst aus: `reportingRenderFailures` wirft den Roh-Fehler weiter.

Zur Frage des Issues, welche Wege die zweite Stelle erreichen: jeder unerwartete Fehler einer API-Route (`tick`, Resend-Webhook) und der Request-Middleware. Beide fangen nichts, der Roh-Fehler ist dort die einzige Zeile im Log, bei Datenbankfehlern mit SQL und Parametern. Server-Funktionen sind durch `publicError` schon sicher.

## 2. Ziele und Nicht-Ziele

Ziele:

- Kein Log der Produktion trägt die Meldung oder den Stack eines Fehlers, den ein Framework oder eine Bibliothek mit `console.error` ausgibt. Von einem Fehler bleibt sein Label (`errorLabelWithCause`: Code oder Name, dazu der Code der Ursache).
- Die Zeilen der Tür bleiben, wie sie sind.
- Eine Stelle deckt alle heutigen und künftigen Stellen ab, auch nach einem TanStack-Update und auch Bibliotheken, ohne Pflege je Update.

Nicht-Ziele:

- Das Issue nennt „höchstens die Zeile der Tür“. Das ist enger als dieses Design: Die Zeilen des Frameworks bleiben, aber nur mit dem Label (`Error in renderToReadableStream: TypeError`). Sie sind nützlich und tragen keine Daten.
- Kein Wächter für `console.warn`, `console.log` und `console.info`: Alle gefundenen Stellen des Frameworks nutzen `console.error`.
- Nicht erkennbar ist ein Text, den eine Bibliothek selbst mit Daten zusammensetzt, etwa mit einer eingesetzten Adresse, und ein geworfener Text statt eines Fehlers. Die App wirft nur Fehler, Bibliotheken in der Regel auch.
- Nicht in diesem Issue: Dass ein unerwarteter Fehler einer API-Route oder der Request-Middleware nicht durch die Tür geht (also auch nicht an Sentry), bleibt offen. Das ist ein eigenes Issue.
- Kein Opt-out für Betreiber: Wer einen Fehler untersucht, hat das Label im Log und in Sentry und startet lokal mit `vp dev`.

## 3. Ansätze

- **A. Eigener Stream-Handler** (Kopie von `renderRouterToStream` mit eigenem `onError`). Deckt nur die React-Stelle ab; die Stellen in `router-core` und Starts eigene Zeile bleiben. Die Kopie driftet mit jedem Update.
- **B. `pnpm patch`.** Nötig wären Patches in bis zu drei Paketen, bei fast jedem TanStack-Update nachzuziehen. Es ist laufende Pflege und ein Eingriff in fremde Pakete.
- **C. (gewählt) Wächter für `console.error`,** einmal pro Prozess in der Produktion installiert. Eine Stelle für alles, auch künftige Stellen. Der Preis ist ein globaler Eingriff in `console.error`; er ist klein, weil der Wächter Zeilen der Tür unverändert lässt.
- **D. Upstream-Wunsch** nach einem einstellbaren Logger. Löst heute nichts; ein Issue bei TanStack kann nebenher entstehen.

## 4. Design

**Wächter.** `guardConsoleError(target = console)` in `server/monitoring/console-guard.ts` ersetzt `target.error` durch eine Hülle um die bisherige Funktion. Die Hülle ruft die bisherige Funktion mit `target` als `this` und mit bereinigten Argumenten auf:

- Text (`string`) und Zahl bleiben. Die Zeilen der Tür bestehen nur daraus (`LogValue`), sie kommen darum unverändert durch, ohne dass die Tür den Wächter kennt.
- Ein Fehler (`instanceof Error`) wird zu `errorLabelWithCause(error)`, an derselben Stelle der Argumente.
- Alles andere (Objekte, `null`, Funktionen, React-Info) entfällt.
- Bleibt bei einem Aufruf mit Argumenten nichts übrig, steht eine feste Zeile da (`console.error output omitted`), damit niemand eine leere Zeile für einen Fehler im Wächter hält. Ein Aufruf ohne Argumente bleibt, wie er ist.

**Einmal.** Die Hülle trägt eine Markierung (`Symbol.for('vereinsbote.console-guard')`). Ist `target.error` schon eine Hülle, tut `guardConsoleError` nichts. So bleibt es bei einer Hülle, auch wenn Vite im Dev-Modus das Modul neu lädt, mehrere Bundle-Kopien des Moduls laufen (auf Node tragen Nitro-Plugin und Server-Render je eine) oder ein Cloudflare-Isolate mehrere Anfragen bedient.

**Einbau.** An zwei Stellen, beide nur in Produktionsbauten (`if (import.meta.env.PROD)`): `server.ts` ruft `guardConsoleError()` einmal beim Laden auf, vor `createServerEntry` (Vercel und Cloudflare, wo vor ihm nichts läuft), und das Nitro-Plugin des Node-Baus (`platform/node-server.ts`) beim Start des Servers. Auf Node lädt Nitro `server.ts` erst bei der ersten Anfrage, während Migrationen, Ticks und Nitros eigene Fänger für `unhandledRejection` und `uncaughtException` (sie geben über `console.error` aus) von Anfang an laufen; die Markierung sorgt dafür, dass es bei einer Hülle bleibt. (Das Plugin kam nach dem Review dazu; der erste Entwurf nannte nur `server.ts`.) Unter `vp dev` bleibt `console.error` vollständig: Ein Entwickler braucht dort Meldung und Stack, und es gibt keine echten Daten. In Tests wird der Wächter nur an einem Attrappen-Ziel oder an einer überwachten `console.error` eingebaut, die der Test zurückstellt; `import.meta.env.PROD` ist dort falsch. Der E2E-Lauf baut mit `build:node` und läuft mit dem Wächter.

**Was unverändert bleibt.** `reportingRenderFailures` wirft den Roh-Fehler weiter, wie bisher (Start braucht ihn, und der Wächter reicht jetzt). Die Tür (`report.ts`) und `sites.test.ts` ändern sich nicht: Der Wächter enthält kein `console.error(` im Quelltext (er speichert die bisherige Funktion).

**Doku.** `docs/agents/monitoring.md` ersetzt den Satz „that log is the framework's, outside the door“ durch den Wächter und seine Grenzen. AGENTS.md und CONTRIBUTING.md ergänzen in der Regel zum Loggen einen Satz: Ein `console.error` einer Bibliothek reduziert der Wächter in der Produktion auf Labels, aber ein Text mit Daten erkennt er nicht. Die Seite der Doku-Website („das Log enthält nur Codes“) stimmt damit erst ganz; sie braucht keine Änderung. Das README bleibt (kein Befehl, keine Einrichtung).

## 5. Sicherheit und Grenzen

- Der Wächter ändert nur, was ausgegeben wird, nie, was geworfen wird. Er fängt nichts und ändert keine Antwort.
- Er verbirgt Fehler nicht: Das Label (Name, Code, Code der Ursache) steht weiter im Log, und die Tür sendet weiter das Ereignis an Sentry.
- Der Wächter schützt nur den Weg über `console.error`. Wechselt das Framework auf einen eigenen Logger, greift er nicht mehr, und nichts meldet es. Darum steht in `monitoring.md`, dass ein TanStack-Update diesen Weg neu prüft (eine fehlschlagende Seite gegen den Node-Bau, wie in Abschnitt 6).
- Auf dem Node-Preset von Nitro laufen `unhandledRejection` und `uncaughtException` über `console.error` (Nitros `trapUnhandledErrors`) und stehen mit installiertem Wächter als Labels im Log. Auf Vercel und Cloudflare gilt das nicht; dort bleibt, wie die Plattform sie ausgibt, und das ist nicht Teil dieses Issues.

## 6. Tests

Zuerst der Wächter an einem Attrappen-Ziel (Fehler mit Meldung, Stack und Ursache wird zum Label ohne Meldung; Text und Zahl bleiben; die Argumente von React (`'Error in renderToReadableStream:'`, Fehler, Info) ergeben `['Error in renderToReadableStream:', 'TypeError']`; Objekte, `null` und Funktionen entfallen; nichts übrig ergibt die feste Zeile; ohne Argumente kein Eingriff; `this` ist das Ziel; ein zweiter Aufruf, auch mit frisch geladenem Modul, hüllt nicht doppelt). Dann die Tür: `reportError` und `logCondition` über einer Konsole mit Wächter liefern dieselbe Zeile wie ohne. Dann `server.ts` und das Node-Plugin: rufen den Wächter nur unter `import.meta.env.PROD` auf (Quelltext-Tests in `sites.test.ts`, wie die anderen Stellen der Tür). Einmal von Hand gegen den Node-Bau mit einer absichtlich fehlschlagenden Seite, dessen Log nur Labels zeigt (nicht eingecheckt).

Eine Änderung mit Wirkung für Betreiber: ein Changeset `patch` (`web`).
