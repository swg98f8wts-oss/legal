<!-- Logo: save your logo as docs/assets/logo.png, or use the existing src-tauri/icons/128x128.png. -->
<div align="center">
<!--
<img src="docs/assets/logo.png" alt="Legal logo" width="96">
-->

<h1>Legal</h1>

<p><strong>Ein quelloffener, lokaler KI-Arbeitsbereich für juristische Arbeit am Desktop.</strong></p>

<p>Recherchieren Sie Rechtsfragen, werten Sie Akten aus, prüfen Sie zahlreiche Dokumente und verfassen Sie Entwürfe in einem ruhigen, übersichtlichen Arbeitsbereich.<br>Entwickelt mit Rust und Tauri für Windows.</p>

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-2f5d50.svg" alt="Lizenz: MIT"></a>
  <img src="https://img.shields.io/badge/platform-Windows-0078D4.svg?logo=windows11&amp;logoColor=white" alt="Plattform: Windows">
  <img src="https://img.shields.io/badge/Tauri-2-24C8DB.svg?logo=tauri&amp;logoColor=white" alt="Tauri 2">
  <img src="https://img.shields.io/badge/Rust-backend-000000.svg?logo=rust&amp;logoColor=white" alt="Rust backend">
  <img src="https://img.shields.io/badge/React-19-20232A.svg?logo=react&amp;logoColor=61DAFB" alt="React 19">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6.svg?logo=typescript&amp;logoColor=white" alt="TypeScript 5">
  <img src="https://img.shields.io/badge/version-0.6.3-6b6b6b.svg" alt="Version 0.6.3">
  <img src="https://img.shields.io/badge/status-alpha-orange.svg" alt="Status: Alpha">
  <a href="#mitwirken"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs willkommen"></a>
</p>

<p><a href="./README.md">English</a> | <a href="./README.ru.md">Русский</a> | <strong>Deutsch</strong></p>

<p>
  <a href="#warum-es-legal-gibt">Warum Legal</a> ·
  <a href="#wichtigste-funktionen">Funktionen</a> ·
  <a href="#architektur">Architektur</a> ·
  <a href="#erste-schritte">Erste Schritte</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="#mitwirken">Mitwirken</a>
</p>
</div>

> [!NOTE]
> **Frühe Entwicklungsphase (Alpha), Version 0.6.3.** Legal wird aktiv weiterentwickelt. Die zentralen Arbeitsabläufe lassen sich bereits ausprobieren; rechnen Sie jedoch mit unfertigen Stellen, Änderungen an der Oberfläche und Fehlern. Bitte testen Sie die Anwendung mit Beispieldaten oder anonymisierten Daten, bevor Sie sich bei echten Mandaten darauf verlassen. Frühe Rückmeldungen von Juristinnen, Juristen und Entwicklern werden das Projekt unmittelbar prägen.

## Screenshots

<!--
  Speichern Sie Screenshots mit fiktiven oder anonymisierten Daten unter docs/screenshots/
  und entfernen Sie anschließend diesen Kommentarrahmen.


<img src="docs/screenshots/assistant.png" alt="KI-Assistent beantwortet eine Rechtsfrage mit Quellenangaben" width="100%">

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/vault.png" alt="Vault: Fragen an eine Dokumentensammlung"></td>
    <td width="50%"><img src="docs/screenshots/table-review.png" alt="Tabellenprüfung: Extraktion von Bedingungen aus mehreren Verträgen"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/editor.png" alt="Dokumenteneditor mit geöffnetem KI-Bereich"></td>
    <td width="50%"><img src="docs/screenshots/legislation.png" alt="Gesetzdatenbank mit einer Vorschrift und zugehöriger Rechtsprechung"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/clients.png" alt="Mandantendatensatz mit verknüpften Dokumenten und Dateien"></td>
    <td width="50%"><img src="docs/screenshots/dark-mode.png" alt="Legal im dunklen Design"></td>
  </tr>
</table>
-->

*Screenshots folgen in Kürze. Bis dahin können Sie die [Anwendung erstellen und starten](#erste-schritte), um die Oberfläche kennenzulernen.*

| Geplante Abbildung | Inhalt |
| --- | --- |
| <code>docs/screenshots/assistant.png</code> | Der KI-Assistent beantwortet eine Rechtsfrage mit Quellenverweisen und zeigt eine Vorschau der zitierten Vorschrift. |
| <code>docs/screenshots/vault.png</code> | Ein Vault mit Akten: eine Frage, eine belegte Antwort und daneben das Quelldokument. |
| <code>docs/screenshots/table-review.png</code> | Tabellarischer Vergleich mehrerer Verträge: Parteien, Preise, Kündigung und markierte Punkte. |
| <code>docs/screenshots/editor.png</code> | Der Dokumenteneditor mit A4-Seite und geöffnetem KI-Bereich. |
| <code>docs/screenshots/legislation.png</code> | Die Suche in Gesetzen und eine Vorschrift neben zugehörigen Gerichtsentscheidungen. |
| <code>docs/screenshots/clients.png</code> | Ein Mandantenprofil mit verknüpften Dokumenten und angehängten Dateien. |
| <code>docs/screenshots/dark-mode.png</code> | Derselbe Arbeitsbereich im dunklen Design. |

## Warum es Legal gibt

Bei der juristischen Arbeit wechselt man ständig zwischen vier Bereichen: dem Gesetz, den Unterlagen der Mandantschaft, dem eigenen Entwurf und dem Sachverhalt. KI-Werkzeuge wie Harvey haben gezeigt, wie sehr sich diese Arbeit erleichtern lässt. Führende kommerzielle Plattformen sind jedoch meist geschlossene Produkte für Organisationen und verarbeiten die Daten in der Cloud des jeweiligen Anbieters.

Selbstständige Juristinnen und Juristen, kleine Kanzleien, Rechtsabteilungen, Studierende und Rechtsberatungsstellen verdienen eine Alternative, die sie selbst einsehen, anpassen und betreiben können. Legal vereint diese Arbeitsabläufe in einer Desktop-Anwendung:

- **Ihr Arbeitsbereich bleibt auf Ihrem Computer.** Dokumente, Mandantendaten, Unterhaltungen und die Rechtsdatenbank werden lokal in SQLite und im Datenverzeichnis der Anwendung gespeichert. Ein Benutzerkonto ist nicht erforderlich.
- **Sie wählen den KI-Anbieter.** Verbinden Sie eine beliebige OpenAI-kompatible API oder Google Gemini mit Ihrem eigenen Schlüssel, oder probieren Sie die Anwendung im integrierten Offline-Modus aus.
- **Antworten verweisen auf Quellen.** Eingebettete Quellenangaben ermöglichen es, die Vorschrift oder Dokumentstelle hinter einer Aussage zu überprüfen.
- **Die Arbeitsweise ist nachvollziehbar.** Juristische Fachleute können prüfen, wie ihre Daten verarbeitet werden, und Entwickler können die Anwendung an neue Rechtsgebiete anpassen.

Die Gesetzdatenbank bildet den Aufbau kodifizierten Rechts ab — Gesetze, Abschnitte, Kapitel und nummerierte Artikel — und eignet sich daher besonders für **kontinentaleuropäische Rechtsordnungen** (Civil Law). Vaults, das Verfassen von Dokumenten und die Mandantenverwaltung sind für die allgemeine juristische Arbeit in jeder Rechtsordnung nützlich.

> [!IMPORTANT]
> Die aktuelle Version enthält die kodifizierten Gesetze und die Rechtsprechung **einer einzigen kontinentaleuropäischen Rechtsordnung**. Die Oberfläche, die integrierten KI-Anweisungen, die Rechtschreibprüfung und die Erkennung von Rechtszitaten unterstützen derzeit **nur eine Sprache**. Weitere Gesetze lassen sich bereits als strukturiertes JSON importieren. Eine vollständige Unterstützung für den Wechsel zwischen Rechtsordnungen und Sprachen ist ein **geplantes Ziel** und noch keine fertige Funktion.

## Wichtigste Funktionen

Alle folgenden Funktionen sind im aktuellen Code vorhanden, sofern sie nicht als **geplant** gekennzeichnet sind.

### KI-Vault

Ordnen Sie Aktenmaterial, Verträge und Referenzdokumente in getrennten Sammlungen. Diese können zugleich als persönliche oder mandatsbezogene Wissensdatenbanken dienen.

- Import von PDF, DOCX, TXT, Markdown und Bildern (PNG, JPG, WEBP) sowie Übernahme von Dokumenten aus Legal; Ablage in Ordnern und automatische Kategorisierung der Dokumente.
- Fragen an eine gesamte Sammlung oder an ausgewählte Dateien. Jede Antwort verlinkt auf die verwendeten Textstellen, die sich in einem Seitenbereich öffnen lassen.
- Erstellung einer **Chronologie** aus den Daten und Ereignissen in den Dateien.
- Erstellung eines bearbeitbaren **Dokumentenentwurfs** auf Grundlage der ausgewählten Dateien.
- Texterkennung für gescannte Seiten und Bilder über ein KI-Modell mit Bildverarbeitung (API-Schlüssel erforderlich).

### Tabellenprüfung und Dokumentenprüfung

- **Tabellenprüfung (Table Review):** Definieren Sie die gewünschten Spalten mit jeweils einer eigenen Extraktionsfrage und wenden Sie diese auf viele Dokumente an. Vorlagen gibt es für Verträge, Gerichtsentscheidungen und Beweismittel.
- Jede Zelle speichert ein belegendes Zitat und dessen Fundstelle; prüfungsbedürftige Einträge werden markiert. Exportieren Sie die Tabelle als CSV oder übergeben Sie sie an den Editor.
- **Vertragsprüfung:** Der Offline-Modus enthält eine regelbasierte Prüfung auf Vertragsrisiken. Bei langen Dokumenten berücksichtigt die KI-Extraktion derzeit nur den Anfang jeder Datei (siehe [Roadmap](#roadmap)).

### Dokumenteneditor

Eine integrierte Textverarbeitung für juristische Texte, ohne Wechsel in eine separate Anwendung.

- Vertraute Formatierungsleiste, auf dem Computer installierte Schriftarten, Tabellen, Listen, Seitenränder und Seitenumbruch im A4-Format.
- Kopf- und Fußzeilen, Seitenzahlen, Seitenumbrüche, Suchen und Ersetzen, Offline-Rechtschreibprüfung und sauberer Ausdruck.
- Vorlagen mit ausfüllbaren Variablen, Versionsverlauf mit Wiederherstellung, Vorschau zitierter Vorschriften per Ctrl+Klick sowie Rechner für Gerichtsgebühren und Vertragsstrafen beziehungsweise Verzugszinsen.
- Import von Word-Dokumenten und Export als **DOCX**.
- Ein KI-Bereich direkt im Editor, der das geöffnete Dokument entwirft und bearbeitet; KI-Änderungen lassen sich rückgängig machen.

### Gesetzdatenbank

- Durchsuchen und Lesen einer **integrierten Offline-Datenbank** mit 12 vollständigen Gesetzbüchern (mehr als 6.000 Artikel), gegliedert nach Abschnitten, Kapiteln und Artikeln.
- Suche in einer mitgelieferten Sammlung von Gerichtsentscheidungen, parallel zur Gesetzgebung, mit optionaler Synchronisierung über die ursprüngliche Online-Quelle.
- Abgleich von Rechtszitaten in einem Dokument mit der lokalen Datenbank.
- Import weiterer Rechtsakte als strukturiertes JSON.
- **Geplant:** installierbare Pakete für verschiedene Rechtsordnungen, rechtsordnungsspezifische Zitierregeln und mehrsprachige Suche.

### KI-Assistent mit Quellenangaben

- Fortlaufend angezeigte Antworten eines Assistenten, der Gesetze und Rechtsprechung durchsucht, Dokumente im Arbeitsbereich liest, Entwürfe erstellt und vorhandene Dokumente bearbeitet. Die verwendeten Werkzeuge werden angezeigt.
- Eingebettete Quellenangaben mit Vorschau beim Überfahren mit der Maus, Anhänge per Drag-and-drop und gespeicherter Gesprächsverlauf.
- Ein Modus für vertiefte Recherche bei komplexeren Fragen, optionale Websuche (DuckDuckGo) und Spracheingabe.
- Eine globale Befehlspalette (<kbd>Ctrl</kbd>+<kbd>K</kbd>), eine einklappbare Seitenleiste (<kbd>Ctrl</kbd>+<kbd>B</kbd>), helles und dunkles Design sowie eine anpassbare Skalierung der Oberfläche.

### Mandanten und Mandate

- Verwalten Sie Mandantendaten, hängen Sie Dateien an (DOCX, TXT, Markdown und PDF mit Textebene) und verknüpfen Sie Dokumente mit Mandanten.
- Übergeben Sie einen Mandanten als Kontext an den KI-Assistenten.
- **Geplant:** eigene Mandatsverwaltung mit Fristen, Aufgaben und Zusammenarbeit im Team.

## Für wen ist Legal gedacht?

| Zielgruppe | Wobei Legal helfen kann |
| --- | --- |
| **Einzelanwälte und kleine Kanzleien** | Unterlagen auf eigenen Computern speichern und nur für die gewählte KI-Nutzung bezahlen. |
| **Rechtsabteilungen in Unternehmen** | Verträge vergleichen, Chronologien erstellen und mit wiederverwendbaren Vorlagen arbeiten. |
| **Jurastudierende und Forschende** | Kodifiziertes Recht und Gerichtsentscheidungen lesen und Zitate überprüfen. |
| **Law Clinics und gemeinnützige Rechtsberatung** | Ein überprüfbares Werkzeug nutzen, ohne ein Plattformabonnement pro Person abzuschließen. |
| **Entwickler und Mitwirkende aus dem Legal-Tech-Bereich** | Einen offenen Code auf Basis von Rust und TypeScript erweitern, insbesondere um neue Rechtsordnungen und Sprachen. |

## Technologie-Stack

| Ebene | Technologie |
| --- | --- |
| Desktop-Laufzeit | [Tauri 2](https://tauri.app/) mit Microsoft WebView2 unter Windows |
| Backend | [Rust](https://www.rust-lang.org/) (Edition 2021), Tokio, Serde, Reqwest |
| Lokale Speicherung und Suche | [SQLite](https://www.sqlite.org/) über rusqlite (mitgeliefert), WAL-Modus, FTS5-Volltextsuche, rust-stemmers |
| Dokumentenverarbeitung | docx-rs, quick-xml, lopdf, PDF.js |
| Frontend | [React 19](https://react.dev/), [TypeScript 5](https://www.typescriptlang.org/), [Vite 6](https://vite.dev/), [Tailwind CSS 4](https://tailwindcss.com/), [Zustand 5](https://zustand.docs.pmnd.rs/), Iconoir |
| Editor | [TipTap 2](https://tiptap.dev/) (ProseMirror), nspell |
| KI-Integration | OpenAI-kompatible Chat-Completions-API, native Google-Gemini-API, integrierter Offline-Assistent |
| Paketmanager und Builds | pnpm, GitHub Actions (NSIS- und MSI-Installationsprogramme für Windows) |
| Tests | Vitest, Testing Library, Cargo test |

Legal verwendet die Webansicht des Betriebssystems, statt einen eigenen Browser mitzuliefern, und überlässt Speicherung, Parsing und Suche dem Rust-Backend. Dadurch bleibt die Desktop-Anwendung kompakt und benötigt keinen separaten Datenbankserver.

## Architektur

```mermaid
flowchart LR
    subgraph Desktop["Legal Desktop-Anwendung"]
        UI["React 19 + TypeScript UI<br/>Assistent · Vault · Editor · Gesetze · Mandanten"]
        IPC["Tauri 2 IPC<br/>Befehle und Streaming-Ereignisse"]
        subgraph Core["Rust-Backend"]
            DOC["Dokumentenimport, DOCX-Export"]
            SEARCH["Suche und Zitatprüfung"]
            AGENT["KI-Agent und Tool-Ausführung"]
        end
        DB[("Lokale SQLite-Datenbank<br/>WAL + FTS5")]
        FS[("Lokale Mandanten- und Vault-Dateien")]
    end
    CORPUS["Mitgelieferte Gesetze<br/>und Rechtsprechung"]
    AI["Konfigurierter KI-Anbieter<br/>OpenAI-kompatible API oder Gemini"]
    WEB["Optionale Online-Quellen<br/>Gesetzesupdates und Websuche"]

    UI <--> IPC
    IPC <--> Core
    DOC --> FS
    DOC --> DB
    SEARCH <--> DB
    AGENT <--> SEARCH
    CORPUS --> DB
    AGENT -->|"wenn ein Anbieter konfiguriert ist"| AI
    Core -->|"wenn aktiviert oder angefordert"| WEB
```

Beim ersten Start erstellt das Backend die lokale Datenbank und lädt die mitgelieferten Rechtstexte. Importierte Vault-Dateien werden in Abschnitte mit Seiten- oder Absatzangaben aufgeteilt und für die Volltextsuche innerhalb ihrer Sammlung indexiert.

## Erste Schritte

### Voraussetzungen

- **Windows 10 oder 11** (die primäre und getestete Plattform).
- **[Git](https://git-scm.com/)**.
- **[Node.js](https://nodejs.org/)**: 22.13 oder neuer beziehungsweise 24 LTS, wie von der Abhängigkeit PDF.js gefordert. Der aktuelle CI-Workflow verwendet Node.js 20.
- **[pnpm](https://pnpm.io/) 12**, die in der CI verwendete Version. Die Tauri-Konfiguration ruft pnpm auf; verwenden Sie daher pnpm statt npm oder Yarn für die Projektabhängigkeiten.
- **[Rust](https://rustup.rs/)**, stabile Toolchain für MSVC.
- **[Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)**: Installieren Sie die Workload „Desktopentwicklung mit C++“.
- **Microsoft Edge WebView2**: in Windows 11 und den meisten Installationen von Windows 10 enthalten. Das Standard-Installationsprogramm lädt WebView2 herunter, falls es fehlt.

Einzelheiten finden Sie im [Tauri-Leitfaden zu den Voraussetzungen](https://v2.tauri.app/start/prerequisites/). SQLite wird aus mitgelieferten Quellen kompiliert, sodass keine separate Datenbankinstallation nötig ist.

### Entwicklungsversion starten

```powershell
npm install -g pnpm@12

git clone https://github.com/swg98f8wts-oss/legal.git
cd legal
pnpm install --frozen-lockfile
pnpm tauri dev
```

Beim ersten Build wird das Rust-Backend kompiliert; das kann mehrere Minuten dauern. Weitere Starts sind schneller. Vite stellt das Frontend unter <code>localhost:1420</code> bereit; dieser Port muss frei sein.

### Installationsprogramm erstellen

```powershell
pnpm tauri build
```

Die Installationsprogramme werden hier abgelegt:

- <code>src-tauri/target/release/bundle/nsis/*.exe</code>
- <code>src-tauri/target/release/bundle/msi/*.msi</code>

Für Rechner, die während der Installation keinen Internetzugang haben, können Sie ein Installationsprogramm mit enthaltenem WebView2 erstellen:

```powershell
pnpm tauri build --config src-tauri/tauri.offline.conf.json
```

Der [Windows-Build-Workflow](./.github/workflows/build-windows.yml) erstellt dieselben Installationsprogramme. Im Repository sind noch keine GitHub Releases veröffentlicht; erstellen Sie die Anwendung daher vorerst aus dem Quellcode.

### Prüfungen ausführen

```powershell
pnpm exec tsc --noEmit                          # Frontend auf Typfehler prüfen
pnpm test                                       # Frontend-Tests (Vitest)
pnpm build                                      # Nur das Frontend prüfen und erstellen
cargo test --manifest-path src-tauri/Cargo.toml # Rust-Tests
```

<code>pnpm dev</code> startet nur das Frontend. Die Funktionen der Anwendung benötigen jedoch das Tauri-Backend; verwenden Sie daher <code>pnpm tauri dev</code>.

### KI konfigurieren

Es sind keine Umgebungsdateien erforderlich. Die KI-Einstellungen werden in den Einstellungen der Anwendung gespeichert.

1. Starten Sie Legal und öffnen Sie unten in der Seitenleiste die **Einstellungen**.
2. Lassen Sie den **lokalen Modus** ausgewählt, um die Anwendung ohne API-Schlüssel auszuprobieren. Dabei handelt es sich um einen deterministischen, regelbasierten Offline-Assistenten, der lokale Daten durchsucht; es ist kein Sprachmodell.
3. Wählen Sie für den vollen KI-Funktionsumfang **OpenAI-kompatible API** und füllen Sie die Felder aus:
   - **Base URL** — zum Beispiel <code>https://api.openai.com/v1</code>.
   - **API-Schlüssel** — der Schlüssel Ihres Anbieters.
   - **Modell** — der Name des Modells, zum Beispiel <code>gpt-4o-mini</code>. Wählen Sie ein Modell, das Tool-Aufrufe unterstützt.
4. Klicken Sie auf **Verbindung testen** und speichern Sie anschließend.

| Anbieter | Base URL |
| --- | --- |
| OpenAI oder ein anderer kompatibler Dienst | Die API-Basis-URL des Dienstes (Standard: <code>https://api.openai.com/v1</code>) |
| Google Gemini | <code>https://generativelanguage.googleapis.com/v1beta/openai</code> — wird automatisch erkannt; der Zugriff erfolgt über die native Gemini-API |
| Selbst betriebener OpenAI-kompatibler Server (z. B. Ollama, LM Studio) | Die <code>/v1</code>-URL des Servers. Der Hauptchat kann einen solchen Server aufrufen; ohne eingetragenen API-Schlüssel arbeiten die KI-Funktionen des Vaults derzeit im Offline-Modus, und die Texterkennung ist deaktiviert. Eine eigene Unterstützung für lokale Modelle ist geplant. |

## Projektstruktur

```text
legal/
├── .github/workflows/        # CI für Windows-Builds und Installationsprogramme
├── docs/superpowers/         # Entwurfsspezifikationen und Umsetzungspläne
├── public/                   # Statische Frontend-Ressourcen
├── scripts/                  # Python-Skripte zum Abrufen und Erstellen der Rechtstextsammlung
├── src/                      # React-Frontend
│   ├── components/           # Anwendungsrahmen, Seitenleiste, Befehlspalette, UI-Grundkomponenten
│   ├── features/
│   │   ├── chat/             # KI-Assistent
│   │   ├── vault/            # Vault, Tabellenprüfung, Chronologien
│   │   ├── documents/        # Dokumentenübersicht und Vorlagen
│   │   ├── editor/           # TipTap-Textverarbeitung und KI-Bereich
│   │   ├── laws/             # Gesetzesansicht
│   │   ├── practice/         # Suche in der Rechtsprechung
│   │   ├── crm/              # Mandantenverwaltung
│   │   └── settings/         # Einstellungen für KI, Darstellung, Profil und Rechtsdatenbank
│   ├── lib/                  # Typisierte Tauri-IPC-Wrapper und Hilfsfunktionen für Zitate
│   ├── store/                # Zustand-Stores
│   ├── styles/               # Design-Tokens und Editorstile
│   └── types/                # Gemeinsame TypeScript-Typen
├── src-tauri/                # Rust-Backend
│   ├── resources/            # Mitgelieferte komprimierte Gesetze und Rechtsprechung
│   ├── src/
│   │   ├── commands/         # Für das Frontend bereitgestellte Befehle
│   │   ├── core/             # KI, Dokumente, Suche, Zitate, Vault
│   │   └── db/               # SQLite-Schema, Migrationen, Anfangsdaten
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
├── pnpm-lock.yaml
└── vite.config.ts
```

## Roadmap

Bereits umgesetzte Grundlagen:

- [x] Desktop-Arbeitsbereich mit lokaler SQLite-Speicherung und Volltextsuche
- [x] KI-Assistent mit Tool-Aufrufen und Quellenangaben
- [x] Integrierter Dokumenteneditor, Vorlagen sowie DOCX-Import und -Export
- [x] Offline-Datenbank für Gesetze und Rechtsprechung
- [x] Vault mit Fragen und Antworten zu Dokumenten, Tabellenprüfung und Chronologien

Die folgenden Punkte sind vorgeschlagene Richtungen ohne feste Veröffentlichungstermine. Rückmeldungen aus der Community bestimmen die Prioritäten.

- [ ] Signierte Windows-Installationsprogramme als GitHub Releases veröffentlichen
- [ ] Lokalisierung der Oberfläche, beginnend mit Englisch, und lokalisierte KI-Anweisungen hinzufügen
- [ ] Gesetzdatenbank modular gestalten, mit installierbaren Paketen für verschiedene Rechtsordnungen
- [ ] Rechtsordnungsspezifische Zitierregeln, Wortstammreduktion und Rechtschreibwörterbücher unterstützen
- [ ] Unterstützung lokaler Modelle ohne API-Schlüssel verbessern und Offline-Texterkennung anbieten
- [ ] Lange Dokumente bei der Tabellenprüfung vollständig analysieren
- [ ] API-Schlüssel geschützt im Anmeldeinformationsspeicher des Betriebssystems ablegen
- [ ] Mandate, Fristen und Aufgaben hinzufügen
- [ ] Builds für macOS und Linux testen und paketieren

## Mitwirken

Legal befindet sich in einer Phase, in der frühe Mitwirkende erheblichen Einfluss haben. Sie müssen nicht entwickeln können, um zu helfen: Präzise Rückmeldungen aus der juristischen Praxis sind genauso wertvoll.

**Gute Einstiegspunkte.** Die folgenden Vorschläge eignen sich für erste Beiträge; prüfen Sie vor Beginn bitte die vorhandenen Issues:

- Die README verbessern, Screenshots mit fiktiven Daten hinzufügen oder eine Übersetzung überarbeiten.
- Das JSON-Format für den Import von Gesetzen dokumentieren.
- Beispieldokumente und Tests für Sonderfälle beim DOCX-Import und -Export ergänzen.
- Tastaturnavigation, Fokusanzeige und Kontraste in beiden Designs überprüfen.
- Fest im Code hinterlegte Oberflächentexte ermitteln, die in eine Lokalisierungsschicht übernommen werden sollten.

**So schlagen Sie eine Änderung vor:**

1. Durchsuchen Sie die [Issues](https://github.com/swg98f8wts-oss/legal/issues), um zu sehen, ob bereits jemand daran arbeitet. Eröffnen Sie bei allem, was über eine kleine Korrektur hinausgeht, zuerst ein Issue, um das Vorgehen zu besprechen.
2. Forken Sie das Repository und erstellen Sie einen Branch.
3. Nehmen Sie Ihre Änderung vor und führen Sie die [Prüfungen](#prüfungen-ausführen) aus. Ergänzen oder aktualisieren Sie Tests, wo es sinnvoll ist.
4. Eröffnen Sie einen Pull Request und beschreiben Sie, was Sie warum geändert haben. Fügen Sie bei Änderungen an der Oberfläche Screenshots hinzu.

Geben Sie bei Fehlermeldungen Ihre Windows-Version, die Schritte zur Reproduktion und das erwartete Verhalten an. **Entfernen Sie alle vertraulichen Mandanteninformationen** aus Issues, Protokollen und Screenshots.

## Datenschutz und Haftungsausschluss

**Datenschutz.** Legal ist lokal ausgerichtet: Die Daten des Arbeitsbereichs werden im lokalen Datenverzeichnis der Anwendung gespeichert. Wenn Sie einen externen KI-Anbieter konfigurieren, werden relevante Eingaben, Dokumentauszüge und — für die Texterkennung — Seitenbilder an diesen Anbieter gesendet und gemäß dessen Bedingungen verarbeitet. Bei aktivierter Websuche werden Suchanfragen an DuckDuckGo gesendet; bei der Synchronisierung von Rechtsquellen werden die entsprechenden Online-Quellen kontaktiert. Die Anwendung verschlüsselt derzeit weder die lokale Datenbank noch gespeicherte API-Schlüssel. Schützen Sie Ihr Gerät und Ihre Sicherungen daher entsprechend.

**Haftungsausschluss.** Legal ist ein Hilfsmittel. Es erteilt keine Rechtsberatung und ersetzt keine qualifizierte juristische Beratung. KI-Ausgaben können unvollständig, veraltet oder falsch sein. Überprüfen Sie jedes Zitat, jeden extrahierten Wert, jede Berechnung und jeden Entwurf anhand der aktuellen amtlichen Quellen, bevor Sie sich darauf verlassen. Die Verantwortung für Ihre beruflichen Pflichten, einschließlich der Verschwiegenheit gegenüber Mandanten, bleibt bei Ihnen.

Legal ist ein unabhängiges Projekt, das nicht mit Harvey verbunden ist und von Harvey nicht unterstützt wird.

## Lizenz

Dieses Projekt steht unter der **MIT-Lizenz**. Den vollständigen Text finden Sie in [LICENSE](./LICENSE).

## Danksagung

Legal baut auf der Arbeit der Communities von [Tauri](https://tauri.app/), [React](https://react.dev/), [TipTap](https://tiptap.dev/), [SQLite](https://www.sqlite.org/), [Iconoir](https://iconoir.com/) und [PDF.js](https://mozilla.github.io/pdf.js/) auf sowie auf vielen weiteren Open-Source-Projekten, die in den Lockfiles aufgeführt sind.

---

<div align="center">

Wenn Sie der Meinung sind, dass juristische Fachleute offene und überprüfbare KI-Werkzeuge verdienen, **geben Sie diesem Repository gerne einen Stern**.<br>
So finden weitere Juristinnen, Juristen und Entwickler das Projekt, und wir erkennen, in welche Richtung es gehen soll.

**[Fehler melden](https://github.com/swg98f8wts-oss/legal/issues)** · **[Funktion vorschlagen](https://github.com/swg98f8wts-oss/legal/issues/new)**

</div>
