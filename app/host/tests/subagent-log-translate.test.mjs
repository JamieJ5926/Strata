// #7196: the helper's log dialog shows its description untranslated (SubagentRow.tsx: <p>{a.description}</p>),
// while the row above it runs the same value through tr(). The real SubagentRow is rendered (react-dom/server) with
// the language set to zh; the dialog's content is shown by a Dialog stub, so the markup of the log lines is checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';

const root = resolve(import.meta.dirname, '..');
const entry = [
  "import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server';",
  "import { SubagentRow } from './src/components/SubagentRow.tsx';",
  "import { setTranslationLanguage } from './src/lib/i18n.ts';",
  'export const setLanguage = value => setTranslationLanguage(value);',
  'export const html = (agent, now) => renderToStaticMarkup(React.createElement(SubagentRow, { agent, now }));',
].join('\n');
const stubs = {
  './ui': 'export const Btn = ({ children }) => children ?? null; export const Dialog = ({ children }) => children ?? null; export const Icon = () => null;',
  '../lib/client': 'export const api = {};',
};
const bundle = await build({
  stdin: { contents: entry, resolveDir: root, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'esm', jsx: 'automatic', external: ['react', 'react-dom', 'react-dom/server', 'react/jsx-runtime'],
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /^(\.\/ui|\.\.\/lib\/client)$/ }, args => ({ path: args.path, namespace: 'test-stub' }));
    b.onLoad({ filter: /.*/, namespace: 'test-stub' }, args => ({ contents: stubs[args.path], loader: 'js' }));
  } }],
});
const dir = mkdtempSync(resolve(root, 'node_modules', '.7196-log-'));
const file = resolve(dir, 'bundle.mjs');
writeFileSync(file, bundle.outputFiles[0].text);
const { html, setLanguage } = await import(`file://${file.replaceAll('\\', '/')}`);
test.after(() => rmSync(dir, { recursive: true, force: true }));

// "Stopped" has a key in every locale (en.json s1748; zh.json s1748 is 已停止).
const row = { id: 'h', name: 'Check the code', description: 'Stopped', status: 'cancelled', durationMs: 60_000, tokens: 100, updatedAt: 1000 };

test('the helper log dialog shows its description in the chosen language, as the row does', async () => {
  await setLanguage('zh');
  try {
    const out = html(row, 1000);
    assert.ok(out.includes('<p title="Stopped">已停止</p>'), 'control: the row line is translated');
    assert.ok(out.includes('<p>已停止</p>'), 'the log dialog line is translated (SubagentRow.tsx:231)');
    assert.ok(!out.includes('<p>Stopped</p>'), 'the log dialog line is not the English text');
  } finally {
    await setLanguage('en');
  }
});
