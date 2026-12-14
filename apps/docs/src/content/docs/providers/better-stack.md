---
title: Better Stack
description: Mit einem Heartbeat bei Better Stack merken, wenn die Zeitsteuerung deines Vereinsboten stehen bleibt.
---

Die Zeitsteuerung verschickt die Mails, wertet Rückläufer aus und räumt auf. Bleibt sie stehen, zeigt das die Startseite der Admins unter „Betrieb“, aber nur, wenn jemand sie öffnet. Ein Heartbeat meldet es von außen: Der Vereinsbote ruft nach jedem abgeschlossenen Lauf eine Adresse auf, und bleibt der Aufruf aus, alarmiert Better Stack. Das ist freiwillig; jeder Dienst mit einer Heartbeat-Adresse über HTTPS geht genauso.

## 1. Den Heartbeat anlegen

1. In Better Stack Uptime einen Heartbeat anlegen ([Cron and heartbeat monitor](https://betterstack.com/docs/uptime/cron-and-heartbeat-monitor/)).
2. **Expect a heartbeat every:** 15 Minuten, der Takt der Zeitsteuerung. Unter Docker gilt `TICK_INTERVAL_MS`, wenn du ihn geändert hast.
3. **Grace period:** die Zeit, die Better Stack zusätzlich wartet, bevor es einen Vorfall auslöst. Ein paar Minuten fangen einen verspäteten Lauf ab.
4. Wen Better Stack benachrichtigt, legst du in den Einstellungen der Bereitschaft (On-call) fest.

## 2. Die Adresse eintragen

1. Die geheime Adresse von der Detailseite des Heartbeats kopieren, etwa `https://incidents.betterstack.com/api/v1/heartbeat/<token>`.
2. Als `HEARTBEAT_URL` eintragen (siehe [Umgebungsvariablen](/install/environment-variables/)) und neu ausliefern. Der Vereinsbote nimmt nur `https://` an.

Bis zum ersten Aufruf steht der Heartbeat auf „Pending“; nach dem nächsten Lauf der Zeitsteuerung meldet er sich. Sobald die Variable gesetzt ist, verschwindet auf der Startseite der Hinweis, dass kein `HEARTBEAT_URL` gesetzt ist.

## Was der Heartbeat meldet

- Der Vereinsbote ruft die Adresse nach jedem abgeschlossenen Lauf auf, auch wenn ein Schritt darin scheiterte; welcher, zeigt die Startseite.
- Er ruft sie nicht auf, wenn der Lauf gar nicht starten konnte, etwa weil die Datenbank nicht erreichbar ist oder `CRON_SECRET` nicht stimmt.
- Antwortet Better Stack nicht binnen 10 Sekunden, bricht er den Aufruf ab; der Lauf zählt trotzdem.

## Daten und Vertrag

Better Stack sieht die IP-Adresse deines Servers und die Uhrzeit jedes Aufrufs, sonst nichts. Laut seinem Vertrag zur Auftragsverarbeitung dürfen Better Stack und seine Unterauftragnehmer Daten in die USA übertragen, gestützt auf das EU-U.S. Data Privacy Framework ([DPA](https://betterstack.com/dpa)).

## Quellen

- [Cron and heartbeat monitor](https://betterstack.com/docs/uptime/cron-and-heartbeat-monitor/) (Better Stack Docs), gelesen am 2026-12-14
- [Data Processing Addendum](https://betterstack.com/dpa) (Better Stack, Stand 2025-02-25), gelesen am 2026-12-14
