// Quick Translate: Google Translate in a top bar dropdown, opened with a
// click or a shortcut that also translates the selected text.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {AUTO, LANGUAGES, languageName, buildRequest, parseResponse, webUrl, swapped} from './lib/translate.js';

// Wait for a pause in typing before asking Google.
const TYPING_PAUSE_MS = 600;
const SETTINGS_PAUSE_MS = 50;
const TIMEOUT_SECONDS = 15;
const VERTICAL = {orientation: Clutter.Orientation.VERTICAL};

// A label that wraps instead of ellipsizing.
function wrap(clutterText) {
    clutterText.line_wrap = true;
    clutterText.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    clutterText.ellipsize = Pango.EllipsizeMode.NONE;
}

function iconButton(iconName, accessibleName, styleClass = 'qt-link') {
    return new St.Button({
        child: new St.Icon({icon_name: iconName, icon_size: 16}),
        style_class: styleClass,
        accessible_name: accessibleName,
        can_focus: true,
        y_align: Clutter.ActorAlign.CENTER,
    });
}

const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    _init(extension, settings) {
        super._init(0.0, 'Quick Translate');
        this._extension = extension;
        this._settings = settings;
        this._session = new Soup.Session({timeout: TIMEOUT_SECONDS});
        this._cancellable = null;
        this._pauseId = 0;
        this._focusId = 0;
        this._detected = null;
        this._pickerFor = null;

        this.add_child(new St.Icon({icon_name: 'preferences-desktop-locale-symbolic', style_class: 'system-status-icon'}));
        this._buildPopup();
        this._syncLanguages();

        this._settingsId = settings.connect('changed', () => {
            this._syncLanguages();
            this._translateAfter(SETTINGS_PAUSE_MS);
        });
        // The menu manager gives the focus to the menu once it is open, after
        // this handler: take it back for the entry when idle.
        this._menuId = this.menu.connect('open-state-changed', (_menu, open) => {
            if (!open) {
                this._hidePicker();
                return;
            }
            this._clearFocus();
            this._focusId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._focusId = 0;
                this._entry.grab_key_focus();
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    destroy() {
        this._clearPause();
        this._clearFocus();
        this._cancellable?.cancel();
        this._cancellable = null;
        this._settings.disconnect(this._settingsId);
        this.menu.disconnect(this._menuId);
        this._filter.clutter_text.disconnect(this._filterChangedId);
        this._filter.clutter_text.disconnect(this._filterActivateId);
        this._session.abort();
        this._session = null;
        super.destroy();
    }

    // The shortcut: open the dropdown, with the selected text in it if asked;
    // close it if it is open.
    toggle(withSelection) {
        if (this.menu.isOpen) {
            this.menu.close();
            return;
        }
        this.menu.open();
        if (!withSelection)
            return;
        St.Clipboard.get_default().get_text(St.ClipboardType.PRIMARY, (_clipboard, text) => {
            text = text?.trim();
            if (text && this._session) {
                this._entry.text = text;
                this._translateNow();
            }
        });
    }

    _buildPopup() {
        const item = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        const popup = new St.BoxLayout({...VERTICAL, style_class: 'qt-popup', x_expand: true});
        item.add_child(popup);
        this.menu.addMenuItem(item);

        const header = new St.BoxLayout({...VERTICAL, style_class: 'qt-header'});
        header.add_child(new St.Label({text: 'Translate', style_class: 'qt-title'}));
        header.add_child(new St.Label({text: 'With Google Translate', style_class: 'qt-subtitle'}));
        popup.add_child(header);

        // Languages: from, swap, to.
        const languages = new St.BoxLayout({style_class: 'qt-languages'});
        this._sourceButton = this._languageButton('source');
        this._swapButton = iconButton('object-flip-horizontal-symbolic', 'Swap languages', 'qt-swap');
        this._swapButton.connect('clicked', () => this._swap());
        this._targetButton = this._languageButton('target');
        languages.add_child(this._sourceButton);
        languages.add_child(this._swapButton);
        languages.add_child(this._targetButton);
        popup.add_child(languages);
        popup.add_child(this._buildPicker());

        // The text to translate: Enter translates now, Shift+Enter is a new line.
        this._entry = new St.Entry({style_class: 'qt-input', hint_text: 'Type or paste text', can_focus: true, x_expand: true});
        const input = this._entry.clutter_text;
        input.single_line_mode = false;
        input.activatable = false;
        wrap(input);
        input.connect('text-changed', () => this._translateAfter(TYPING_PAUSE_MS));
        input.connect('key-press-event', (_actor, event) => {
            const key = event.get_key_symbol();
            const shift = event.get_state() & Clutter.ModifierType.SHIFT_MASK;
            if (key !== Clutter.KEY_Return && key !== Clutter.KEY_KP_Enter)
                return Clutter.EVENT_PROPAGATE;
            if (shift) {
                // Since GNOME 51, Clutter.Text does not insert the new line itself.
                input.delete_selection();
                input.insert_unichar('\n');
            } else {
                this._translateNow();
            }
            return Clutter.EVENT_STOP;
        });
        this._entry.set_secondary_icon(new St.Icon({icon_name: 'edit-clear-symbolic', icon_size: 16}));
        this._entry.connect('secondary-icon-clicked', () => {
            this._entry.text = '';
            this._entry.grab_key_focus();
        });
        popup.add_child(this._entry);

        // The translation, and what happened to it; hidden while both are empty.
        const result = this._result = new St.BoxLayout({...VERTICAL, style_class: 'qt-result'});
        const outputBox = new St.BoxLayout({...VERTICAL});
        this._output = new St.Label({text: '', style_class: 'qt-output'});
        wrap(this._output.clutter_text);
        outputBox.add_child(this._output);
        result.add_child(new St.ScrollView({
            style_class: 'qt-output-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            child: outputBox,
        }));
        this._status = new St.Label({text: '', style_class: 'qt-caption'});
        wrap(this._status.clutter_text);
        result.add_child(this._status);
        popup.add_child(result);

        // Footer: the website, copy, preferences.
        const footer = new St.BoxLayout({style_class: 'qt-footer'});
        const web = new St.Button({
            label: 'Open in Google Translate',
            style_class: 'qt-link',
            can_focus: true,
            x_expand: true,
            x_align: Clutter.ActorAlign.START,
        });
        web.connect('clicked', () => {
            this.menu.close();
            const uri = webUrl(this._entry.text.trim(), ...this._languages());
            Gio.AppInfo.launch_default_for_uri(uri, global.create_app_launch_context(0, -1));
        });
        footer.add_child(web);
        this._copyButton = iconButton('edit-copy-symbolic', 'Copy the translation');
        this._copyButton.connect('clicked', () => {
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._output.text);
            this._status.text = 'Translation copied';
        });
        footer.add_child(this._copyButton);
        const prefs = iconButton('emblem-system-symbolic', 'Preferences');
        prefs.connect('clicked', () => {
            this.menu.close();
            this._extension.openPreferences();
        });
        footer.add_child(prefs);
        popup.add_child(footer);
        this._showResult('', '');
    }

    _languageButton(which) {
        const button = new St.Button({style_class: 'qt-language', can_focus: true, x_expand: true});
        button.connect('clicked', () => this._togglePicker(which));
        return button;
    }

    // The language list, with a search entry; hidden until a language
    // button is clicked.
    _buildPicker() {
        this._picker = new St.BoxLayout({...VERTICAL, style_class: 'qt-picker', visible: false});
        this._filter = new St.Entry({hint_text: 'Search languages', can_focus: true, x_expand: true});
        this._filterChangedId = this._filter.clutter_text.connect('text-changed', () => this._filterPicker());
        // Enter picks the first match.
        this._filterActivateId = this._filter.clutter_text.connect('activate', () => {
            const first = this._pickerItems.find(it => it.button.visible);
            if (first)
                this._pick(first.code);
        });
        this._picker.add_child(this._filter);

        const list = new St.BoxLayout({...VERTICAL});
        this._pickerItems = [[AUTO, languageName(AUTO)], ...LANGUAGES].map(([code, name]) => {
            const button = new St.Button({
                child: new St.Label({text: name, x_expand: true, x_align: Clutter.ActorAlign.START}),
                style_class: 'qt-picker-item',
                can_focus: true,
                x_expand: true,
            });
            button.connect('clicked', () => this._pick(code));
            list.add_child(button);
            return {code, name: name.toLowerCase(), button};
        });
        this._picker.add_child(new St.ScrollView({
            style_class: 'qt-picker-list',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            child: list,
        }));
        return this._picker;
    }

    _togglePicker(which) {
        if (this._picker.visible && this._pickerFor === which) {
            this._hidePicker();
            this._entry.grab_key_focus();
            return;
        }
        this._pickerFor = which;
        const current = this._settings.get_string(`${which}-language`);
        for (const it of this._pickerItems)
            it.button.checked = it.code === current;
        this._sourceButton.checked = which === 'source';
        this._targetButton.checked = which === 'target';
        this._filter.text = '';
        this._filterPicker();
        this._picker.visible = true;
        this._filter.grab_key_focus();
    }

    _filterPicker() {
        const search = this._filter.text.trim().toLowerCase();
        for (const it of this._pickerItems) {
            // Only the source can be detected.
            const allowed = it.code !== AUTO || this._pickerFor === 'source';
            it.button.visible = allowed && (!search || it.name.includes(search) || it.code.toLowerCase() === search);
        }
    }

    _pick(code) {
        this._settings.set_string(`${this._pickerFor}-language`, code);
        this._hidePicker();
        this._entry.grab_key_focus();
    }

    _hidePicker() {
        this._picker.visible = false;
        this._pickerFor = null;
        this._sourceButton.checked = false;
        this._targetButton.checked = false;
    }

    _languages() {
        return [this._settings.get_string('source-language'), this._settings.get_string('target-language')];
    }

    _syncLanguages() {
        const [from, to] = this._languages();
        this._sourceButton.label = languageName(from);
        this._targetButton.label = languageName(to);
        this._syncSwap();
    }

    // Swapping from auto needs the language Google detected.
    _syncSwap() {
        const [from] = this._languages();
        this._swapButton.reactive = from !== AUTO || this._detected !== null;
    }

    _swap() {
        const next = swapped(...this._languages(), this._detected, this._entry.text, this._output.text);
        if (!next)
            return;
        this._entry.text = next.input;
        this._settings.set_string('source-language', next.from);
        this._settings.set_string('target-language', next.to);
    }

    _showResult(output, status) {
        this._output.text = output;
        this._output.visible = output !== '';
        this._status.text = status;
        this._result.visible = output !== '' || status !== '';
        this._copyButton.reactive = output !== '';
    }

    _clearFocus() {
        if (this._focusId)
            GLib.source_remove(this._focusId);
        this._focusId = 0;
    }

    _clearPause() {
        if (this._pauseId)
            GLib.source_remove(this._pauseId);
        this._pauseId = 0;
    }

    _translateAfter(ms) {
        this._clearPause();
        this._pauseId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
            this._pauseId = 0;
            this._translateNow();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _translateNow() {
        this._clearPause();
        this._cancellable?.cancel();
        this._cancellable = null;
        const text = this._entry.text.trim();
        if (!text) {
            this._detected = null;
            this._showResult('', '');
            this._syncSwap();
            return;
        }
        const [from, to] = this._languages();
        const cancellable = this._cancellable = new Gio.Cancellable();
        this._status.text = 'Translating…';
        this._result.visible = true;
        try {
            const {text: output, detected} = await this._request(text, from, to, cancellable);
            // A newer request, or the extension was disabled meanwhile.
            if (cancellable !== this._cancellable)
                return;
            this._detected = detected;
            this._showResult(output, from === AUTO && detected ? `Detected: ${languageName(detected)}` : '');
        } catch (e) {
            if (cancellable !== this._cancellable || e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                return;
            this._detected = null;
            this._showResult('', e.message);
        }
        this._cancellable = null;
        this._syncSwap();
    }

    async _request(text, from, to, cancellable) {
        const {url, body} = buildRequest(text, from, to);
        const message = Soup.Message.new('POST', url);
        message.set_request_body_from_bytes('application/x-www-form-urlencoded',
            new GLib.Bytes(new TextEncoder().encode(body)));
        const bytes = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
        const status = message.get_status();
        if (status === 429)
            throw new Error('Google is limiting requests: try again in a moment');
        if (status !== Soup.Status.OK)
            throw new Error(`Translation failed: HTTP ${status} ${message.get_reason_phrase() ?? ''}`.trim());
        try {
            return parseResponse(new TextDecoder().decode(bytes.get_data()));
        } catch {
            throw new Error('Unexpected answer from Google Translate');
        }
    }
});

export default class QuickTranslateExtension extends Extension {
    enable() {
        Gio._promisify(Soup.Session.prototype, 'send_and_read_async');
        this._settings = this.getSettings();
        this._indicator = new Indicator(this, this._settings);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        Main.wm.addKeybinding('shortcut', this._settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._indicator.toggle(this._settings.get_boolean('translate-selection')));
    }

    disable() {
        Main.wm.removeKeybinding('shortcut');
        this._indicator?.destroy();
        this._indicator = null;
        this._settings = null;
    }
}
