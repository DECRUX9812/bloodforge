# Bloodforge

**Bloodforge** is a Windows 11 taskbar, Start menu and Alt+Tab replacement written in the [Blood](https://blood-lang.org/) programming language (Blood 0.0.20). It is a native desktop app — Win32 + Direct3D 12 + DirectWrite through Blood's `pkg/ui` — with no Electron, no web view and no runtime. Windows 11, reforged.

![Bloodforge Start menu](app/screenshots/start.png)

## Download the app

Prebuilt Windows executable on the Releases page:

- **Windows x86-64**: `bloodforge.exe` — a single ~1.6 MB executable. Double-click to run; no installer, no dependencies.
- **Source**: `bloodforge-app-source-0.2.0.tar.gz` (the `app/` package).
- Checksums: `SHA256SUMS.txt`.

Settings are stored in `%APPDATA%\Bloodforge\settings.ini`.

## What it does

- **Top bar** — always-on-top, non-activating 48 px bar: Bloodforge mark, active window title, a centre pill with clock, date, now-playing track and timer, live CPU / memory / battery readouts, and Widgets, Settings and Start buttons.
- **Start menu** — tap `Win` or click Start. Search filters installed Start Menu shortcuts plus built-ins (Notepad, Calculator, Paint, File Explorer, Terminal, Task Manager, Control Panel, Registry Editor, Microsoft Edge); `Enter` launches the selected app, `Esc` closes. Launches go through `ShellExecuteW`.
- **Alt+Tab switcher** — hold `Alt` and tap `Tab` (or `Shift+Tab`) to cycle open windows; release `Alt` or press `Enter` to switch; `Esc` cancels; arrow keys also move the selection. Windows are enumerated with `EnumWindows`, filtering cloaked, tool, owned and own-process windows; switching activates the target with `SetForegroundWindow` (with the `AttachThreadInput` fallback).
- **Widgets panel** — Clock (live time, date, uptime), System (CPU / memory / battery meters), Calendar (month grid with today highlighted) and Notes.
- **Now panel** — media controls (real media keys), timer, messages, login codes with Copy to clipboard, meetings, files and headphones.
- **Settings** — Dark / Light theme, six accent colours (or the system accent from the registry), hide the Windows taskbar while Bloodforge runs (restored on exit), shortcut reference, Lock PC and Quit.
- **Real Win32 integration** — low-level keyboard hook (`WH_KEYBOARD_LL`) for the Win key tap and Alt+Tab, window enumeration, Start Menu scanning (`.lnk` / `.url`, user and common), `GetSystemTimes` / `GlobalMemoryStatusEx` / `GetSystemPowerStatus`, clipboard, media keys, taskbar show/hide, `LockWorkStation`, accent colour and font detection (Segoe UI / Cascadia Mono on Windows, Noto Sans / DejaVu Sans Mono under Wine).

## Screenshots

| | |
|---|---|
| ![Bar](app/screenshots/bar.png) | ![Start](app/screenshots/start.png) |
| Top bar | Start menu |
| ![Alt+Tab switcher](app/screenshots/switcher.png) | ![Widgets](app/screenshots/widgets.png) |
| Alt+Tab switcher | Widgets panel |
| ![Now](app/screenshots/now.png) | ![Settings](app/screenshots/settings.png) |
| Now panel | Settings |
| ![Light theme](app/screenshots/light.png) | |
| Light theme | |

## Build

Requirements: Blood 0.0.20 (`~/.blood/bin/blood`), Clang 19 (`clang-19`), and the Windows SDK import libraries (`LIB`).

Cross-compile from Linux (with the Windows SDK libraries from `xwin`):

```sh
export PATH="$HOME/.blood/bin:$PATH"
export BLOOD_CC=clang-19
export LIB=/path/to/windows-sdk/lib
cd app
blood check
blood test
blood build bloodforge.app.main --target x86_64-pc-windows-msvc -o bloodforge.exe
```

On Windows, build with the MSVC/Clang toolchain and the Windows SDK installed:

```sh
cd app
blood build bloodforge.app.main -o bloodforge.exe
```

## Architecture

```
app/
  package.blood      Package manifest: deps ui + ui.app, FFI link to win/forge_win.c
  main.blood         AppState, Msg, handle_msg, shell (6 FloatingPanel windows), Runner loop
  win.blood          extern service Forge + typed helpers (clock, stats, apps, windows, clipboard, settings)
  theme.blood        Pal, pal(theme, accent), swatches, text/box/card/button styles, font faces
  logic.blood        Pure logic: clock/date/uptime, calendar math, app filter, playlist, settings parse/format
  logic_tests.blood  7 native tests
  ui_bar.blood       Top bar
  ui_start.blood     Start menu
  ui_switcher.blood  Alt+Tab switcher
  ui_widgets.blood   Widgets panel (Clock / System / Calendar / Notes)
  ui_now.blood       Now panel (media, timer, messages, codes, meetings, files, headphones)
  ui_settings.blood  Settings panel
  win/forge_win.c    Win32 C helper: keyboard hook, window enumeration, app scanning, launch, stats,
                     clock, clipboard, media keys, taskbar show/hide, settings ini, accent, fonts
  screenshots/       Captures from the Wine 11 + Xvfb test run
```

The app is a Blood `pkg/ui` application: `main.blood` declares six `FloatingPanel` windows (Bar, Start, Switcher, Widgets, Now, Settings) in `shell`, and `visible` toggles map to `ShowWindow` on the native side. The bar is `NonActivating` and always visible; the other panels are `Activating` and open on demand. `win/forge_win.c` is compiled into the executable and exposed through the `Forge` extern service.

## Tests

```sh
cd app
blood test        # 7 logic tests: clock/date formatting, calendar math, app filter, text truncation, settings round-trip, playlist
blood check
```

The app was verified end to end under Wine 11 + Xvfb (openbox): bar rendering, Start open/search/launch, Start hiding after launch, Win key tap toggling Start, Alt+Tab cycling and switching windows, Widgets, Now, Settings, theme/accent/taskbar persistence across restarts, and Quit.

## Landing page (earlier work)

The repository also contains the Bloodforge landing page from the first pass — a Blood HTTP server (`server/`) and a Blood WebAssembly client (`client/`, `core/`, `web/`, `media/`, `tools/`), built with `./build.sh`. That is the website, not the app; the desktop app lives in `app/`.
