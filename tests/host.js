/* Loads the page's code without a page. For node and jsc, started in the repository's folder. */
if (typeof load === 'undefined') {
  globalThis.load = (path) => require('vm').runInThisContext(require('fs').readFileSync(path, 'utf8'), { filename: path });
}
if (typeof print === 'undefined') globalThis.print = console.log;

for (const file of [
  'core/util', 'core/geometry', 'core/expression', 'core/robot-code', 'core/nextftc',
  'fields/registry', 'fields/biobuzz-2026', 'fields/blank',
  'core/project', 'core/simulator', 'core/checks', 'core/example',
  'core/java-export', 'core/java-import', 'core/zip', 'kit-data', 'core/kit',
]) load(`js/${file}.js`);
