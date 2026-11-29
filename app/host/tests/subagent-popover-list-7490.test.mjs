// #7490: the Subagents popover must list every helper of a chat, not only the first ten. Eleven helpers, ten finished and one working,
// go through ChatToolbar's real list code (its filter, archive split and map); only the popover shell, the row and the stores are stubbed.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');
const OPEN = 'const [agents, setAgents] = useState(false)';
const stubs = {
  '../lib/session-title': 'export const sessionTitle = s => s.id;',
  '../lib/i18n': 'export const tr = x => x;',
  './ArtifactPanel': 'export const ArtifactTabs = () => null;',
  './FloatingMenu': 'export const FloatingMenu = () => null;',
  './Popover': 'import React from "react"; export const Popover = ({ title, children }) => React.createElement("section", { "aria-label": title }, children);',
  './ui': 'export const Btn = () => null; export const Dialog = () => null; export const Icon = () => null; export const IconBtn = () => null;',
  '../app/SamplingDrawer': 'export const SamplingDrawer = () => null;',
  '../lib/session-log': 'export const downloadSessionLog = () => {};',
  './SubagentRow': 'import React from "react"; export const SubagentRow = ({ agent }) => React.createElement("li", { "data-helper": agent.id }, agent.name);',
  './ChatModelPicker': 'export const ChatModelPicker = () => null;',
  '../lib/store': 'export const useStore = () => undefined; export const dismissAgent = () => {};',
  '../lib/helper-records': 'export const recordOf = (records, id) => records[id]; export const updateHelperRecords = async () => {}; export const useHelperRecords = () => ({}); export const helperRecordsChanged = () => {};',
  '../lib/plain-errors': 'export const plainFailureText = m => ({ message: m });',
  '../lib/client': 'export const api = { get: async () => ({}) };',
  '../lib/update-check': 'export const useStrataUpdateWaiting = () => false;',
};

const bundle = await build({
  stdin: { contents: "import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { ChatToolbar } from './src/components/ChatToolbar.tsx'; export const html = props => renderToStaticMarkup(React.createElement(ChatToolbar, props));", resolveDir: root, loader: 'ts' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react-dom', 'react-dom/server'],
  plugins: [{ name: 'list-stubs', setup(b) {
    b.onResolve({ filter: /^\.\.?\/.*/ }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'stub' } : undefined);
    b.onLoad({ filter: /.*/, namespace: 'stub' }, args => ({ contents: stubs[args.path], loader: 'tsx' }));
    // The Subagents popover is open on first render here: the open flag is the only edit to the component under test.
    b.onLoad({ filter: /components[\\/]ChatToolbar\.tsx$/ }, async args => {
      const text = readFileSync(args.path, 'utf8');
      if (text.split(OPEN).length !== 2) throw new Error('ChatToolbar no longer opens its Subagents state with the expected line');
      return { contents: text.replace(OPEN, OPEN.replace('useState(false)', 'useState(true)')), loader: 'tsx' };
    });
  } }],
});
const mod = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(createRequire(import.meta.url), mod, mod.exports);
const { html } = mod.exports;

const helper = (n, status) => ({ id: `h${n}`, name: `Helper ${n}`, description: `Task ${n}`, status, durationMs: 1000, tokens: 10, updatedAt: 1000 });

test('#7490 the Subagents popover lists all eleven helpers, not only the first ten', () => {
  const agents = [...Array.from({ length: 10 }, (_, i) => helper(i + 1, 'completed')), helper(11, 'working')];
  const markup = html({
    onPauseForUpdate: async () => true, onResumeAfterUpdate: async () => true,
    session: { id: 'chat-7490', agents }, items: [], selected: null, onSelect: () => {}, onClose: () => {}, onCloseTab: () => {},
    inline: false, expanded: false, onExpand: () => {},
  });
  const rendered = [...markup.matchAll(/data-helper="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(rendered, agents.map(a => a.id), `popover rendered ${rendered.length} of ${agents.length} helpers`);
});
