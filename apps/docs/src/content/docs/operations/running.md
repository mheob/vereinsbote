---
title: Im Betrieb
description: Woran du siehst, dass dein Vereinsbote läuft, welche Mails er an die Admins schickt und was du bei Störungen tust.
---

Ist der Vereinsbote eingerichtet, läuft er von selbst: Die Zeitsteuerung verschickt alle 15 Minuten, was fällig ist, wertet Rückläufer aus und räumt auf. Diese Seite zeigt, wo du siehst, ob alles läuft, und was die Admins erfahren.

## Die Startseite: „Betrieb“

Admins sehen auf der Startseite den Abschnitt **Betrieb**:

- **Zeitsteuerung:** der letzte Lauf und die Schritte, die darin scheiterten. Ist der letzte Lauf älter als eine Stunde oder lief sie nie, gilt das als Störung.
- Ein Hinweis, solange kein `HEARTBEAT_URL` gesetzt ist (siehe [Better Stack](/providers/better-stack/)).
- **Postausgang:** geplant und davon fällig, in Versand, unklar, fehlgeschlagen und die Zurückgewiesenen der letzten 30 Tage.
- **Anbindungen:** gestörte und solche, deren Secret bald abläuft.
- Ein fehlender **Absender für Systemmails**.
- Das Alter der letzten Importe der Mitglieder und der Partner und der Stand des Erscheinungsbilds.

Der Abschnitt nennt nie einen Kontakt: Die Rolle Admin gibt keinen Zugriff auf Bereiche.

## Systemmails

Anmelde-Links, Einladungen, die Warn-Mails an die Admins, die Sonntagsvorschau und die Warnungen der Datumsregeln gehen über den **Absender für Systemmails** (Verwaltung → Versand), sofort und nicht über die Warteschlange. Sie zählen zum Tageslimit, werden aber nie davon zurückgehalten.

Solange kein Absender für Systemmails festgelegt ist, geht keine Systemmail hinaus und die Startseite sagt es den Admins. Anmelden geht dann nur mit Microsoft, falls eingerichtet.

## Warn-Mails an die Admins

Die Zeitsteuerung schreibt allen aktiven Admins, jeweils in ihrer Sprache:

- **Secret läuft ab:** 30, 14, 7 und 1 Tag bevor das Secret einer Graph-Anbindung abläuft, jeweils einmal (siehe [Microsoft Entra](/providers/entra/)).
- **Anbindung gestört:** wenn der Anbieter eine Anbindung ablehnt, einmal je Störung, mit dem Grund.
- **Webhook-Secret nicht lesbar:** einmal je gespeichertem Secret. Die Anbindung verschickt weiter, nur die Rückläufer von Resend kommen nicht an.
- **Gescheiterte und unklare Mails:** höchstens einmal am Tag, mit den Zahlen je Bereich und Absender, nie mit Empfängern.
- **Veraltete Mitgliederdaten:** einmal in der Woche, solange der letzte Import der Mitglieder zu alt ist.

Die Warn-Mails gehen selbst über den Absender für Systemmails. Ist dessen Anbindung gestört, erreicht die Warnung darüber meist niemanden; die Startseite und Verwaltung → Versand zeigen die Störung trotzdem. Eine Warnung, die niemanden erreichte, versucht die Zeitsteuerung nach einer Stunde erneut.

## Unklare Mails

Antwortet der Anbieter beim Versand nicht eindeutig, weiß der Vereinsbote nicht, ob die Mail ankam. Er markiert sie als **unklar** und schickt sie nie von selbst noch einmal: Lieber eine Mail zu wenig als eine doppelt. Wer im Bereich verschicken darf, entscheidet in der Übersicht des Versands, ob sie noch einmal hinausgeht.

## Ist er erreichbar?

`GET /api/health` antwortet `200` mit `{"ok":true}`, wenn die Datenbank erreichbar ist, sonst `503`. Ein Überwachungsdienst kann die Adresse regelmäßig abfragen. Ob die Zeitsteuerung läuft, zeigt nur der [Heartbeat](/providers/better-stack/).

## Fehler

Seiten zeigen bei einem Fehler nur eine allgemeine Fehlerseite. Das Log enthält nur Codes, nie Nachrichten, Adressen oder Tokens. Mit `SENTRY_DSN` gehen unerwartete Fehler zusätzlich an [Sentry](/providers/sentry/).

## Anmeldung und Sitzungen

- Ein Anmelde-Link gilt 15 Minuten und einmal. Er führt auf eine Seite mit dem Knopf „Anmelden“; erst der Klick meldet an. So verbraucht ein Virenscanner, der Links in Mails öffnet, den Link nicht.
- Je E-Mail-Adresse geht höchstens ein Link in der Minute und zehn am Tag hinaus.
- Eine Sitzung gilt 7 Tage und verlängert sich, wenn sie genutzt wird.

## Docker: die Datenbank

Der Server öffnet zwei Pools mit je höchstens 10 Verbindungen, einen für die Anfragen und einen für die Zeitsteuerung. Das Limit der Datenbank muss beide abdecken. Um Sicherungen kümmerst du dich selbst (siehe [Datenbank](/providers/database/)).

## Updates

Neue Versionen holst du wie unter [Updates](/install/updates/) beschrieben. Die Migrationen der Datenbank laufen beim Deployment.
