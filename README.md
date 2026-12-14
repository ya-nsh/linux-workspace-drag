# Workspace Drag

Switch workspaces instantly on GNOME Wayland by holding down your mouse wheel and dragging sideways. The switch happens the moment you cross the distance threshold. There’s no slide animation and no need to release first.

Drag up to open Activities Overview. Drag down to show the desktop, then down again to restore your windows.

**Tested on Ubuntu 25.10 with GNOME Shell 49 and Wayland.** The extension uses GNOME 49's internal workspace animation API. Other Shell versions are untested.

## Install

Check your desktop with `gnome-shell --version` and `echo "$XDG_SESSION_TYPE"`. The installer needs Bash, Python 3 with PyGObject, and `glib-compile-schemas`.

```sh
git clone https://github.com/ya-nsh/linux-workspace-drag.git
cd linux-workspace-drag
./install.sh
```

Sign out and back in to load the extension. Look for **↔ 1** in the top bar. The number shows your active workspace. Installation affects only your user account and needs no administrator access.

## Use the gesture

| Gesture | Result |
| --- | --- |
| Hold the wheel and drag left | Move to the next workspace |
| Hold the wheel and drag right | Move to the previous workspace |
| Hold the wheel and drag up | Open Activities Overview. Press Esc to exit. |
| Hold the wheel and drag down | Minimize eligible windows on the current workspace |
| Drag down again | Restore windows minimized by the gesture |
| Release and press again | Start another gesture |
| Hold Shift, Ctrl, Alt or Super while dragging | Leave the gesture to the application |

Click the top bar indicator to pause, reverse horizontal direction, toggle **Vertical gestures**, or choose **50, 90 or 150 pixels**. Vertical gestures are on by default and share the 90 pixel default threshold. Short and ambiguous diagonal drags are ignored. Each press triggers at most one action.

Windows you minimized yourself before showing the desktop stay minimized. Dialogs that GNOME prevents from minimizing may remain visible. Restore works within the current session while the extension remains loaded. Overview and window minimization use GNOME’s normal animations. Keyboard and touchpad animations keep their existing settings.

**Middle clicks still reach applications.** Start on a neutral area to avoid pasting text or closing tabs. Leave enough room to reach the threshold before the pointer hits the screen edge.

## Troubleshooting

- If the indicator is missing, run `gnome-extensions info workspace-drag@local` after signing back in. If disabled, run `gnome-extensions enable workspace-drag@local`.
- If dragging does nothing, check for a neighboring workspace in Overview and try the 50 px setting. Sampling pauses in Overview and after 1.5 seconds of inactivity. It resumes on input.
- If you see **↔ !**, toggle middle-button drag off and back on. Include your GNOME version, session type, and steps to reproduce when [reporting a problem](https://github.com/ya-nsh/linux-workspace-drag/issues).

## Remove

```sh
gnome-extensions disable workspace-drag@local
gnome-extensions uninstall workspace-drag@local
```

## Test

Run `./test.sh` from the repository root on a GNOME 49 system with GTK 3 PyGObject bindings and `dbus-run-session`. It starts a headless GNOME session with a temporary home, private D-Bus session, dynamic workspaces, and virtual input devices. Only the test copy loads `test.inc`. The recovery test deliberately logs one simulated input failure.

## License

[GNU General Public License v3.0](LICENSE) (GPL-3.0-only).
