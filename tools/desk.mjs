// Takes the Hero notebook over from the SillyTavern extension: copies its modules into lib/, its styles into src/notebook.css
// and cuts the notebook's share out of index.js into lib/desk.js, with the few places that touch the app replaced by calls
// to a host (src/window.js). Nothing is retyped, so both versions stay in step.
// Usage: node --expose-internals tools/desk.mjs <folder of the SillyTavern extension>
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), acorn = require('internal/deps/acorn/acorn/dist/acorn'), walk = require('internal/deps/acorn/acorn-walk/dist/walk');
const from = path.resolve(process.argv[2]), to = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), get = f => fs.readFileSync(path.join(from, f), 'utf8').replace(/\r\n/g, '\n'), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.writeFileSync(path.join(to, f), t); };

const REPLACED = {
    ctx: 'const ctx = () => host.context();', settings: 'const settings = () => host.settings();',
    saveChatPrefs: `function saveChatPrefs(prefs) {
    if (prefs.opener?.length) prefs.opener = prefs.opener.filter(f => prefs.facts.includes(f));
    host.savePrefs(prefs);
}`,
    rescan: 'const rescan = () => host.rescan();', renderChatControls: 'const renderChatControls = () => {};',
    cardText: 'const cardText = () => host.cardText();', isLinked: 'const isLinked = () => true;', persona: 'const persona = () => host.persona();', staleText: "const staleText = () => '';",
    VERSION: 'const VERSION = host.version;', isBusy: 'const isBusy = () => host.busy();', turnTo: 'const turnTo = (_message, page) => host.turnTo(page);', showStartHint: 'const showStartHint = () => host.startHint();', showNotebookButton: 'const showNotebookButton = () => {};',
    continueStory: 'const continueStory = what => host.continueStory(what);', summarized: 'const summarized = () => false;', firstIndex: 'const firstIndex = () => host.books.story;',
    peopleBook: 'const peopleBook = () => host.books.characters;', worldNow: 'const worldNow = () => ({ index: host.books.world, wording: host.books.wording });',
    nothingToShow: 'const nothingToShow = () => host.nothing(lastDecision);', missingBooks: 'const missingBooks = () => host.missing();', advice: 'const advice = () => host.advice();',
    createPictureFolder: 'const createPictureFolder = ({ folder } = {}) => host.pictures(folder ?? FOLDER);', supported: 'const supported = true;', createSceneBar: '',
};
// Small places inside a kept part, each found exactly once.
const PATCHES = [
    ["fetch(new URL('./news.json', import.meta.url)).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })", 'host.news()'],
    ["fetch(new URL('./Bangers-Regular.ttf', import.meta.url)).then(r => (r.ok ? r.blob() : null))", 'host.font()'],
    ["folder: new URL('./maps/', import.meta.url).href,", 'file: name => host.map(name),'],
    ["panel: () => document.getElementById('mha_router_plain'),", "mount: dialog => host.mount(dialog), pick: (field, key) => host.pick(field, key), pictureFault: () => host.pictureFault(), panel: () => document.getElementById('mha_router_plain'),"],
    ["const PICTURE_FAULT = 'SillyTavern did not take the picture.';", "const PICTURE_FAULT = 'Lumiverse did not take the picture.';"],
    ["return 'SillyTavern did not remove the picture.';", "return error?.message || 'Lumiverse did not remove the picture.';"],
    ["The message box of SillyTavern was not found.", 'The message box was not found. Open the chat first.'],
    ["const find = () => document.querySelector(`#chat .mes[mesid=\"${at}\"]`);", 'const find = () => host.messageElement(at);'],
    ["SillyTavern is drawing the older messages. That takes a few seconds in a long chat.", 'Going there…'],
    // Whoever is told as the other sex here would stand in the picture as canon has them.
    ['indexCache.get(book.world)?.index?.eras.get(r.era)', 'firstIndex()?.eras.get(r.era)'],
    ["await Promise.resolve(ctx().executeSlashCommandsWithOptions?.(`/chat-jump ${at}`))", 'await Promise.resolve(host.jump(at))'],
];
const src = get('index.js'), tree = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
const namesOf = p => p.type === 'Identifier' ? [p.name] : p.type === 'ObjectPattern' ? p.properties.flatMap(x => namesOf(x.value ?? x.argument)) : p.type === 'ArrayPattern' ? p.elements.filter(Boolean).flatMap(namesOf) : p.type === 'AssignmentPattern' ? namesOf(p.left) : [];
const idsOf = (node, text) => { const ids = new Set(); walk.full(node, n => { if (n.type === 'Identifier') ids.add(n.name); }); return ids; };
let end = 0; const parts = [], imports = new Map();
for (const node of tree.body) {
    if (node.type === 'ImportDeclaration') { for (const s of node.specifiers) imports.set(s.local.name, { from: node.source.value, name: s.imported?.name ?? 'default' }); end = node.end; continue; }
    const d = node.type === 'ExportNamedDeclaration' ? node.declaration : node, names = d?.type === 'VariableDeclaration' ? d.declarations.flatMap(x => namesOf(x.id)) : d?.id ? [d.id.name] : [];
    // The comment above a part comes along.
    const before = src.slice(end, node.start), note = /\/\*\*(?:(?!\*\/)[\s\S])*\*\/\s*$/.exec(before)?.[0] ?? '';
    parts.push({ names, ids: idsOf(node), text: note + src.slice(node.start, node.end) }); end = node.end;
}
const by = new Map(); for (const p of parts) for (const n of p.names) by.set(n, p);
const used = new Set(), replaced = new Set(), wanted = new Set(), queue = ['notebook', 'sceneBar', 'lastDecision'];
while (queue.length) {
    const n = queue.pop();
    if (Object.hasOwn(REPLACED, n)) { replaced.add(n); if (n === 'createPictureFolder') wanted.add('FOLDER'); continue; }
    const p = by.get(n);
    if (!p) { if (imports.has(n)) wanted.add(n); continue; }
    if (used.has(p)) continue;
    used.add(p); queue.push(...p.ids);
}
let body = parts.filter(p => used.has(p)).map(p => p.text).join('\n\n');
for (const [a, b] of PATCHES) { if (body.split(a).length !== 2) throw new Error(`found ${body.split(a).length - 1} times instead of once: ${a}`); body = body.replace(a, () => b); }
const left = body.match(/import\.meta|SillyTavern\.getContext|getRequestHeaders\(\) \}\)\)/g); if (left) throw new Error(`left over: ${left}`);
const files = new Map(); for (const n of wanted) { if (Object.hasOwn(REPLACED, n)) continue; const i = imports.get(n); if (!files.has(i.from)) files.set(i.from, []); files.get(i.from).push(i.name === n ? n : `${i.name} as ${n}`); }
put('lib/desk.js', `/**
 * The notebook's share of the SillyTavern extension's index.js, cut out by tools/desk.mjs; do not edit. What touches the
 * app goes through \`host\` (src/window.js), which also stands in for \`document\` where the message box is meant.
 */
${[...files].map(([f, list]) => `import { ${list.sort().join(', ')} } from '${f}';`).join('\n')}

export function createDesk(host) {
const { document, globalThis, $, createSceneBar } = host;
${[...replaced].filter(n => REPLACED[n]).map(n => REPLACED[n]).join('\n')}

${body}

return { notebook, sceneBar, start, folder, placeFolder, episodeFolder, barNow, isMhaChat, chatPrefs, changePrefs,
    take: decision => { lastDecision = decision; }, recapNow, asked: () => dossierAsk, dossiers: list => { dossierAsk = list; } };
}
`);
// The modules those need, and the ones these need in turn. What the backend uses as well is the same file.
const need = [...files.keys()], done = new Set();
while (need.length) { const f = need.pop(); if (done.has(f)) continue; done.add(f); let t = get(f.slice(2)); for (const m of t.matchAll(/^import[^;]*?from '(\.\/[^']+)'/gm)) need.push(m[1]);
    if (f === './notebook.js') {
        for (const [a, b] of [
            // Lumiverse keeps track of what an extension puts on its page.
            ['document.body.append(dialog);', 'api.mount(dialog);'],
            ['url = name => `${api.map.folder}${name}-${country.mood}.jpg`;', 'url = name => api.map.file(`${name}-${country.mood}.jpg`);'],
            ["You can also put files straight into SillyTavern's folder data/default-user/user/images/${set.folder}. Pictures cost", 'They are kept with the pictures of your Lumiverse account. Pictures cost'],
            // Choosing a file goes through the window: it may have to ask for a permission first, and the field stays where nothing is redrawn.
            ["button('Choose a picture', () => file.click(),", "button('Choose a picture', () => api.pick(file, 'frame-file'),"],
            ["button('Another photo', () => l.file.click(),", "button('Another photo', () => api.pick(l.file, 'lic-photo'),"],
            ["button('Add pictures', () => file.click(),", "button('Add pictures', () => api.pick(file, `${id}-add`),"],
            ['() => { if (!packing) file.click(); }', "() => { if (!packing) api.pick(file, 'pack-add'); }"],
            // Some phones do not know a downloaded ZIP for one and will not let it be chosen. What it is, is read from the file itself.
            ["accept: '.zip,application/zip,application/x-zip-compressed', ", ''],
            [" to go. Choose the ZIP again to go on.` : ''", " to go.${api.pictureFault()} Choose the ZIP again to go on.` : ''"],
            ['but leave SillyTavern open.', 'but leave Lumiverse open.'], ['also without SillyTavern.', 'also without Lumiverse.'],
            ['The new chat picks up right where this one stands and takes along the diary, the scenes already played, what you changed and your facts. This chat stays as it is.', 'The new chat goes on right where this one stands and takes along the story so far, the last messages, what you changed and your facts. This chat stays as it is, with its diary.'],
            ['The settings panel under Extensions still works.', 'The MHA tab in the side drawer still works.'],
        ]) { if (t.split(a).length !== 2) throw new Error(`notebook.js, not found once: ${a}`); t = t.replace(a, () => b); }
        // Lumiverse has its own place for an extension's button, and no place for a bar above the chat.
        const rows = /,\n\s*row\(h\('p', \{\}, 'Button beside the message box'\)[^\n]*\n\s*row\(h\('p', \{\}, 'Bar above the chat[^\n]*?'nb-bar'\)\)\),/;
        if (!rows.test(t)) throw new Error('notebook.js: the two switches were not found'); t = t.replace(rows, '),');
        const periods = /^const PERIODS = \{[\s\S]*?^\};/m.exec(t);
        put('lib/periods.js', `/** The names of the periods, as the notebook shows them. Taken from notebook.js by tools/desk.mjs. */\nexport ${periods[0]}\n`);
    }
    if (f === './pictures.js') {
        t = t.replace(/^async function shrink\(/m, 'export async function shrink(');
        // The folder on SillyTavern's server stays behind: here the window keeps the pictures (src/window.js). The background part reads
        // this file too, and Lumiverse does not start an extension with a request to the web in that part, used or not (allowed.mjs).
        const folder = /\n\/\*\* The extension Character Library cuts [\s\S]*?\nexport function createPictureFolder\([\s\S]*?\n\}\n/;
        if (!folder.test(t)) throw new Error('pictures.js: the picture folder was not found'); t = t.replace(folder, '');
    }
    put(`lib/${f.slice(2)}`, t); }
for (const f of ['core.js', 'characters.js', 'world.js', 'embedded.js', 'fronts.js', 'whatif.js', 'recast.js', 'everyday.js', 'everyday.data.js', 'shoto-girl.json']) put(`lib/${f}`, get(f));
const css = get('style.css'), at = css.indexOf('@font-face');
put('src/notebook.css', css.slice(at).replace(/@font-face \{[^}]*\}\n?/, ''));
// The icons of the notebook: Font Awesome Free's solid font (SIL Open Font License), which SillyTavern has and Lumiverse need not have.
if (process.argv[3]) { fs.mkdirSync(path.join(to, 'assets'), { recursive: true }); fs.copyFileSync(process.argv[3], path.join(to, 'assets/fa-solid-900.woff2')); }
for (const f of ['news.json', 'Bangers-Regular.ttf']) { fs.mkdirSync(path.join(to, 'assets'), { recursive: true }); fs.copyFileSync(path.join(from, f), path.join(to, 'assets', f)); }
fs.cpSync(path.join(from, 'maps'), path.join(to, 'assets/maps'), { recursive: true });
console.log(`lib/desk.js ${body.length} characters of ${src.length}, replaced ${[...replaced].join(' ')}; modules ${[...done].map(x => x.slice(2)).join(' ')}`);
