# Neue Oberfläche Implementation Plan (Teilplan 9, Epic #179)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die App bekommt ein Design-System (Tokens hell und dunkel, Bausteine), einen neuen Seitenrahmen mit ein- und ausklappbarer Sidebar und eine neu gestaltete Oberfläche auf allen Seiten, ohne Verhaltensänderung.

**Architecture:** Semantische Farb-Tokens als CSS-Variablen in `styles.css`, über `@theme inline` als Tailwind-Utilities (`bg-surface`, `text-fg-muted` …); hell/dunkel über `data-theme` am `<html>` (vom Server aus dem Cookie `theme`) oder `prefers-color-scheme`. Bausteine in `components/ui/` auf React Aria. Der Rahmen (`components/frame/`) baut die Sidebar aus `FrameInfo.nav`; ihr Zustand kommt aus dem Cookie `sidebar`. Sieben PRs: Stufe 1 bringt Fundament, Rahmen, öffentliche Seiten und drei Beispielseiten und tauscht alle Palettenfarben gegen Tokens; Stufen 2 bis 6 stellen die übrigen Seiten bereichsweise um; Stufe 7 räumt auf.

**Tech Stack:** TanStack Start, React, React Aria Components, Tailwind v4, `lucide-react`, `@fontsource-variable/inter`, Vite+ (`vp test` mit `renderToStaticMarkup`), Playwright mit axe.

**Spec:** `docs/superpowers/specs/2026-12-19-vereinsbote-09-oberflaeche-design.md` (bindend, wo der Plan abweicht). Mockups daneben in `2026-12-19-vereinsbote-09-oberflaeche-mockups/` (Zielbild: `einstellungen-sidebar-toggle.html`).

## Global Constraints

- Alles, was Code ist, ist Englisch; Specs und Pläne Deutsch; Doku-Seiten Deutsch (du-Form) und Englisch, beide im selben Change.
- UI-Text nur in `apps/web/src/i18n/de.ts` und `en.ts`, jeder Schlüssel in beiden. Imports in `apps/web/src` mit `@/`.
- Komponenten nennen nur semantische Tokens, nie Palettenfarben (`blue-700`, `gray-600`, `white` …). Ausnahmen nur `apps/web/src/mail/**` und die festen „Papier“-Farben (`paper`, `paper-fg`).
- WCAG 2.2 AA in hell und dunkel: Text 4,5:1, Bedienelemente und Ränder 3:1, Fokus sichtbar (`data-focus-visible:outline-2 outline-offset-2 outline-focus`).
- React Aria Components für alles Interaktive; Formulare weiter `PostForm` und `SubmitButton`; Fehler am Feld.
- CSP unverändert: kein Inline-Skript, kein `style`-Element ohne Nonce; Theme und Sidebar nur über Cookies, Attribute und Klassen. Schriften vom eigenen Ursprung.
- Abhängigkeiten nur als `catalog:` in neuester stabiler Version; danach `pnpm check:catalog` und `pnpm check:vite-plus`. Neu: `lucide-react`, `@fontsource-variable/inter`.
- Cloudflare: Cookies pro Anfrage im Root-Loader lesen, nichts über Anfragen hinweg cachen.
- TDD, wo Verhalten da ist; rein optische Arbeit wird über E2E (axe hell und dunkel) und Sichtprüfung im Browser abgesichert. Testdaten erfunden (`example.org`, `.test`).
- Fertig heißt pro PR: `vp check` 0 Fehler, 0 Warnungen; `vp test` grün; E2E grün. Lint-Grenzen: `max-statements` 10, `max-params` 3, vitest `max-expects` 5.
- Je PR ein Changeset (Englisch): Stufe 1 `'web': minor`, Stufen 2 bis 7 `'web': patch`.
- Commits und PRs nur über den Skill `commit-and-pr` (GitButler: `but`); `Closes #…` des Issues der Stufe.

## Review Focus

1. **Kaputtes oder fremdes Cookie:** `theme=purple`, `theme=` oder `sidebar=xyz` gelten als `system` bzw. `expanded`; kein Fehler, kein `data-theme`. Test in Task 2.
2. **Eingeklappte Sidebar für Screenreader:** Jeder Eintrag behält seinen Namen (sichtbar versteckt, nicht entfernt), „Versand“ behält die Zahl der Rückläufer („Versand 3 Rückläufer“), `aria-current` bleibt. Test in Task 5.
3. **Eingeklappt auf schmalem Bildschirm:** Unter `lg` gibt es nie die Icon-Leiste, sondern das Schubfach; Escape schließt es und der Fokus kehrt zum Knopf zurück; ein Klick auf einen Eintrag schließt es. E2E in Task 7.
4. **Seite ohne Loader-Daten oder ohne Sitzung:** Fehlerseite bei gescheitertem Root-Loader und Abmeldeseite (keine Sitzung, kein `FrameInfo`) rendern mit `system`-Theme, ohne Sidebar, in einer zentrierten Karte. Test in Task 9.
5. **Druck im Dunkelmodus:** Gedruckt wird immer hell (Datenschutzseite). Test in Task 1 (der `@media print`-Block setzt die hellen Werte), Sichtprüfung in Task 17.

## Dateien

- `apps/web/src/styles.css`: Tokens (Variablen hell, dunkel, Druck, Papier), `@theme inline`, Schrift, ProseMirror auf Papierfarben.
- `apps/web/src/theme/tokens.test.ts`: Kontrastprüfung der Tokens aus `styles.css`.
- `apps/web/src/theme/palette-guard.test.ts`: kein Palettenfarb-Klassenname mehr in `apps/web/src` außer `mail/**`.
- `apps/web/src/preferences/preferences.ts` (+ Test): Typen, Cookie-Namen, Lesen und Schreiben von `theme` und `sidebar`.
- `apps/web/src/server/read-cookie.ts` (+ Test): `readCookie` aus `request-locale.ts` hierher.
- `apps/web/src/components/ui/`: Bausteine (je Datei ein Baustein, Test als `*.test.tsx` mit `renderToStaticMarkup`).
- `apps/web/src/components/frame/`: `sidebar-model.ts` (+ Test), `sidebar.tsx`, `top-bar.tsx`, `theme-menu.tsx`, `user-menu.tsx`, `mobile-drawer.tsx`, `public-frame.tsx`, `orientation.ts` (+ Test).
- `apps/web/src/components/page-frame.tsx`: setzt Rahmen zusammen. Entfällt: `admin-nav.tsx`, `main-nav.tsx` (geht in `sidebar.tsx` auf), `sign-out-button.tsx` (geht ins Benutzermenü, `sign-out.ts` bleibt), in Stufe 7 `components/styles.ts`.
- `apps/web/e2e/helpers/a11y.ts`: axe in beiden Farbschemata. `apps/web/e2e/frame.e2e.ts`: neu, Rahmen und Vorlieben.

---

## Stufe 1 (PR 1, #187): Fundament, Rahmen, Beispielseiten

### Task 1: Tokens, Schrift, Icons

**Files:**
- Modify: `apps/web/src/styles.css`, `pnpm-workspace.yaml` (Katalog), `apps/web/package.json`
- Test: `apps/web/src/theme/tokens.test.ts`

**Interfaces:**
- Produces: Tailwind-Utilities für die Farben `canvas`, `surface`, `surface-muted`, `line`, `line-strong`, `fg`, `fg-muted`, `brand`, `brand-strong`, `brand-soft`, `on-brand`, `focus`, `danger`, `danger-strong`, `danger-soft`, `on-danger`, `success`, `success-soft`, `warning`, `warning-soft`, `overlay`, `highlight`, `paper`, `paper-fg`; Radien `rounded-control` (10 px), `rounded-card` (16 px); Schatten `shadow-card`; Schrift `font-sans` = Inter Variable, dann Systemschrift.

- [ ] **Step 1: Test schreiben.** `tokens.test.ts` liest `styles.css` als Text, zieht die Werte `--vb-<name>: #rrggbb` aus den Blöcken `:root` (hell), `:root[data-theme='dark']` (dunkel) und `@media print` und prüft mit `contrastRatio` aus `@/mail/brand/contrast` für **beide** Themes:
  - ≥ 4,5: `fg`/`surface`, `fg`/`canvas`, `fg-muted`/`surface`, `fg-muted`/`canvas`, `fg-muted`/`surface-muted`, `brand`/`surface` (Links), `on-brand`/`brand`, `on-brand`/`brand-strong`, `danger`/`surface`, `on-danger`/`danger`, `danger`/`danger-soft`, `success`/`success-soft`, `warning`/`warning-soft`, `brand`/`brand-soft`, `paper-fg`/`paper`
  - ≥ 3: `line-strong`/`surface`, `line-strong`/`canvas`, `focus`/`surface`, `focus`/`canvas`
  - der Block in `@media (prefers-color-scheme: dark)` unter `:root:not([data-theme='light'])` hat dieselben Werte wie `:root[data-theme='dark']`
  - der Block `@media print` hat dieselben Werte wie `:root` (hell); `paper` und `paper-fg` sind in allen Blöcken gleich (`#ffffff`, `#101828`)
- [ ] **Step 2: Test laufen lassen:** `vp test run apps/web/src/theme/tokens.test.ts`, erwartet FAIL (keine Variablen).
- [ ] **Step 3: Implementieren.** Startwerte aus dem Mockup: hell `canvas #f2f4f7`, `surface #ffffff`, `surface-muted #f9fafb`, `line #e4e7ec`, `fg #101828`, `fg-muted #667085`, `brand #465fff`, `brand-soft #ecf0ff`, `on-brand #ffffff`; dunkel `canvas #0c111d`, `surface #161b26`, `surface-muted #1f2635`, `line #272f3f`, `fg #f2f4f7`, `fg-muted #98a2b3`, `brand #7592ff`, `brand-soft #1c2442`, `on-brand #0c111d`. Die übrigen Werte wählt der Bauende so, dass der Test grün wird (`line-strong` ist der Rand von Feldern und Checkboxen). Die Utilities entstehen über `@theme inline { --color-surface: var(--vb-surface); … }`. Schrift über `@import '@fontsource-variable/inter';` und `--font-sans`. `.ProseMirror a` nimmt `var(--vb-paper-link)` statt `blue-700`. Abhängigkeiten `lucide-react` und `@fontsource-variable/inter` in den Katalog (neueste stabile Version) und als `catalog:` in `apps/web/package.json`.
- [ ] **Step 4: Test laufen lassen,** erwartet PASS; dann `pnpm check:catalog`, `pnpm check:vite-plus`, `vp run --filter web build:cloudflare` (Bundle-Prüfung bleibt grün, die Schriftdateien liegen im Client-Build).
- [ ] **Step 5: Commit** (`feat(ui): add theme tokens and font`).

### Task 2: Vorlieben `theme` und `sidebar` (Cookies, Root)

**Files:**
- Create: `apps/web/src/preferences/preferences.ts`, `apps/web/src/server/read-cookie.ts`
- Modify: `apps/web/src/server/i18n/request-locale.ts` (nutzt `readCookie`), `apps/web/src/routes/__root.tsx`
- Test: `apps/web/src/preferences/preferences.test.ts`, `apps/web/src/server/read-cookie.test.ts`

**Interfaces:**
- Produces:
  - `type ThemePreference = 'system' | 'light' | 'dark'`, `type SidebarState = 'expanded' | 'collapsed'`
  - `THEME_COOKIE = 'theme'`, `SIDEBAR_COOKIE = 'sidebar'`
  - `parseTheme(value: string | null): ThemePreference`, `parseSidebar(value: string | null): SidebarState`
  - `preferenceCookie(name: string, value: string, secure: boolean): string` (Wert für `document.cookie`: `path=/; max-age=31536000; samesite=lax`, mit `secure` wenn verlangt)
  - `readCookie(cookieHeader: string | null, name: string): string | null` (verschoben, unverändert)
  - Root-Loader liefert zusätzlich `theme: ThemePreference` und `sidebar: SidebarState`; `<html>` trägt `data-theme` nur bei `light`/`dark`.

- [ ] **Step 1: Tests schreiben.** `parseTheme`: `'dark'`→`'dark'`, `'light'`→`'light'`, `null`, `''`, `'purple'`, `'DARK'`→`'system'`. `parseSidebar`: `'collapsed'`→`'collapsed'`, sonst `'expanded'`. `preferenceCookie('theme','dark',true)` ist `'theme=dark; path=/; max-age=31536000; samesite=lax; secure'`, mit `false` ohne `; secure`. `readCookie`: die vorhandenen Fälle aus `request-locale.test.ts` hierher (erstes Vorkommen, Werte mit `=`, Leerzeichen).
- [ ] **Step 2: Tests laufen lassen,** erwartet FAIL.
- [ ] **Step 3: Implementieren.** `loadFrame` liest beide Cookies mit `readCookie` aus denselben Headers auch ohne Sitzung (Abmeldeseite) und gibt sie in **jedem** Zweig zurück. `RootShell`: ohne Loader-Daten `system`/`expanded`.
- [ ] **Step 4: Tests laufen lassen,** erwartet PASS; `vp test run apps/web/src/server/i18n` bleibt grün.
- [ ] **Step 5: Commit** (`feat(ui): read theme and sidebar cookies`).

### Task 3: Palettenfarben gegen Tokens tauschen (alle Komponenten)

**Files:**
- Modify: alle `*.tsx`/`*.ts` in `apps/web/src` außer `mail/**`, die Palettenfarben nennen (heute ~116 Dateien), `apps/web/src/components/styles.ts`
- Test: `apps/web/src/theme/palette-guard.test.ts`

**Interfaces:**
- Consumes: Utilities aus Task 1.

- [ ] **Step 1: Test schreiben.** `palette-guard.test.ts` liest alle Dateien unter `apps/web/src` (ohne `mail/**`, ohne `*.test.*`) und erwartet keinen Treffer für `/\b(?:bg|text|border|outline|ring|divide|fill|stroke|decoration|placeholder|accent|from|to)-(?:white|black|gray|slate|zinc|neutral|blue|red|green|amber|yellow|orange|emerald|sky|indigo)(?:-\d{2,3})?(?:\/\d+)?\b/`; die Fehlermeldung nennt Datei und Treffer.
- [ ] **Step 2: Test laufen lassen,** erwartet FAIL mit der Liste der Dateien.
- [ ] **Step 3: Austauschen** (per Skript im Scratchpad, nicht committen; danach jede Datei im Diff durchsehen). Zuordnung:

  | heute | Token |
  | --- | --- |
  | `bg-white` | `bg-surface` |
  | `text-white` (auf Blau) / (auf Rot) | `text-on-brand` / `text-on-danger` |
  | `border-gray-600`, `outline-gray-600` | `border-line-strong` |
  | `border-gray-300`, `divide-gray-300` | `border-line` / `divide-line` |
  | `text-gray-600`, `text-gray-700`, `text-gray-500` | `text-fg-muted` |
  | `text-gray-900`, `text-black` | `text-fg` |
  | `bg-gray-100`, `bg-gray-50`, `data-hovered:bg-gray-100` | `bg-surface-muted` |
  | `bg-gray-900`/`bg-gray-800` (Sprachknopf aktiv) | `bg-fg` mit `text-surface` |
  | `*-blue-700` | `*-brand` (Fokus: `outline-focus`) |
  | `*-blue-800`, `*-blue-900` | `*-brand-strong` |
  | `bg-blue-50` | `bg-brand-soft` |
  | `*-red-700`, `*-red-900` | `*-danger` |
  | `*-red-800` | `*-danger-strong` |
  | `bg-red-50` | `bg-danger-soft` |
  | `bg-amber-50` | `bg-warning-soft` |
  | `*-amber-600`, `*-amber-800`, `*-amber-900` | `*-warning` |
  | `bg-black/50` | `bg-overlay` |
  | `bg-yellow-200` (`<mark>` der Datenschutzseite) | `bg-highlight` |
  | `*-green-*` | `*-success` / `bg-success-soft` |

  `styles.ts` behält seine Exporte, bekommt aber das neue Aussehen: Radius `rounded-control`, Felder `bg-surface border-line-strong`, Fokus `outline-focus`, primärer Knopf `bg-brand text-on-brand data-hovered:bg-brand-strong`. Das Layout der Seiten bleibt unverändert.
- [ ] **Step 4: Test laufen lassen,** erwartet PASS; dann `vp check` und `vp test`.
- [ ] **Step 5: Commit** (`refactor(ui): use theme tokens everywhere`).

### Task 4: Bausteine

**Files:**
- Create in `apps/web/src/components/ui/`: `button.ts`, `card.tsx`, `page.tsx`, `badge.tsx`, `notice.tsx`, `empty-state.tsx`, `switch.tsx`, `checkbox.tsx`, `tooltip.tsx`
- Test: je `*.test.tsx` daneben

**Interfaces:**
- Produces:
  - `buttonClass(variant: 'primary' | 'secondary' | 'danger' | 'ghost' | 'icon'): string` (für React Aria `Button` und `SubmitButton`; `SubmitButton` bekommt eine Eigenschaft `variant` mit Standard `'primary'`)
  - `Page({ width?: 'standard' | 'wide', children })` (`standard` = `max-w-6xl`, `wide` = volle Breite; beide mit Innenabstand `p-6 lg:p-8` und `print:max-w-none print:p-0`)
  - `PageHeader({ title, description?, actions? })` (rendert `<h1>`)
  - `Card({ children, as?: 'section' | 'div' })`, `CardHeader({ title, description?, headingLevel?: 2 | 3 })`, `CardBody`, `CardFooter` (Knöpfe rechts)
  - `Badge({ tone: 'success' | 'warning' | 'danger' | 'neutral' | 'brand', children })`
  - `Notice({ tone: 'info' | 'warning' | 'danger' | 'success', title?, children, role?: 'status' | 'alert' })`
  - `EmptyState({ children })`
  - `Switch(props: SwitchProps & { label: string; description?: string })` auf React Aria `Switch`
  - `Checkbox(props: CheckboxProps & { children?: ReactNode })` auf React Aria `Checkbox` (abgerundetes Kästchen, Häkchen aus Lucide `Check`)
  - `Tooltip`-Hülle um React Aria `TooltipTrigger`/`Tooltip` (für die eingeklappte Sidebar)

- [ ] **Step 1: Tests schreiben** (`renderToStaticMarkup`): `PageHeader` rendert genau ein `<h1>` mit dem Titel und die Aktionen danach; `CardHeader` mit `headingLevel: 3` rendert `<h3>`; `Page width="wide"` hat keine `max-w-`-Klasse, `standard` hat `max-w-6xl`; `Switch` rendert ein `role="switch"`-Eingabefeld mit dem Label als Namen und der Beschreibung über `aria-describedby`; `Checkbox` rendert `type="checkbox"` mit Label; `Badge tone="danger"` nutzt `bg-danger-soft text-danger`; `Notice role="alert"` trägt `role="alert"`.
- [ ] **Step 2: Tests laufen lassen,** erwartet FAIL.
- [ ] **Step 3: Implementieren,** Aussehen nach dem Mockup `einstellungen-sidebar-toggle.html` (Karte `rounded-card border border-line bg-surface shadow-card`, Kopf mit Trennlinie, Fuß mit Trennlinie und Knöpfen rechts).
- [ ] **Step 4: Tests laufen lassen,** erwartet PASS.
- [ ] **Step 5: Commit** (`feat(ui): add page, card and form building blocks`).

### Task 5: Sidebar (Modell und Komponente)

**Files:**
- Create: `apps/web/src/components/frame/sidebar-model.ts`, `apps/web/src/components/frame/sidebar.tsx`
- Modify: `apps/web/src/i18n/de.ts`, `en.ts`
- Delete: `apps/web/src/components/main-nav.tsx`, `apps/web/src/components/admin-nav.tsx`
- Test: `sidebar-model.test.ts`, `sidebar.test.tsx`

**Interfaces:**
- Consumes: `FrameInfo['nav']` (`server/frame.ts`), `SidebarState` (Task 2), `Tooltip` (Task 4).
- Produces:
  - `type SidebarEntry = Readonly<{ id: SidebarEntryId; to: string; labelKey: TranslationKey; icon: LucideIcon; activeOptions?: ActiveOptions; badge?: number }>`
  - `type SidebarGroup = Readonly<{ id: 'main' | 'admin'; labelKey: TranslationKey; entries: readonly SidebarEntry[] }>`
  - `sidebarGroups(nav: FrameInfo['nav']): readonly SidebarGroup[]`
  - `Sidebar({ nav, state }: { nav: FrameInfo['nav']; state: SidebarState })`
  - neue Schlüssel: `nav.adminSending` („Versand-Einstellungen“ / „Sending settings“), `nav.adminBrand` („Corporate Design“ / „Corporate design“); die vorhandenen `admin.nav*` werden zu `nav.admin*` umbenannt, `admin.navLabel` bleibt als Name der Landmark „Verwaltung“.

- [ ] **Step 1: Tests schreiben.**
  - `sidebarGroups`: Reihenfolge der Hauptgruppe Start, Kontakte, Mitglieder importieren, Partner importieren, Anlässe, Versand, Vorlagen, Bilder; Einträge fehlen, wenn ihr Flag in `nav` falsch ist (Bilder hängt wie heute an `nav.templates`); die Gruppe `admin` (Benutzer, Bereiche, Kontakt-Einstellungen, Layouts, Versand-Einstellungen, Corporate Design, Datenschutz mit den Pfaden `/admin/users` … `/admin/privacy`) gibt es nur bei `nav.admin`; „Versand“ trägt `badge: nav.bounces`.
  - `Sidebar` (statisches Markup): zwei `<nav>` mit `aria-label` „Hauptnavigation“ und „Verwaltung“ (die zweite nur für Admins); im Zustand `collapsed` steht jeder Name weiter im Markup (in `sr-only`), „Versand“ liest sich „Versand 3 Rückläufer“; die Icons sind `aria-hidden`; das `<aside>` trägt `data-state="collapsed"`.
- [ ] **Step 2: Tests laufen lassen,** erwartet FAIL.
- [ ] **Step 3: Implementieren.** Die Regeln für „aktuell“ aus `main-nav.tsx` übernehmen (Start `exact`, Kontakte `exact` ohne Suche). Breiten `w-[250px]` und `w-[68px]` mit `transition-[width]`; aktiver Eintrag `bg-brand-soft text-brand`; eingeklappt mit `Tooltip` je Eintrag und Punkt statt Zahl am Versand-Icon. `print:hidden`. Icons (Lucide): `LayoutDashboard`, `Users`, `Download`, `Building2`, `CalendarDays`, `Mail`, `FileText`, `Image`, `UserCog`, `Layers`, `SlidersHorizontal`, `LayoutTemplate`, `Send`, `Palette`, `ShieldCheck`; der Bauende darf je Eintrag ein passenderes wählen.
- [ ] **Step 4: Tests laufen lassen,** erwartet PASS.
- [ ] **Step 5: Commit** (`feat(ui): add collapsible sidebar`).

### Task 6: Obere Leiste (Orientierung, Theme-Menü, Benutzermenü)

**Files:**
- Create: `apps/web/src/components/frame/orientation.ts`, `top-bar.tsx`, `theme-menu.tsx`, `user-menu.tsx`
- Modify: `apps/web/src/components/language-switcher.tsx` (Aussehen: kompakte Pille), `de.ts`, `en.ts`
- Delete: `apps/web/src/components/sign-out-button.tsx` (Logik in `user-menu.tsx`, `sign-out.ts` bleibt)
- Test: `orientation.test.ts`, `theme-menu.test.tsx`

**Interfaces:**
- Consumes: `sidebarGroups` (Task 5), `ThemePreference`, `SIDEBAR_COOKIE`, `THEME_COOKIE`, `preferenceCookie` (Task 2), `requestSignOut` (`sign-out.ts`).
- Produces:
  - `orientation(groups: readonly SidebarGroup[], pathname: string): Readonly<{ groupKey: TranslationKey | null; entryKey: TranslationKey }> | null` (längster passender Pfad-Präfix; Start nur bei `/`; `groupKey` nur für `admin`)
  - `applyTheme(choice: ThemePreference, root: HTMLElement, secure: boolean): void` (setzt `document.cookie` und `data-theme`, entfernt es bei `system`)
  - `TopBar({ groups, sidebar, onToggleSidebar, userName })`, `ThemeMenu({ current })`, `UserMenu({ userName })`
  - neue Schlüssel: `frame.toggleSidebar` („Seitenleiste ein- oder ausklappen“), `frame.openMenu` („Menü öffnen“), `frame.theme` („Darstellung“), `frame.themeSystem` („System“), `frame.themeLight` („Hell“), `frame.themeDark` („Dunkel“), `frame.userMenu` („Benutzermenü“), englisch entsprechend.

- [ ] **Step 1: Tests schreiben.** `orientation`: `/admin/contact-settings` → Gruppe „Verwaltung“, Eintrag Kontakt-Einstellungen; `/occasions/abc/send` → keine Gruppe, Eintrag Anlässe; `/contacts/import/members` → Mitglieder importieren (nicht Kontakte); `/` → Start; `/login` → `null`. `ThemeMenu` (statisches Markup des geöffneten Menüs über einen Test-Schalter oder des Auslösers): der Knopf hat den Namen „Darstellung“; `applyTheme('dark', root, true)` setzt `root.dataset.theme = 'dark'` und schreibt das Cookie, `applyTheme('system', …)` entfernt das Attribut (mit einem minimalen Objekt statt DOM, `document.cookie` über eine Abhängigkeit oder `globalThis`-Stub).
- [ ] **Step 2: Tests laufen lassen,** erwartet FAIL.
- [ ] **Step 3: Implementieren.** Theme-Menü: React Aria `MenuTrigger` mit `Menu selectionMode="single"`, Icon `Sun`/`Moon`/`Monitor` je nach Wahl. Benutzermenü: Avatar mit Initialen aus dem Namen (`FrameInfo` um `userName: string` erweitern, falls noch nicht vorhanden: in `server/frame.ts` aus der Sitzung), Einträge Name (nicht bedienbar) und „Abmelden“ (Verhalten wie heute: pending bis hydriert, Fehler als `role="alert"`). Sidebar-Knopf: Icon `PanelLeft`, `aria-expanded`, setzt Cookie `sidebar` und den Zustand im Client.
- [ ] **Step 4: Tests laufen lassen,** erwartet PASS.
- [ ] **Step 5: Commit** (`feat(ui): add top bar with theme and user menus`).

### Task 7: Rahmen zusammensetzen, Schubfach, Verwaltungs-Layout

**Files:**
- Create: `apps/web/src/components/frame/mobile-drawer.tsx`, `apps/web/e2e/frame.e2e.ts`
- Modify: `apps/web/src/components/page-frame.tsx`, `apps/web/src/routes/__root.tsx`, `apps/web/src/routes/admin/route.tsx` (ohne `AdminNav`, ohne eigenen Rahmen), `apps/web/e2e/design.e2e.ts`, `apps/web/e2e/contacts.e2e.ts`

**Interfaces:**
- Consumes: `Sidebar`, `TopBar` (Tasks 5, 6), Root-Daten `theme`, `sidebar` (Task 2).
- Produces: `PageFrame({ children, frame, signedIn, sidebar, theme })`.

- [ ] **Step 1: E2E schreiben** (`frame.e2e.ts`, signierter Admin, `openPage`):
  - Sidebar einklappen, neu laden: das ausgelieferte HTML (`page.request.get`) enthält `data-state="collapsed"`; ausklappen, neu laden: `expanded`.
  - Theme „Dunkel“ wählen, neu laden: das ausgelieferte HTML hat `<html … data-theme="dark"`; „System“ wählen: kein `data-theme`.
  - Bei 375 px Breite (`setViewportSize`) ist keine Sidebar sichtbar; der Menüknopf öffnet das Schubfach (`role="dialog"`), Escape schließt es, der Fokus steht wieder auf dem Knopf; ein Klick auf „Kontakte“ schließt es und öffnet die Seite. Auch mit Cookie `sidebar=collapsed` erscheint im Schubfach die volle Beschriftung.
  - Die Landmarks „Hauptnavigation“ und „Verwaltung“ gibt es genau einmal.
- [ ] **Step 2: E2E laufen lassen,** erwartet FAIL (Befehl: `docs/agents/commands.md`, Projekt mit `frame.e2e.ts`).
- [ ] **Step 3: Implementieren.** Layout: `flex min-h-dvh bg-canvas text-fg`; Sidebar ab `lg` sichtbar, darunter `hidden`; Schubfach mit React Aria `ModalOverlay`/`Modal`/`Dialog` (Fokusfalle, Escape) und darin die Sidebar im Zustand `expanded`. Skip-Link und `StaleImportBanner` bleiben; der Hinweis steht oben im Inhaltsbereich. Ohne Anmeldung rendert `PageFrame` `PublicFrame` (Task 9). Den Test „the admin navigation marks only the current page“ in `design.e2e.ts` auf die Landmark „Verwaltung“ in der Sidebar umstellen; Selektoren in `contacts.e2e.ts` bleiben Rollen und Namen.
- [ ] **Step 4: E2E laufen lassen,** erwartet PASS; alle übrigen E2E-Dateien grün.
- [ ] **Step 5: Commit** (`feat(ui): assemble the new page frame`).

### Task 8: axe in hell und dunkel

**Files:**
- Modify: `apps/web/e2e/helpers/a11y.ts`

**Interfaces:**
- Produces: `expectNoA11yViolations(page, exclude?)` prüft zuerst mit `colorScheme: 'light'`, dann mit `'dark'` (`page.emulateMedia`) und stellt das Schema danach zurück; die Meldung nennt das Schema.

- [ ] **Step 1: Test umbauen:** die Fehlerliste wird pro Schema erhoben, `expect(found, \`axe violations (${scheme}) on ${page.url()}\`).toEqual([])`.
- [ ] **Step 2: Alle E2E laufen lassen.** Verstöße im Dunkelmodus werden in den Tokens behoben (Task 1 erneut grün halten), nicht pro Seite ausgenommen. Wird die Laufzeit des E2E-Laufs mehr als 25 % länger, prüft der Helfer dunkel nur, wenn `options.dark !== false`, und die Seiten der Stufen 2 bis 6 rufen ihn je Bereich einmal mit dunkel auf (Spec 7).
- [ ] **Step 3: Commit** (`test(e2e): check accessibility in dark mode`).

### Task 9: Öffentliche Seiten und Fehlerseiten

**Files:**
- Create: `apps/web/src/components/frame/public-frame.tsx`
- Modify: `apps/web/src/routes/login.tsx`, `login_.confirm.tsx`, `setup.tsx`, `unsubscribe.$token.tsx`, `apps/web/src/components/error-pages.tsx`, `components/unsubscribe/*`
- Test: `apps/web/src/components/frame/public-frame.test.tsx`, `apps/web/src/components/error-pages.test.tsx` (erweitern)

**Interfaces:**
- Produces: `PublicFrame({ children })`: Hintergrund `bg-canvas`, oben rechts Sprachwechsel und `ThemeMenu`, Inhalt als zentrierte `Card` (`max-w-md`), oben das Logo „Vereinsbote“ (Lucide `Send` in brandfarbener Kachel).

- [ ] **Step 1: Tests schreiben.** `PublicFrame` rendert keine `<nav>`, aber das Theme-Menü und den Sprachwechsel; die Fehlerseite rendert ohne Loader-Daten (kein `FrameInfo`, Theme `system`) in `PublicFrame` mit ihrem `<h1>`.
- [ ] **Step 2: Tests laufen lassen,** erwartet FAIL.
- [ ] **Step 3: Implementieren;** Formulare der Anmeldung und Einrichtung mit den Bausteinen (Feld, `SubmitButton` breit).
- [ ] **Step 4: Tests laufen lassen,** erwartet PASS; E2E `fundament.e2e.ts` (Einrichtung, Anmeldung) und die Abmeldung in `sending.e2e.ts` grün.
- [ ] **Step 5: Commit** (`feat(ui): restyle public and error pages`).

### Task 10: Beispielseiten Benutzer, Kontakte, Kontakt-Einstellungen

**Files:**
- Modify: `apps/web/src/routes/admin/users.tsx`, `components/admin/users-table.tsx`, `components/admin/invite-form.tsx`, `routes/contacts/index.tsx`, `components/contacts/contact-list.tsx`, `contact-search.tsx`, `contact-table.tsx`, `routes/admin/contact-settings.tsx`, `components/admin/contact-settings/*.tsx`

**Interfaces:**
- Consumes: Bausteine (Task 4).

- [ ] **Step 1: Umbauen nach dem Zielbild.** Jede Seite: `Page` (Kontakte `wide`), `PageHeader`, Abschnitte als `Card` mit `CardHeader`/`CardFooter`.
  - Benutzer: Tabelle in einer Karte („Benutzer und ihre Stufe je Bereich“), Status als `Badge`, Admin als `Checkbox`, „Sperren“ als `buttonClass('danger')` klein; „Benutzer einladen“ als zweite Karte, „Admin“ als `Switch`.
  - Kontakte: Tabs, Suche und Filter in einer Karte über der Tabelle; Filter im Raster `grid sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] items-end gap-3`; „Auskunft zu einem früheren Kontakt“ als Aktion im Seitenkopf; Status als `Badge`; Leerzustand als `EmptyState`.
  - Kontakt-Einstellungen: Karten „Bereiche“ und „Frist für alte Daten“ nebeneinander ab `lg`, darunter „Geschützte Felder“ (Matrix bleibt `Checkbox`) und „Zusatzfelder“ (`EmptyState`, wenn leer).
- [ ] **Step 2: Prüfen:** E2E `contacts.e2e.ts` und `fundament.e2e.ts` grün (axe hell und dunkel); im Browser hell, dunkel, eingeklappt und bei 375 px ansehen (`vp dev`), Abweichungen vom Mockup beheben.
- [ ] **Step 3: Commit** (`feat(ui): restyle users and contact pages`).

### Task 11: Doku und Changeset für Stufe 1

**Files:**
- Modify: `docs/agents/frontend.md` (Abschnitt „Design system“: Tokens, `components/ui`, Regel Schalter/Checkbox, Papierfarben, Palette-Guard, Cookies `theme` und `sidebar`), `AGENTS.md` (Golden rule: nur Tokens, Bausteine aus `components/ui`), `CONTRIBUTING.md` (Dark Mode lokal prüfen), `README.md` (ein Satz: hell und dunkel), `docs/superpowers/plans/2026-11-23-vereinsbote-00-fahrplan.md` (Zeile Teilplan 9 mit Stand), `apps/docs/src/content/docs/handbook/start-page.md` und `en/handbook/start-page.md` (Abschnitt „Oberfläche“: Sidebar ein- und ausklappen, Darstellung System/Hell/Dunkel, Benutzermenü mit Abmelden), `handbook/administration.md`, `handbook/design.md` und englisch (Navigation: „Verwaltung“ in der Seitenleiste, „Versand-Einstellungen“, „Corporate Design“)
- Create: `.changeset/<name>.md` (`'web': minor`, „New interface: sidebar, dark mode, restyled public pages and contact pages“)

- [ ] **Step 1: Schreiben.** Abweichung von Spec 4 festhalten: Die App hat keine Cookie-Liste in den Datenschutz-Vorlagen (auch `locale` und die Sitzung stehen dort nicht); die beiden neuen Cookies kommen deshalb in `docs/agents/frontend.md` und ins Handbuch, nicht in `packages/privacy`.
- [ ] **Step 2: Prüfen:** `vp check`, `vp test`, `vp run --filter docs build`.
- [ ] **Step 3: PR über `commit-and-pr`.**

---

## Stufen 2 bis 6: Seiten bereichsweise umstellen

Jede Stufe folgt demselben Muster, mit den Bausteinen aus Task 4 und ohne Verhaltensänderung:

1. Jede Route bekommt `Page` und `PageHeader`; jeder Abschnitt wird eine `Card`; Formulare stehen in einer Karte mit den Knöpfen im `CardFooter`.
2. Einzelne Ja/Nein-Einstellungen werden `Switch`, Auswahl, Filter und Matrizen `Checkbox`; Zustände werden `Badge`, Hinweise `Notice`, leere Listen `EmptyState`.
3. Klassen aus `components/styles.ts` werden durch die Bausteine ersetzt, wo die Seite sie nutzt.
4. Prüfen: die E2E-Datei des Bereichs grün (axe hell und dunkel); im Browser hell, dunkel, eingeklappt, 375 px; dann Changeset (`patch`) und PR über `commit-and-pr`.

### Task 12 (PR 2, #181): Verwaltung

Routen `admin/areas.tsx`, `admin/layouts/index.tsx`, `admin/layouts/$layoutId.tsx`, `admin/sending/*` (Übersicht, Verbindung, Absender, neu), `admin/brand.tsx`, `admin/privacy.tsx`; Komponenten `components/admin/{areas-table,create-area-form,layouts/*,sending/*,brand/*}.tsx`, `components/privacy/*` (nur Verwaltungsteile). CD: je Abschnitt (Farben, Schriften, Logos, Fußzeile) eine Karte, die Vorschau der Mail rechts als Papierfläche (`bg-paper`). E2E: `design.e2e.ts`, `sending.e2e.ts` (Verwaltungsteil), `privacy.e2e.ts`.

### Task 13 (PR 3, #182): Startseite und Versandübersicht

Routen `index.tsx`, `sending/index.tsx` (`wide`), `sending/waves.$waveId.tsx` (`wide`); Komponenten `components/dashboard/*`, `components/sending/*`. Startseite: Bereiche und Betrieb als Karten in einem Raster (`lg:grid-cols-2`), Kennzahlen mit Lucide-Icon in der Kartenecke wie im Mockup A. E2E: `automatic.e2e.ts`, `sending.e2e.ts`.

### Task 14 (PR 4, #183): Kontakte

Routen `contacts/$contactId.tsx`, `contacts/new.tsx`, `contacts/import/members.tsx`, `contacts/import/partners.tsx`, `contacts/orphans.tsx` (`wide`); Komponenten `components/contacts/{contact-details,partner-form,tag-field,bounce-section,suppression-panel,delete-partner-dialog}.tsx`, `components/contacts/import/*`. Import: die Schritte als Karten mit Schrittanzeige oben. E2E: `contacts.e2e.ts`.

### Task 15 (PR 5, #184): Anlässe

Routen `occasions/index.tsx`, `occasions/new.tsx`, `occasions/$occasionId.tsx`, `occasions/$occasionId_.send.tsx`, `occasions/$occasionId_.invoices.tsx`; Komponenten `components/occasions/*`, `components/invoices/*`. `active-switch.tsx` wird der Baustein `Switch`. Dialoge (`ModalOverlay`) mit `bg-overlay` und Karte als Dialog. E2E: `automatic.e2e.ts`, `invoices.e2e.ts`, `sending.e2e.ts`.

### Task 16 (PR 6, #185): Vorlagen, Bilder, Editor-Umgebung

Routen `templates/index.tsx`, `templates/new.tsx`, `templates/$templateId.tsx` (`wide`), `images.tsx`; Komponenten `components/templates/*`, `components/images/*`, `components/editor/*` (ohne den Inhalt der Mail), `components/html-import/*`, `components/preview/*`. Der Editor behält sein Layout mit voller Höhe; Werkzeugleisten, Blockliste, Einstellungen und Befunde folgen dem Theme; bearbeitbare Flächen (`.ProseMirror`-Hülle), Mail-Vorschau und HTML-Import-Vorschau sind Papierflächen (`bg-paper text-paper-fg`, Rand `border-line`), auch im Dunkelmodus. E2E: `templates.e2e.ts`, `design.e2e.ts`; der vorhandene `exclude` für das Vorschau-Frame bleibt.

---

## Stufe 7 (PR 7, #186): Datenschutzseite, Aufräumen, Screenshots

### Task 17: Aufräumen und Abschluss

**Files:**
- Modify: `components/privacy/privacy-document.tsx` und Datenschutz-Route (Karten, Druck), `components/icons.tsx` (nur noch, was Lucide nicht hat), alle Nutzer von `components/styles.ts`
- Delete: `apps/web/src/components/styles.ts`
- Test: `apps/web/src/theme/palette-guard.test.ts` (erweitern)

- [ ] **Step 1: Test erweitern:** der Guard schlägt auch fehl, wenn eine Datei `@/components/styles` importiert.
- [ ] **Step 2: Test laufen lassen,** erwartet FAIL mit den restlichen Nutzern.
- [ ] **Step 3: Letzte Nutzer auf Bausteine umstellen, `styles.ts` löschen.** Was keine eigene Komponente geworden ist (Klassenlisten für Textfeld, Select samt Popover und Option, Datum und Zeit, Segmentknöpfe, Links, Tabellen), zieht nach `components/ui/field.ts` bzw. `components/ui/table.ts`. Dann die Datenschutzseite mit Karten; Druckansicht im Dunkelmodus prüfen (Chrome „Drucken“-Vorschau: hell, ohne Rahmen, Tabellen in Seitenbreite).
- [ ] **Step 4: Test laufen lassen,** erwartet PASS; `vp check`, `vp test`, alle E2E.
- [ ] **Step 5: Screenshots und Doku:** `vp run --filter web screenshots` (beide Sprachen, hell), die neuen PNGs in `apps/docs/src/assets/screenshots/` durchsehen; Handbuchtexte, die Navigation oder Knöpfe beschreiben, angleichen (beide Sprachen); `docs/agents/frontend.md` (Stand ohne `styles.ts`); Fahrplan: Teilplan 9 erledigt. Changeset (`patch`), PR über `commit-and-pr`.
