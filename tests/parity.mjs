// Plays the same chat turns through the installed SillyTavern extension (index.js on a stand-in SillyTavern) and
// through the Lumiverse port (dist/backend.js on a stand-in Spindle API, with the books converted the way Lumiverse
// imports them), and compares what each sends: per book, the routed text in order, and the scene menu note.
// Usage: node tests/parity.mjs [exact|plain] [turnsPerChat]
//   exact  the books carry extensions.mha_st = {uid, order} (the Lumiverse edition)
//   plain  the books as shared today (Lumiverse's import drops the entry numbers and insertion order)
// WRITTEN=1 plays the written scenes of written.mjs instead of recorded chats.
// Pages that are left to their own keys are compared too: which ones stay in the scan, and the text of those that were changed.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { written } from './written.mjs';

const mode = process.argv[2] ?? 'exact';
const perChat = Number(process.argv[3] ?? 12);
const here = path.dirname(fileURLToPath(import.meta.url));
// A SillyTavern user folder with the three books, the SillyTavern extension and MHA chats.
const root = process.env.ST_USER_DIR ?? 'C:/sillytavern_install/SillyTavern-Launcher/SillyTavern/data/default-user';
const chatDir = path.join(root, 'chats', process.env.ST_CHAT_FOLDER ?? 'My Hero Academia RPG - The Living World');
const recentChats = count => fs.readdirSync(chatDir).filter(f => f.endsWith('.jsonl')).map(f => ({ f, t: fs.statSync(path.join(chatDir, f)).mtimeMs, n: fs.readFileSync(path.join(chatDir, f), 'utf8').split('\n').length })).filter(x => x.n > 30).sort((a, b) => b.t - a.t).slice(0, count).map(x => x.f);
const extDir = process.env.EXT_DIR ?? path.join(root, 'extensions/MHA-Story-Router');
const names = { story: 'mha_3_story_progression_slim', characters: 'mha_1_characters_progression_slim', world: 'mha_2_world_progression_tiered' };
const books = Object.fromEntries(Object.values(names).map(n => [n, JSON.parse(fs.readFileSync(path.join(process.env.WORLDS_DIR ?? path.join(root, 'worlds'), `${n}.json`), 'utf8'))]));
const saved = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8')).extension_settings.mha_story_router;
// Other settings than the saved ones: SETTINGS='{"otherFronts":false}'
if (process.env.SETTINGS) Object.assign(saved, JSON.parse(process.env.SETTINGS));
const chatFiles = process.env.WRITTEN ? [] : process.env.CHATS ? process.env.CHATS.split('|') : recentChats(6);

// ---------------------------------------------------------------- SillyTavern side
let stChat = [];
let stMeta = {};
// Whom the player is and what card is open, the same on both sides.
let who = { name: 'User', text: '', card: 'My Hero Academia RPG' };
const personas = JSON.parse(fs.readFileSync(path.join(root, 'settings.json'), 'utf8')).power_user?.persona_descriptions ?? {};
/** The persona a recorded message was sent with. */
const personaOf = m => ({ name: m?.name ?? 'User', text: personas[decodeURIComponent(String(m?.force_avatar ?? '').replace(/.*file=/, ''))]?.description ?? '', card: 'My Hero Academia RPG' });
const handlers = {}; const commands = []; const extensionPrompts = {};
// (The bar above the chat draws on the page and decides nothing; there is no page here.)
const extensionSettings = { mha_story_router: { ...structuredClone(saved), sceneBar: false } };
const noop = () => chain;
const chain = new Proxy(function () {}, { get: (_t, prop) => (prop === 'length' ? 0 : noop), apply: () => chain });
globalThis.$ = () => chain;
globalThis.jQuery = fn => (typeof fn === 'function' ? fn() : chain);
globalThis.document = { getElementById: () => null, querySelector: () => null, addEventListener: () => {}, activeElement: null, body: { dataset: {} } };
globalThis.toastr = { info: () => {}, warning: () => {} };
globalThis.fetch = async url => ({ ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(fileURLToPath(url), 'utf8')) });
globalThis.SillyTavern = {
    getContext: () => ({
        get chat() { return stChat; }, get chatMetadata() { return stMeta; }, extensionSettings, extensionPrompts,
        get name1() { return who.name; }, get powerUserSettings() { return { persona_description: who.text, persona_description_position: 0 }; },
        characterId: 0, groupId: null, get characters() { return [{ name: 'Card', description: who.card, data: {} }]; },
        setExtensionPrompt(k, value, position, depth, scan, role) { extensionPrompts[k] = { value: String(value), position, depth, scan: !!scan, role }; },
        saveSettingsDebounced() {}, saveMetadataDebounced() {},
        eventSource: { on: (name, fn) => { (handlers[name] ??= []).push(fn); } },
        eventTypes: { GENERATION_STARTED: 'gs', GENERATION_ENDED: 'ge', GENERATION_STOPPED: 'gx', WORLDINFO_ENTRIES_LOADED: 'wel', WORLDINFO_UPDATED: 'wu', CHAT_CHANGED: 'cc', APP_READY: 'ar' },
        SlashCommandParser: { addCommandObject: c => commands.push(c) },
        SlashCommand: { fromProps: p => p }, SlashCommandArgument: { fromProps: p => p }, ARGUMENT_TYPE: { STRING: 'string' },
    }),
};

// ---------------------------------------------------------------- Lumiverse side
const known = new Set(['keys', 'key', 'secondary_keys', 'keysecondary', 'content', 'comment', 'name', 'enabled', 'disabled', 'disable',
    'insertion_order', 'order_value', 'order', 'displayIndex', 'position', 'depth', 'role', 'selective', 'constant', 'case_sensitive', 'caseSensitive',
    'match_whole_words', 'matchWholeWords', 'group', 'group_name', 'group_override', 'groupOverride', 'group_weight', 'groupWeight', 'probability',
    'scan_depth', 'scanDepth', 'automation_id', 'automationId', 'selectiveLogic', 'selective_logic', 'useProbability', 'use_probability', 'use_regex',
    'useRegex', 'prevent_recursion', 'preventRecursion', 'exclude_recursion', 'excludeRecursion', 'delay_until_recursion', 'delayUntilRecursion',
    'priority', 'sticky', 'cooldown', 'delay', 'id', 'entry', 'uid', 'vectorized', 'extensions', 'outlet_name', 'outletName', 'wi_marker', 'wiMarker',
    'wi_marker_side', 'wiMarkerSide']);
/** A SillyTavern book as Lumiverse's import stores it (world-books.service.ts normalizeImportedEntryInput). */
function asLumiverse(book, bookId) {
    return Object.values(book.entries).map(raw => {
        const extras = {};
        for (const [k, v] of Object.entries(raw)) if (!known.has(k)) extras[k] = v;
        const extensions = { ...raw.extensions, ...extras };
        if (mode === 'exact') extensions.mha_st = { uid: raw.uid, order: raw.order };
        const order = raw.displayIndex ?? raw.insertion_order ?? raw.order_value ?? raw.order;
        return {
            id: `${bookId}:${Math.random().toString(36).slice(2)}${raw.uid}`, world_book_id: bookId, comment: raw.comment || '', content: raw.content || '',
            disabled: raw.disable === true, constant: !!raw.constant, extensions, key: raw.key ?? [], keysecondary: raw.keysecondary ?? [],
            position: 1, depth: raw.depth ?? 4, role: null, priority: 10, probability: raw.probability ?? 100, use_probability: raw.useProbability ?? true,
            order_value: order, group_name: raw.group || '', selective: !!raw.selective, _uid: raw.uid, book_source: 'global',
        };
    });
}
const lumiBooks = Object.fromEntries(Object.values(names).map(n => [n, asLumiverse(books[n], `book-${n}`)]));
const lumiEntries = Object.values(lumiBooks).flat();
const lumiById = new Map(lumiEntries.map(e => [e.id, e]));

const sp = { wi: null, prompt: null, front: null, on: {}, sent: [], toasts: [], meta: {} };
globalThis.spindle = {
    log: { info: () => {}, warn: () => {}, error: m => console.error('[port]', m) },
    userStorage: { getJson: async () => structuredClone(saved), setJson: async () => {} },
    chats: { get: async id => ({ id, metadata: sp.meta }), update: async (id, input) => { sp.meta = input.metadata; return { id, metadata: sp.meta }; }, getActive: async () => ({ id: 'chat-1' }) },
    world_books: { list: async () => ({ data: [], total: 0 }), get: async id => ({ id, name: id.replace('book-', '') }), entries: { list: async () => ({ data: [], total: 0 }) } },
    registerWorldInfoInterceptor: h => { sp.wi = h; },
    registerInterceptor: h => { sp.prompt = async (messages, context) => { const pages = sp.pages ?? '', given = pages ? [{ role: 'system', content: pages }, ...messages] : messages; const r = await h(given, context); return !pages ? r : Array.isArray(r) ? r.slice(1) : { ...r, messages: r.messages.slice(1), breakdown: r.breakdown.map(b => ({ ...b, messageIndex: b.messageIndex - 1 })) }; }; },
    onFrontendMessage: h => { sp.front = h; },
    on: (name, h) => { sp.on[name] = h; },
    sendToFrontend: payload => sp.sent.push(payload),
    toast: { info: (...a) => sp.toasts.push(a) },
    generate: { dryRun: async () => ({}) },
    personas: { getActive: async userId => { if (!userId) throw new Error('userId is required for operator-scoped extensions'); return { id: 'p', name: who.name, description: who.text, is_default: false }; } },
    macros: { resolve: async (template, options = {}) => { if (!options.userId) throw new Error('userId is required for operator-scoped extensions'); return ({ text: template.replace(/\{\{(\w+)\}\}/g, (m, k) => ({ user: who.name, persona: who.text, isGroupChat: 'no', char: 'Card', description: who.card, personality: '', scenario: '', system: '' }[k] ?? m)), diagnostics: [] }); } },
};

const quiet = console.log; console.log = () => {};
await import(pathToFileURL(path.join(extDir, 'index.js')).href);
await import(pathToFileURL(path.join(here, '../dist/backend.js')).href);
await new Promise(r => setTimeout(r, 700));
console.log = quiet;

/** What SillyTavern sends per book: the routed entries in its insertion order (sortFn then unshift). */
async function stRun(chat, meta) {
    stChat = chat; stMeta = meta;
    for (const k of Object.keys(extensionPrompts)) delete extensionPrompts[k];
    const copy = (book, world) => Object.values(book.entries).map(({ uid, ...rest }) => ({ uid, world, ...rest }));
    for (const fn of handlers.gs ?? []) fn('normal', {}, false);
    globalThis.mhaStoryRouterInterceptor(chat, 200000, () => {}, 'normal');
    const lists = { globalLore: Object.entries(books).flatMap(([name, book]) => copy(book, name)), characterLore: [], chatLore: [], personaLore: [] };
    const t = Date.now();
    for (const fn of handlers.wel) await fn(lists);
    const ms = Date.now() - t;
    for (const fn of handlers.ge ?? []) fn();
    const all = [...lists.globalLore].sort((a, b) => b.order - a.order).reverse();
    const out = {};
    for (const [kind, name] of Object.entries(names)) {
        const original = new Map(Object.values(books[name].entries).map(e => [e.uid, e]));
        const routed = all.filter(e => e.world === name && e.constant && !(original.get(e.uid).constant && !e.extensions?.mha_story) && !e.disable);
        out[kind] = routed.map(e => e.content).join('\n');
        out[`${kind}Titles`] = routed.map(e => e.comment);
    }
    out.menu = extensionPrompts.mha_story_router_menu?.value ?? '';
    out.ms = ms;
    // What stays in the scan by its own keys, and how it reads. (An always-on page is always sent, on either side.)
    out.kept = keptOf(lists.globalLore.filter(e => !e.disable && !(e.constant && !isOwn(e.world, e.uid)?.constant)).map(e => [e.world, e.uid, e.content]));
    return out;
}
const ownEntries = new Map(Object.entries(books).flatMap(([name, book]) => Object.values(book.entries).map(e => [`${name}:${e.uid}`, e])));
const isOwn = (world, uid) => ownEntries.get(`${world}:${uid}`);
function keptOf(list) {
    const own = list.filter(([world, uid]) => !isOwn(world, uid).extensions?.mha_story || !isOwn(world, uid).constant);
    return { ids: own.map(([world, uid]) => `${world}:${uid}`).sort().join(' '), changed: own.filter(([world, uid, text]) => text !== isOwn(world, uid).content).map(([world, uid, text]) => `${world}:${uid}\n${text}`).sort().join('\n\n') };
}

const library = { turns: 0, pages: 0, missing: 0, note: 0, extra: [], which: [] };
/** What the port sends per book: the carrier's text, and the note the prompt interceptor adds. */
async function portRun(chat, meta) {
    sp.meta = meta;
    const ctx = {
        chatId: 'chat-1', characterId: 'char-1', userId: 'user-1', chatTurn: chat.length, chatMetadata: meta,
        activationSettings: { globalScanDepth: null, maxRecursionPasses: 3 },
        entries: lumiEntries.map(e => ({ ...e })),
        messages: chat.map((m, i) => ({ id: `m${i}`, role: m.is_user ? 'user' : 'assistant', content: m.mes, is_user: !!m.is_user, is_greeting: i === 0, swipe_id: 0, index_in_chat: i })),
    };
    const t = Date.now();
    const answer = await sp.wi(ctx);
    const ms = Date.now() - t;
    const out = { ms };
    const disabled = new Set(answer?.disabled ?? []);
    const mutated = new Map((answer?.mutated ?? []).map(m => [m.id, m.content]));
    for (const [kind, name] of Object.entries(names)) {
        const carrier = (answer?.forced ?? []).map(id => lumiById.get(id)).find(e => e.world_book_id === `book-${name}`);
        out[kind] = carrier ? mutated.get(carrier.id) : '';
        out[`${kind}Disabled`] = lumiBooks[name].filter(e => disabled.has(e.id)).length;
    }
    const forced = new Set(answer?.forced ?? []);
    // The chosen pages stand in the prompt, as Lumiverse puts them there.
    sp.pages = [...forced].map(id => mutated.get(id)).join('\n');
    out.kept = keptOf(lumiEntries.filter(e => !e.disabled && !disabled.has(e.id) && !forced.has(e.id)).map(e => [e.world_book_id.replace('book-', ''), e._uid, mutated.get(e.id) ?? e.content]));
    const prompt = [{ role: 'system', content: 'SYSTEM' }, ...chat.map(m => ({ role: m.is_user ? 'user' : 'assistant', content: m.mes, __isChatHistory: true }))];
    const res = await sp.prompt(prompt, { chatId: 'chat-1', userId: 'user-1', generationType: 'normal', isDryRun: true });
    const added = Array.isArray(res) ? null : res.messages[res.breakdown[0].messageIndex];
    out.menu = added?.content ?? '';
    out.menuAt = Array.isArray(res) ? -1 : res.breakdown[0].messageIndex;
    if (process.env.LIBRARY) {
        // The same turn with the books not attached: the same pages and the same note have to be in the prompt.
        const inTime = sp.pages; sp.pages = '';
        spindle.chat = { getMessages: async () => chat.map((m, i) => ({ id: `m${i}`, role: m.is_user ? 'user' : 'assistant', content: m.mes })) };
        const r = await sp.prompt(prompt, { chatId: `library-${++library.turns}`, userId: 'user-1', generationType: 'normal', isDryRun: true });
        const others = (Array.isArray(r) ? r : r.messages).filter(m => !m.__isChatHistory).map(m => m.content), linesIn = t => new Set(t.split('\n').map(l => l.trim()).filter(l => l && !l.includes('{{')));
        const there = linesIn(others.join('\n')), wanted = linesIn(inTime), missing = [...wanted].filter(l => !there.has(l)).length;
        library.pages += wanted.size ? 1 : 0; library.missing += missing ? 1 : 0; library.note += (out.menu && !others.includes(out.menu)) ? 1 : 0;
        const page = Array.isArray(r) ? '' : r.messages[r.breakdown.find(b => /pages/.test(b.name))?.messageIndex]?.content ?? ''; library.extra.push(page.length - inTime.length);
        if (missing || (out.menu && !others.includes(out.menu))) library.which.push(`${library.turns}: ${missing} of ${wanted.size}`);
    }
    return out;
}

/** Which side says what goes on at the other fronts of a battle. */
const frontsIn = (st, lu) => { const [a, b] = [st, lu].map(x => x.menu.includes('[Elsewhere right now')); return a && b ? 'both' : a ? 'ST only' : b ? 'port only' : ''; };

/** The pages left to their own keys: the same ones, reading the same. */
function keptSame(st, lu) {
    if (st.kept.ids !== lu.kept.ids) { const a = new Set(st.kept.ids.split(' ')), b = new Set(lu.kept.ids.split(' ')); return `DIFF (only ST: ${[...a].filter(x => !b.has(x)).slice(0, 5)}; only port: ${[...b].filter(x => !a.has(x)).slice(0, 5)})`; }
    if (st.kept.changed === lu.kept.changed) return st.kept.changed ? 'same, changed' : 'same';
    const pages = x => new Map(x.split(/\n\n(?=mha_\d)/).filter(Boolean).map(t => [t.slice(0, t.indexOf('\n')), t]));
    const a = pages(st.kept.changed), b = pages(lu.kept.changed);
    return `DIFF (text of ${[...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k)).slice(0, 4).map(k => `${k}: ${!a.has(k) ? 'changed in the port only' : !b.has(k) ? 'changed in SillyTavern only' : 'changed differently'}`).join('; ')})`;
}

const rows = [];
for (const file of chatFiles) {
    const lines = fs.readFileSync(path.join(chatDir, file), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const meta = lines[0]?.chat_metadata ?? {};
    // SillyTavern gets the chat as it is, hidden messages (is_system) included; Lumiverse's interceptor gets every
    // message too, but without a hidden flag. HIDDEN=visible drops the hidden ones on both sides instead.
    const all = lines.slice(1).map(m => ({ mes: String(m.mes ?? ''), is_user: !!m.is_user, is_system: !!m.is_system, who: m.is_user ? personaOf(m) : null }));
    const msgs = process.env.HIDDEN === 'visible' ? all.filter(m => !m.is_system) : all;
    const cuts = [];
    for (let i = 1; i < msgs.length; i++) if (msgs[i].is_user && !msgs[i].is_system) cuts.push(i + 1);
    const step = Math.max(1, Math.floor(cuts.length / perChat));
    const picked = cuts.filter((_c, i) => i % step === step - 1).slice(-perChat);
    if (cuts.length && !picked.includes(cuts[cuts.length - 1])) picked.push(cuts[cuts.length - 1]);
    for (const cut of picked) {
        const chat = msgs.slice(0, cut);
        who = chat.at(-1).who ?? who;
        const st = await stRun(chat, structuredClone(meta));
        const lu = await portRun(chat.map(({ mes, is_user }) => ({ mes, is_user })), structuredClone(meta));
        const row = { file: file.replace('My Hero Academia RPG - The Living World - ', '').slice(0, 26), turn: cut, stMs: st.ms, luMs: lu.ms };
        for (const kind of Object.keys(names)) {
            row[kind] = st[kind] === lu[kind] ? 'same' : (new Set(st[kind].split('\n')).size === new Set(lu[kind].split('\n')).size && st[kind].split('\n').sort().join('\n') === lu[kind].split('\n').sort().join('\n') ? 'order' : 'DIFF');
            if (row[kind] === 'DIFF') row[`${kind}Info`] = { st: st[kind].length, lu: lu[kind].length, titles: st[`${kind}Titles`].slice(0, 40) };
        }
        row.menu = st.menu === lu.menu ? 'same' : 'DIFF';
        row.kept = keptSame(st, lu);
        row.fronts = frontsIn(st, lu);
        row.menuAt = lu.menuAt;
        rows.push(row);
        if (process.env.DUMP && row[process.env.DUMP] === 'DIFF') {
            fs.writeFileSync(path.join(here, `dump-st-${rows.length}.txt`), st[process.env.DUMP] ?? '');
            fs.writeFileSync(path.join(here, `dump-lu-${rows.length}.txt`), lu[process.env.DUMP] ?? '');
        }
    }
}
for (const [name, scene] of process.env.WRITTEN ? Object.entries(written) : []) {
    who = { name: 'User', text: '', card: 'My Hero Academia RPG', ...scene.who };
    const meta = () => (scene.meta ? { mha_story_router: structuredClone(scene.meta) } : {});
    const st = await stRun(scene.chat, meta());
    const lu = await portRun(scene.chat, meta());
    const row = { file: name, turn: scene.chat.length, stMs: st.ms, luMs: lu.ms, menuAt: lu.menuAt, fronts: frontsIn(st, lu) };
    for (const kind of [...Object.keys(names), 'menu']) row[kind] = st[kind] === lu[kind] ? 'same' : 'DIFF';
    // The scene has to have brought up what it is there for, or the comparison says nothing.
    const all = `${lu.menu}\n${lu.story}`;
    if (scene.nothing && (all.trim() || st.charactersTitles.length || st.worldTitles.length || st.menu || lu.characters || lu.world)) row.menu = 'DIFF (something was sent)';
    if (scene.nothing && Object.values(names).some((_n, i) => lu[`${Object.keys(names)[i]}Disabled`] < 1000)) row.story = 'DIFF (entries left in the scan)';
    if (scene.not && scene.not.test([all, ...st.charactersTitles, ...st.worldTitles, lu.characters, lu.world].join('\n'))) row.menu = 'DIFF (what should stay out came up)';
    if (scene.want && !scene.want.test(all)) row.menu = 'DIFF (what the scene is for did not come up)';
    if (scene.page && !scene.page.test(`${lu.characters}\n${lu.world}`)) row.world = 'DIFF (the page the scene is for did not come up)';
    row.kept = keptSame(st, lu);
    const left = scene.never?.exec([lu.story, lu.characters, lu.world, lu.kept.changed].join('\n'));
    if (left) row.characters = `DIFF (still says ${left[0]}: ${left.input.slice(Math.max(0, left.index - 60), left.index + 60).replace(/\n/g, ' ')})`;
    if (scene.person && !st.charactersTitles.some(t => t.includes(scene.person) && !/mention/i.test(t))) row.characters = `DIFF (no entries for ${scene.person})`;
    rows.push(row);
}
let bad = 0;
for (const r of rows) {
    const flags = ['story', 'characters', 'world', 'menu', 'kept'].map(k => `${k} ${r[k]}`).join(' | ');
    if (/DIFF/.test(flags)) bad++;
    console.log(`${r.file.padEnd(27)} #${String(r.turn).padStart(4)}  ${flags}  (ST ${r.stMs} ms, port ${r.luMs} ms)`);
    for (const k of ['story', 'characters', 'world']) if (r[`${k}Info`]) console.log(`      ${k}: ST ${r[`${k}Info`].st} chars, port ${r[`${k}Info`].lu} chars`);
}
if (process.env.LIBRARY) console.log(`from the library: ${library.turns} turns, ${library.pages} with pages; pages missing in ${library.missing}, another note in ${library.note}; median ${library.extra.sort((a, b) => a - b)[library.extra.length >> 1]} characters more by their own keys, most ${library.extra.at(-1)}`, library.which.slice(0, 8));
console.log(`\nmode ${mode}: ${rows.length} turns, ${bad} with a difference`);
console.log(`other fronts of a battle in the note: ${rows.filter(r => r.fronts === 'both').length} turns on both sides, ${rows.filter(r => r.fronts && r.fronts !== 'both').length} on one side only`);
