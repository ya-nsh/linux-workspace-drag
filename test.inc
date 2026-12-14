// Appended only to the temporary, isolated copy of the extension.
function runTest(ext) {
    const backend = global.stage.get_context?.().get_backend() ?? Clutter.get_default_backend();
    const mouse = backend.get_default_seat().create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const move = (x, y = 350) => mouse.notify_absolute_motion(GLib.get_monotonic_time(), x, y);
    const button = (state, id = 2) => mouse.notify_button(GLib.get_monotonic_time(), id, state);
    const animation = Main.wm._workspaceAnimation;
    const original = animation.animateSwitch;
    const check = (name, expected) => {
        const actual = global.workspace_manager.get_active_workspace_index() + 1;
        const ok = animation.animateSwitch === original && !Main.wm._switchInProgress && actual === expected && !Main.wm._workspaceAnimation._switchData &&
            ext.label.text === '↔ ' + expected;
        print('TEST', ok ? 'PASS' : 'FAIL', name, actual, ext.label.text);
    };
    const steps = [() => move(580), () => move(590), () => Main.overview.hide()];
    function drag(name, x, y, expected, id = 2) {
        steps.push(() => move(600), () => button(Clutter.ButtonState.PRESSED, id),
            () => move(x, y), () => check(name + "-held", expected), () => button(Clutter.ButtonState.RELEASED, id),
            () => {}, () => check(name, expected));
    }
    drag('short', 564, 350, 1);
    drag('diagonal', 490, 460, 1);
    drag('boundary', 745, 350, 1);
    drag('left', 450, 350, 2);
    drag('right', 745, 350, 1);
    steps.push(() => { ext.settings.set_boolean('reverse', true); });
    drag('reverse', 745, 350, 2);
    const toggle = enabled => {
        ext.settings.set_boolean('enabled', enabled);

    };
    steps.push(() => toggle(false), () => move(600), () => button(Clutter.ButtonState.PRESSED),
        () => move(420), () => button(Clutter.ButtonState.RELEASED),
        () => print('TEST', !ext.timer && ext.label.text === '↔ Ⅱ' ? 'PASS' : 'FAIL', 'paused'),
        () => toggle(true), () => check('resumed', 2));
    steps.push(() => move(600), () => button(Clutter.ButtonState.PRESSED),
        () => move(511), () => check('below-threshold', 2),
        () => move(510), () => check('exact-threshold', 1),
        () => move(780), () => check('one-switch-per-press', 1),
        () => button(Clutter.ButtonState.RELEASED));
    for (let i = 0; i < 15; i++)
        steps.push(() => {});
    steps.push(() => print('TEST', !ext.timer ? 'PASS' : 'FAIL', 'idle'));
    drag('wake', 745, 350, 2);
    const keyboard = backend.get_default_seat().create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const shift = state => keyboard.notify_keyval(GLib.get_monotonic_time(), Clutter.KEY_Shift_L, state);
    steps.push(() => shift(Clutter.KeyState.PRESSED));
    drag('shift-middle', 410, 350, 2);
    steps.push(() => shift(Clutter.KeyState.RELEASED), () => {
        const originalSample = ext.sample;
        ext.sample = () => {
            ext.sample = originalSample;
            throw new Error('Injected transient input failure');
        };
    });
    drag('recovery', 410, 350, 1);
    steps.push(() => print('TEST', ext.switches.get('reverse').state ? 'PASS' : 'FAIL', 'settings-sync'));
    const result = (name, ok) => print('TEST', ok ? 'PASS' : 'FAIL', name);
    const testWindow = (title = 'Gesture test') => global.workspace_manager.get_active_workspace().list_windows()
        .find(w => w.title === title);
    const vertical = (y, name, predicate) => {
        steps.push(() => move(600), () => button(Clutter.ButtonState.PRESSED),
            () => move(605, y), () => button(Clutter.ButtonState.RELEASED),
            () => {}, () => result(name, predicate()));
    };
    steps.push(() => ext.settings.set_boolean('vertical', false));
    vertical(200, 'vertical-off', () => !Main.overview.visible && !ext.switches.get('vertical').state);
    steps.push(() => ext.settings.set_boolean('vertical', true));
    vertical(270, 'short-up', () => !Main.overview.visible);
    vertical(200, 'overview', () => Main.overview.visible && !ext.timer);
    steps.push(() => Main.overview.hide(), () => {}, () => {},
        () => result('overview-exit', !Main.overview.visible && ext.timer));
    steps.push(() => testWindow('Already minimized').minimize(), () => {}, () => {});
    vertical(510, 'desktop', () => testWindow()?.minimized);
    vertical(510, 'restore', () => testWindow()?.minimized === false);
    steps.push(() => result('preserve-minimized', testWindow('Already minimized')?.minimized),
        () => check('vertical-keeps-workspace', 1));
    steps.push(() => print('TEST DONE'));
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 2400, () => {
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 140, () => {
            steps.shift()();
            return steps.length > 0;
        });
        return false;
    });
}
