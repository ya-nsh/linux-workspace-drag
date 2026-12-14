import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const M = Clutter.ModifierType;
const OTHER_INPUT = M.BUTTON1_MASK | M.BUTTON2_MASK | M.SHIFT_MASK |
    M.CONTROL_MASK | M.MOD1_MASK | M.MOD4_MASK | M.SUPER_MASK;

export default class WorkspaceDrag extends Extension {
    enable() {
        this.settings = this.getSettings();
        this.panel = new PanelMenu.Button(0.5, 'Workspace Drag');
        this.label = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this.panel.add_child(this.label);
        const menu = this.panel.menu;
        this.switches = new Map();
        this.desktopWindows = new WeakMap();
        for (const [key, title] of [
            ['enabled', 'Middle-button drag'],
            ['reverse', 'Reverse horizontal direction'],
            ['vertical', 'Vertical gestures'],
        ]) {
            const item = new PopupMenu.PopupSwitchMenuItem(title, this.settings.get_boolean(key));
            item.connect('toggled', (_, value) => {
                if (this.settings.get_boolean(key) !== value)
                    this.settings.set_boolean(key, value);
            });
            this.switches.set(key, item);
            menu.addMenuItem(item);
        }
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Drag distance'));
        this.distances = [50, 90, 150].map(distance => {
            const item = menu.addAction(distance + ' px', () => {
                this.settings.set_int('distance', distance);
            });
            return {item, distance};
        });
        Main.panel.addToStatusArea(this.uuid, this.panel);
        this.idleMonitor = global.backend.get_core_idle_monitor();
        this.changed = global.workspace_manager.connect('active-workspace-changed', () => {
            this.drag = null;
            this.updateLabel();
        });
        this.settingsChanged = this.settings.connect('changed', () => this.refresh());
        this.showing = Main.overview.connect('showing', () => this.setMonitoring(false));
        this.hidden = Main.overview.connect('hidden', () => this.setMonitoring(this.enabledDrag));
        this.refresh();
    }

    startSampling() {
        if (this.timer || !this.enabledDrag)
            return;
        // Wayland clients can receive pointer events before Shell event filters.
        let failures = 0;
        this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            try {
                this.sample();
                failures = 0;
            } catch (error) {
                this.drag = null;
                this.down = true;
                if (++failures === 1)
                    console.warn('Workspace Drag cancelled a gesture', error);
                if (failures < 3)
                    return GLib.SOURCE_CONTINUE;
                this.timer = 0;
                this.setMonitoring(false);
                this.label.text = '↔ !';
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }

    stopSampling() {
        if (this.timer)
            GLib.Source.remove(this.timer);
        this.timer = 0;
    }

    setMonitoring(active) {
        this.stopSampling();
        for (const id of [this.idleWatch, this.wakeWatch]) {
            if (id)
                this.idleMonitor.remove_watch(id);
        }
        this.idleWatch = this.wakeWatch = 0;
        this.drag = null;
        if (!active || Main.overview.visible)
            return;
        this.down = !!(global.get_pointer()[2] & Clutter.ModifierType.BUTTON3_MASK);
        this.idleWatch = this.idleMonitor.add_idle_watch(1500, () => {
            this.stopSampling();
            this.wakeWatch = this.idleMonitor.add_user_active_watch(() => {
                this.wakeWatch = 0;
                this.startSampling();
            });
        });
        this.startSampling();
    }

    updateLabel() {
        const number = global.workspace_manager.get_active_workspace_index() + 1;
        this.label.text = this.enabledDrag ? '↔ ' + number : '↔ Ⅱ';
    }

    refresh() {
        for (const [key, item] of this.switches)
            item.setToggleState(this.settings.get_boolean(key));
        const oldEnabled = this.enabledDrag;
        this.enabledDrag = this.settings.get_boolean('enabled');
        this.reverse = this.settings.get_boolean('reverse');
        this.vertical = this.settings.get_boolean('vertical');
        this.distance = this.settings.get_int('distance');
        this.drag = null;
        if (oldEnabled !== this.enabledDrag)
            this.setMonitoring(this.enabledDrag);
        this.updateLabel();
        for (const {item, distance} of this.distances)
            item.setOrnament(distance === this.distance ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
    }

    sample() {
        const [x, y, mask] = global.get_pointer();
        // Mutter 49 Wayland exposes left, right, middle in evdev order here.
        const down = !!(mask & Clutter.ModifierType.BUTTON3_MASK);
        const pressed = down && !this.down;
        this.down = down;
        if (!pressed && !this.drag)
            return;

        const wm = global.workspace_manager;
        const animation = Main.wm._workspaceAnimation;
        if (Main.actionMode !== Shell.ActionMode.NORMAL || Main.overview.visible ||
            !Main.sessionMode.hasWorkspaces || Main.wm._switchInProgress ||
            !Main.layoutManager.primaryMonitor || animation._switchData || (mask & OTHER_INPUT)) {
            this.drag = null;
            return;
        }
        if (pressed) {
            this.drag = {x, y, workspace: wm.get_active_workspace(), count: wm.n_workspaces,
                monitor: Main.layoutManager.primaryMonitor};
            return;
        }

        const drag = this.drag;
        const dx = (x - drag.x) * (this.reverse ? 1 : -1);
        const dy = Math.abs(y - drag.y);
        if (!down || drag.count !== wm.n_workspaces || !drag.workspace.active ||
            drag.monitor !== Main.layoutManager.primaryMonitor) {
            this.drag = null;
            return;
        }
        // Lock the first clear direction. A diagonal or a change of axis
        // must never turn one press into two different actions.
        const ax = Math.abs(dx);
        if (!drag.axis && Math.max(ax, dy) >= 16) {
            if (dy >= ax * 1.3)
                drag.axis = 'vertical';
            else if (ax >= dy * 1.3)
                drag.axis = 'horizontal';
        }
        if (Math.max(ax, dy) < this.distance)
            return;
        if (!drag.axis || (drag.axis === 'vertical' ? dy < ax * 1.3 : ax < dy * 1.3)) {
            this.drag = null;
            return;
        }
        if (drag.axis === 'vertical') {
            this.drag = null;
            if (!this.vertical)
                return;
            if (y < drag.y) {
                if (Main.sessionMode.hasOverview)
                    Main.overview.show();
            } else {
                this.toggleDesktop(drag.workspace);
            }
            return;
        }

        // Latch once per press, even at a boundary or if the pointer reverses.
        this.drag = null;
        const index = drag.workspace.index() + Math.sign(dx);
        if (index < 0 || index >= wm.n_workspaces)
            return;
        const target = wm.get_workspace_by_index(index);
        if (target && !target.active)
            this.activateInstantly(animation, drag.workspace.index(), target);
    }

    toggleDesktop(workspace) {
        // Use stable IDs so closing or moving a window while the desktop
        // is visible never leaves us calling methods on a stale window.
        const windows = global.display.get_tab_list(Meta.TabList.NORMAL, workspace);
        const hidden = this.desktopWindows.get(workspace);
        const restore = windows.filter(w => w.minimized && hidden?.has(w.get_stable_sequence()));
        this.desktopWindows.delete(workspace);
        if (restore.length) {
            for (const window of restore.reverse())
                window.unminimize();
            return;
        }

        const ids = new Set();
        this.desktopWindows.set(workspace, ids);
        for (const window of windows) {
            if (!window.minimized && window.can_minimize() && window.showing_on_its_workspace()) {
                window.minimize();
                ids.add(window.get_stable_sequence());
            }
        }
    }

    activateInstantly(animation, start, target) {
        // GNOME 49 calls animateSwitch synchronously inside activate(). Complete
        // only this transition and restore the previous method before returning.
        const original = animation.animateSwitch;
        const own = Object.hasOwn(animation, 'animateSwitch');
        const end = target.index();
        animation.animateSwitch = function (from, to, direction, done) {
            if (from === start && to === end)
                return done();
            return original.call(this, from, to, direction, done);
        };
        try {
            target.activate(global.get_current_time());
        } finally {
            if (own)
                animation.animateSwitch = original;
            else
                delete animation.animateSwitch;
        }
    }

    disable() {
        this.enabledDrag = false;
        this.setMonitoring(false);
        global.workspace_manager.disconnect(this.changed);
        this.settings.disconnect(this.settingsChanged);
        Main.overview.disconnect(this.showing);
        Main.overview.disconnect(this.hidden);
        this.desktopWindows = null;
        this.switches.clear();
        this.panel.destroy();
        this.panel = this.settings = this.distances = this.label = this.idleMonitor = null;
    }
}
