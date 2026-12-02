# Pokémon-Binder

Diese Web-Testanwendung verwaltet die übermittelte Binderliste, berechnet Standorte bei jeder Abfrage neu und erzeugt QR-Codes für Pokémon. Sie benötigt Node.js 20 oder neuer und die im Projekt angegebenen npm-Pakete.

## Start

In PowerShell im Projektordner starten:

```powershell
npm install
npm start
```

Anschließend im Browser auf demselben Rechner **http://127.0.0.1:3000** öffnen. Im Terminal beendet `Strg+C` den Server. Beim ersten Start wird `collection.json` aus den Startdaten erzeugt; eine bestehende Sammlung wird verwendet und nicht überschrieben. Die Datei enthält deine Sammlung; sichere sie regelmäßig.

Die Oberfläche bietet Binderübersichten, Suche über alle Binder nach Name oder National-Dex-Nummer, Standorte und Platzhalter sowie das Hinzufügen und Entfernen von Karten über die Pokémon-Details. Die Binder erscheinen als Bücher mit den zugehörigen Regionskarten und der Anzahl der enthaltenen Karten; reservierte Fächer und Platzhalter zählen nicht als Karten. Die Pokémon-Liste lädt Sprites aus dem [PokéAPI-Sprites-Projekt](https://github.com/PokeAPI/sprites): bis einschließlich Generation 4 aus HeartGold/SoulSilver, für Generation 5 aus Schwarz/Weiß und für spätere Pokémon die verfügbaren Standardsprites. Platzhalter-Sprites sind ausgegraut; fehlende Sprites werden sichtbar gekennzeichnet. Eine Binderübersicht zeigt die Einträge in ihrer Reihenfolge; die Paginierung der Liste ist unabhängig von den physischen Binderseiten.

Über das Zahnrad im Kopfbereich lassen sich Binder umbenennen oder nach Bestätigung leeren. Dabei werden nur Karten von Pokémon entfernt, deren Heimat der gewählte Binder ist; Karten anderer Heimat-Binder und Platzhalter bleiben erhalten. Die Pokédex-Ansichten der entfernten Pokémon sind wieder gesperrt, weil keine Karte mehr vorhanden ist. Name, feste Regionszuordnung und reservierte Plätze bleiben beim Leeren erhalten. Beide Änderungen erfordern das Änderungspasswort. Auch in der Kommandozeile wird der aktuelle Bindername verwendet.

### Pokédex

Die Pokémon-Detailansicht zeigt unter dem Binderstandort einen Pokédex-Eintrag mit Illustration, deutschem Beschreibungstext, Größe, Gewicht, Kategorie, Fähigkeiten, Typen, Schwächen, Basiswerten und der verzweigten Entwicklungsfamilie. Mit „Zurück“ oder der Zurück-Funktion des Browsers gelangst du zur Sammlung zurück. Der Ruf der Standardform lässt sich per Knopfdruck abspielen, sofern er verfügbar ist. Bei verfügbaren Familienmitgliedern öffnen die Entwicklungsbilder deren Detailansicht. Die Angaben stammen aus [PokéAPI](https://pokeapi.co/), die Illustrationen aus dem [PokéAPI-Sprites-Projekt](https://github.com/PokeAPI/sprites) und die Rufe aus dem [PokéAPI-Cries-Projekt](https://github.com/PokeAPI/cries). Sie werden online geladen; bei Fehlern kann erneut versucht werden. Im laufenden Server werden erfolgreiche API-Antworten vorübergehend zwischengespeichert.

Angezeigt wird die Standardform der Pokémon-Art. Der deutsche Beschreibungstext stammt aus einer verfügbaren Spielversion. Verfügbare Kategorien werden einheitlich mit „-Pokémon“ angezeigt. Die Schwächen basieren auf der aktuellen Typenmatrix der Videospiele, einschließlich doppelter und vierfacher Schwächen, ohne Berücksichtigung von Fähigkeiten; sie sind nicht die Schwächen einer konkreten Sammelkarte. Die Balken zeigen Basiswerte auf einer Skala bis 255. Daten und Illustrationen können im Katalog fehlen oder sich ändern.

Die Felder für Dex-Nummer, Angaben und Entwicklungen übernehmen die Typfarben der angezeigten Standardform. Bei zwei Typen steht der erste oben links und der zweite unten rechts. Für lesbare Schrift werden die Flächen leicht abgedunkelt; bei den hellen Typen Normal, Psycho und Flug sorgen stattdessen dunkle Schrift und bei Kombinationen mit dunkleren Typen helle Textflächen für Kontrast. Auf schmalen Bildschirmen stehen die Basiswerte unter den Schwächen und vor den Entwicklungen. Eingabefelder verwenden auf schmalen Bildschirmen und Touchgeräten mindestens 16 Pixel Schriftgröße, damit mobile Browser beim Antippen nicht automatisch hineinzoomen; manuelles Zoomen bleibt möglich.

### Kartenbilder

Wähle **+ Karte hinzufügen** oberhalb der Binder, um eine Karte ohne vorherige Pokémon-Suche hinzuzufügen. Gib Setname oder Setkürzel und die aufgedruckte Kartennummer ein, beispielsweise `001/189`, und wähle die Sprache. Wähle den passenden Katalogtreffer; die App ermittelt das Pokémon anhand der National-Dex-Nummer des Katalogs und zeigt es vor dem Speichern zur Bestätigung an. Bei deutschen TCGdex-Pokémonkarten ohne Dex-Nummer wird ersatzweise der Name verglichen, sofern die Quelle die Kategorie Pokémon angibt. Für PTCG-card-data ohne Dex-Nummer wird bei einem einfachen englischen Pokémonnamen zusätzlich [PokéAPI](https://pokeapi.co/) abgefragt und der Name exakt verglichen. Ist die Zuordnung unklar oder sind mehrere Pokémon angegeben, wähle das Pokémon selbst. Pokémon außerhalb der vorhandenen Binder können nicht hinzugefügt werden. Von TCGdex als Trainer- oder Energiekarte gekennzeichnete Karten werden nicht zugeordnet; wenn eine Quelle keine Kategorie angibt, muss die Zuordnung sorgfältig geprüft werden.

Nach dem Bestätigen belegt die erste registrierte Karte das feste Fach des Pokémon in der **Dex-Sektion**. Für weitere Karten wählst du im Bestätigungsdialog ein freies Zusatzfach im selben Heimat-Binder; die gesamte Dex-Sektion einschließlich der Platzhalter ist davon ausgenommen. Es werden keine anderen Karten verschoben. Die Suche bleibt geöffnet: Set und Sprache bleiben stehen, die Kartennummer wird für die nächste Karte geleert. Alternativ öffne ein Pokémon und wähle dort **Karte hinzufügen**; auch hier bleibt die Suche nach dem Hinzufügen geöffnet. Bereits erfasste Karten ohne Bildverknüpfung können weiterhin über **Bild suchen** verknüpft werden.

In den Pokémon-Details sind Karten als **Dex-Sektion** oder **Zusatzsektion** gekennzeichnet. Bei einer Zusatzkarte kannst du **In Dex-Sektion ausstellen** wählen: Nach Bestätigung und Passworteingabe tauscht sie den Platz mit der bisherigen Dex-Karte desselben Pokémon. Ist das Dex-Fach leer, wird nur die ausgewählte Karte umgesetzt und ihr Zusatzfach frei. Beim Entfernen einer Dex-Karte bleibt deren Fach leer; Zusatzkarten rücken nicht automatisch nach. Solange noch Zusatzkarten dieses Pokémon registriert sind, werden neu hinzugefügte Karten ebenfalls einem gewählten Zusatzfach zugeordnet.

Die Suche bei [TCGdex](https://tcgdex.dev/) unterstützt Deutsch, Englisch, Japanisch, Koreanisch und traditionelles sowie vereinfachtes Chinesisch. Bei Setnamen werden Satzzeichen und Leerzeichen gleich behandelt. Vor und nach dem Schrägstrich werden bei Zahlen führende Nullen ignoriert. Die Suche vergleicht den Teil vor `/`; falls die Quelle die vollständige Nummer einschließlich `/` enthält, wird auch der zweite Teil verglichen. Andernfalls wird dieser ausdrücklich als nicht überprüft markiert. Setgrößen werden nicht als Filter verwendet. Auch Sondernummern wie `TG12` können gesucht werden. Passende Sets werden je Katalog in Gruppen von 15 durchsucht; mit **Weitere Sets** sind zusätzliche Ergebnisse erreichbar.

Für deutsche und englische Karten können auch gedruckte westliche Setkürzel wie `DLR` oder `DLR DE` eingegeben werden. Falls TCGdex das Kürzel nicht direkt kennt, sucht die App es bei der Pokémon TCG API und gleicht den englischen Setnamen mit TCGdex ab. Nicht alle Kürzel und Sets sind dort verfügbar; die Zuordnung ist kein Nachweis des Boosterinhalts. Sprachzusätze müssen zur ausgewählten Kartensprache passen.

Für vereinfachtes Chinesisch wird zusätzlich **PTCG-card-data** automatisch durchsucht. Dort wird nur die Nummer vor `/` verglichen; Angaben nach `/` und die Pokémon-Zuordnung werden nicht automatisch verifiziert. Beispielsweise findet `0901/07` im Set `CBB4C` einen Panferno-Eintrag. Vergleiche jeden Treffer vor dem Speichern mit deiner Karte. Ist eine Quelle nicht erreichbar, werden Ergebnisse anderer Quellen mit einem entsprechenden Hinweis angezeigt.

Für Setcodes wie `CBB6C` muss **Chinesisch (vereinfacht)** ausgewählt sein; `0404` findet dort Ledian. Bei einer anderen Sprache zeigt die Suche einen entsprechenden Hinweis, statt den chinesischen Code über die westliche Setkürzel-API zu suchen.

Bei Koreanisch werden zusätzlich japanische Vergleichskarten gesucht. Sie sind ausdrücklich gekennzeichnet und keine verifizierten koreanischen Originalausgaben: gleiche Nummern oder Sets garantieren keine Übereinstimmung. Prüfe den Treffer selbst. Die App speichert die tatsächliche Kartensprache Koreanisch getrennt von der japanischen Katalogsprache und kennzeichnet die Verknüpfung als Vergleich. Beispiel: `041/081` mit Set `M5` findet die japanische Rasaff-Vergleichskarte; der Teil nach `/` ist dabei nicht verifiziert.

[CardCorpus](https://github.com/cardcorpus/pokemon-card-dataset) wird automatisch in derselben Suche für alle sechs Kartensprachen durchsucht und ergänzt auch vorhandene TCGdex- und PTCG-card-data-Treffer. Dadurch sind Karten selbst bei leeren TCGdex-Setlisten auffindbar, beispielsweise das koreanische Lektrobal aus `S6a`, Nummer `029/069`. Wo eindeutig möglich, wird der deutsche Name ergänzt. Bilder von CardCorpus haben grundsätzlich Vorrang; fehlen sie oder können sie nicht geladen werden, wird das ursprüngliche Katalogbild verwendet. Das gilt auch für bereits gespeicherte Karten, deren CardCorpus-Bild beim Anzeigen erneut online gesucht wird. Bestehende Katalogverknüpfungen und Kartensprachen bleiben unverändert; neue CardCorpus-Direkttreffer können ebenfalls gespeichert werden.

Fehlen sowohl CardCorpus- als auch ursprüngliches Katalogbild oder können sie nicht geladen werden, sucht die App nach einer deutschen Ausgabe. Bei TCGdex wird zunächst dieselbe Karten-ID verwendet. Falls dies kein Bild liefert, werden deutsche Karten anhand von Dex-Nummer, Illustrator, KP und Entwicklungsstufe verglichen; nur bei genau einem passenden Treffer mit Bild wird ein Vorschlag angezeigt. Diese Merkmale beweisen keine Motivgleichheit. Bei PTCG-card-data werden die englischen Referenzangaben der Quelle über die [Setliste von Pokémon TCG Data](https://github.com/PokemonTCG/pokemon-tcg-data) einer deutschen TCGdex-Karte zugeordnet. Bei CardCorpus-Direkttreffern wird zunächst nach derselben Sprachausgabe bei TCGdex gesucht, danach nach einem deutschen Bild aus derselben eindeutigen Motivgruppe. Ersatzbilder werden mit ihrer Sprache gekennzeichnet: Motiv, Druck oder Variante können von deiner Karte abweichen. Die ursprüngliche Kartenverknüpfung bleibt unverändert. Ersatzbilder werden beim Anzeigen online gesucht und nicht dauerhaft gespeichert.

Die chinesische Ergänzung stammt aus [PTCG-card-data](https://github.com/zsjy947/PTCG-card-data), laut Projektbeschreibung aus Daten von mik.moe; die Projektlizenz CC0 bezieht sich auf die Zusammenstellung, nicht auf Kartenbilder oder Marken. Die Daten werden bei Bedarf über GitHub geladen.

Eine Verknüpfung speichert die Katalog-ID, Sprache, den Kartennamen und ggf. die Bildadresse, ohne die manuell eingegebenen Angaben oder den Binderplatz zu verändern. Prüfe den Treffer selbst: Die Zuordnung wird nicht automatisch ermittelt; wenn die API eine abweichende oder keine Dex-Nummer meldet, erscheint vor dem Speichern eine Warnung. Auch Varianten eines Kartenmotivs lassen sich nicht immer unterscheiden. Die Abdeckung bei TCGdex ist je nach Sprache und Set unterschiedlich; insbesondere asiatische Setlisten können leere Kartenlisten oder fehlende Bilder enthalten. Eine andere Sprache oder ein anderer Suchbegriff kann helfen. Unter **Katalog ändern** kann eine Karte neu verknüpft werden.

Die Suche benötigt Internetzugang: Der Server ruft Setlisten und passende Sets von TCGdex bzw. GitHub ab; bei der allgemeinen Suche kann zusätzlich der englische Kartenname an PokéAPI übertragen werden. Bilder lädt der Browser direkt von TCGdex oder CardCorpus; sie sind nicht lokal gespeichert und bleiben ohne Internet ggf. nicht sichtbar.

### Booster-Übersicht

Über **Booster-Übersicht** im Kopfbereich lässt sich ein Setname oder Setcode wie `sv9a` mit Kartensprache suchen. Ab drei Zeichen erscheinen Vorschläge; Leerzeichen und Bindestriche werden gleich behandelt und kleinere Schreibfehler berücksichtigt. Sets ohne verfügbare Kartenliste werden ausgeblendet. Kann eine Liste nicht geprüft werden, bleibt der Vorschlag mit einer Warnung sichtbar. Erfolgreiche Prüfungen werden bis zu fünf Minuten im Server zwischengespeichert. Wähle anschließend einen Treffer, um die bei TCGdex gelisteten Karten mit Namen, Nummern und verfügbaren Bildern zu sehen. Für vereinfachtes Chinesisch werden zusätzlich Ergebnisse von PTCG-card-data angeboten. Fehlende Bilder werden nach Möglichkeit durch gekennzeichnete Ersatzbilder ersetzt, bevorzugt aus Deutschland; Motiv oder Variante können abweichen. Die Katalogabdeckung unterscheidet sich nach Sprache und Set.

Für koreanische Sets fehlen bei TCGdex häufig Kartenlisten. In diesem Fall zeigt die App, sofern vorhanden, eine ausdrücklich gekennzeichnete japanische Vergleichsliste mit gleicher Set-ID. Bei koreanischer Suche werden außerdem japanische Vergleichssets angeboten. Diese Listen sind kein Nachweis für die koreanische Ausgabe oder deren Boosterinhalt.

Die Übersicht bietet für alle sechs Sprachen auch Sets aus [CardCorpus](https://github.com/cardcorpus/pokemon-card-dataset) an (Daten: CC BY 4.0, siehe dortige Rechtehinweise). Gleichnamige Sets derselben Sprache werden nach Möglichkeit zusammengefasst, wobei CardCorpus Vorrang hat. Bilder und eindeutig zuordenbare deutsche Kartennamen werden auch in anderen Kataloglisten ergänzt. Die Anbindung verwendet die sprachweisen Setindizes und Kartennummern (`number.short`) des aktuellen Datenformats. Deutsche Karten werden über die gemeinsame Kartengruppe in den Motivdateien (`paintings`) zugeordnet; der Originalname bleibt zusätzlich sichtbar. Karten desselben Sets mit identischem Original- und CardCorpus-Namen übernehmen diesen deutschen Namen nur, wenn die Zuordnung eindeutig ist; nicht für jede Karte ist ein deutscher Name vorhanden. CardCorpus-Bilder werden zuerst angezeigt, ursprüngliche Katalogbilder dienen als Ersatz. Danach bleibt die bestehende Ersatzbildsuche aktiv.

Die Übersicht ist eine Setliste, keine verifizierte Packungszusammensetzung: Einträge können fehlen oder Karten enthalten, die nicht aus einem Booster dieses Produkts stammen. Auch Glanzvarianten sind nicht unbedingt einzeln aufgeführt. Ziehwahrscheinlichkeiten werden nicht angezeigt.

Standardmäßig ist der Server nur auf diesem Rechner erreichbar. Für Änderungen an bestehenden Karten ist das unten beschriebene Passwort erforderlich. Der Port kann über `PORT`, der Pfad zur Datenbank über `BINDER_DB` geändert werden. Beispiel:

```powershell
$env:PORT = "3001"
npm start
```

### Speicherort der Sammlung

Ohne weitere Einstellung liegt die Sammlung in `collection.json`. Ist die Umgebungsvariable `DATABASE_URL` gesetzt (z. B. die Connection String eines Neon-Postgres), speichert der Server die Sammlung stattdessen in der Tabelle `collection` (wird automatisch angelegt). Ist die Tabelle noch leer, wird sie einmalig aus der lokalen `collection.json` befüllt, sonst aus den Startdaten. Die Variable enthält ein Passwort und gehört nicht ins Repository.

### Passwort für Änderungen

Setze `EDIT_PASSWORD` als Umgebungsvariable, lokal beispielsweise vor `npm start` in PowerShell mit `$env:EDIT_PASSWORD = "dein-sicheres-passwort"`, auf Render unter **Environment**. Verwende ein langes, zufälliges Passwort und veröffentliche es nicht. Ohne diese Variable sind Änderungen und das Entfernen bestehender Karten gesperrt. Beim Verknüpfen bzw. Ändern eines Katalogeintrags und beim Entfernen wird das Passwort jeweils abgefragt; es wird nicht dauerhaft im Browser gespeichert. Auch die API für nachträgliche Glanzänderungen ist geschützt. Nach zehn falschen Eingaben sind Änderungen für 15 Minuten serverweit gesperrt; ein Serverneustart setzt diese Sperre zurück.

Das Hinzufügen und das Ansehen bleiben ausdrücklich ohne Passwort möglich: Jeder mit Zugang kann Karten hinzufügen und dadurch freie Zusatzfächer belegen oder die Sammlung füllen. Das Tauschen der Dex-Karte ist dagegen passwortgeschützt. Für öffentliche Nutzung nur HTTPS verwenden, damit das Passwort nicht unverschlüsselt übertragen wird. Die Kommandozeile verwendet weiterhin die lokale Datei und nicht diesen Web-Passwortschutz.

### Alternative: Kommandozeile

```powershell
node src/cli.js search Galagladi
node src/cli.js search 475
node src/cli.js binder Hoenn
```

Falls die Sammlung noch nicht existiert, legt `node src/cli.js init` sie an, ohne eine bestehende Datei zu überschreiben.

## Karten verwalten

```powershell
node src/cli.js add-card 133 "Basis Set" "55/102"
node src/cli.js add-card 133 "Weiteres Set" "1/100" 40 9
node src/cli.js search Evoli
node src/cli.js remove-card <Karten-ID>
```

Die Karten-ID wird beim Hinzufügen und bei der Suche ausgegeben. Jede Eingabe erzeugt ein eigenes Exemplar, auch wenn Set und Kartennummer identisch sind. Für Zusatzkarten müssen Seite und Fach angegeben werden (im Beispiel Seite 40, Fach 9). Reservierte und belegte Fächer werden abgelehnt. In der Kommandozeile muss die National-Dex-Nummer **manuell** angegeben werden. Die Kartennummer allein identifiziert eine Karte nicht zuverlässig über verschiedene Sets hinweg; Set und Kartennummer werden deshalb getrennt gespeichert.

## Sortierung und Standorte

- Die Startdaten enthalten die vom Nutzer vorgegebene Reihenfolge aller vier Binder, einschließlich später eingeführter Familienmitglieder und Platzhalter. Sie ist maßgeblich; die Anwendung leitet Evolutionsfamilien und die Reihenfolge noch nicht automatisch aus einer externen Quelle ab.
- Jeder Eintrag reserviert genau ein festes Fach in der Dex-Sektion, in der bestehenden Familien-Reihenfolge. Dort wird höchstens eine Karte seines Pokémon ausgestellt. Zusatzkarten liegen ausschließlich in frei gewählten Fächern hinter dieser Sektion, im selben Heimat-Binder; sie werden in der Anzeige nach ihrem physischen Standort sortiert.
- Ein Platzhalter belegt genau ein Fach, unabhängig von der Anzahl der Karten im Heimat-Binder. Er ist selbst keine Karte.
- Jede nutzbare Seite zählt einzeln und hat neun Fächer. Steckplätze 1–9 laufen zeilenweise von links oben nach rechts unten. Einträge beginnen auf Seite 1, Steckplatz 1.
- Vorläufig hat jeder Binder 40 Seiten bzw. 360 Fächer. Die Grenze berücksichtigt reservierte Fächer und Platzhalter. Bei vollem Binder wird das Hinzufügen einer Karte abgelehnt, wenn dafür ein weiteres Fach erforderlich wäre. Die erste Karte eines bisher leeren Pokémon passt weiterhin in dessen bereits reserviertes Fach.
- Hinzufügen oder Entfernen einer Karte verschiebt keine anderen Karten. Querverweise zeigen weiterhin auf das feste Dex-Fach im Heimat-Binder, auch wenn dieses leer ist.

Beispiel: Galagladis festes Dex-Fach liegt in Hoenn auf Seite 4, Steckplatz 6; sein Platzhalter liegt in Sinnoh auf Seite 10, Steckplatz 8. Diese Standorte ändern sich nicht durch Zusatzkarten.

## Datenmodell

`data/seed.json` enthält die unveränderliche Vorlage, `collection.json` den nutzbaren Datenstand:

- `binders`: Binder-ID und Regionsname, mit einer geordneten Liste von Einträgen. Jeder Eintrag enthält National-Dex-Nummer `dex`, deutschen Namen und den Typ `home` oder `placeholder`. Pro Pokémon gibt es genau einen `home`-Eintrag; Platzhalter verweisen über dieselbe Dex-Nummer darauf.
- `cards`: einzelne Kartenexemplare mit eindeutiger ID, Dex-Nummer, Set und Kartennummer sowie optionaler tatsächlicher Kartensprache `cardLanguage`. Die Sprache einer Katalogverknüpfung bezeichnet dagegen die Quelle und kann bei Vergleichskarten abweichen.
- Datenformat Version 2 speichert pro Karte `position` als absolute Fachnummer (1–360) im Heimat-Binder. Seite und Steckplatz werden daraus berechnet. Die festen Dex-Fächer ergeben sich aus der Eintragsreihenfolge. Belegte Fächer dürfen sich nicht überschneiden; fremde Dex-Fächer und Platzhalter können nicht belegt werden.

Die Umstellung setzt eine leere Sammlung im bisherigen Format voraus. Leere Version-1-Sammlungen und die Startvorlage werden automatisch als Version 2 gelesen und beim nächsten Schreiben im neuen Format gespeichert. Nichtleere alte Sammlungen werden mit einem ausdrücklichen Hinweis abgelehnt, statt Karten zu löschen oder ihnen ungefragt neue Standorte zuzuweisen. Vor einem Update gegebenenfalls mit der bisherigen App leeren und vorher sichern. Alle Serverinstanzen müssen gemeinsam aktualisiert werden.

Die Vorlage deckt die gelieferten vier Binder ab, nicht alle Pokémon oder Binder späterer Generationen. PostgreSQL-Änderungen werden bei Konflikten erneut auf den aktuellen Stand angewendet. Dafür müssen alle Serverinstanzen auf dem aktuellen Stand sein; ältere Versionen berücksichtigen diese Synchronisierung nicht. Zugriffe der Webserver und der Kommandozeile auf dieselbe lokale JSON-Datei werden über eine Dateisperre synchronisiert; externe Programme müssen diese Sperre ebenfalls beachten. Die Kommandozeile verwendet weiterhin nur die lokale Datei. Ansichten in anderen geöffneten Browsern aktualisieren sich nicht automatisch. Für öffentliche Nutzung gelten die oben beschriebenen Einschränkungen des Zugriffsschutzes.

Tests ausführen:

```powershell
npm test
```
