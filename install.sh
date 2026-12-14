#!/bin/bash
set -eu
cd "$(dirname "$0")"
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/workspace-drag@local"
install -d "$dest/schemas"
install -m644 metadata.json extension.js "$dest/"
install -m644 schemas/*.gschema.xml "$dest/schemas/"
glib-compile-schemas --strict "$dest/schemas"
/usr/bin/python3 - <<'PY'
from gi.repository import Gio
shell = Gio.Settings.new('org.gnome.shell')
uuid = 'workspace-drag@local'
enabled = shell.get_strv('enabled-extensions')
if uuid not in enabled:
    if not shell.set_strv('enabled-extensions', [*enabled, uuid]):
        raise SystemExit('Unable to enable Workspace Drag')
disabled = shell.get_strv('disabled-extensions')
if uuid in disabled:
    shell.set_strv('disabled-extensions', [x for x in disabled if x != uuid])
Gio.Settings.sync()
PY
echo "Workspace Drag installed. Sign out and back in to load the extension."
