---
title: Microsoft Entra
description: Zwei App-Registrierungen für Microsoft 365, eine für die Anmeldung und eine für den Versand über Microsoft Graph, beschränkt auf die Absenderpostfächer.
---

Nutzt dein Verein Microsoft 365, richtest du in Microsoft Entra zwei App-Registrierungen ein: eine für die Anmeldung mit Microsoft (freiwillig) und eine für den Versand über Microsoft Graph. Halte sie getrennt. So hat die Anmeldung keinen Zugriff auf Postfächer, und der Versand meldet niemanden an.

Diese Seite beschreibt nur, was der Vereinsbote braucht. Jeder Schritt verweist auf Microsoft Learn; dort stehen die Einzelheiten der Oberfläche.

:::note
Die Schritte folgen Microsoft Learn und wurden am 18.12.2026 in einem echten Microsoft-365-Tenant durchgespielt ([#49](https://github.com/mheob/vereinsbote/issues/49)): Versand, Rückläufer, Abmeldelink und die Beschränkung auf die Absenderpostfächer.
:::

## Was du brauchst

- Ein Konto mit einer Rolle, die App-Registrierungen anlegen und ihnen zustimmen darf, etwa **Application Administrator** oder **Cloud Application Administrator**.
- Für die Beschränkung auf die Absenderpostfächer: die Rolle **Exchange Administrator** (oder die Rollengruppe Organization Management in Exchange) und Exchange Online PowerShell.
- Die Tenant-ID deines Vereins: im Microsoft Entra Admin Center unter **Entra ID** → **Overview** → **Properties**, Abschnitt **Tenant ID** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/fundamentals/how-to-find-tenant)).

## Anmeldung mit Microsoft

Freiwillig. Ohne sie melden sich alle mit einem Link per Mail an.

1. **App registrieren:** **Entra ID** → **App registrations** → **New registration**. Gib ihr einen Namen, etwa „Vereinsbote Anmeldung“, und wähle bei den Kontotypen **Single tenant only** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)). Der Vereinsbote nimmt ohnehin nur Konten deines Tenants an.
2. **Redirect URI:** unter **Authentication** eine Redirect URI der Plattform **Web** hinzufügen ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri)):

   ```text
   https://<deine-adresse>/api/auth/callback/microsoft
   ```

   `<deine-adresse>` ist dieselbe Adresse wie in `APP_URL`.

3. **Bestätigte Adresse:** unter **Token configuration** → **Add optional claim** den Token-Typ **ID** wählen und den Claim `verified_primary_email` hinzufügen ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims), [Liste der Claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)). Der Vereinsbote ordnet eine Anmeldung nur über eine Adresse zu, die Microsoft als bestätigt meldet. Ohne den Claim lehnt er sie ab.
4. **Zustimmung:** Der Vereinsbote fragt die Rechte `openid`, `profile`, `email`, `offline_access` und `User.Read` an. Damit nicht jede Person beim ersten Mal zustimmen muss, wähle unter **API permissions** **Grant admin consent** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent)).
5. **Client-Secret:** unter **Certificates & secrets** → **Client secrets** → **New client secret** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials)). Ein Secret gilt höchstens 24 Monate; Microsoft empfiehlt weniger als 12. Kopiere den Wert sofort, er wird danach nie wieder angezeigt. Nimm die Spalte **Value**, nicht die **Secret ID**: Mit der ID lehnt Entra die Anmeldung ab.
6. **Variablen setzen** (siehe [Umgebungsvariablen](/install/environment-variables/)) und neu ausliefern:
   - `MS_LOGIN_CLIENT_ID`: die **Application (client) ID** von der Übersichtsseite der App.
   - `MS_LOGIN_CLIENT_SECRET`: der Wert des Secrets.
   - `MS_LOGIN_TENANT_ID`: die Tenant-ID, eine GUID.

Lade die Ehrenamtlichen mit der Adresse ein, die ihr Microsoft-Konto führt; ein Konto ohne Einladung kommt nicht hinein.

:::note
Microsoft rät, Client-Secrets in der Produktion durch Zertifikate zu ersetzen. Der Vereinsbote kann bisher nur Client-Secrets. Vor dem Ablauf dieses Secrets warnt er nicht, denn er kennt das Datum nicht: Trag es dir ein. Läuft es ab, geht die Anmeldung mit Microsoft nicht mehr, die per Link schon.
:::

## Versand über Microsoft Graph

Der Vereinsbote verschickt als App, ohne angemeldete Person, aus den Postfächern, die du als Absender einrichtest. Er braucht zwei Rechte: `Mail.Send` zum Versenden und `Mail.Read`, um im Postfach des Absenders die Unzustellbarkeitsberichte zu lesen. Er verändert dabei nichts im Postfach.

Als Absender eignen sich **freigegebene Postfächer** (Shared Mailboxes): Sie brauchen bis 50 GB keine Lizenz, und ihre Anmeldung bleibt gesperrt ([Microsoft Learn](https://learn.microsoft.com/en-us/microsoft-365/admin/email/about-shared-mailboxes)).

### 1. Die App registrieren

1. Eine zweite App registrieren, etwa „Vereinsbote Versand“, mit **Single tenant only** und ohne Redirect URI ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)).
2. Ein Client-Secret anlegen wie oben und den Wert (die Spalte **Value**, nicht die Secret ID) sofort kopieren. **Merk dir das Ablaufdatum**: Du trägst es im Vereinsboten ein.
3. **Keine Anwendungsberechtigungen in Entra.** Füge unter **API permissions** weder `Mail.Send` noch `Mail.Read` als Anwendungsberechtigung hinzu, und entferne sie, falls sie schon dort stehen. Rechte aus Entra gelten für alle Postfächer des Tenants, zusätzlich zur Beschränkung in Exchange ([Microsoft Learn](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)).

### 2. Die Rechte auf die Absenderpostfächer beschränken

Das geht nur in Exchange Online PowerShell, mit **RBAC for Applications** ([Microsoft Learn](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)). Die Werte in spitzen Klammern ersetzt du.

1. Das Modul installieren und dich anmelden ([Installation](https://learn.microsoft.com/en-us/powershell/exchange/exchange-online-powershell-v2), [Anmeldung](https://learn.microsoft.com/en-us/powershell/exchange/connect-to-exchange-online-powershell)):

   ```powershell
   Install-Module -Name ExchangeOnlineManagement
   Connect-ExchangeOnline -UserPrincipalName <admin@dein-verein.example>
   ```

2. Jedes Absenderpostfach markieren, hier mit dem Attribut `CustomAttribute1` ([Set-Mailbox](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailbox)). Nutzt dein Verein `CustomAttribute1` schon, nimm ein anderes, freies.

   ```powershell
   Set-Mailbox -Identity <vorstand@dein-verein.example> -CustomAttribute1 "vereinsbote"
   ```

3. Einen Bereich anlegen, der genau diese Postfächer umfasst ([New-ManagementScope](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/new-managementscope)):

   ```powershell
   New-ManagementScope -Name "Vereinsbote Absender" -RecipientRestrictionFilter "CustomAttribute1 -eq 'vereinsbote'"
   ```

4. Die App in Exchange bekannt machen. Die **Application ID** und die **Object ID** nimmst du aus **Enterprise applications**, nicht aus App registrations; dort stehen andere Werte.

   ```powershell
   New-ServicePrincipal -AppId <Application-ID> -ObjectId <Object-ID> -DisplayName "Vereinsbote Versand"
   ```

5. Die beiden Rechte nur für diesen Bereich zuweisen:

   ```powershell
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Mail.Send" -CustomResourceScope "Vereinsbote Absender"
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Mail.Read" -CustomResourceScope "Vereinsbote Absender"
   ```

6. Prüfen, für ein Absenderpostfach und für eines, das keiner ist:

   ```powershell
   Test-ServicePrincipalAuthorization -Identity <Application-ID> -Resource <vorstand@dein-verein.example>
   ```

Bis die Zuweisungen wirken, vergehen laut Microsoft 30 Minuten bis 2 Stunden. Ein neues Absenderpostfach markierst du später nur noch wie in Schritt 2.

### 3. Die Anbindung im Vereinsboten

1. Unter **Verwaltung → Versand** → **Anbindung anlegen** die Art **Microsoft Graph** wählen und eintragen: **Tenant-ID**, **Client-ID** (die Application ID), **Client-Secret** und **Secret läuft ab am**. Beim Speichern holt der Vereinsbote ein Token; so merkt er sofort, ob die Angaben stimmen.
2. Einen Absender mit der Adresse eines markierten Postfachs anlegen.
3. Der **Selbsttest** schickt dir eine Testmail und prüft die Beschränkung. Unter **Postfach für den Beschränkungstest** gibst du ein Postfach deines Tenants an, das kein Absender ist (leer: deine eigene Adresse). Das gewünschte Ergebnis ist „Beschränkung wirkt: Das Lesen fremder Postfächer ist verboten.“ Meldet er „Beschränkung fehlt: fremde Postfächer sind lesbar“, hat die App noch Rechte aus Entra (Abschnitt 1, Schritt 3), oder die Zuweisungen wirken noch nicht.

### 4. Was Exchange mit den Mails macht

- **Rückläufer:** Der Vereinsbote ordnet einen Unzustellbarkeitsbericht über die Message-ID der Mail zu; Exchange behält sie beim Versand. Exchange legt Berichte manchmal in den Ordner **Junk-E-Mail** statt in den Posteingang. Der Vereinsbote liest deshalb das ganze Postfach des Absenders.
- **Abmelden:** Die Abmelde-Zeile `List-Unsubscribe` kommt beim Empfänger an, die Zeile `List-Unsubscribe-Post` für die Ein-Klick-Abmeldung nicht: Exchange Online entfernt sie beim Versand. Mail-Programme, die einen eigenen „Abmelden“-Knopf zeigen (etwa Proton Mail), öffnen dann die Abmeldeseite des Vereinsboten, auf der die Person die Abmeldung bestätigt. Outlook zeigt keinen Knopf; der Link am Ende der Mail bleibt. Gleiches gilt für eigene `X-`-Kopfzeilen, die Exchange ebenfalls entfernt.

### 5. Das Secret erneuern

Der Vereinsbote warnt alle Admins per Mail 30, 14, 7 und 1 Tag vor dem Ablauf, und die Startseite zeigt es ab 30 Tagen. Leg dann in Entra ein neues Secret an, trag es mit seinem neuen Ablaufdatum in der Anbindung ein und lösch erst danach das alte. Läuft das Secret ab, steht der Versand dieser Anbindung, und ist ihr Absender der für Systemmails, geht auch kein Anmelde-Link mehr hinaus.

## Quellen

- [Register an application](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app) (Microsoft Learn), gelesen am 2026-12-14
- [Add a redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri) (Microsoft Learn), gelesen am 2026-12-14
- [Add credentials](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials) (Microsoft Learn), gelesen am 2026-12-14
- [Configure optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims) und [Optional claims reference](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference) (Microsoft Learn), gelesen am 2026-12-14
- [Find your tenant ID](https://learn.microsoft.com/en-us/entra/fundamentals/how-to-find-tenant) (Microsoft Learn), gelesen am 2026-12-14
- [Grant tenant-wide admin consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent) (Microsoft Learn), gelesen am 2026-12-14
- [Role Based Access Control for Applications in Exchange Online](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac) (Microsoft Learn), gelesen am 2026-12-14
- [About the Exchange Online PowerShell module](https://learn.microsoft.com/en-us/powershell/exchange/exchange-online-powershell-v2) und [Connect to Exchange Online PowerShell](https://learn.microsoft.com/en-us/powershell/exchange/connect-to-exchange-online-powershell) (Microsoft Learn), gelesen am 2026-12-14
- [Set-Mailbox](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailbox) und [New-ManagementScope](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/new-managementscope) (Microsoft Learn), gelesen am 2026-12-14
- [About shared mailboxes](https://learn.microsoft.com/en-us/microsoft-365/admin/email/about-shared-mailboxes) (Microsoft Learn), gelesen am 2026-12-14
- [user: sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail) (Microsoft Graph), gelesen am 2026-12-14
