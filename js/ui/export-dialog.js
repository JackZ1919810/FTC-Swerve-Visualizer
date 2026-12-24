/* The export dialog: settings on the left, the finished Java file on the right. */
(function (root) {
  'use strict';
  const SV = root.SV = root.SV || {};
  const { h, cx } = SV.vdom;
  const { icon, button, segmented, toggle, textField, section } = SV.widgets;
  const { store } = SV;
  const { state } = store;

  let shown = 0;   // which file the preview shows

  // ----- colored code -----

  const TOKEN = new RegExp([
    '(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*)',
    '("(?:\\\\.|[^"\\\\\\n])*")',
    '(@\\w+)',
    '\\b(\\d[\\d.]*)\\b',
    '\\b(package|import|static|public|private|final|class|extends|new|return|void|boolean|double|super|this|true|false)\\b',
  ].join('|'), 'g');
  const KINDS = ['comment', 'string', 'annotation', 'number', 'keyword'];

  function highlight(java) {
    const out = [];
    let from = 0;
    for (const match of java.matchAll(TOKEN)) {
      if (match.index > from) out.push(java.slice(from, match.index));
      const kind = KINDS[match.slice(1).findIndex((group) => group !== undefined)];
      out.push(h('span', { class: `tok-${kind === 'comment' && match[0].includes('TODO:') ? 'todo' : kind}` }, match[0]));
      from = match.index + match[0].length;
    }
    out.push(java.slice(from));
    return out;
  }

  // ----- settings -----

  const JAVA_NAME = /^[A-Za-z_]\w*$/;
  const JAVA_PACKAGE = /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/;

  function setCode(key, value) {
    store.change(`code/${key}`, (p) => { p.code[key] = value; });
    store.rememberCode();
  }

  const setting = (key, label, hint, options) => h('label', { class: 'field', key },
    h('span', null, label, hint && h('small', null, hint)),
    textField({ value: state.project.code[key], label, onChange: (v) => setCode(key, v), ...options }));

  function settings(project) {
    const { code } = project;
    const v2 = code.library === 'v2';
    const automatic = SV.javaExport.className({ ...project, code: { ...code, className: '' } });
    const twin = SV.project.other(project.alliance);
    return h('div', { class: 'export-settings' },
      segmented({
        value: code.library, label: 'NextFTC version', class: 'wide',
        options: [{ value: 'v1', label: 'NextFTC v1' }, { value: 'v2', label: 'NextFTC v2' }],
        onChange: (v) => setCode('library', v),
      }),
      v2 && h('p', { class: 'note' }, 'NextFTC v2 is still a beta (this fits 0.4.0). It can’t be in the same project as v1.'),
      setting('className', 'Class name', null, { placeholder: automatic, pattern: /^([A-Za-z_]\w*)?$/ }),
      setting('packageName', 'Package of the autos', null, { pattern: JAVA_PACKAGE, maxlength: 120, class: 'code' }),
      setting('codePackage', 'Package of the robot code', 'Where commands, constants, swerve and util are', { pattern: JAVA_PACKAGE, maxlength: 120, class: 'code' }),
      v2 && setting('robotClass', 'Robot class', 'The one that implements NextRobot', { pattern: JAVA_NAME }),
      setting('group', 'Group on the Driver Station', null, { placeholder: 'none' }),
      setting('teleOp', 'TeleOp to select afterwards', null, { placeholder: 'none' }),
      toggle({ value: code.savePose, label: 'Hand the pose to TeleOp', hint: 'PoseStorage.save() when the auto stops', onChange: (v) => setCode('savePose', v) }),
      toggle({
        value: state.settings.bothAlliances, label: `Also export the ${twin} version`, hint: `A second file, turned to the ${twin} side`,
        onChange: (v) => {
          store.set({ bothAlliances: v });
          if (!v) shown = 0;
        },
      }),
      section('Robot code', null,
        h('p', { class: 'note' }, 'The auto needs FollowPath, PIDToPosition and SwerveDrivetrain. If your project doesn’t have them yet, start with these. They already have your robot’s numbers.'),
        button({ icon: 'download', label: 'Download robot code', onclick: downloadKit })));
  }

  // ----- downloads -----

  const saveZip = (name, files) => SV.menu.download(name, new Blob([SV.zip(files)], { type: 'application/zip' }));
  const downloadKit = () => saveZip(`swerve-robot-code-nextftc-${state.project.code.library}.zip`, SV.kit.files(state.project));

  // ----- the dialog -----

  function preview(files, problems) {
    const file = files[Math.min(shown, files.length - 1)];
    return h('div', { class: 'export-preview' },
      h('div', { class: 'export-head' },
        h('div', { class: 'tabs', role: 'tablist' }, files.map((f, i) => h('button', {
          type: 'button', role: 'tab', key: i, 'aria-selected': String(f === file), class: cx('tab', f === file && 'active'),
          onclick: () => {
            shown = i;
            SV.dialogs.redraw();
          },
        }, h('span', { class: cx('dot', f.alliance) }), f.name))),
        button({ icon: 'copy', label: 'Copy', onclick: () => SV.menu.copy(file.text) }),
        files.length > 1 && button({
          icon: 'download', label: 'Both', title: 'Both files as a .zip',
          onclick: () => saveZip(`${files[0].name.replace(/\.java$/, '')}-both.zip`, files.map((f) => ({ path: `${f.folder}/${f.name}`, text: f.text }))),
        }),
        button({ icon: 'download', label: 'Download', kind: 'primary', onclick: () => SV.menu.download(file.name, file.text, 'text/x-java-source') })),
      h('p', { class: 'export-facts' },
        h('span', { class: 'todo-count' }, `${file.todos} spots to fill in, marked `, h('code', null, 'TODO')),
        problems > 0 && h('span', { class: 'export-problems' }, icon('alert'), `${problems} ${problems === 1 ? 'problem' : 'problems'} in this auto, see the list on the right side of the page`),
        h('span', { class: 'export-path' }, 'Goes into ', h('code', null, file.folder))),
      h('pre', { class: 'code-view', tabindex: 0, key: file.name }, h('code', null, highlight(file.text))));
  }

  function exportCode() {
    shown = 0;
    SV.dialogs.show({
      title: 'Export Java', class: 'export-dialog', draw: () => {
        const { project, sim, checks } = state;
        const files = SV.javaExport.files(project, sim, { both: state.settings.bothAlliances });
        return h('div', { class: 'export' }, settings(project), preview(files, checks.filter((c) => c.level !== 'info').length));
      },
    });
  }

  SV.dialogs.exportCode = exportCode;
})(typeof window !== 'undefined' ? window : globalThis);
