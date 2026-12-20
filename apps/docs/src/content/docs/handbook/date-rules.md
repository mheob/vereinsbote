---
title: Datumsregeln
description: 'Anlässe, die von selbst zum Geburtstag oder Mitgliedsjubiläum schreiben: anlegen, einschalten, kommende Mails stoppen, Sonntagsvorschau und Warnungen.'
---

Ein Anlass mit Datumsregel schreibt Mitgliedern von selbst zum Geburtstag oder zum Mitgliedsjubiläum, zum Beispiel zum 30., 40. und 50. Geburtstag. Niemand muss eine Welle bestätigen: Die Zeitsteuerung des Vereinsboten legt die Mails an jedem fälligen Tag selbst an. Was ein Anlass allgemein ist, steht unter [Anlässe](/handbook/occasions/).

## Wer darf das?

- **„Lesen“** im Bereich: den Anlass, seine Regel und die kommenden Mails ansehen.
- **„Bearbeiten“** im Bereich: den Anlass anlegen, und ändern oder löschen, solange er ausgeschaltet ist.
- **„Versenden“** im Bereich: den Anlass ein- und ausschalten, ihn ändern oder löschen, während er eingeschaltet ist, kommende Mails stoppen und freigeben und die Testmail senden. Mit nur „Bearbeiten“ sagt die Seite eines eingeschalteten Anlasses: „Der Anlass ist eingeschaltet. Ändern, löschen und ausschalten kann ihn nur, wer im Bereich versenden darf.“
- Die Admin-Rolle allein gibt keinen Zugriff. Geburtsdatum und Eintrittsdatum sind geschützte Felder: Der Bereich muss das gewählte Datumsfeld sehen dürfen, und das legt ein Admin in den „Kontakt-Einstellungen“ fest (siehe [Verwaltung](/handbook/administration/)).

## Einen Anlass mit Datumsregel anlegen

1. Klick unter „Anlässe“ auf „Neuer Anlass“, wähle den „Bereich“ und gib unter „Name“ einen Namen ein.
2. Wähle unter „Auslöser“ „Datumsregel“. Die Art steht dann fest: „Art: Persönlich. Ein Anlass mit Datumsregel schickt jedem Mitglied eine eigene Mail.“
3. Wähle das „Datumsfeld“: „Geburtstag“ (nach dem Geburtsdatum der Mitglieder) oder „Mitgliedsjubiläum“ (nach dem Eintrittsdatum).
4. Gib unter „Reihe (optional)“ an, ab wann und wie oft: „Ab (Jahre)“ und „Alle … Jahre“. Ab 30 alle 10 Jahre heißt 30, 40, 50 und so weiter; alle 1 Jahre heißt jedes Jahr.
5. Gib unter „Einzelne Werte (Jahre)“ weitere Jahre an, ganze Zahlen von 1 bis 150, durch Kommas getrennt, zum Beispiel „25, 75“; höchstens 20. Du brauchst eine Reihe oder mindestens einen einzelnen Wert, gern auch beides.
6. Gib die „Uhrzeit“ an, ab der die Mails am fälligen Tag rausgehen (deutsche Zeit). Vorbelegt ist 08:00.
7. Wähle die „Gruppe“: „Alle Mitglieder“ oder eine Gruppe. Dann bekommen nur Mitglieder dieser Gruppe die Mail.
8. Wähle „Vorlage“ und „Absender“ wie bei jedem Anlass. Die Startvorlagen „Geburtstag“ und „Jubiläum“ passen dazu; sie nennen die Jahre (siehe [Vorlagen](/handbook/templates/)).
9. Lass den Schalter „Abmeldelink in jeder Mail“ aus oder schalte ihn an; bei persönlichen Anlässen ist er zunächst aus.
10. Klick „Anlass anlegen“. Der Anlass ist zunächst ausgeschaltet; einschalten kann ihn, wer im Bereich versenden darf.

Gut zu wissen:

- Die Mails gehen nur an Mitglieder, nicht an Partner.
- Wer am 29. Februar Geburtstag hat, bekommt seine Mail in anderen Jahren am 28. Februar.
- Sieht der Bereich das gewählte Datumsfeld nicht, lehnt das Formular ab: „Dieser Bereich sieht das gewählte Datumsfeld der Mitglieder nicht.“
- Nutzt die Vorlage Termin-Platzhalter, lehnt das Formular sie ab; einen Termin füllt nur ein manueller Anlass.
- Nutzt ein anderer eingeschalteter Anlass des Bereichs dasselbe Datumsfeld und überschneidet sich seine Gruppe, nennt das Formular ihn: Ein Mitglied, das zu beiden passt, bekommt je Anlass eine Mail.

## Einschalten und ausschalten

![Die Seite des Anlasses Geburtstagsgruß: die Datumsregel „Geburtstag: ab 30 alle 10 Jahre“, „Um 00:00 Uhr an alle Mitglieder.“, „Eingeschaltet seit“ mit dem Tag des Einschaltens, der eingeschaltete Schalter „Automatisch versenden“, die leere Liste „Kommende Mails“ und der Beginn von „Vorschau und Testmail“.](../../../assets/screenshots/de/date-rule.png)

1. Öffne den Anlass. Unter „Datumsregel“ steht die Regel in Worten, zum Beispiel „Geburtstag: ab 30 alle 10 Jahre“ und „Um 08:00 Uhr an alle Mitglieder.“
2. Schalte „Automatisch versenden“ ein. Die Seite meldet „Der Anlass ist eingeschaltet.“ und zeigt „Eingeschaltet seit …“.
3. Zum Ausschalten nimmst du denselben Schalter; die Seite meldet „Der Anlass ist ausgeschaltet.“

Eingeschaltet gehen die Mails an jedem fälligen Tag ab der Uhrzeit raus. Die Zeitsteuerung legt die Mails eines Tages mit ihrem ersten Lauf nach Mitternacht an, und sie gehen ab der eingestellten Uhrzeit raus; ist die Uhrzeit schon vorbei, etwa beim Nachholen, gehen sie gleich. Tage, die der Vereinsbote verpasst hat (etwa weil er nicht lief), holt er bis zu 3 Tage nach, aber nie vor dem Tag des Einschaltens. Ältere Tage gelten als verpasst (siehe [Warnungen](#warnungen)).

Für einen Anlass mit Datumsregel gibt es keinen „Versenden“-Schritt; seine Wellen stehen unter „Letzte Wellen“ und in der Versandübersicht (siehe [Versand](/handbook/sending/)).

## Kommende Mails

„Kommende Mails“ zeigt heute und die nächsten 7 Tage, mit „Mitglied“, „Tag“, „Jahre“, „Stand“ und „Aktion“. Der „Stand“ ist:

- „kommt“: Die Mail ist geplant.
- „gestoppt“: Jemand hat sie gestoppt.
- „schon verschickt“.
- „bitte anders gratulieren“: Das Mitglied hat keine nutzbare E-Mail-Adresse; gratuliere ihm auf anderem Weg.
- „nicht verschickt – siehe Versandübersicht“: Die Mail ging nicht raus; den Grund nennt die [Versandübersicht](/handbook/sending/).

Mitglieder, die gesperrt, ausgetreten oder abgemeldet sind, stehen nicht in der Liste und bekommen keine Mail. Ist der Anlass ausgeschaltet, sagt die Seite „Der Anlass ist ausgeschaltet; diese Mails gingen erst, wenn er eingeschaltet ist.“ Die kommenden Mails aller Anlässe eines Bereichs zeigt auch die [Startseite](/handbook/start-page/).

### Eine Mail stoppen und freigeben

1. Klick in der Zeile des Mitglieds auf „Stoppen“. Die Seite meldet „Die Mail an … ist gestoppt.“ Das gilt für diesen Anlass, dieses Mitglied und dieses Jahr; eine schon geplante Mail wird abgebrochen.
2. Willst du sie doch schicken, klick „Freigeben“. Die Seite meldet „Die Mail an … ist freigegeben; der nächste Lauf legt sie an.“

Stoppen geht, bis die Mail unterwegs ist: „Die Mail ist schon unterwegs oder verschickt und lässt sich nicht mehr stoppen.“ Freigeben geht bis zum Ende des Tages der Mail: „Der Tag der Mail ist vorbei; sie lässt sich nicht mehr freigeben.“

Passt ein Mitglied nicht mehr zur Regel, etwa nach einer geänderten Gruppe oder einem korrigierten Datum, war seine Mail aber schon geplant, geht sie trotzdem raus, außer jemand stoppt sie. Eine solche gestoppte Mail bleibt gestoppt: Freigeben holt sie nicht zurück.

## Vorschau und Testmail

1. Such unter „Mitglied für die Vorschau“ ein Mitglied. Die Vorschau zeigt die Mail mit den Werten, die du sehen darfst, und mit den Jahren und dem Datum des nächsten Anlasses dieses Mitglieds.
2. Klick „Testmail an mich senden“. Die Testmail geht an deine eigene Adresse, mit den Werten aus der Vorschau und „[Test]“ im Betreff. Ihr Abmeldelink ändert nichts.

Darunter folgen der Abschnitt „Letzte Wellen“ und der Link „Alle Wellen in der Versandübersicht“.

## Jedes Mitglied nur einmal im Jahr

Der Vereinsbote merkt sich jede Mail einer Datumsregel. Jedes Mitglied bekommt je Anlass und Jahr höchstens eine Mail, auch wenn sein Datum danach korrigiert wird oder die Zeitsteuerung an einem Tag öfter läuft. Wird ein Mitglied im Lauf des Tages fällig, etwa durch einen Import, bekommt es seine Mail mit einem späteren Lauf desselben Tages. Bekommt ein Mitglied ohne Adresse noch am selben Tag eine, geht auch seine Mail noch an diesem Tag raus.

## Die Sonntagsvorschau

Jeden Sonntag ab 08:00 Uhr (deutsche Zeit), mit dem ersten Lauf der Zeitsteuerung danach, bekommt jeder Bereich mit einem eingeschalteten Anlass mit Datumsregel eine Vorschau: „Vorschau: automatische Mails der kommenden Woche in „…““. Sie nennt:

- die Mails von Montag bis Sonntag, nach Tagen, mit den Jahren; gestoppte, schon verschickte und nicht verschickte sind markiert,
- unter „Bitte anders gratulieren“ die Mitglieder, die keine Mail bekommen, mit dem Grund (keine E-Mail-Adresse, Adresse als ungültig markiert, vom Anbieter abgelehnt),
- einen Hinweis, wenn der letzte Mitglieder-Import älter als die eingestellte Frist ist,
- den Knopf „Zur Startseite“.

Die Vorschau geht an alle, die im Bereich „Versenden“ dürfen, jeweils in ihrer Sprache, und an die „Adresse für Hinweise“ des Bereichs, falls ein Admin sie unter „Bereiche“ eingetragen hat (auf Deutsch). Diese Mails enthalten Namen von Mitgliedern, nie ihre E-Mail-Adressen.

- Es gibt sie nur sonntags: Läuft die Zeitsteuerung an einem Sonntag nicht, fällt sie aus, und der Montag holt nichts nach. Die Startseite zeigt trotzdem alles.
- Eine Woche ohne Mails bringt keine Vorschau.
- Sieht der Bereich das Datumsfeld eines Anlasses nicht mehr, nennt die Vorschau statt seiner Mails den Anlass.
- Ohne „Absender für Systemmails“ geht weder die Vorschau noch eine Warnung hinaus; ihn legt ein Admin fest (siehe [Verwaltung](/handbook/administration/)).

## Warnungen

Dieselben Empfänger bekommen Warnungen per Mail:

- **„Der Anlass „…“ konnte nicht verschickt werden“:** Die Mails eines Tages konnten nicht raus, weil sich die Vorlage nicht zusammensetzen lässt, im CD ein Pflichtwert fehlt, der Bereich das Datumsfeld nicht mehr sieht oder der Absender für den Bereich nicht mehr freigegeben ist. Die Warnung kommt einmal je Anlass und Tag; fehlt ein Wert im CD, geht sie auch an die Admins. Sobald das behoben ist, holt die Zeitsteuerung den Tag nach, bis zu 3 Tage später.
- **„Automatische Mails von „…“ verpasst“:** Tage, die zu lange her sind, um sie nachzuholen. Die Warnung kommt einmal und nennt die Zahl der Mitglieder ohne Mail; wen es betrifft, zeigt die Startseite.
- **„Bitte anders gratulieren: Mitglieder in „…“ ohne Mail“:** Mitglieder, deren Mail an ihrer Adresse scheiterte (keine Adresse, als ungültig markiert, vom Anbieter abgelehnt oder als unzustellbar zurückgekommen). Jedes Mitglied wird einmal genannt; wen schon die Sonntagsvorschau wegen fehlender oder ungültiger Adresse nannte, nennt die Warnung nicht noch einmal.

Ein archivierter Anlass bekommt keine Warnungen zu seinen Tagen mehr; seine Mitglieder ohne Mail werden aber weiter gemeldet. Auf der [Startseite](/handbook/start-page/) siehst du dasselbe je Bereich unter „Probleme“, „Verpasst“ und „Bitte anders gratulieren“.
