#!/bin/bash
set -eu
root=$(mktemp -d)
trap 'rm -rf --one-file-system "$root" || true' EXIT
export HOME="$root" XDG_RUNTIME_DIR="$root/run" XDG_DATA_HOME="$root/data" XDG_CONFIG_HOME="$root/config" XDG_CACHE_HOME="$root/cache" XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=GNOME
unset DISPLAY WAYLAND_DISPLAY
unset GNOME_SHELL_SESSION_MODE
mkdir -p "$HOME/Desktop"
dest="$XDG_DATA_HOME/gnome-shell/extensions/workspace-drag@local"
mkdir -p "$dest" "$XDG_RUNTIME_DIR"
cp -r metadata.json extension.js schemas "$dest/"
glib-compile-schemas --strict "$dest/schemas"
cat test.inc >> "$dest/extension.js"
sed -i '/this.settings = this.getSettings();/a\        runTest(this);' "$dest/extension.js"
dbus-run-session -- bash -ec '
gsettings set org.gnome.shell enabled-extensions "[\"workspace-drag@local\"]"
gsettings set org.gnome.shell welcome-dialog-last-shown-version ""99.0""
gsettings set org.gnome.mutter dynamic-workspaces true
gsettings set org.gnome.desktop.wm.preferences num-workspaces 3
export LIBGL_ALWAYS_SOFTWARE=1
gnome-shell --headless --no-x11 --wayland-display=wayland-test --virtual-monitor 1280x720 >"$HOME/log" 2>&1 &
pid=$!
sleep 2
WAYLAND_DISPLAY=wayland-test /usr/bin/python3 - << "PYGTK" &
import gi
gi.require_version("Gtk", "3.0")
from gi.repository import Gtk
windows = [Gtk.Window(title=name) for name in ("Already minimized", "Gesture test")]
for window in windows:
    window.set_default_size(660, 440)
    window.show_all()
Gtk.main()
PYGTK
trap "kill $pid 2>/dev/null || true" EXIT
for i in {1..240}; do
    if grep -q "TEST DONE" "$HOME/log" || ! kill -0 "$pid"; then break; fi
    sleep .15
done
cat "$HOME/log"
grep -q "TEST DONE" "$HOME/log" && ! grep -q "TEST FAIL" "$HOME/log"
'
