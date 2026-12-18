---
title: Microsoft Entra
description: Two app registrations for Microsoft 365, one for sign-in and one for sending through Microsoft Graph, restricted to the sender mailboxes.
---

If your club uses Microsoft 365, you set up two app registrations in Microsoft Entra: one for signing in with Microsoft (optional) and one for sending through Microsoft Graph. Keep them separate. That way, sign-in has no access to mailboxes, and sending signs nobody in.

This page describes only what Vereinsbote needs. Each step links to Microsoft Learn, where the details of the interface are.

:::note
The steps follow Microsoft Learn and were tried in a real Microsoft 365 tenant on 2026-12-18 ([#49](https://github.com/mheob/vereinsbote/issues/49)): sending, bounces, the unsubscribe link and the restriction to the sender mailboxes.
:::

## What you need

- An account with a role that may create app registrations and consent to them, such as **Application Administrator** or **Cloud Application Administrator**.
- To restrict access to the sender mailboxes: the **Exchange Administrator** role (or the Organization Management role group in Exchange) and Exchange Online PowerShell.
- Your club's tenant ID: in the Microsoft Entra admin center under **Entra ID** → **Overview** → **Properties**, section **Tenant ID** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/fundamentals/how-to-find-tenant)).

## Sign-in with Microsoft

Optional. Without it, everyone signs in with a link by e-mail.

1. **Register the app:** **Entra ID** → **App registrations** → **New registration**. Give it a name, such as "Vereinsbote sign-in", and choose **Single tenant only** for the account types ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)). Vereinsbote accepts only accounts from your tenant anyway.
2. **Redirect URI:** under **Authentication**, add a redirect URI of the platform **Web** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri)):

   ```text
   https://<your-address>/api/auth/callback/microsoft
   ```

   `<your-address>` is the same address as in `APP_URL`.

3. **Verified address:** under **Token configuration** → **Add optional claim**, choose the token type **ID** and add the claim `verified_primary_email` ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims), [list of claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference)). Vereinsbote matches a sign-in only by an address that Microsoft reports as verified. Without the claim, it refuses the sign-in.
4. **Consent:** Vereinsbote asks for the permissions `openid`, `profile`, `email`, `offline_access` and `User.Read`. So that not every person has to consent the first time, choose **Grant admin consent** under **API permissions** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent)).
5. **Client secret:** under **Certificates & secrets** → **Client secrets** → **New client secret** ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials)). A secret is valid for 24 months at most; Microsoft recommends less than 12. Copy the value right away, because it is never shown again. Take the **Value** column, not the **Secret ID**: with the ID, Entra refuses the sign-in.
6. **Set the variables** (see [Environment variables](/en/install/environment-variables/)) and deploy again:
   - `MS_LOGIN_CLIENT_ID`: the **Application (client) ID** from the app's overview page.
   - `MS_LOGIN_CLIENT_SECRET`: the value of the secret.
   - `MS_LOGIN_TENANT_ID`: the tenant ID, a GUID.

Invite the volunteers with the address their Microsoft account uses. An account without an invitation does not get in.

:::note
Microsoft advises replacing client secrets with certificates in production. So far, Vereinsbote can handle only client secrets. It does not warn you before this secret expires, because it does not know the date: put it in your calendar. When it expires, sign-in with Microsoft stops working, but sign-in by link still works.
:::

## Sending through Microsoft Graph

Vereinsbote sends as an app, with no signed-in person, from the mailboxes you set up as senders. It needs two permissions: `Mail.Send` to send and `Mail.Read` to read the bounce reports in the sender's mailbox. It changes nothing in the mailbox.

**Shared mailboxes** work well as senders: they need no license up to 50 GB, and signing in to them stays blocked ([Microsoft Learn](https://learn.microsoft.com/en-us/microsoft-365/admin/email/about-shared-mailboxes)).

### 1. Register the app

1. Register a second app, such as "Vereinsbote sending", with **Single tenant only** and without a redirect URI ([Microsoft Learn](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app)).
2. Create a client secret as above and copy the value (the **Value** column, not the secret ID) right away. **Note the expiry date**: you enter it in Vereinsbote.
3. **No application permissions in Entra.** Under **API permissions**, add neither `Mail.Send` nor `Mail.Read` as an application permission, and remove them if they are already there. Permissions from Entra apply to all mailboxes of the tenant, in addition to the restriction in Exchange ([Microsoft Learn](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)).

### 2. Restrict the permissions to the sender mailboxes

This works only in Exchange Online PowerShell, with **RBAC for Applications** ([Microsoft Learn](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac)). You replace the values in angle brackets.

1. Install the module and sign in ([installation](https://learn.microsoft.com/en-us/powershell/exchange/exchange-online-powershell-v2), [sign-in](https://learn.microsoft.com/en-us/powershell/exchange/connect-to-exchange-online-powershell)):

   ```powershell
   Install-Module -Name ExchangeOnlineManagement
   Connect-ExchangeOnline -UserPrincipalName <admin@your-club.example>
   ```

2. Mark each sender mailbox, here with the attribute `CustomAttribute1` ([Set-Mailbox](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailbox)). If your club already uses `CustomAttribute1`, take another, free one.

   ```powershell
   Set-Mailbox -Identity <board@your-club.example> -CustomAttribute1 "vereinsbote"
   ```

3. Create a scope that covers exactly these mailboxes ([New-ManagementScope](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/new-managementscope)):

   ```powershell
   New-ManagementScope -Name "Vereinsbote senders" -RecipientRestrictionFilter "CustomAttribute1 -eq 'vereinsbote'"
   ```

4. Make the app known in Exchange. You take the **Application ID** and the **Object ID** from **Enterprise applications**, not from App registrations; the values there are different.

   ```powershell
   New-ServicePrincipal -AppId <Application-ID> -ObjectId <Object-ID> -DisplayName "Vereinsbote sending"
   ```

5. Assign the two permissions for this scope only:

   ```powershell
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Mail.Send" -CustomResourceScope "Vereinsbote senders"
   New-ManagementRoleAssignment -App <Application-ID> -Role "Application Mail.Read" -CustomResourceScope "Vereinsbote senders"
   ```

6. Check, for a sender mailbox and for one that is not a sender:

   ```powershell
   Test-ServicePrincipalAuthorization -Identity <Application-ID> -Resource <board@your-club.example>
   ```

According to Microsoft, it takes 30 minutes to 2 hours until the assignments take effect. You mark a new sender mailbox later only as in step 2.

### 3. The connection in Vereinsbote

1. Under **Administration → Sending** → **Add a connection**, choose the type **Microsoft Graph** and enter: **Tenant ID**, **Client ID** (the Application ID), **Client secret** and **Secret expires on**. When you save, Vereinsbote fetches a token; that way, it notices right away whether the details are correct.
2. Create a sender with the address of a marked mailbox.
3. The **Self test** sends you a test mail and checks the restriction. Under **Mailbox for the restriction test**, you give a mailbox of your tenant that is not a sender (empty: your own address). The result you want is "Restriction works: reading other mailboxes is forbidden." If it reports "Restriction missing: other mailboxes are readable", the app still has permissions from Entra (section 1, step 3), or the assignments are not in effect yet.

### 4. What Exchange does with the mails

- **Bounces:** Vereinsbote matches a bounce report (non-delivery report) by the Message-ID of the mail; Exchange keeps it on sending. Exchange sometimes files reports in the **Junk Email** folder instead of the inbox, so Vereinsbote reads the whole mailbox of the sender.
- **Unsubscribing:** The `List-Unsubscribe` line reaches the recipient, the `List-Unsubscribe-Post` line for the one-click unsubscribe does not: Exchange Online removes it on sending. Mail programs that show an "Unsubscribe" button of their own (such as Proton Mail) then open Vereinsbote's unsubscribe page, where the person confirms. Outlook shows no button; the link at the end of the mail remains. The same goes for custom `X-` headers, which Exchange removes as well.

### 5. Renew the secret

Vereinsbote warns all admins by e-mail 30, 14, 7 and 1 day before it expires, and the start page shows it from 30 days on. Then create a new secret in Entra, enter it with its new expiry date in the connection, and delete the old one only after that. If the secret expires, sending for this connection stops, and if its sender is the system sender, no sign-in link goes out either.

## Sources

- [Register an application](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app) (Microsoft Learn), read on 2026-12-14
- [Add a redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri) (Microsoft Learn), read on 2026-12-14
- [Add credentials](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-credentials) (Microsoft Learn), read on 2026-12-14
- [Configure optional claims](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims) and [Optional claims reference](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference) (Microsoft Learn), read on 2026-12-14
- [Find your tenant ID](https://learn.microsoft.com/en-us/entra/fundamentals/how-to-find-tenant) (Microsoft Learn), read on 2026-12-14
- [Grant tenant-wide admin consent](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/grant-admin-consent) (Microsoft Learn), read on 2026-12-14
- [Role Based Access Control for Applications in Exchange Online](https://learn.microsoft.com/en-us/exchange/permissions-exo/application-rbac) (Microsoft Learn), read on 2026-12-14
- [About the Exchange Online PowerShell module](https://learn.microsoft.com/en-us/powershell/exchange/exchange-online-powershell-v2) and [Connect to Exchange Online PowerShell](https://learn.microsoft.com/en-us/powershell/exchange/connect-to-exchange-online-powershell) (Microsoft Learn), read on 2026-12-14
- [Set-Mailbox](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/set-mailbox) and [New-ManagementScope](https://learn.microsoft.com/en-us/powershell/module/exchangepowershell/new-managementscope) (Microsoft Learn), read on 2026-12-14
- [About shared mailboxes](https://learn.microsoft.com/en-us/microsoft-365/admin/email/about-shared-mailboxes) (Microsoft Learn), read on 2026-12-14
- [user: sendMail](https://learn.microsoft.com/en-us/graph/api/user-sendmail) (Microsoft Graph), read on 2026-12-14
