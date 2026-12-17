// Preferences: the languages, and the shortcut that opens the dropdown.
//
// SPDX-License-Identifier: GPL-2.0-or-later

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {AUTO, LANGUAGES, languageName} from './lib/translate.js';

// A searchable drop-down row for a language key.
function languageRow(settings, key, title, codes) {
    const row = new Adw.ComboRow({
        title,
        model: Gtk.StringList.new(codes.map(languageName)),
        enable_search: true,
        expression: new Gtk.PropertyExpression(Gtk.StringObject, null, 'string'),
    });
    const sync = () => {
        row.selected = Math.max(0, codes.indexOf(settings.get_string(key)));
    };
    sync();
    settings.connect(`changed::${key}`, sync);
    row.connect('notify::selected', () => settings.set_string(key, codes[row.selected]));
    return row;
}

// The shortcut as text, as GTK writes it (<Super><Alt>t); empty turns it off.
function shortcutRow(settings) {
    const row = new Adw.EntryRow({title: 'Shortcut', show_apply_button: true});
    const sync = () => {
        row.text = settings.get_strv('shortcut')[0] ?? '';
        row.remove_css_class('error');
    };
    sync();
    settings.connect('changed::shortcut', sync);
    row.connect('apply', () => {
        const text = row.text.trim();
        if (!text) {
            settings.set_strv('shortcut', []);
            return;
        }
        const [ok, key, mods] = Gtk.accelerator_parse(text);
        if (!ok || !key) {
            row.add_css_class('error');
            return;
        }
        settings.set_strv('shortcut', [Gtk.accelerator_name(key, mods)]);
    });
    return row;
}

export default class QuickTranslatePrefs extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window._settings = settings;

        const page = new Adw.PreferencesPage();
        window.add(page);

        const languages = new Adw.PreferencesGroup({
            title: 'Languages',
            description: 'Also set from the dropdown, which keeps the last ones used',
        });
        page.add(languages);
        const codes = LANGUAGES.map(([code]) => code);
        languages.add(languageRow(settings, 'source-language', 'From', [AUTO, ...codes]));
        languages.add(languageRow(settings, 'target-language', 'To', codes));

        const shortcut = new Adw.PreferencesGroup({
            title: 'Shortcut',
            description: 'Opens the dropdown from anywhere. None is set by default: type one such as &lt;Super&gt;&lt;Alt&gt;t, then press Enter; leave it empty to turn it off',
        });
        page.add(shortcut);
        shortcut.add(shortcutRow(settings));
        const selection = new Adw.SwitchRow({
            title: 'Translate the selected text',
            subtitle: 'When the shortcut opens the dropdown',
        });
        settings.bind('translate-selection', selection, 'active', Gio.SettingsBindFlags.DEFAULT);
        shortcut.add(selection);

        const privacy = new Adw.PreferencesGroup({
            title: 'Privacy',
            description: 'The text you translate is sent to Google Translate, through its free web endpoint. This extension is not affiliated with Google.',
        });
        page.add(privacy);
    }
}
