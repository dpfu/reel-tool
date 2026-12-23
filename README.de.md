# Reel Tool

[English](README.md) / **Deutsch**

**Version 0.4.0** / Kurze Videos für Forschung und Lehre transkribieren,
einzelne Wörter im Video ansteuern und Standbilder in eine Transkripttabelle
einfügen. Video, Audio und Spracherkennung bleiben im Browser. Kein Konto nötig.

[Reel Tool öffnen](https://dpfu.github.io/reel-tool/) /
[Im UIBK-Netz öffnen](http://germanistik-mediensprache.uibk.ac.at/reel-tool/)

## Sprache wählen

Mit **DE** und **EN** wechselst du auch während der Bearbeitung die Oberfläche.
Für Lehrveranstaltungen und Workshops gibt es Direktlinks auf
[Deutsch](https://dpfu.github.io/reel-tool/?lang=de) und
[Englisch](https://dpfu.github.io/reel-tool/?lang=en).
Der Link gilt für diesen Aufruf. Er überschreibt deine gespeicherte Wahl nicht.
Ohne Sprachvorgabe gilt die letzte manuelle Wahl, dann die erste unterstützte
Browsersprache, sonst Englisch.

Die **Sprache des Videos** wählst du unabhängig davon. Die Oberfläche bestimmt
die Beschriftung der Tabelle und das Dezimalzeichen der Zeitangaben.
So lässt sich ein deutsches Transkript mit englischen Überschriften exportieren.
Wortlaut, Bildzuordnungen und JSON-Daten bleiben beim Umschalten unverändert.

GitHub Pages und das UIBK-Portal haben getrennte Browserspeicher. Um an einem gespeicherten
Reel weiterzuarbeiten, dieselbe Adresse und dasselbe Browserprofil verwenden.

## Verwenden

1. Video ablegen oder über **Video hinzufügen** öffnen. Die aktuelle
   Transkription verarbeitet bis zu zwei Minuten und 128 MiB je Datei.
   Unter **Zuletzt geöffnet** lässt sich ein gespeichertes Reel samt Transkript
   und Standbildern wieder öffnen. **Video wechseln** führt zurück zur Auswahl.
   **Löschen** entfernt nach Bestätigung die Browserkopie und alle zugehörigen
   Bearbeitungen. Die Originaldatei bleibt auf dem Rechner.
2. **Sprache des Videos** wählen (Automatisch, Deutsch oder Englisch) und
   **Transkribieren** anklicken. Beim ersten Lauf den
   Modelldownload mit **Laden und starten** bestätigen (rund 310 MB).
3. Ein Wort anklicken, um im Video zu springen. Die Wiedergabetaste jeder
   Tabellenzeile spielt nur diese Passage. Mit `/` suchen und mit Enter
   oder Umschalt-Enter zum nächsten oder vorherigen Treffer wechseln.
4. Über **Bearbeiten** Text korrigieren. Enter teilt eine Zeile an der
   Schreibmarke. Rückschritt am Zeilenanfang oder Entf am Zeilenende verbindet
   Nachbarzeilen. **Fertig** übernimmt die Fassung, **Verwerfen** verwirft
   den aktuellen Bearbeitungsschritt.
5. **Standbild hinzufügen** am Player hält den aktuellen Bildzeitpunkt fest. Rechts neben jeder Passage erscheint ein Bild. Das zugehörige Wort ist unterstrichen. Ein Wortklick legt das Wort für die Aufnahme an dieser Stelle fest. Zwischen zwei Wörtern wird das zeitlich nähere Wort unterstrichen. **Bildgröße** skaliert alle Standbilder und gilt auch für die kopierte und gespeicherte Tabelle. Ein Bildklick springt zum Frame. Über das Bildmenü lassen sich Zeitpunkt ändern, PNG speichern oder das Bild entfernen.
6. Am Standbild **⋯ → Zuschneiden** wählen. Über dem ganzen Bild einen
   Rahmen aufziehen, verschieben oder an den Ecken anpassen. Die Pfeiltasten
   bewegen den fokussierten Rahmen oder Eckpunkt, mit Umschalt in größeren
   Schritten. Die Vorschau zeigt die Passage mit dem gewählten Ausschnitt.
   **Übernehmen** speichert die Auswahl. **Ganzes Bild → Übernehmen** hebt
   den Zuschnitt wieder auf. **Abbrechen** verwirft die Änderungen.
   Bildzeit und Wortzuordnung bleiben beim Zuschneiden erhalten.
7. Tabelle, Text oder JSON kopieren oder speichern. Die kopierte Tabelle lässt
   sich mit Start, Ende und Wortlaut direkt in Word oder Writer einfügen.
   Im Transkript und in der kopierten oder gespeicherten Tabelle steht
   unter zugeschnittenen Bildern „Ausschnitt“ mit dem Bildzeitpunkt.
   **PNG speichern** exportiert den gewählten Bereich in Originalauflösung.
   Der reine Text enthält keine Bildhinweise.

Die Zeitgrenzen geteilter Passagen folgen den Wortzeiten. Bei neu eingefügten
Wörtern und Schnitten innerhalb eines Wortes werden Zeitwerte interpoliert
und im JSON als `timeEstimated` markiert. Erkennung und Wortgrenzen sind
maschinelle Schätzungen. Das JSON enthält auch die ursprünglichen Modellabschnitte.

## Lokale Daten

Reel Tool speichert die Mediendatei als Blob in IndexedDB. Die Liste ist nach
dem letzten Öffnen sortiert. Bei älteren Transkripten die Originaldatei einmal
erneut auswählen, um auch das Video im Browser zu hinterlegen. Bei vollem
Speicher ist die Wiedergabe der ausgewählten Originaldatei weiterhin möglich.

Reel Tool speichert das Ergebnis, Bildzeitpunkte (Sekunden im JSON-Feld `stills`, zugehörige Wortanfänge in `stillWordTimes`) und übernommene Änderungen in `localStorage`.
Wer dieselbe Datei im selben Browserprofil unter derselben Webadresse öffnet,
erhält die gespeicherte Fassung zurück. Ein SHA-256-Fingerabdruck identifiziert
die Datei auch nach dem Umbenennen. Das optionale JSON-Feld `stillCrops` enthält je zugeschnittenem Bildzeitpunkt
die vier Bildgrenzen (`left`, `top`, `right`, `bottom`) als Anteile von 0 bis 1,
gemessen von links oben. Ohne Eintrag erscheint das ganze Bild.
Standbilder entstehen beim Wiederöffnen aus der Originaldatei. Der HTML-Tabellenexport enthält die Bilder. Videodaten werden weder hochgeladen noch
in den lokalen Transkriptdatensatz kopiert. Das Löschen der Website-Daten im
Browser entfernt die gespeicherten Fassungen. Über **JSON speichern** lässt
sich vorher eine Kopie sichern.

## Auf dem eigenen Rechner starten

Voraussetzungen sind Python 3.8 oder neuer und ein aktueller Desktopbrowser.
Im entpackten oder geklonten Projektordner einmal das Modell installieren,
danach den lokalen Server starten:

```sh
python3 scripts/prepare_model.py
python3 serve.py
```

[Reel Tool öffnen](http://127.0.0.1:8791/). Auf macOS startet auch ein
Doppelklick auf `start.command` den vorbereiteten Server. Nach der
Modellinstallation funktioniert dieser Betrieb ohne Internetverbindung.

## Auf einem Webserver bereitstellen

In einem Git-Checkout nach der Modellinstallation ausführen:

```sh
python3 scripts/build_site.py dist/reel-tool
```

Den erzeugten Ordner über HTTP oder HTTPS ausliefern, zum Beispiel unter `/reel-tool/`.
Das Werkzeug unterstützt Unterpfade. Die fertigen statischen Dateien enthalten
die geprüften Modellgewichte. Es gibt keinen Upload- oder Inferenz-Endpunkt.
Der Server muss JavaScript-Module als JavaScript und WASM als
`application/wasm` ausliefern. `Cross-Origin-Opener-Policy: same-origin` und
`Cross-Origin-Embedder-Policy: require-corp` ermöglichen bis zu vier
WASM-Threads. Ohne Cross-Origin-Isolation verwendet das Werkzeug einen Thread.
Unter HTTP verwendet Reel Tool einen lokalen SHA-256-Worker für den Dateiabgleich und IndexedDB für die Modellgewichte. Browser trennen die Daten von HTTP- und HTTPS-Adressen.
Die [Host-Konfiguration](deploy/reel-tool.nginx.conf) zeigt die Einstellungen
für das Mediensprache-Portal.

## Entwicklung und Veröffentlichung

Das [UIBK-GitLab](https://git.uibk.ac.at/c608169/reel-tool) ist das Original.
Änderungen und Tags nur dort einspielen. GitLab spiegelt die Branches und Tags
automatisch nach [GitHub](https://github.com/dpfu/reel-tool).

Nach jedem Push auf `main` testet der [Pages-Workflow](https://github.com/dpfu/reel-tool/actions/workflows/pages.yml)
die Anwendung, lädt das festgelegte Sprachmodell, prüft die SHA-256-Prüfsummen
und veröffentlicht die statische Website. Das UIBK-Portal wird separat
aktualisiert und kann daher einen anderen Versionsstand zeigen.

Forschungsmedien, Ausschnitte, Transkripte, Annotationen und identifizierende
Metadaten niemals veröffentlichen, auch nicht im Git-Verlauf, in Issues oder
Screenshots. Synthetische Testdaten außerhalb des Checkouts verwenden. Vor
dem Push alle Änderungen prüfen und freigegebene Anwendungsdateien einzeln
in `deploy/public-files.txt` aufführen.

Stable-Fixes gehen auf `main`. Die Zeitachse wird auf `experimental` unabhängig
weiterentwickelt und getestet. Der Quellcode ist öffentlich. Unter
[Experimental](https://dpfu.github.io/reel-tool/experimental/) erscheint nur ein
auf `main` festgelegter, geprüfter Stand. Beide Apps speichern Listen und Analysen
getrennt im selben Browser-Ursprung. Wichtige Arbeit vor dem Testen exportieren.

Für eine neue Vorschau den getesteten Experimental-Commit nach GitLab pushen
und die Spiegelung auf GitHub prüfen. Auf `main` die vollständige Commit-ID in
[`deploy/experimental.rev`](deploy/experimental.rev) setzen. Sobald der Commit
und das Sprachmodell lokal vorliegen, `python3 scripts/build_pages.py dist/pages`
mit einem neuen Zielordner ausführen. Beide Seiten vor dem Push prüfen.
Für einen Rollback die vorherige ID wieder eintragen. Bei normalen Bugfixes
bleibt die ID unverändert. `build_site.py` baut weiterhin nur die ausgecheckte App.

Die Sprachdateien [Deutsch](demo/locales/de.js) und [Englisch](demo/locales/en.js)
verwenden dieselben Schlüssel und Platzhalter. Mit `node --test tests/*.test.mjs`
prüfst du die Sprachdateien, die Sprachauswahl und die Datenverarbeitung.

## Lizenz und Technik

Anwendungscode © 2026 Daniel Pfurtscheller, [GPL-3.0-only](LICENSE).
Die [Drittanbieterhinweise](demo/THIRD-PARTY-NOTICES.md) dokumentieren
Modell, Laufzeit, Schriften und Icons. Die CPU-Inferenz
verwendet Cohere Transcribe 2 Nano, den Earshot-Port und ONNX Runtime Web.
[Modellrevision und Prüfsummen](demo/model-provenance.json).
