# Vereinsbote: keine Microsoft-Token in der Datenbank (Design, #148)

Stand: 2026-12-15. Issue: #148 (Nacharbeit aus #94, Teil von #33). Das Design ist mit dem Auftraggeber abgestimmt („Ja, A bauen“: nicht speichern, vorhandene Zeilen leeren, Verzeichnis ergänzen).

## 1. Anlass

Meldet sich ein Benutzer über Microsoft Entra ID an, schreibt Better Auth bei der ersten Anmeldung eine Zeile in die Tabelle `account` und aktualisiert sie bei jeder weiteren (`updateAccountOnSignIn`). Es speichert dabei im Klartext das Zugriffs-Token, das Refresh-Token (Better Auth fragt `offline_access` standardmäßig an) und das ID-Token samt Ablaufzeiten. `AGENTS.md` verlangt für Zugangsdaten `encryptSecret`; diese hier verschlüsselt niemand.

Die App braucht die Token nicht:

- Kein Endpunkt liest sie: `/get-access-token`, `/refresh-token`, `/list-accounts`, `/account-info` und die übrigen Pfade stehen in `DISABLED_PATHS`, ein Test hält die Liste für neue Better-Auth-Versionen vollständig.
- Kein Code der App liest oder schreibt `account` (der Versand über Microsoft Graph holt sein Token mit einem eigenen Ablauf, `server/sending/graph.ts`).
- Die Zeilen bleiben für immer: `prune.ts` löscht `account` nicht, und die App löscht keine Benutzer.

Daten, die nichts nützen, im Klartext liegen und nie verfallen, sind ein Risiko ohne Gegenwert. Das Verzeichnis der Verarbeitungstätigkeiten nennt die Verknüpfung mit dem Microsoft-Konto außerdem nicht, und auch nicht den kurzen Datensatz, den der Start der Anmeldung anlegt:

| Daten | Inhalt | Frist |
| --- | --- | --- |
| `account` (Verknüpfung) | Kennung des Kontos bei Microsoft (`account_id`), Anbieter, Benutzer, `scope`; **bisher zusätzlich** Zugriffs-, Refresh- und ID-Token mit Ablaufzeiten | keine eigene Frist; die Zeile hängt am Benutzer (`ON DELETE cascade`), und die App löscht Benutzer nicht |
| `verification` (Status des Anmeldevorgangs) | Rücksprungadresse, Prüfwerte des Ablaufs (Code-Verifier, Nonce), Ablaufzeit; keine E-Mail-Adresse (nur der Ablauf zum Verknüpfen eines Kontos trüge eine, den die App sperrt) | 10 Minuten (Better Auth setzt `expiresAt` auf jetzt plus 600 000 ms); abgelaufene löscht `prune-auth-records` |

Der Start der Anmeldung legt den Status-Datensatz für jeden an, der „Mit Microsoft anmelden“ wählt, auch ohne Einladung (der Zähler des Ratenbegrenzers dazu ist als „IP-Adresse und Pfad“ schon im Eintrag genannt).

## 2. Ziele und Nicht-Ziele

Ziele:

- Die App speichert keine Token von Microsoft: weder neu noch aus früheren Anmeldungen. Die Microsoft-Anmeldung geht unverändert.
- Das Verzeichnis nennt die Verknüpfung und den Status-Datensatz mit ihrer Frist, aber nur, wenn die Anmeldung über Microsoft eingerichtet ist oder die Einrichtung unbekannt ist (wie die bestehende Maßnahme „Anmeldung ohne Passwort“); die Frist von 10 Minuten kommt aus dem Code (Konstante im Paket, Test in der App).

Nicht-Ziele:

- Keine Änderung der bei Microsoft angefragten Berechtigungen (`offline_access`, `User.Read` und so weiter): Das kann die Zustimmung im Mandanten des Vereins berühren.
- Keine Änderung am Schema: Die Spalten bleiben, weil Better Auth sie erwartet; `scope` und die Konto-ID bleiben gespeichert, die Zeile selbst bleibt (sie ordnet das Microsoft-Konto dem Benutzer zu).
- Kein Verschlüsseln der Token und kein Umschlüsseln bei `secrets:rekey`.
- Kein Widerruf bei Microsoft: Token, die schon ausgestellt sind, bleiben dort bis zu ihrem Ablauf oder Widerruf gültig; die Änderung löscht nur die Kopie in der Datenbank der App.
- Keine Frist für die Verknüpfung und keine Löschung von Benutzern.

## 3. Ansätze

- **A. (gewählt) Nicht speichern.** Zwei Hooks überschreiben die Token-Felder mit `NULL`, eine Daten-Migration leert die vorhandenen Zeilen. Wenig Code, kein Schlüsselbund, nichts, was bei einem Wechsel von `APP_SECRET` zu bedenken wäre.
- **B. Verschlüsseln** mit `encryptOAuthTokens: true`. Better Auth 1.7.30 verschlüsselt nur Zugriffs- und Refresh-Token; das ID-Token (`link-account.mjs`) bliebe im Klartext. Dazu müsste `secrets:rekey` die Token beim Wechsel von `APP_SECRET` umschlüsseln oder leeren. Mehr Code und Risiko für Daten, die niemand liest.
- **C. Nur im Verzeichnis nennen.** Kein Code, aber die Token blieben im Klartext liegen.

## 4. Design

**Hooks (`apps/web/src/server/auth/auth.ts`).** `databaseHooks.account.create.before` und `databaseHooks.account.update.before` geben beide `{ data: NO_PROVIDER_TOKENS }` zurück, mit `NO_PROVIDER_TOKENS = { accessToken: null, accessTokenExpiresAt: null, idToken: null, refreshToken: null, refreshTokenExpiresAt: null }`. Better Auth legt die Zeile mit allem anderen an und aktualisiert sie; die Hooks ändern weder `accountId` noch `providerId` noch `userId` (das prüft Better Auth selbst). Die Anmeldung braucht die Token nur im Speicher: Das Profil ist geholt, bevor `handleOAuthUserInfo` die Zeile schreibt. Ein Kommentar am Hook nennt den Grund (keine Token ohne Zweck, kein Klartext) und verweist auf den Test.

**Daten-Migration (`apps/web/drizzle/0035_…sql`).** Eine benutzerdefinierte Migration (`drizzle-kit generate --custom`, mit Journal und Snapshot): `UPDATE "account" SET "access_token" = NULL, "access_token_expires_at" = NULL, "id_token" = NULL, "refresh_token" = NULL, "refresh_token_expires_at" = NULL WHERE <eine der fünf Spalten> IS NOT NULL;`. Wiederholbar, ändert kein Schema, verträgt ältere Daten (eine leere Tabelle bleibt leer) und lässt Konto-ID, Anbieter, Benutzer und `scope` unberührt. Sie läuft bei der Bereitstellung wie jede Migration.

**Verzeichnis (`packages/privacy/src/record-of-processing.ts`).** Nur wenn `profile.microsoftLogin !== false`; bei `null` mit dem Zusatz „falls die Anmeldung über Microsoft Entra ID eingerichtet ist“, wie die bestehende Maßnahme:

- eine Datenkategorie „Anmeldung über Microsoft Entra ID“: die Kennung des Kontos bei Microsoft und der Umfang der Anmeldung (`scope`), die die App je Benutzer speichert; sie speichert keine Token von Microsoft; dazu der kurze Datensatz des Anmeldevorgangs (Rücksprungadresse und Prüfwerte, ohne E-Mail-Adresse), den jede Person anlegt, die die Anmeldung über Microsoft startet, auch ohne Einladung;
- zwei Löschfristen: die Verknüpfung (keine eigene Frist, sie bleibt, solange der Benutzer gespeichert ist, siehe „Benutzer der App“) und der Datensatz des Anmeldevorgangs (`SIGN_IN_PERIODS.oauthStateMinutes` 10 Minuten gültig; abgelaufene löscht die Zeitsteuerung bei ihrem nächsten Lauf).

`SIGN_IN_PERIODS` bekommt `oauthStateMinutes: 10`; der Text baut die Zahl daraus. Die Betroffenen-Liste bleibt unverändert, die Datenkategorie nennt die Personen selbst.

**Doku.** `docs/agents/privacy.md` nennt die Regel (nie Token speichern, die Hooks, die Migration) und die neuen Zeilen; die Regel zu Zugangsdaten in `AGENTS.md` bekommt einen Halbsatz dazu (Token von Microsoft werden nicht gespeichert, die Hooks nullen sie). Die Doku-Website rendert den Eintrag aus dem Paket (Seite „Vorlagen“, beide Sprachen) und braucht keinen eigenen Text. Ein Changeset `web` `patch`: Die App speichert keine Token von Microsoft mehr, vorhandene werden bei der Aktualisierung gelöscht; bei Microsoft ausgestellte Token laufen dort selbst ab.

## 5. Sicherheit und Grenzen

- Wer die Hooks umgeht (etwa ein künftiger Code, der `account` direkt schreibt), umgeht den Schutz. Der Test geht deshalb über `internalAdapter.linkAccount` und `updateAccount`, die Better Auth selbst aufruft; `docs/agents/privacy.md` nennt die Regel: Die App speichert nie Token von Microsoft.
- Ein Update von Better Auth könnte einen Weg einführen, der die Hooks nicht durchläuft. Beide Schreibwege laufen heute über die Datenbankschicht von Better Auth, und die Pfade, die Token lesen oder verlängern könnten, sind gesperrt; ein Test hält diese Liste vollständig.
- Sicherungen der Datenbank, die vor der Aktualisierung entstanden sind, enthalten die Token weiter, bis der Anbieter sie nach seiner Frist verwirft; die Migration kann das nicht ändern. `docs/agents/privacy.md` hält das fest.
- Das Verzeichnis behauptet nur, was der Code tut: keine Token (Hooks, Test), Frist des Datensatzes (Test), Verknüpfung ohne Frist (wie die Benutzer).
- Der Eintrag ist eine Vorlage und keine Rechtsberatung; der Verein prüft ihn.

## 6. Tests

Zuerst rot, jeweils mit erfundenen Daten (`example.org`):

- **Hook beim Anlegen:** `internalAdapter.linkAccount` mit allen fünf Token-Feldern, `accountId`, `scope`: die Zeile hat alle fünf Felder `NULL`, `accountId`, `providerId`, `userId` und `scope` bleiben.
- **Hook beim Aktualisieren:** `updateAccount` mit neuen Token: `NULL`; die Zeile bleibt sonst gleich (auch `scope`).
- **Daten-Migration:** schrittweise (Muster aus `orphans.test.ts`): bis vor `0035` migrieren, zwei Zeilen mit Token und eine ohne einfügen, `0035` anwenden: Token weg, Konto-ID, Anbieter, Benutzer und `scope` gleich, die dritte Zeile unverändert; ein zweiter Lauf des Skripts ändert nichts.
- **Status-Datensatz:** `signInSocial` mit `microsoft` legt eine `verification`-Zeile an, deren `expiresAt` zehn Minuten (`SIGN_IN_PERIODS.oauthStateMinutes`) nach dem Anlegen liegt und deren `value` keine E-Mail-Adresse und kein `link` enthält (Schlüssel eine feste Liste).
- **Im Paket** (`record-of-processing.test.ts`, alle Profile und beide Sprachen): die Datenkategorie und beide Fristen stehen bei `microsoftLogin` `true` ohne Vorbehalt, bei `null` mit „falls eingerichtet“, bei `false` fehlen sie; die Zahl stammt aus `SIGN_IN_PERIODS`; `index.test.ts` vergleicht die Struktur beider Sprachen von selbst.
- Das Verhalten der App darum herum bleibt: die bestehenden Tests der Microsoft-Anmeldung (Autorisierungs-URL für den eingestellten Mandanten) laufen unverändert.
