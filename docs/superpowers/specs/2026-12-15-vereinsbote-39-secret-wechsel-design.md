# Vereinsbote: APP_SECRET wechseln, ohne Zugangsdaten und Abmeldelinks zu verlieren (Design, #39)

Stand: 2026-12-15. Issue: #39 (Nacharbeit aus Teilplan 4, Teil von #33). Das Design ist mit dem Auftraggeber abgestimmt („Ja, mit PREVIOUS“, „Ja, so bauen“).

## 1. Anlass

`APP_SECRET` ist der einzige Schlüssel der App. Ein neues Secret (etwa weil es jemand Unbefugtes gesehen hat) hat heute drei Folgen:

1. Alle Sitzungen enden und die Zeitfenster der Anmelde-Links sind zurückgesetzt. Das ist gewollt und in der Betriebsdoku beschrieben.
2. Die gespeicherten Zugangsdaten der Anbindungen (`mail_connections.secret_ciphertext`, `webhook_secret_ciphertext`) sind unlesbar. Kein Anmelde-Link geht mehr hinaus, bis ein Admin alles neu eingibt. Das Issue verlangt ein Werkzeug, das sie mit altem und neuem Secret neu verschlüsselt.
3. Alle Abmeldelinks in schon verschickten Mails sind ungültig (das Token ist mit einem aus `APP_SECRET` abgeleiteten Schlüssel versiegelt und läuft nie ab), auch der One-Click-Knopf der Mailprogramme. Das Issue nennt es nicht, die Betriebsdoku auch nicht. Neu verschlüsseln hilft nicht, denn die Token stehen in den Mails.

## 2. Ziele und Nicht-Ziele

Ziele:

- Ein Betreiber wechselt `APP_SECRET`, ohne Zugangsdaten neu einzugeben und ohne dass alte Abmeldelinks sterben.
- Das Werkzeug behält die Associated Data (`secretAad`) und gibt nie ein Secret, eine ID oder einen Namen aus, nur Zahlen.
- Der Ablauf steht in der Betriebsdoku (Deutsch und Englisch), im README, in AGENTS.md und CONTRIBUTING.md.

Nicht-Ziele:

- Die App liest Zugangsdaten nicht selbst mit dem früheren Secret; das tut allein der Befehl.
- Keine Warnung, solange `APP_SECRET_PREVIOUS` gesetzt ist; kein Audit-Eintrag für den Befehl (es gibt keinen Akteur).
- Sitzungen und Anmelde-Link-Fenster bleiben, wie sie sind (Abmeldung aller, Zurücksetzen).
- Undo-Werte und Flow-Schlüssel sind kurzlebig und brauchen das frühere Secret nicht.
- Kein Wechsel von `CRON_SECRET` oder anderer Variablen.

## 3. Ansätze

- **A. Nur das Werkzeug für die Zugangsdaten**, wie im Issue. Wenig Arbeit, aber alte Abmeldelinks sterben bei jedem Wechsel; die Doku müsste davor warnen.
- **B. Die App liest und schreibt alles mit zwei Secrets** (Zugangsdaten mit Rückfall auf das frühere Secret, ein Tick-Schritt verschlüsselt neu). Kein Befehl nötig, aber viele Stellen (sechs Aufrufer der Zugangsdaten) und ein dauerhaft doppelter Pfad.
- **C. (gewählt) Befehl für die Zugangsdaten plus `APP_SECRET_PREVIOUS` nur für Abmeldelinks.** Die zwei Stellen, die ein Token öffnen, probieren den früheren Schlüssel. Die Zugangsdaten schreibt ein Befehl nach dem Muster von `db:migrate` einmal um. Die Variable ist die einzige Neuerung der App; der Befehl liest dieselben Namen.

## 4. Design

**Variable.** `APP_SECRET_PREVIOUS` ist optional, im Format von `APP_SECRET` (32 Byte, Base64). Ist sie ungültig oder gleich `APP_SECRET`, nennt der Start nur ihren Namen. `Env.previousAppSecret` ist `Uint8Array | null`.

**Abmeldelinks.** Die Seite (`openToken` in `functions/unsubscribe.ts`) und One-Click (`handleOneClick`) öffnen das Token mit dem aktuellen Schlüssel, danach mit dem früheren. Neue Token versiegelt die App immer mit dem aktuellen Secret. Ohne die Variable ändert sich nichts.

**Neu verschlüsseln.** `rekeyConnectionSecrets(db, { from, to })` (`server/sending/rekey-secrets.ts`) arbeitet in einer Transaktion alle Zeilen von `mail_connections` ab, jede mit `for update` gesperrt, damit ein gleichzeitiges Speichern eines Admins wartet und nicht überschrieben wird. Je Wert (`secret_ciphertext`, `webhook_secret_ciphertext`, wenn nicht null):

- lässt er sich mit dem neuen Schlüssel lesen: unverändert, gezählt als `current`;
- sonst mit dem alten Schlüssel: mit dem neuen Schlüssel und derselben `secretAad('mail_connections', id, '<Spalte>')` neu verschlüsselt, gezählt als `rekeyed`;
- sonst unverändert, gezählt als `unreadable` (zum Beispiel ein schon früher kaputtes Webhook-Secret).

`version` und `updated_at` ändert der Befehl nicht: Der Inhalt der Zugangsdaten bleibt derselbe. Das Ergebnis sind nur drei Zahlen.

**Befehl.** `vp run --filter web secrets:rekey` (`server/sending/rekey-cli.ts`, `runRekey` in `rekey-run.ts`) liest `DATABASE_URL`, `APP_SECRET` (neu) und `APP_SECRET_PREVIOUS` (alt) aus der Umgebung und gibt eine Zeile mit den drei Zahlen aus. Fehlt oder ist ungültig eine Variable, nennt er nur den Namen und endet mit Code 1. Ist von allen Werten keiner mit einem der beiden Secrets lesbar (`rekeyed + current = 0` bei `unreadable > 0`), endet er mit Code 1 und dem Hinweis, dass `APP_SECRET_PREVIOUS` nicht das Secret ist, mit dem die App bisher lief; geschrieben wurde dann nichts. Sonst endet er mit 0 und, bei `unreadable > 0`, dem Hinweis, diese Zugangsdaten auf der Seite der Anbindung neu einzutragen (die Versandwarnungen nennen sie). Er ist wiederholbar. Vertauschte Variablen (`APP_SECRET` alt, `APP_SECRET_PREVIOUS` neu) lesen alle Werte schon mit dem „neuen“ Schlüssel und sehen aus wie ein zweiter Lauf; die Datenbank allein kann beides nicht unterscheiden. Darum gibt der Befehl bei `rekeyed = 0` und `current > 0` (Code 0) den Hinweis aus, dass beim ersten Lauf die beiden Variablen vertauscht sein können. Ein Fehler der Datenbank wird mit dem Code der Ursache gemeldet (`errorLabelWithCause`), nie mit der Meldung.

**Ablauf des Betreibers** (Betriebsdoku „Ein neues `APP_SECRET`“):

1. Neues Secret erzeugen.
2. In der eigenen Shell `DATABASE_URL`, `APP_SECRET` (neu) und `APP_SECRET_PREVIOUS` (alt) setzen und `secrets:rekey` ausführen.
3. Sofort danach auf der Plattform `APP_SECRET_PREVIOUS` (alt) und `APP_SECRET` (neu) setzen und ausliefern (auf Cloudflare tut `wrangler secret put` beides), dann mit Microsoft anmelden (neue Sitzung). Sind Zugangsdaten `unreadable` gemeldet, diese neu eintragen.
4. `APP_SECRET_PREVIOUS` bleibt gesetzt, solange alte Abmeldelinks funktionieren sollen. Wer sie entfernt, macht die Links in älteren Mails ungültig (die Seite „Link ungültig“ erscheint, der One-Click-Aufruf ist 404).

## 5. Sicherheit und Grenzen

- Die Variable ist ein Secret wie `APP_SECRET`: nur in den Variablen der Plattform. Keine Ausgabe in Logs, Fehlern oder Events; `EnvError` trägt nur den Namen.
- Bleibt `APP_SECRET_PREVIOUS` gesetzt, kann jemand mit dem früheren Secret alte Abmeldelinks lesen (sie nennen Mitgliedsnummern und Adressen) und fälschen. Der Betreiber entscheidet, wann er sie entfernt; die Doku sagt es.
- Zwischen dem Befehl und der Auslieferung kann die laufende App (altes Secret) die Zugangsdaten nicht lesen; Mails warten, wie die Betriebsdoku es schon beschreibt. Speichert ein Admin in dieser Zeit eine Anbindung, ist sie mit dem alten Schlüssel verschlüsselt: ein zweiter Lauf behebt das.
- Ein zweiter Wechsel (A nach B nach C) braucht einen Lauf mit `APP_SECRET_PREVIOUS=B`. Abmeldelinks, die mit A gesiegelt sind, öffnen dann nicht mehr: Es gibt nur ein früheres Secret.

## 6. Tests

Zuerst die Umgebung (gültig, ungültig, gleich dem aktuellen), dann das Token (öffnet mit dem früheren Schlüssel, nicht mit einem fremden; der One-Click-Aufruf ebenso), dann das Neu-Verschlüsseln (beide Spalten, Graph und Resend, schon aktuell, unlesbar, falsches altes Secret, vertauschte Variablen, wiederholter Lauf, `secretAad` erhalten, Ergebnis ohne Secret), der Befehl (Umgebung, Zahlen, Exit-Codes, nichts Geheimes in der Ausgabe) und ein PostgreSQL-Test: ein Speichern des Admins wartet auf die Sperre eines laufenden Befehls und überschreibt ihn nicht.
