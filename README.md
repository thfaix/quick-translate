# Quick Translate

A GNOME Shell top bar indicator that translates text with Google Translate:
type or paste in its dropdown, or select text anywhere and press a shortcut
you set to translate it.

<img width="420" alt="The dropdown: language buttons with a swap between them, the text box, and links to Google Translate, copy and preferences" src="assets/screenshot-dropdown.png" />

## Features

- **Top bar dropdown** with the languages (from, swap, to), the text to
  translate and its translation.
- **Translates as you type**, after a short pause; `Enter` translates at
  once, `Shift+Enter` starts a new line.
- **Detects the language** of the text, and shows which one it found.
- **Searchable language list**: click a language and type to filter it,
  `Enter` picks the first match. The dropdown keeps the last languages used.
- **Swap** the languages and the texts in one click, even from a detected
  language.
- **Shortcut** that opens the dropdown with the selected text already
  translated. None is set by default: choose one in the preferences.
- **Copy** the translation, or **open it on the Google Translate website**.

## Requirements

- GNOME Shell 48, 49, 50 or 51.
- A network connection to `translate.googleapis.com`.

## Install

### From source

The extension source lives in `src/`. `install.sh` links that folder into the
GNOME extensions folder, compiles the settings schema and enables the
extension:

```sh
git clone https://github.com/thfaix/quick-translate.git
cd quick-translate
./install.sh
```

The compiled schema is a gitignored build artifact, so run `./install.sh`
again after a pull that changes the settings; otherwise the extension fails to
start with `GSettings key … not found in schema`.

On Wayland a newly installed extension only loads after you log out and back
in. On X11 you can reload the shell with `Alt+F2`, then `r`, then Enter.

### Uninstall

```sh
gnome-extensions disable quick-translate@thfaix.github.io
rm ~/.local/share/gnome-shell/extensions/quick-translate@thfaix.github.io
```

## Configuration

Open the preferences from the dropdown (the cog button) or with:

```sh
gnome-extensions prefs quick-translate@thfaix.github.io
```

| Option | Choices | Default |
|---|---|---|
| From | Detect language, or any Google Translate language | Detect language |
| To | any Google Translate language | English |
| Shortcut | a GTK accelerator, such as `<Super><Alt>t`; empty turns it off | none |
| Translate the selected text | on / off | on |

The languages chosen in the dropdown are saved to the same settings.

There is no default shortcut: the extensions.gnome.org review guidelines do
not allow one that reads the selection, so you pick your own.

## How it works

The extension sends the text to the free endpoint Google's own web widgets
use, `translate.googleapis.com/translate_a/single` with `client=gtx`: no API
key or account is needed. The text goes in the body of a POST request, so long
texts fit.

### Known limits

- The endpoint is undocumented and comes with no service guarantee: Google can
  change or limit it at any time. When it answers with HTTP 429, the dropdown
  says so; wait a moment and try again.
- On Wayland, the selected text comes from the primary selection, which some
  applications do not set.

## Privacy

Everything you translate is sent to Google. Do not translate what you would
not paste into the Google Translate website. The extension keeps no history.

The extension touches the clipboard only when you ask it to: your shortcut
reads the selected text (the primary selection), and the copy button writes the
translation to the clipboard.

## Development

```sh
gjs -m tests/test-translate.js
```

The tests cover the request, the parsing of Google's answer, the language
names, the website link and the swap; they need no GNOME Shell session and no
network.

## Credits

- Panel and popup design after
  [Wellbeing Screen Time Monitor](https://github.com/thfaix/wellbeing-screen-time).

## License

Released under the GNU General Public License, version 2 or later (GPL-2.0-or-later). See `LICENSE` for the full text.

## Disclaimer

This is an unofficial, community project. It is not affiliated with or endorsed by Google, the GNOME Project or the GNOME Foundation. Google Translate is a trademark of Google LLC.
