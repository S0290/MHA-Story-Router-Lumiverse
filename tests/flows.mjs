// Exercises the port's own parts on a stand-in Spindle API: reading the books ahead, the tab's requests (settings,
// era, facts, find and pin, branches, dossiers), the note in the prompt, the carriers and entry groups, and the
// drawer tab itself on a small stand-in DOM. Usage: node tests/flows.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
// A SillyTavern user folder with the three books, the SillyTavern extension and MHA chats.
const root = process.env.ST_USER_DIR ?? 'C:/sillytavern_install/SillyTavern-Launcher/SillyTavern/data/default-user';
const chatDir = path.join(root, 'chats', process.env.ST_CHAT_FOLDER ?? 'My Hero Academia RPG - The Living World');
const recentChats = count => fs.readdirSync(chatDir).filter(f => f.endsWith('.jsonl')).map(f => ({ f, t: fs.statSync(path.join(chatDir, f)).mtimeMs, n: fs.readFileSync(path.join(chatDir, f), 'utf8').split('\n').length })).filter(x => x.n > 30).sort((a, b) => b.t - a.t).slice(0, count).map(x => x.f);
const names = ['mha_1_characters_progression_slim', 'mha_2_world_progression_tiered', 'mha_3_story_progression_slim'];
const chatFile = path.join(chatDir, recentChats(1)[0]);

let n = 0;
const lumiBooks = {};
for (const name of names) {
    const book = JSON.parse(fs.readFileSync(path.join(root, 'worlds', `${name}.json`), 'utf8'));
    lumiBooks[`book-${name}`] = Object.values(book.entries).map(raw => ({
        id: `e${++n}`, world_book_id: `book-${name}`, uid: crypto.randomUUID(), comment: raw.comment || '', content: raw.content || '',
        disabled: raw.disable === true, constant: !!raw.constant, extensions: { ...raw.extensions, mha_st: { uid: raw.uid, order: raw.order } },
        key: raw.key ?? [], keysecondary: raw.keysecondary ?? [], order_value: raw.displayIndex, group_name: raw.group || '', priority: 10,
    }));
}
lumiBooks['book-other'] = [{ id: 'x1', world_book_id: 'book-other', comment: 'Unrelated', content: 'Something else.', disabled: false, constant: true, extensions: {}, key: [], order_value: 1, group_name: '' }];
const allEntries = Object.values(lumiBooks).flat();
const byId = new Map(allEntries.map(e => [e.id, e]));

const sp = { wi: null, prompt: null, front: null, on: {}, sent: [], toasts: [], meta: {}, saved: null, listCalls: 0 };
globalThis.spindle = {
    log: { info: m => { if (process.env.VERBOSE) console.log('[port]', m); }, warn: m => console.log('[port warn]', m), error: m => console.error('[port error]', m) },
    userStorage: { getJson: async (_p, o) => o.fallback, setJson: async (_p, v) => { sp.saved = structuredClone(v); } },
    chats: { get: async id => ({ id, metadata: sp.meta }), update: async (id, input) => { sp.meta = structuredClone(input.metadata); return { id }; }, getActive: async () => ({ id: 'chat-1' }) },
    world_books: {
        list: async () => ({ data: Object.keys(lumiBooks).map(id => ({ id, name: id.replace('book-', '') })), total: Object.keys(lumiBooks).length }),
        get: async id => ({ id, name: id.replace('book-', '') }),
        entries: { list: async (id, { limit, offset }) => { sp.listCalls++; return { data: lumiBooks[id].slice(offset, offset + limit), total: lumiBooks[id].length }; } },
    },
    registerWorldInfoInterceptor: h => { sp.wi = h; },
    registerInterceptor: h => { sp.prompt = h; },
    onFrontendMessage: h => { sp.front = h; },
    on: (name, h) => { sp.on[name] = h; },
    sendToFrontend: payload => sp.sent.push(payload),
    toast: { info: (...a) => sp.toasts.push(a) },
    generate: { dryRun: async () => ({}) },
};

const t0 = Date.now();
await import(pathToFileURL(path.join(here, '../dist/backend.js')).href);
// Reading ahead starts two seconds after loading; wait until its page reads stop (building blocks the timers).
for (let last = -1, still = 0; still < 3; ) {
    await new Promise(r => setTimeout(r, 500));
    if (sp.listCalls > 0 && sp.listCalls === last) still++; else still = 0;
    last = sp.listCalls;
}
console.log(`read ahead: ${sp.listCalls} page reads, ${Date.now() - t0} ms after load`);

const lines = fs.readFileSync(chatFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const chat = lines.slice(1).filter(m => !m.is_system).map((m, i) => ({ id: `m${i}`, role: m.is_user ? 'user' : 'assistant', content: String(m.mes ?? ''), is_user: !!m.is_user, is_greeting: i === 0, swipe_id: 0, index_in_chat: i }));
const ctxFor = (messages, meta = sp.meta) => ({ chatId: 'chat-1', characterId: 'c', userId: 'user-1', chatTurn: messages.length, chatMetadata: meta, activationSettings: {}, entries: allEntries.map(e => ({ ...e })), messages });

// 1. The first reply after reading ahead is fast, and the answer is consistent.
let t = Date.now();
let answer = await sp.wi(ctxFor(chat));
const firstMs = Date.now() - t;
console.log(`first reply routed in ${firstMs} ms`);
assert.ok(firstMs < 3000, 'the books were read ahead');
assert.ok(answer && answer.forced.length >= 2, 'carriers forced');
const disabled = new Set(answer.disabled);
for (const id of answer.forced) {
    assert.ok(!disabled.has(id), 'a carrier is never disabled');
    const e = byId.get(id);
    assert.equal(e.group_name, '', `carrier ${e.comment} is in no entry group`);
    assert.ok(answer.mutated.some(m => m.id === id && typeof m.content === 'string' && m.content.length > 0), 'carrier carries text');
}
assert.ok(!answer.disabled.includes('x1') && !answer.forced.includes('x1'), 'other books untouched');
const perBook = Object.fromEntries(Object.keys(lumiBooks).map(b => [b, answer.forced.filter(id => byId.get(id).world_book_id === b).length]));
console.log('carriers per book', perBook, `disabled ${answer.disabled.length}`);
for (const [b, count] of Object.entries(perBook)) assert.ok(count <= 1, `${b}: at most one carrier`);

// 2. The note goes in among the chat history, `menuDepth` messages from the end.
const prompt = [{ role: 'system', content: 'SYS' }, ...chat.slice(-6).map(m => ({ role: m.role, content: m.content, __isChatHistory: true })), { role: 'system', content: 'POST' }];
let res = await sp.prompt(prompt, { chatId: 'chat-1', userId: 'user-1', generationType: 'normal', isDryRun: false });
assert.ok(!Array.isArray(res), 'a note was added');
const at = res.breakdown[0].messageIndex;
assert.equal(res.messages.length, prompt.length + 1);
assert.equal(res.messages[at].role, 'system');
assert.equal(at, 6, 'menuDepth 1: before the last history message');
assert.ok(/Scene=/.test(res.messages[at].content), 'the scene menu is in the note');
const plain = prompt.map(({ role, content }) => ({ role, content }));
res = await sp.prompt(plain, { chatId: 'chat-1', userId: 'user-1', generationType: 'normal', isDryRun: true });
console.log(`note without history flags at ${res.breakdown[0].messageIndex} of ${plain.length}`);
assert.equal(res.breakdown[0].messageIndex, 6, 'counts user and assistant messages from the end');
res = await sp.prompt(prompt, { chatId: 'other-chat', userId: 'user-1', generationType: 'normal', isDryRun: false });
assert.ok(Array.isArray(res), 'no note in a chat that was not routed');

// 3. The tab's requests.
const front = async payload => { sp.sent.length = 0; await sp.front(payload, 'user-1'); await new Promise(r => setTimeout(r, 20)); return sp.sent.slice(); };
let out = await front({ type: 'hello' });
let state = out.find(p => p.type === 'state');
assert.ok(state && state.statusHtml.includes('mha-book'), 'status shown');
assert.equal(state.settings.maxScenes, 5);
assert.ok(Array.isArray(state.branches), 'branches listed');
console.log(`status: ${state.statusHtml.length} chars of HTML, ${state.branches.length} what-if branches`);
fs.writeFileSync(path.join(here, 'status-sample.html'), `<meta charset="utf-8"><div style="font:13px sans-serif;max-width:420px">${state.statusHtml}</div>`);

out = await front({ type: 'set', key: 'maxScenes', value: 99 });
assert.equal(sp.saved.maxScenes, 12, 'clamped to the range');
await front({ type: 'set', key: 'contactsPresent', value: false });
assert.equal(sp.saved.contactsPresent, false, 'people who call or write can be switched off');
await front({ type: 'set', key: 'contactsPresent', value: true });
assert.equal(sp.saved.contactsPresent, true);
out = await front({ type: 'set', key: 'sensitivity', value: 'bogus' });
assert.equal(sp.saved.sensitivity, 'high', 'unknown choice falls back to the default');
out = await front({ type: 'set', key: 'notARealSetting', value: 1 });
assert.ok(!('notARealSetting' in sp.saved));
await front({ type: 'set', key: 'maxScenes', value: 5 });

out = await front({ type: 'era', value: 'mha 9' });
assert.equal(sp.meta.mha_story_router.eraOverride, 'MHA-09', 'era code normalised');
out = await front({ type: 'era', value: 'nonsense' });
assert.ok(out.some(p => p.type === 'notice'), 'a bad era is refused');
assert.equal(sp.meta.mha_story_router.eraOverride, 'MHA-09');
out = await front({ type: 'era', value: '' });
assert.equal(sp.meta.mha_story_router.eraOverride, '');

out = await front({ type: 'facts', text: 'Twice is alive.\n\n  Bethoven is a lieutenant.  ' });
assert.deepEqual(sp.meta.mha_story_router.facts, ['Twice is alive.', 'Bethoven is a lieutenant.']);
state = out.find(p => p.type === 'state');
assert.match(state.factsNote, /2 facts/);
answer = await sp.wi(ctxFor(chat, sp.meta));
res = await sp.prompt(prompt, { chatId: 'chat-1', userId: 'user-1', generationType: 'normal', isDryRun: true });
assert.ok(res.messages[res.breakdown[0].messageIndex].content.includes('Twice is alive.'), 'facts go out with the note');

out = await front({ type: 'find', query: 'sports festival' });
const found = out.find(p => p.type === 'found');
assert.ok(found.results.length > 0, 'scene titles found');
console.log(`find "sports festival": ${found.results.length} results, first "${found.results[0].label}"`);
out = await front({ type: 'pin', uid: found.results[0].uid });
assert.deepEqual(sp.meta.mha_story_router.pins, [found.results[0].uid]);
state = out.find(p => p.type === 'state');
assert.equal(state.pins.length, 1);
answer = await sp.wi(ctxFor(chat, sp.meta));
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.ok(/pinned/.test(state.statusHtml), 'the pinned scene is sent');
await front({ type: 'unpin', uid: found.results[0].uid });
assert.deepEqual(sp.meta.mha_story_router.pins, []);

const branch = state.branches[0];
await front({ type: 'branch', code: branch.code, on: true });
assert.deepEqual(sp.meta.mha_story_router.branches, [branch.code]);
await front({ type: 'branch', code: branch.code, on: false });
assert.deepEqual(sp.meta.mha_story_router.branches, []);

out = await front({ type: 'dossier', name: 'Mirko' });
const note = out.find(p => p.type === 'notice');
console.log(`dossier: ${note?.text}`);
state = out.find(p => p.type === 'state');
assert.equal(state.dossierAsk.length, 1, 'dossier asked for');
answer = await sp.wi(ctxFor(chat, sp.meta));
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.ok(/dossier/i.test(state.statusHtml), 'the dossier shows in the status');
sp.on.GENERATION_ENDED({ chatId: 'chat-1' });
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.equal(state.dossierAsk.length, 0, 'a dossier goes out with one reply');
out = await front({ type: 'dossier', name: 'Nobody Atall' });
assert.ok(out.some(p => p.type === 'notice' && /no dossier/i.test(p.text)));

// 4. Switching routing off leaves the books to their own keys.
await front({ type: 'set', key: 'enabled', value: false });
await front({ type: 'set', key: 'routeCharacters', value: false });
await front({ type: 'set', key: 'routeWorld', value: false });
answer = await sp.wi(ctxFor(chat, sp.meta));
assert.equal(answer.forced.length, 0, 'nothing forced when everything is off');
assert.equal(answer.disabled.length, 0, 'nothing left out when everything is off');
for (const k of ['enabled', 'routeCharacters', 'routeWorld']) await front({ type: 'set', key: k, value: true });

// 5. A chat without the MHA books, and a broken entry list, never block a reply.
answer = await sp.wi({ ...ctxFor(chat), entries: lumiBooks['book-other'] });
assert.equal(answer, undefined);
answer = await sp.wi({ ...ctxFor(chat), entries: null, messages: null });
assert.equal(answer, undefined);

// 6. An edited book is read again.
const story = lumiBooks['book-mha_3_story_progression_slim'];
const edited = allEntries.map(e => (e === story[10] ? { ...e, content: `${e.content} Edited.` } : { ...e }));
t = Date.now();
answer = await sp.wi({ ...ctxFor(chat, sp.meta), entries: edited });
console.log(`after an edit to the story book: routed in ${Date.now() - t} ms (book read again)`);
assert.ok(answer.forced.length >= 2);

// 7. The drawer tab on a stand-in DOM.
class Node {
    constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.listeners = {}; this._text = ''; this.parentNode = null; this.className = ''; this.value = ''; this.checked = false; this.disabled = false; }
    setAttribute(k, v) { this.attrs[k] = v; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    append(...cs) { for (const c of cs) this.appendChild(c); }
    removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    fire(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
    set textContent(v) { this._text = String(v); this.children = []; }
    get textContent() { return this._text + this.children.map(c => c.textContent).join(''); }
    walk(fn) { fn(this); for (const c of this.children) c.walk(fn); }
}
globalThis.document = { createElement: tag => new Node(tag), activeElement: null };
const tabRoot = new Node('div');
const sentToBackend = [];
let backendHandler = null;
let activate = null;
const injected = [];
const ctx = {
    dom: { addStyle: () => () => {}, inject: (target, html) => { const node = new Node('div'); node._text = html; target.appendChild(node); injected.push(html); return node; }, uninject: node => node.parentNode?.removeChild(node), cleanup: () => {} },
    ui: { registerDrawerTab: () => ({ root: tabRoot, setBadge: () => {}, activate: () => {}, onActivate: fn => { activate = fn; return () => {}; }, destroy: () => {} }) },
    sendToBackend: payload => sentToBackend.push(payload),
    onBackendMessage: fn => { backendHandler = fn; return () => {}; },
};
const { setup } = await import(pathToFileURL(path.join(here, '../dist/frontend.js')).href);
const cleanup = setup(ctx);
assert.deepEqual(sentToBackend[0], { type: 'hello' });
activate();
assert.equal(sentToBackend.length, 2);
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
backendHandler(state);
let checks = 0; let numbers = 0; let selects = 0;
tabRoot.walk(node => { if (node.tagName === 'input' && node.attrs.type === 'checkbox') checks++; if (node.attrs.type === 'number') numbers++; if (node.tagName === 'select') selects++; });
console.log(`tab: ${checks} checkboxes, ${numbers} number boxes, ${selects} menus, status injected (${injected.at(-1).length} chars)`);
assert.ok(checks >= 30 && numbers >= 15 && selects === 2);
let maxScenesBox = null;
tabRoot.walk(node => { if (node.attrs.id === 'mha-set-maxScenes') maxScenesBox = node; });
assert.equal(maxScenesBox.value, '5', 'settings shown');
maxScenesBox.value = '7';
maxScenesBox.fire('change');
assert.deepEqual(sentToBackend.at(-1), { type: 'set', key: 'maxScenes', value: 7 });
backendHandler({ type: 'found', results: [{ uid: 5, label: 'MHA-05 · Test' }], note: '' });
let pinButton = null;
tabRoot.walk(node => { if (node.tagName === 'button' && node.textContent === 'Pin') pinButton = node; });
pinButton.fire('click');
assert.deepEqual(sentToBackend.at(-1), { type: 'pin', uid: 5 });
backendHandler({ type: 'notice', text: 'Hello', level: 'warning' });
cleanup();
console.log('\nall checks passed');
process.exit(0);
