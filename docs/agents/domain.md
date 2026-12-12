# Domain terms and access levels

Read this when you name a new identifier or need the German term for a code term.

Domain terms are German in the spec and English in the code:

| Spec (German) | Code |
| --- | --- |
| Bereich | `area` |
| Stufe Lesen / Bearbeiten / Versenden | `AccessLevel`: `read` / `edit` / `send` |
| Kontakt, Mitglied, Partner | `contact`, `member`, `partner` |
| Mitgliedsnummer, Kundennummer | `memberNumber`, `customerNumber` |
| Anlass, Auslöser, Datumsregel | `occasion`, `trigger`, `dateRule` |
| Vorlage, CD, Layout, Baustein, Platzhalter | `template`, `brand`, `layout`, `block`, `placeholder` |
| Absender, Anbindung | `sender`, `transport` |
| Postausgang, Versandwelle | `outbox`, `wave` |
| Widerspruch, Sperre, Rückläufer | `optOut`, `suppression`, `bounce` |
| verwaist (Sperre, Widerspruch, Rückläufer ohne Kontakt) | `orphaned` |
| Auskunft (Art. 15 DSGVO), früherer Kontakt | `contactExport`, `former` (a contact no longer in the stock) |
| Löschfrist | `retention` |
| Lauf der Zeitsteuerung | `tick` |
| Merkbuch, Anlassdatum, aktiv seit, Uhrzeit | logbook (`date_rule_mails`), `occasionDay` / `occasionDate`, `activeSince`, `sendTime` |
| kommende Mails, Stoppen, Freigeben | `upcoming`, `stop`, `release` |
| bitte anders gratulieren, Nachholen, verpasst | `noAddress`, catch-up, `missed` |
| Aktivitätsprotokoll, Versandprotokoll | `auditLog`, `sendLog` |
| Verarbeitungsverzeichnis, Auftragsverarbeiter, Profil der Instanz, Lücke (Vorlage) | `recordOfProcessing`, `processors`, `privacyProfile` (`PrivacyProfile`), `gap` |
| Ersteinrichtung | `setup` |
| Zuständige | `responsibles` |
| Firma, Geschlecht | `organization`, `gender` (`female` / `male` / `diverse` / `unspecified`) |
| Gruppe, Schlagwort, Zusatzfeld | `group`, `tag`, `customField` |
| Schutzstufe Basis / geschützt | `protection`: `base` / `protected` |
| Mitglieder-Bereich, Partner-Bereich | `membersArea`, `partnersArea` |
| Zuordnung (Import), Leerwert | `mapping`, `emptyMarker` |
| Rechnung, Gutschrift, Belegart, Belegnummer | `invoice`, `creditNote`, `documentType`, `invoiceNumber` |
| Rechnungs-E-Mail, Rechnungsadresse, persönlicher Satz | `invoiceEmail`, `invoiceAddress`, `invoice.note` |

Access levels are cumulative (`read` < `edit` < `send`). The admin role gives no area access. There are no passwords and no self-registration: admins invite users.
