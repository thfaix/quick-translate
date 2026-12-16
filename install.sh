#!/bin/sh
# Link src/ into the GNOME extensions folder, compile the settings schema and
# enable the extension. Run it again after a pull that changes the schema.
set -eu
uuid=quick-translate@thfaix.github.io
src="$(cd "$(dirname "$0")" && pwd)/src"
dir="$HOME/.local/share/gnome-shell/extensions"
mkdir -p "$dir"
ln -sfn "$src" "$dir/$uuid"
glib-compile-schemas "$src/schemas"

# On Wayland the running shell does not know a new extension until the next
# login, so `gnome-extensions enable` fails: add it to the enabled list instead.
if ! gnome-extensions enable "$uuid" 2>/dev/null; then
    list=$(gsettings get org.gnome.shell enabled-extensions)
    case "$list" in
        *"'$uuid'"*) ;;
        "@as []"|"[]") gsettings set org.gnome.shell enabled-extensions "['$uuid']" ;;
        *) gsettings set org.gnome.shell enabled-extensions "${list%]}, '$uuid']" ;;
    esac
fi
echo "Installed $uuid. On Wayland, log out and back in to load it."
