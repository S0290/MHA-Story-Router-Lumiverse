// Exercises the port's own parts on a stand-in Spindle API: reading the books ahead, the tab's requests (settings,
// era, facts, find and pin, what-ifs, gender swaps, dossiers), the note in the prompt, the carriers and entry groups, and the
// drawer tab itself on a small stand-in DOM. Usage: node tests/flows.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';

// On a busy computer: SLOW=5 waits five times as long everywhere.
const SLOW = Number(process.env.SLOW) || 1, pause = ms => new Promise(r => setTimeout(r, ms * SLOW));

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
    const book = JSON.parse(fs.readFileSync(path.join(process.env.WORLDS_DIR ?? path.join(root, 'worlds'), `${name}.json`), 'utf8'));
    lumiBooks[`book-${name}`] = Object.values(book.entries).map(raw => ({
        id: `e${++n}`, world_book_id: `book-${name}`, uid: crypto.randomUUID(), comment: raw.comment || '', content: raw.content || '',
        disabled: raw.disable === true, constant: !!raw.constant, extensions: { ...raw.extensions, mha_st: { uid: raw.uid, order: raw.order } },
        key: raw.key ?? [], keysecondary: raw.keysecondary ?? [], order_value: raw.displayIndex, group_name: raw.group || '', priority: 10,
    }));
}
lumiBooks['book-other'] = [{ id: 'x1', world_book_id: 'book-other', comment: 'Unrelated', content: 'Something else.', disabled: false, constant: true, extensions: {}, key: [], order_value: 1, group_name: '' }];
const allEntries = Object.values(lumiBooks).flat();
const byId = new Map(allEntries.map(e => [e.id, e]));

const granted = new Set();
const sp = { wi: null, prompt: null, front: null, on: {}, sent: [], toasts: [], meta: {}, saved: null, listCalls: 0 };
/** What Lumiverse does between the two hooks: the pages of the first hook's answer stand in the prompt. Not when it did not wait (sp.skips). */
const wentIn = new Map();
const firstHook = h => async ctx => { const a = await h(ctx); const text = new Map((a?.mutated ?? []).map(m => [m.id, m.content])); wentIn.set(ctx.chatId, (a?.forced ?? []).map(id => text.get(id)).join('\n')); return a; };
const secondHook = h => async (messages, context) => {
    const pages = wentIn.get(context.chatId);
    if (!pages || sp.skips) return h(messages, context);
    const given = [{ role: 'system', content: pages }, ...messages], r = await h(given, context);
    return r === given ? messages : Array.isArray(r) ? r.slice(1) : { ...r, messages: r.messages.slice(1), breakdown: r.breakdown.map(b => ({ ...b, messageIndex: b.messageIndex - 1 })) };
};
globalThis.spindle = {
    log: { info: m => { if (process.env.VERBOSE) console.log('[port]', m); }, warn: m => console.log('[port warn]', m), error: m => console.error('[port error]', m) },
    userStorage: {
        getJson: async (p, o) => (p !== 'room.json' ? o.fallback : sp.roomMute ? new Promise(() => {}) : structuredClone(sp.room ?? o.fallback)),
        setJson: async (p, v) => { const saved = structuredClone(v); if (sp.saveMs) await new Promise(r => setTimeout(r, sp.saveMs)); if (p === 'room.json') sp.room = saved; else sp.saved = saved; },
    },
    chats: { get: async id => ({ id, metadata: id === 'chat-1' ? sp.meta : {} }), update: async (id, input) => { sp.meta = structuredClone(input.metadata); return { id }; }, getActive: async () => ({ id: sp.active ?? 'chat-1' }) },
    world_books: {
        list: async () => ({ data: Object.keys(lumiBooks).map(id => ({ id, name: id.replace('book-', '') })), total: Object.keys(lumiBooks).length }),
        get: async id => ({ id, name: id.replace('book-', '') }),
        entries: { list: async (id, { limit, offset }) => { sp.listCalls++; return { data: lumiBooks[id].slice(offset, offset + limit), total: lumiBooks[id].length }; } },
    },
    // As in Lumiverse, what needs a permission is refused while it is not granted.
    registerWorldInfoInterceptor: h => { if (granted.has('generation')) sp.wi = firstHook(h); },
    registerInterceptor: h => { if (granted.has('interceptor')) sp.prompt = secondHook(h); },
    permissions: { onChanged: h => { sp.permission = h; return () => {}; } },
    onFrontendMessage: h => { sp.front = h; },
    on: (name, h) => { if (name === 'GENERATION_ENDED' && !granted.has('generation')) return () => {}; sp.on[name] = h; return () => { delete sp.on[name]; }; },
    sendToFrontend: payload => sp.sent.push(payload),
    toast: { info: (...a) => sp.toasts.push(a) },
    generate: { dryRun: async (input, userId) => (sp.dry ? sp.dry(input, userId) : {}) },
    connections: { list: async userId => { if (!userId) throw new Error('userId is required for operator-scoped extensions'); return structuredClone(sp.connections ?? []); } },
    personas: { getActive: async userId => { if (!userId) throw new Error('userId is required for operator-scoped extensions'); if (sp.persona === 'refused') throw new Error('PERMISSION_DENIED'); return sp.persona ?? null; } },
    macros: { resolve: async (template, options = {}) => { if (!options.userId) throw new Error('userId is required for operator-scoped extensions'); if (sp.macroMs) await new Promise(r => setTimeout(r, sp.macroMs)); sp.macroCalls = (sp.macroCalls ?? 0) + 1; if (sp.macros === 'fail') throw new Error('no macros'); if (sp.macros === 'hang') return new Promise(() => {}); return { text: template.replace(/\{\{(\w+)\}\}/g, (m, k) => sp.macros?.[k] ?? { user: 'User', persona: '', isGroupChat: 'no', char: 'Card', description: 'My Hero Academia RPG', personality: '', scenario: '', system: '' }[k] ?? m), diagnostics: [] }; } },
};

const t0 = Date.now();
await import(pathToFileURL(path.join(here, '../dist/backend.js')).href);
// 0. Switched on first, permissions allowed afterwards: routing starts with the permission, not with the next restart.
assert.ok(!sp.wi && !sp.prompt, 'nothing without permission');
for (const permission of ['generation', 'interceptor', 'chats', 'world_books', 'personas']) { granted.add(permission); sp.permission?.({ extensionId: 'mha_story_router', permission, granted: true, allGranted: [...granted] }); }
assert.ok(sp.wi && sp.prompt && sp.on.GENERATION_ENDED, 'signed up once the permissions are there');
// Reading ahead starts two seconds after loading; wait until its page reads stop (building blocks the timers).
for (let last = -1, still = 0; still < 3; ) {
    await pause(500);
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
assert.ok(firstMs < 8000 * SLOW, 'the books were read ahead'); // reading them takes about 20 s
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
assert.ok(!Array.isArray(res), 'a chat Lumiverse handed no books over for is served from the library');

// 3. The tab's requests.
const front = async payload => { sp.sent.length = 0; await sp.front(payload, 'user-1'); await pause(20); return sp.sent.slice(); };
let out = await front({ type: 'hello' });
let state = out.find(p => p.type === 'state');
assert.ok(state && state.statusHtml.includes('mha-book'), 'status shown');
assert.equal(state.settings.maxScenes, 5);
assert.ok(state.whatIfs.any && state.whatIfs.auto && Array.isArray(state.whatIfs.on) && state.whatIfs.add.length > 5, 'what-ifs listed by period');
assert.deepEqual([state.swaps.lines, state.swaps.everywhere], [[], false], 'no gender swap yet');
console.log(`status: ${state.statusHtml.length} chars of HTML, ${state.whatIfs.add.flatMap(g => g.items).length} what-ifs to add in ${state.whatIfs.add.length} groups`);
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

out = await front({ type: 'facts', text: 'Twice is alive.\n\n  Ren Aoki is a lieutenant.  ' });
assert.deepEqual(sp.meta.mha_story_router.facts, ['Twice is alive.', 'Ren Aoki is a lieutenant.']);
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

// 3a. What-ifs: added by hand and removed; one that the chat shows can be taken back and brought back.
const mine = () => sp.meta.mha_story_router;
const show = async () => (await front({ type: 'hello' })).find(p => p.type === 'state');
const bot = (era, prose, cast, extra = '') => ({ id: 'b', role: 'assistant', is_user: false, is_greeting: false, swipe_id: 0, index_in_chat: 1, content: `*${prose}*\n<!-- MHA_CURRENT ${era} | Scene=none; ${extra}Cast: ${cast} -->` });
const says = content => ({ id: 'u', role: 'user', is_user: true, is_greeting: false, swipe_id: 0, index_in_chat: 2, content });
const hideout = [{ ...chat[0] }, says('I sit down with the League.'), bot('MHA-13', 'Mr. Compress shuffles his cards. Magne leans on the bar.', 'Mr. Compress, Magne, Shoto Todoroki'), says('*I nod to Mr. Compress and Magne.*')];
/** What goes out for a chat: the note and the text of every book, routed or found by its own keys. */
const goesOut = async (messages, meta = sp.meta, extra = {}) => {
    const a = await sp.wi({ ...ctxFor(messages, meta), ...extra });
    const p = await sp.prompt(prompt, { chatId: extra.chatId ?? 'chat-1', userId: 'user-1', generationType: extra.generationType ?? 'normal', isDryRun: extra.isDryRun ?? true });
    return { a, text: a.mutated.map(m => m.content).join('\n'), note: Array.isArray(p) ? '' : p.messages[p.breakdown[0].messageIndex].content };
};
await front({ type: 'facts', text: '' });
let g = await goesOut(hideout);
assert.ok(/Overhaul[^.]*\barm\b|prosthetic|lost (?:his|the) left arm/i.test(g.text), 'canon: Compress has lost his arm');
await front({ type: 'whatif', id: 'COMPRESS_ARM', do: 'add' });
assert.deepEqual(mine().branches, ['COMPRESS_ARM']);
g = await goesOut(hideout);
assert.ok(!/lost (?:his|the) left arm|left arm (?:is )?(?:gone|missing)/i.test(g.text), 'and here he has not');
assert.ok(/still has both of his own arms/.test(g.note), 'the note says so');
state = await show();
assert.deepEqual(state.whatIfs.on.map(x => x.id), ['COMPRESS_ARM']);
assert.ok(!state.whatIfs.add.some(x => x.items.some(i => i.id === 'COMPRESS_ARM')), 'one that is on is not offered again');
assert.ok(/What-ifs that hold: Mr\. Compress keeps his left arm\./.test(state.statusHtml), 'the status names it');
await front({ type: 'whatif', id: 'COMPRESS_ARM', do: 'remove' });
assert.deepEqual([mine().branches, mine().off], [[], []], 'one of the player\'s own is simply gone');
await front({ type: 'facts', text: 'Magne is alive.' });
await goesOut(hideout);
state = await show();
assert.deepEqual(state.whatIfs.on.map(x => x.id), ['MAGNE_ALIVE'], 'a fact switches one on');
await front({ type: 'whatif', id: 'MAGNE_ALIVE', do: 'remove' });
assert.deepEqual(mine().off, ['MAGNE_ALIVE'], 'and it stays off once taken back');
await goesOut(hideout);
state = await show();
assert.deepEqual([state.whatIfs.on.length, state.whatIfs.off.map(x => x.id)], [0, ['MAGNE_ALIVE']]);
await front({ type: 'whatif', id: 'MAGNE_ALIVE', do: 'undo' });
await front({ type: 'set', key: 'autoWhatIfs', value: false });
await goesOut(hideout);
state = await show();
assert.deepEqual([state.whatIfs.auto, state.whatIfs.on.length, state.whatIfs.off.length], [false, 0, 0], 'nothing switches itself on when that is off');
await front({ type: 'set', key: 'autoWhatIfs', value: true });
await front({ type: 'facts', text: '' });

// 3a2. Gender swap: the lines of the field, in this chat or in every chat; what the chat itself says; names nobody has.
g = await goesOut(hideout);
assert.ok(/\bShoto\b/.test(g.text), 'canon: Shoto');
await front({ type: 'swaps', text: 'Shoto Todoroki = Shoko\n Nobody Atall ', everywhere: false });
assert.deepEqual(mine().swaps, ['Shoto Todoroki = Shoko', 'Nobody Atall']);
g = await goesOut(hideout);
assert.ok(/\bShoko\b/.test(g.text) && !/\bShoto\b/.test(g.text), 'every page that goes out calls her Shoko');
assert.ok(/Shoko/.test(g.note), 'the note says who she is');
state = await show();
assert.equal(state.swaps.unknown.length, 1, 'a name that is not in the books is said to be unknown');
assert.ok(/Shoko|female/.test(state.statusHtml), 'the status names her');
// A lorebook of the player's own, or their own entry in one of the three books, stays as it was written.
const written = allEntries.concat([{ id: 'own-shoto', world_book_id: 'book-mha_1_characters_progression_slim', comment: 'Ryo', content: 'Ryo loves Shoto Todoroki.', disabled: false, constant: true, extensions: {}, key: ['Ryo'], order_value: 1, group_name: '' }, { id: 'own-book', world_book_id: 'book-other', comment: 'Mine', content: 'Shoto lives next door.', disabled: false, constant: true, extensions: {}, key: [], order_value: 1, group_name: '' }]);
g = await goesOut(hideout, sp.meta, { entries: written });
assert.ok(!g.a.mutated.some(m => /^own/.test(m.id)) && !g.a.disabled.some(id => /^own/.test(id)), 'the player\'s own entries stay as they are');
// A description after a semicolon is kept with the line; one that is too long is said to be cut.
await front({ type: 'swaps', text: `Shoto Todoroki = Shoko; short hair, quiet\nIzuku Midoriya = Izumi; ${'green '.repeat(900)}`, everywhere: false });
assert.equal(mine().swaps[0], 'Shoto Todoroki = Shoko; short hair, quiet');
g = await goesOut(hideout);
assert.ok(/As the player describes her: short hair, quiet\./.test(g.note), 'the bot reads the description');
state = await show();
assert.deepEqual([state.swaps.unknown.length, /^Izumi: the description is longer than 4,000 characters/.test(state.swaps.unknown[0])], [1, true], 'a description that is too long is said to be cut');
await front({ type: 'swaps', text: 'Shoto Todoroki = Shoko', everywhere: true });
assert.deepEqual([mine().swaps, sp.saved.swapsEverywhere], [null, ['Shoto Todoroki = Shoko']], 'in every chat');
g = await goesOut(hideout, {}, { chatId: 'chat-8' });
assert.ok(/\bShoko\b/.test(g.text) && !/\bShoto\b/.test(g.text), 'and in one that has no lines of its own');
await front({ type: 'swaps', text: 'Shoto Todoroki = Shoko', everywhere: false });
assert.deepEqual([mine().swaps, sp.saved.swapsEverywhere], [['Shoto Todoroki = Shoko'], []], 'and back to this chat only');
await front({ type: 'swaps', text: '', everywhere: false });
assert.deepEqual(mine().swaps, []);
await front({ type: 'facts', text: 'Izuku Midoriya is a girl.' });
await goesOut(hideout);
state = await show();
assert.equal(state.swaps.found.length, 1, 'what the chat says of somebody is listed');
const girl = state.swaps.found[0].id;
await front({ type: 'swap', id: girl, do: 'remove' });
await goesOut(hideout);
state = await show();
assert.deepEqual([state.swaps.found.length, state.swaps.off.map(x => x.id)], [0, [girl]], 'and can be taken back');
await front({ type: 'swap', id: girl, do: 'undo' });
assert.deepEqual(mine().swapsOff, []);
await front({ type: 'facts', text: '' });

// 3a3. With the routing of a book off its pages keep their own keys, and still read as the story has it.
await front({ type: 'swaps', text: 'Shoto Todoroki = Shoko', everywhere: false });
await front({ type: 'set', key: 'routeWorld', value: false });
g = await goesOut(hideout);
assert.ok(!g.a.forced.some(id => /_2_world/.test(byId.get(id).world_book_id)) && !g.a.disabled.some(id => /_2_world/.test(byId.get(id).world_book_id)), 'the world book is left to its keys');
assert.ok(!g.a.mutated.some(m => /\bShoto\b/.test(m.content)), 'nothing turned by halves');
await front({ type: 'set', key: 'routeWorld', value: true });
await front({ type: 'swaps', text: '', everywhere: false });

// 3a4. Everyday pages come by the signs in a scene, and the tab switches them off. (Books from before 25 December 2026 have none.)
const everydayPages = Object.values(lumiBooks['book-mha_2_world_progression_tiered']).some(e => e.extensions.mha_router?.near);
const flat = [{ ...chat[0], content: 'Choose a stage, a role and a place.' }, says('I am Mio Hanabusa, a baker without a Quirk.'), bot('MHA-10', 'The agent spreads three floor plans on the desk.', 'Mio Hanabusa'), says('"I am looking for a flat to rent. How much is the deposit?"')];
if (everydayPages) {
    g = await goesOut(flat);
    assert.match(g.text, /EVERYDAY LIFE — RENTING A FLAT/, 'an everyday page comes up');
    assert.match((await show()).statusHtml, /everyday life in the scene[^<]*<\/span> [^<]*Renting a flat/, 'and the tab says why');
    await front({ type: 'set', key: 'maxEveryday', value: 0 });
    g = await goesOut(flat);
    assert.ok(!/EVERYDAY LIFE — RENTING A FLAT/.test(g.text), 'none with 0');
}
await front({ type: 'set', key: 'maxEveryday', value: 99 });
assert.equal(sp.saved.maxEveryday, 6, 'clamped to the range');
await front({ type: 'set', key: 'maxEveryday', value: 2 });

// 3a5. The clock of a battle, as the tab shows it: moved on by the time in the HUD, and over once all of it has passed.
const clock = (time, scene, cast) => { const b = bot('MHA-09', 'Smoke over the ward.', cast); return { ...b, content: `### WORLD STATE ###\n**Time:** July · ${time}\n**Location:** Yokohama → Kamino Ward\n**Scene:** MHA-09 — the raid\n***\n\n${b.content.replace('Scene=none', `Scene=${scene}`)}` }; };
const raid = [{ ...chat[0], content: 'Choose a stage, a role and a place.' }, says('I am Ren Aoki, a reporter.'), clock('20:50', '04.02', 'Ren Aoki, Kamui Woods')];
g = await goesOut([...raid, says('*I go on filming.*'), clock('21:35', 'none', 'Ren Aoki'), says('*I look over the ward.*')]);
assert.match((await show()).statusHtml, /Other fronts: The Kamino raid[^<]*step \d+ of \d+, moved on by the story&#39;s clock \(about 45 minutes\): /, 'the tab shows the clock');
assert.match(g.note, /about 45 minutes of story time have passed/);
g = await goesOut([...raid, says('*Five hours later I am back at my desk.*')]);
const over = (await show()).statusHtml;
assert.match(over, /over by the story&#39;s clock\. Nothing is sent\./, 'and that the event is over');
assert.ok(!/Every front with a line at this step/.test(over) && !/\[Elsewhere right now/.test(g.note));

// 3a6. How often the bot was asked about something long past is counted for real replies only.
// Two quick changes to the same field, the first still being saved: the last one stays.
sp.saveMs = 30;
for (const everywhere of [false, true, false]) sp.front({ type: 'swaps', text: 'Shoto Todoroki = Shoko', everywhere }, 'user-1');
await pause(400);
sp.saveMs = 0;
await front({ type: 'hello' });
assert.deepEqual(sp.saved.swapsEverywhere, [], 'not in every chat after all');
assert.deepEqual(mine().swaps, ['Shoto Todoroki = Shoko'], 'but in this one');
const late = [{ ...chat[0] }, says('I join the League.'), bot('MHA-11', 'Mr. Compress takes off his hat.', 'Mr. Compress'), says('*I bow.*'), ...Array.from({ length: 4 }, () => [bot('MHA-13', 'Mr. Compress deals the cards.', 'Mr. Compress'), says('*I pick up mine.*')]).flat()];
g = await goesOut(late);
assert.deepEqual(mine().asked ?? {}, {}, 'a dry run counts nothing');
await goesOut(late, sp.meta, { isDryRun: false, generationType: 'quiet' });
await pause(30);
assert.deepEqual(mine().asked ?? {}, {}, 'nor does a quiet one');
await goesOut(late, sp.meta, { isDryRun: false });
await pause(30);
assert.deepEqual(Object.values(mine().asked ?? {}), [1], 'a real one does');
await goesOut(late, sp.meta, { isDryRun: false, generationType: 'swipe' });
await pause(30);
assert.deepEqual(Object.values(mine().asked ?? {}), [1], 'another version of the same reply does not count again');
const further = [...late, bot('MHA-13', 'Mr. Compress deals the cards.', 'Mr. Compress'), says('*I pick up mine.*')];
await goesOut(further, sp.meta, { isDryRun: false });
await pause(30);
assert.deepEqual(Object.values(mine().asked ?? {}), [2], 'the next reply does');
console.log(`asked about turning points long past: ${JSON.stringify(mine().asked)}`);
sp.meta = { ...sp.meta, mha_story_router: { ...mine(), asked: {} } };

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
// Every version of a reply gets the dossier the first one had, and the next reply does not. One asked for while a reply is being written goes out with the next.
const inFull = html => [...html.matchAll(/dossier \(asked for\)<\/span> ([^<]*)/g)].map(m => m[1].trim());
await front({ type: 'dossier', name: 'Mirko' });
await goesOut(hideout, sp.meta, { isDryRun: false });
assert.equal(inFull((await show()).statusHtml).length, 1, 'the first version has it');
out = await front({ type: 'dossier', name: 'Crust' });
console.log(`dossier while the bot writes: ${out.find(p => p.type === 'notice')?.text}`);
sp.on.GENERATION_ENDED({ chatId: 'chat-1' });
assert.deepEqual((await show()).dossierAsk.length, 1, 'asked for while the reply was being written: still to go out');
await goesOut(hideout, sp.meta, { isDryRun: false, generationType: 'swipe' });
assert.equal(inFull((await show()).statusHtml).length, 2, 'another version has the first one again, and the new one');
sp.on.GENERATION_ENDED({ chatId: 'chat-1', error: 'The connection was lost' });
assert.deepEqual((await show()).dossierAsk.length, 1, 'a reply that failed uses none up');
await goesOut(hideout, sp.meta, { isDryRun: false, generationType: 'swipe' });
sp.on.GENERATION_ENDED({ chatId: 'chat-1' });
const cutOff = { id: 'half', role: 'assistant', is_user: false, is_greeting: false, swipe_id: 0, index_in_chat: 1, content: '*Mr. Compress turns over the first card and' };
await goesOut([...hideout, cutOff], sp.meta, { isDryRun: false, generationType: 'continue' });
assert.equal(inFull((await show()).statusHtml).length, 2, 'the second half of a reply that was cut off has them too');
await goesOut([...hideout, bot('MHA-13', 'Mr. Compress bows.', 'Mr. Compress, Magne'), says('*I nod.*')], sp.meta, { isDryRun: false });
assert.equal(inFull((await show()).statusHtml).length, 0, 'the next reply does not');
sp.on.GENERATION_ENDED({ chatId: 'chat-1' });
// Whoever the player has named just before the reply that was cut off belongs to its second half, which the first hook does not know it is.
const toRappa = [...hideout.slice(0, 3), says('*I go to see Kendo Rappa.*'), cutOff], seenIn = html => /Quirk of someone in the scene: Kendo Rappa/.test(html);
await sp.wi(ctxFor(toRappa, sp.meta));
assert.ok(!seenIn((await show()).statusHtml), 'not known yet');
await goesOut(toRappa, sp.meta, { isDryRun: false, generationType: 'continue' });
assert.ok(seenIn((await show()).statusHtml), 'known with the second hook');
sp.on.GENERATION_ENDED({ chatId: 'chat-1' });
// Two copies of a book: the one with more pages of this extension is used, whatever the order, and the player is told.
const older = lumiBooks['book-mha_2_world_progression_tiered'].filter(e => e.extensions.mha_router).slice(0, 300).map(e => ({ ...e, id: `old-${e.id}`, world_book_id: 'book-older' }));
await sp.wi({ ...ctxFor(hideout, sp.meta), entries: [...older, ...allEntries].map(e => ({ ...e })) });
state = await show();
assert.ok(/The world lorebook is attached to this chat more than once\. Used: mha_2_world_progression_tiered\. Detach: /.test(state.statusHtml), 'two copies');
await sp.wi(ctxFor(hideout, sp.meta));
assert.ok(!/more than once/.test((await show()).statusHtml), 'one again');
out = await front({ type: 'dossier', name: 'Nobody Atall' });
assert.ok(out.some(p => p.type === 'notice' && /no dossier/i.test(p.text)));

// 3b. What the bot has noted: a change is listed, can be struck out and brought back; the same for whom the player plays.
const noted = { id: 'n1', role: 'assistant', is_user: false, is_greeting: false, swipe_id: 0, index_in_chat: 1, content: '*Iida looks at his hand.*\n<!-- MHA_CURRENT MHA-07 | Scene=none; Player: Tsuyu Asui (a villain of the League); Changed: Tenya Iida (lost his left hand); Cast: Tenya Iida -->' };
const withNotes = [{ ...chat[0] }, { ...chat[0], id: 'n0', role: 'user', is_user: true, is_greeting: false, content: 'I play Tsuyu Asui, a villain.' }, noted, { ...chat[0], id: 'n2', role: 'user', is_user: true, is_greeting: false, content: '*I nod.*' }];
await sp.wi(ctxFor(withNotes, sp.meta));
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.equal(state.changed.length, 1, 'the change is listed');
assert.ok(/Iida/.test(state.changed[0].label) && state.played && /Tsuyu/.test(state.played.label), 'whom the player plays is listed');
state = (await front({ type: 'strike', key: state.changed[0].key })).find(p => p.type === 'state');
assert.equal(state.changed.length, 0, 'struck out');
state = (await front({ type: 'strike', key: state.played.key })).find(p => p.type === 'state');
assert.equal(state.played, null, 'asked again');
assert.equal(state.struck, 2);
state = (await front({ type: 'restore' })).find(p => p.type === 'state');
assert.ok(state.changed.length === 1 && state.played && state.struck === 0, 'brought back');

// 3c. A chat from another world with the books switched on for everything: every entry left out, no note. Books attached
// to the character, a period set by hand, or macros that give no answer: routed as usual.
const other = [{ ...chat[0], content: '"Good morning! Fresh bread?"' }, { ...chat[0], id: 'o1', role: 'user', is_user: true, is_greeting: false, content: '"Two loaves, please."' }];
const everywhere = source => allEntries.map(e => ({ ...e, book_source: source }));
const long = ' The bakery opens at five and the bread is sold by nine. In the evening the lamps are lit and somebody reads aloud from a book.'.repeat(36);
const baker = { user: 'Robin', persona: 'A gardener.', description: 'A baker by the sea.' + long };
let asked = 0;
const ask = async (source, macros, meta = {}) => { sp.macros = macros; const id = `chat-2-${++asked}`; const a = await sp.wi({ ...ctxFor(other, meta), chatId: id, entries: everywhere(source) }); const p = await sp.prompt(prompt, { chatId: id, userId: 'user-1', generationType: 'normal', isDryRun: true }); return { a, note: !Array.isArray(p) }; };
let o = await ask('global', baker);
assert.ok(o.a.forced.length === 0 && !o.note, 'nothing goes into a chat from another world');
assert.equal(o.a.disabled.length, allEntries.filter(e => e.world_book_id !== 'book-other' && !e.disabled).length, 'every MHA entry is left out');
assert.ok(!o.a.disabled.includes('x1'), 'other books stay');
for (const [what, args] of [['attached to the character', ['character', baker]], ['no word on where the book comes from', [undefined, baker]], ['a period set by hand', ['global', baker, { mha_story_router: { eraOverride: 'MHA-05' } }]], ['macros that fail', ['global', 'fail']], ['a group', ['global', { ...baker, isGroupChat: 'yes' }]], ['an MHA persona', ['global', { ...baker, persona: 'A U.A. student with a Quirk that makes a hero of them.' }]]]) {
    o = await ask(...args);
    assert.ok(o.note, `${what}: routed as usual`);
}
t = Date.now();
o = await ask('global', 'hang');
assert.ok(o.note && Date.now() - t < 6000, 'a macro engine that does not answer holds up no reply');
sp.macros = null;
await sp.wi(ctxFor(chat, sp.meta));

// 3d. The author's note, the example messages and the instructions of the card count as signs of the world too.
o = await ask('global', baker, { authors_note: { content: 'A My Hero Academia story.' } });
assert.ok(o.note, "the author's note is read");
o = await ask('global', { ...baker, mesExamples: 'Welcome to U.A. High.' });
assert.ok(o.note, 'the example messages are read');
o = await ask('global', { ...baker, charPostHistoryInstructions: 'You narrate My Hero Academia.' });
assert.ok(o.note, 'the instructions of the card are read');

// 3e. A lorebook of the player's own with the MHA entries merged into it keeps its other entries.
sp.macros = baker;
if (process.env.BOOKS === 'late') {
    // Lumiverse waits ten seconds for the first hook and then goes on without it; and books that are not attached never get there.
    const stored = lines.slice(1).map((m, i) => ({ id: `s${i}`, role: m.is_user ? 'user' : 'assistant', content: String(m.mes ?? ''), hidden: !!m.is_system }));
    // (What the player has hidden is read from the stored chat and not handed over, so the two ways are compared without it.)
    let stands = stored.filter(m => !m.hidden);
    spindle.chat = { getMessages: async () => (sp.mute ? new Promise(() => {}) : structuredClone(stands)) };
    const seen = stored.filter(m => !m.hidden), promptOf = list => [{ role: 'system', content: 'SYS' }, ...list.map(m => ({ role: m.role, content: m.content, __isChatHistory: true, sourceMessageId: m.id })), { role: 'system', content: 'POST' }];
    const context = (chatId, more = {}) => ({ chatId, userId: 'user-1', generationType: 'normal', isDryRun: false, ...more });
    const linesOf = t => new Set(t.split('\n').map(l => l.trim()).filter(l => l.length > 30 && !l.includes('{{')));
    const has = (r, want) => { const all = linesOf((Array.isArray(r) ? r : r.messages).map(m => m.content).join('\n')); return [...linesOf(want)].filter(l => !all.has(l)).length; };
    const ask = (chatId, extra) => sp.wi({ ...ctxFor(chat, {}), chatId, entries: allEntries, ...extra });

    const a = await ask('late-1'); const want = wentIn.get('late-1'); assert.ok(want.length > 5000);
    let r = await sp.prompt(promptOf(seen), context('late-1'));
    assert.equal(r.messages.length, seen.length + 3, 'in time: only the note is added'); const usual = r;
    // 1. Skipped, with a page of another time that its own keys brought up.
    sp.skips = true; await ask('late-1');
    const wrong = allEntries.find(e => a.disabled.includes(e.id) && e.content.length > 400 && !e.content.includes('{{'));
    const p = promptOf(seen); p.splice(1, 0, { role: 'system', content: `Before.\n${wrong.content.trim()}\nAfter.` });
    r = await sp.prompt(p, context('late-1', { activatedWorldInfo: [{ id: wrong.id }] }));
    assert.equal(has(r, want), 0, 'skipped: every page is there'); assert.ok(!r.messages.some(m => m.content.includes(wrong.content.trim())), 'and the wrong one is gone');
    const at = r.breakdown.find(b => b.name === 'MHA lorebook pages').messageIndex; assert.ok(r.messages[at + 1].__isChatHistory && !r.messages[at].__isChatHistory && r.messages[at].content.length > 5000, 'right before the chat');
    assert.ok(/Scene=/.test(r.messages[r.breakdown.find(b => /menu/.test(b.name)).messageIndex].content), 'the note stands where the breakdown says');
    console.log(`skipped by Lumiverse: ${r.messages[at].content.length} characters of pages added, nothing missing`);
    // 2. The first hook is still at work when the second one comes.
    const slowly = ask('late-1'); r = await sp.prompt(promptOf(seen), context('late-1')); await slowly; assert.equal(has(r, want), 0, 'the second hook waits for the first');
    // 3. The books are not attached at all: the same pages from the library, for a new reply and for one made anew.
    r = await sp.prompt(promptOf(seen), context('late-2')); console.log(`from the library: ${has(r, want)} of ${linesOf(want).size} lines missing`);
    assert.ok(r.messages.length === usual.messages.length + 1);
    stands = [...seen, { id: 'x', role: 'assistant', content: '### WORLD STATE ###\n**Scene:** MHA-22 — War | x\n<!-- MHA_CURRENT MHA-22 | Scene=none; Cast: Dabi -->' }];
    for (const given of [promptOf(seen), promptOf(seen).map(({ role, content }) => ({ role, content }))]) { r = await sp.prompt(given, context('late-2', { generationType: 'swipe' })); assert.equal(has(r, want), 0, 'the reply made anew is not read'); }
    // 4. Shortened by Lumiverse: the oldest messages make room.
    stands = stored; const tail = seen.slice(-12); r = await sp.prompt(promptOf(tail), context('late-2')); const kept = r.messages.filter(m => m.__isChatHistory).length; assert.ok(kept < 12 && kept >= 8, `makes room (${kept})`);
    // 4a. The first reply of a chat keeps to the context size as well: by the last reply elsewhere, also after a restart, or by a trial run.
    const old = Array.from({ length: 400 }, (_, i) => ({ id: `f${i}`, role: i % 2 ? 'user' : 'assistant', content: `We talk about the weather, and nothing comes of it. ${'And so on. '.repeat(70)}` }));
    const long = [...old, ...seen], size = m => m.reduce((n, x) => n + x.content.length, 0), full = size(promptOf(long)), left = r => (Array.isArray(r) ? r : r.messages).filter(m => m.__isChatHistory).length;
    const stats = (chars, budget) => ({ enabled: true, fixedTokens: 100, chatHistoryTokensAfter: Math.round(chars / 4) - 100, inputBudget: budget });
    stands = long; r = await sp.prompt(promptOf(long), context('room-1')); assert.equal(left(r), long.length, 'nothing to go by yet, and nothing left out by Lumiverse: it stays whole');
    sp.on.GENERATION_IN_PROGRESS({ chatId: 'room-1', contextClipStats: stats(full, Math.round(full / 4) + 500) }, 'user-1'); await new Promise(go => setTimeout(go, 20));
    assert.ok(sp.room?.budget > 0 && Math.abs(sp.room.perToken - 4) < 0.1, 'the size is noted');
    // (The books in the library are the first player's. For the others only the size is looked at.)
    const fits = (r, what, books = true) => { const all = size(r.messages); assert.ok(all <= (full / 4 + 500) * 4.01 && all > full * 0.98 && left(r) < long.length, `${what}: ${all} of ${full + 2000} characters, ${left(r)} of ${long.length} messages`); if (books) assert.equal(has(r, want), 0, `${what}: every page is there`); console.log(`context size, ${what}: ${left(r)} of ${long.length} messages stay, ${all} of ${full + 2000} characters`); };
    fits(await sp.prompt(promptOf(long), context('room-1')), 'second reply');
    fits(await sp.prompt(promptOf(long), context('room-2')), 'first reply of the next chat');
    fits(await sp.prompt(promptOf(long), context('room-3', { userId: 'user-2' })), 'first reply after a restart', false);
    const more = [...old.map(m => ({ ...m, id: `g${m.id}` })), ...long]; stands = more; r = await sp.prompt(promptOf(more), context('room-4')); assert.equal(left(r), more.length, 'a prompt that is larger already has a preset with more room');
    stands = long; sp.roomMute = true; let began = Date.now(); r = await sp.prompt(promptOf(long), context('room-5', { userId: 'user-3' })); assert.ok(left(r) === long.length && Date.now() - began < 9000, `a storage that never answers holds up nothing (${Date.now() - began} ms)`);
    sp.dry = async ({ chatId }) => { await sp.prompt(promptOf(long), context(chatId, { userId: 'user-3', isDryRun: true })); return { contextClipStats: stats(full, Math.round(full / 4) + 500) }; };
    sp.active = 'room-6'; await sp.front({ type: 'refresh', here: 'room-6' }, 'user-3'); await new Promise(go => setTimeout(go, 3000)); sp.active = undefined; sp.dry = null;
    fits(await sp.prompt(promptOf(long), context('room-6', { userId: 'user-3' })), 'first reply after a trial run', false); sp.roomMute = false;
    sp.on.GENERATION_IN_PROGRESS({ chatId: 'room-6', contextClipStats: { enabled: false } }, 'user-3'); r = await sp.prompt(promptOf(long), context('room-6', { userId: 'user-3' })); assert.equal(left(r), long.length, 'no limit set: nothing is left out');
    // 4b. A long dossier comes when it is asked for, and only then.
    const dossier = allEntries.find(e => /^Overhaul — complete character dossier/.test(e.comment)), talk = text => [...stored, { id: 'q', role: 'user', content: text }];
    for (const [text, comes] of [['Overhaul looks at me. "Chisaki?" I ask.', false], ['OOC: Show me the full dossier for Overhaul.', true]]) {
        stands = talk(text); r = await sp.prompt(promptOf(stands.filter(m => !m.hidden)), context('late-6')); const sample = dossier.content.split('\n').filter(l => l.length > 200 && !l.includes('{{')).slice(-3);
        console.log(`"${text}": dossier ${sample.every(l => r.messages.some(m => !m.__isChatHistory && m.content.includes(l))) ? 'there' : 'not there'}`); if (!comes) assert.ok(!sample.every(l => r.messages.some(m => !m.__isChatHistory && m.content.includes(l))), 'no dossier unasked');
    }
    // 5. Another bot's chat and a quiet request stay as they came. When Lumiverse never hands over the chat, the messages of the prompt have to do.
    stands = [{ id: 'o1', role: 'assistant', content: 'The tavern is full tonight, elf.' }, { id: 'o2', role: 'user', content: 'I order an ale and look at the dwarf.' }]; const other = promptOf(stands);
    r = await sp.prompt(other, context('late-3')); assert.equal(r, other, 'another bot\'s chat stays as it is');
    stands = stored; const quiet = promptOf(seen); assert.equal(await sp.prompt(quiet, context('late-4', { generationType: 'quiet' })), quiet);
    sp.mute = true; const s = Date.now(); r = await sp.prompt(quiet, context('late-5')); const took = Date.now() - s;
    assert.equal(has(r, want), 0, 'the pages come from the messages of the prompt'); assert.ok(took < 16000, `waits ${took} ms`); console.log(`Lumiverse never answers: goes on after ${took} ms, every page there`);
    const bare = [{ role: 'system', content: 'SYS' }]; assert.equal(await sp.prompt(bare, context('late-7')), bare, 'nothing to go by: as it came'); sp.mute = false;
    console.log('late: all checks passed'); process.exit(0);
}
// Run apart from the rest (BOOKS=normal), as it reads all three books a second time.
if (process.env.BOOKS === 'normal') {
    // The normal books, as Lumiverse's import leaves them: without the numbers. Same picks, and nothing to complain about.
    const bare = Object.entries(lumiBooks).flatMap(([, list]) => list.map(e => { const { mha_st, ...extensions } = e.extensions ?? {}; return { ...e, id: `bare-${e.id}`, world_book_id: `bare-${e.world_book_id}`, extensions }; }));
    const all = Object.values(lumiBooks).flat(), title = new Map([...all, ...bare].map(e => [e.id, e.comment]));
    const shown = r => { const out = new Set(r.disabled); return [...title.keys()].filter(id => !out.has(id)); };
    const chatOf = async (entries, chatId) => { const r = await sp.wi({ ...ctxFor(chat, {}), chatId, entries }); const has = new Set(entries.map(e => e.id)); return shown(r).filter(id => has.has(id)).map(id => title.get(id)); };
    const [a, b] = [await chatOf(all, 'chat-31'), await chatOf(bare, 'chat-32')];
    assert.ok(a.length > 0 && a.length < all.length);
    assert.deepEqual(b, a, 'the normal books bring up the same pages');
    console.log(`normal books: ${b.length} entries left in, the same as with the Lumiverse edition`);
    process.exit(0);
}
const mixed = [...lumiBooks['book-mha_1_characters_progression_slim'], ...Array.from({ length: 300 }, (_, i) => ({ id: `own${i}`, world_book_id: 'x', comment: `Silverwood ${i}`, content: 'Elves.', disabled: false, constant: i < 3, extensions: {}, key: ['elf'], order_value: i, group_name: '', priority: 10 }))].map(e => ({ ...e, world_book_id: 'book-mixed', book_source: 'global' }));
let m = await sp.wi({ ...ctxFor(other, {}), chatId: 'chat-3', entries: mixed });
assert.equal(m.disabled.filter(id => id.startsWith('own')).length, 0, 'the other entries of a merged book stay');
assert.equal(m.disabled.length, mixed.filter(e => !e.id.startsWith('own') && !e.disabled).length, 'and its MHA entries are left out');

// 3f. A period set in the tab while a reply is being prepared is kept, in that reply's chat and in the store.
sp.macros = null; sp.macroMs = 300;
const before = structuredClone(sp.meta);
const preparing = sp.wi(ctxFor(chat, structuredClone(sp.meta)));
await pause(60);
await front({ type: 'era', value: 'MHA-09' });
await preparing; sp.macroMs = 0;
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.equal(state.prefs.eraOverride, 'MHA-09', 'the period set in the meantime is not lost');
await sp.wi(ctxFor(chat, before));
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.equal(state.prefs.eraOverride, 'MHA-09', 'nor by a reply that was handed the settings of a moment before');
await front({ type: 'era', value: '' });

// 3g. What is pressed in the tab for another chat than the open one changes nothing, and the tab gets the open one.
const kept = JSON.stringify(sp.meta), toastsBefore = sp.toasts.length;
let sent = await front({ type: 'facts', text: 'Written for another chat.', chatId: 'chat-9' });
assert.equal(JSON.stringify(sp.meta), kept, 'nothing is written into the open chat');
assert.equal(sent.filter(p => p.type === 'state').at(-1)?.chatId, 'chat-1', 'the tab shows the open chat again');
// A reply that ends in a chat that is no longer open does not take over the tab.
sp.sent.length = 0;
await sp.wi({ ...ctxFor(chat, sp.meta), chatId: 'chat-4' });
await pause(80);
assert.ok(!sp.sent.some(p => p.type === 'state' && p.chatId === 'chat-4'), 'the state of a chat in the background is not sent');

// 3g. So little is said that nobody could tell: the books stay in, the note says so first, and so does the tab.
sp.macros = { ...baker, description: 'A baker by the sea.' };
sp.active = 'chat-7';
await sp.wi({ ...ctxFor(other, {}), chatId: 'chat-7', entries: everywhere('global') });
const unsure = await sp.prompt(prompt, { chatId: 'chat-7', userId: 'user-1', generationType: 'normal', isDryRun: true });
assert.ok(!Array.isArray(unsure), 'too little to tell: the note goes along');
assert.ok(JSON.stringify(unsure).includes('"[Nothing here says yet that this story is set in My Hero Academia.'), 'and it begins by saying that it cannot be told');
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.ok(/too little has been said to tell/.test(state.statusHtml), 'the tab says why');
await sp.wi({ ...ctxFor(other, {}), chatId: 'chat-7', entries: [] });
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.ok(/No MHA story, characters or world lorebook is attached/.test(state.statusHtml), 'books that are not attached are named as the reason');

// 3h. In a chat of another world the status names a book whose routing is off.
sp.macros = baker;
await front({ type: 'set', key: 'routeCharacters', value: false });
sp.active = 'chat-5';
await sp.wi({ ...ctxFor(other, {}), chatId: 'chat-5', entries: everywhere('global') });
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
assert.ok(/stay out of this chat/.test(state.statusHtml) && /its routing is off, so this book is using its own keys/.test(state.statusHtml), 'the status says so');
await front({ type: 'set', key: 'routeCharacters', value: true });
sp.active = null;
sp.macros = null;
await sp.wi(ctxFor(chat, sp.meta));

// 3i. The persona in use decides, not the one marked as default (which is what the macros answer with).
o = await ask('global', baker); assert.ok(!o.note, 'a chat from another world');
sp.persona = { id: 'p2', name: 'Izuku Midoriya', description: 'A student.', is_default: false };
o = await ask('global', baker);
assert.ok(o.note, 'the persona in use is an MHA one');
sp.persona = { id: 'p3', name: 'Robin', description: 'A gardener.', is_default: false };
o = await ask('global', { ...baker, user: 'Izuku Midoriya', persona: 'A U.A. student.' });
assert.ok(!o.note, 'the default persona says nothing about this chat');
sp.persona = 'refused';
o = await ask('global', baker);
assert.ok(!o.note, 'a chat of another world stays without, also when the persona cannot be read');
// Called like somebody in the book who has a name with a hyphen besides ("Can't Ya See-kun" is a Hiroshi): routed like anybody.
for (const name of ['Hiroshi', 'Haruhisa', 'Kodama', 'Tsuyoshi', 'Nori']) {
    sp.persona = { id: 'p4', name, description: 'A gardener.', is_default: false };
    o = await ask('character', baker);
    assert.ok(o.a && o.note, `a persona called ${name}: routed as usual`);
}
sp.persona = null;

// 3j. Two changes right after each other are both kept.
sp.macros = null;
await sp.wi(ctxFor(chat, sp.meta));
await front({ type: 'pin', uid: 5 });
const both = [sp.front({ type: 'facts', text: 'Twice is alive.' }, 'user-1'), sp.front({ type: 'unpin', uid: 5 }, 'user-1')];
await Promise.all(both);
await pause(60);
assert.deepEqual(sp.meta.mha_story_router.facts, ['Twice is alive.'], 'the facts are kept');
assert.deepEqual(sp.meta.mha_story_router.pins, [], 'and the pin is gone');
await front({ type: 'facts', text: '' });

// 3k. An entry edited to a text of the same length goes out as it is now.
const lively = allEntries.find(e => e.extensions?.mha_router && !e.disabled && /Birthday: \w+ \d\d/.test(e.content));
if (lively) {
    const was = lively.content;
    lively.content = was.replace(/(Birthday: \w+ )\d\d/, '$199');
    const again = await sp.wi(ctxFor(chat, sp.meta));
    lively.content = was;
    assert.ok(!(again.mutated ?? []).some(m => String(m.content ?? '').includes(was.slice(0, 400)) && !String(m.content).includes('99')), 'no old text');
    await sp.wi(ctxFor(chat, sp.meta));
}

// 3l. A person's full name is known without the characters book in the chat.
sp.macros = { user: 'Robin', persona: 'A gardener.', description: 'Tells stories.' };
const camie = [{ ...chat[0], content: 'The door opens.' }, { ...chat[0], id: 'o2', role: 'user', is_user: true, is_greeting: false, content: 'Camie Utsushimi links her arm with mine and drags me into the arcade.' }];
const few = await sp.wi({ ...ctxFor(camie, {}), chatId: 'chat-6', entries: everywhere('global').filter(e => !/characters/.test(e.world_book_id)) });
assert.ok(few.forced.length > 0, 'the books stay in');
sp.macros = null;
await sp.wi(ctxFor(chat, sp.meta));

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
// "Check now" in a chat not seen yet, with the connections as Lumiverse picks them for a trial run: up to 1.1.6 the one named
// or the default and no other, later any of the player's.
{
    const shown = [];
    const lumiverse = old => async ({ chatId, connectionId }, userId) => {
        const all = sp.connections ?? [], active = old ? null : all.find(c => c.id === sp.active) ?? all.find(c => c.is_default) ?? all[0];
        const one = connectionId ? all.find(c => c.id === connectionId) : old ? all.find(c => c.is_default) : active;
        if (!one) throw new Error(old ? 'No connection profile found. Create one first.' : 'No connection profile found. Configure a default connection or select one for this chat.');
        shown.push(one.id);
        await sp.wi({ ...ctxFor(chat), chatId, userId });
        await sp.prompt(prompt, { chatId, userId, generationType: 'normal', isDryRun: true });
        return {};
    };
    const conn = (id, more = {}) => ({ id, name: id, provider: 'openai', model: 'm', is_default: false, has_api_key: true, updated_at: 1, ...more });
    const activeChat = spindle.chats.getActive;
    let round = 0;
    for (const [what, old, connections, expected] of [
        ['old, none is the default', true, [conn('no-key', { has_api_key: false, updated_at: 9 }), conn('a'), conn('b', { updated_at: 5 })], 'b'],
        ['old, one is the default', true, [conn('a', { updated_at: 5 }), conn('d', { is_default: true })], 'd'],
        ['old, only one without a key', true, [conn('local', { has_api_key: false })], 'local'],
        ['old, no connection at all', true, [], null],
        ['new, none is the default', false, [conn('a'), conn('b')], 'a'],
        ['new, no connection at all', false, [], null],
    ]) {
        const id = `check-${++round}`;
        spindle.chats.getActive = async () => ({ id, metadata: {} });
        Object.assign(sp, { connections, dry: lumiverse(old) });
        shown.length = 0;
        const sent = await front({ type: 'refresh' });
        const said = sent.filter(p => p.type === 'notice').map(p => p.text).join(' '), filled = /MHA-\d\d/.test(sent.filter(p => p.type === 'state').at(-1)?.statusHtml ?? '');
        console.log(`check now, ${what}: ${shown.join() || 'no trial run'}${said ? ` | ${said}` : ''} | status ${filled ? 'filled' : 'empty'}`);
        assert.equal(shown.join(), expected ?? '', what);
        assert.equal(filled, !!expected, `${what}: Last scan`);
        if (expected) assert.equal(said, '', `${what}: no warning`);
        else assert.ok(/no connection to an AI yet: add one under Connections/.test(said), `${what}: says what to do`);
    }
    spindle.chats.getActive = activeChat;
    sp.dry = null;
}
// A trial run that never comes back: the notebook, a pin and "Check now" do not wait for it.
{
    const activeChat = spindle.chats.getActive, chatApi = spindle.chat, within = async (ms, payload, done) => { sp.sent.length = 0; const from = Date.now(); Promise.resolve(sp.front(payload, 'user-1')).catch(() => {}); while (Date.now() - from < ms * SLOW) { if (sp.sent.some(done)) return Date.now() - from; await new Promise(r => setTimeout(r, 20)); } return null; };
    const isFilled = p => p.type === 'state' && /MHA-\d\d/.test(p.statusHtml ?? ''), opened = p => p.type === 'desk-answer' && !p.error;
    for (const [what, dry, readable] of [
        ['never answers', () => new Promise(() => {}), true],
        ['never answers, chat not readable', () => new Promise(() => {}), false],
        ['fails', async () => { throw new Error('Tokenizer could not be loaded'); }, true],
    ]) {
        const took = {};
        for (const [button, payload, done] of [['notebook', { type: 'desk', id: 1, want: 'open' }, opened], ['pin', { type: 'pin', uid: 5 }, p => p.type === 'state'], ['check now', { type: 'refresh' }, isFilled]]) {
            const id = `hang-${what}-${button}`;
            spindle.chats.getActive = async () => ({ id, metadata: {} });
            spindle.chat = readable ? { getMessages: async (_id, { limit = 9999, offset = 0 } = {}) => chat.slice(offset, offset + limit).map(m => ({ ...m, mes: m.content })) } : undefined;
            sp.dry = dry;
            took[button] = await within(Number(process.env.WITHIN ?? 20000), payload.type === 'pin' ? { ...payload, chatId: id } : payload, readable ? done : button === 'check now' ? p => p.type === 'notice' : done);
        }
        if (process.env.VERBOSE) console.log(sp.sent.filter(p => p.type === 'notice').map(p => p.text));
        console.log(`trial run ${what}: ${Object.entries(took).map(([k, v]) => `${k} ${v === null ? 'NOTHING' : `${v} ms`}`).join(', ')}`);
        if (readable) {
            // What it worked out by itself is what a reply finds.
            const html = () => (sp.sent.filter(isFilled).at(-1)?.statusHtml ?? '').replace(/\d+(?:\.\d+)? ?ms|\d\d:\d\d(?::\d\d)?/g, '');
            const own = html(), id = `hang-${what}-check now`;
            sp.sent.length = 0;
            await sp.wi({ ...ctxFor(chat, {}), chatId: id });
            await pause(60);
            console.log(`   by itself ${own.length} characters of status, with a reply ${html().length}, ${own === html() ? 'the same' : 'DIFFERENT'}`);
            assert.equal(own, html(), `${what}: the same as with a reply`);
        }
        if (!process.env.LOOK) for (const [button, ms] of Object.entries(took)) assert.ok(ms !== null && ms < (readable ? 3000 : 9000), `${what}: ${button}`);
    }
    Object.assign(spindle.chats, { getActive: activeChat }); spindle.chat = chatApi; sp.dry = null;
}
const { setup } = await import(pathToFileURL(path.join(here, '../dist/frontend.js')).href);
// The player's own wording of the story so far counts as long as the moment it ends at is in the chat.
{
    const told = [{ id: 'd0', role: 'assistant', content: chat[0].content }, ...['the exam', 'the race', 'the duel'].flatMap((what, i) => [
        { id: `d${2 * i + 1}`, role: 'user', hidden: true, content: `*I go to ${what}.*` },
        { id: `d${2 * i + 2}`, role: 'assistant', hidden: true, content: `### WORLD STATE ###\n**Time:** April ${8 + i}, 2214, 9:00 AM\n**Location:** Musutafu → U.A. High School\n**Scene:** MHA-02 — Day ${i + 1} | They talk about ${what}\n***\n\n*It goes well.*\n<!-- MHA_CURRENT MHA-02 | Scene=none; Cast: Katsuki Bakugo -->` },
    ]), { id: 'd9', role: 'user', content: '*I rest.*' }];
    let kept = told;
    const mutes = spindle.chat, had = granted.has('chat_mutation');
    spindle.chat = { ...mutes, getMessages: async () => structuredClone(kept) };
    granted.add('chat_mutation');
    let chats = 0;
    const recapOf = async diary => {
        const meta = { mha_story_router: { diary: { recap: 'short', part: 1, stars: [], ...diary } } }, now = kept.filter(m => !m.hidden).map((m, i) => ({ ...m, is_user: m.role === 'user', is_greeting: i === 0, swipe_id: 0, index_in_chat: i }));
        const chatId = `told-${++chats}`;
        await sp.wi({ ...ctxFor(now, meta), chatId });
        const p = await sp.prompt(now.map(m => ({ role: m.role, content: m.content, __isChatHistory: true })), { chatId, userId: 'user-1', generationType: 'normal', isDryRun: true }), at = p.breakdown?.find(b => b.name === 'MHA story so far')?.messageIndex;
        return at === undefined ? '' : p.messages[at].content;
    };
    const made = await recapOf({ text: '', upTo: 0 });
    assert.ok(/the exam/.test(made), 'made from the chat');
    const own = { text: 'My own words on the race.', upTo: 2, end: 'april 9, 2214, 9:00 am|they talk about the race' };
    console.log(`recap: ${made.length} characters, own wording ${(await recapOf(own)).length}`);
    assert.ok(/My own words/.test(await recapOf(own)), 'the own wording');
    kept = [...told.slice(0, 3), told.at(-1)];
    const without = await recapOf(own);
    assert.ok(!/My own words/.test(without) && /the exam/.test(without), 'set aside once the race is gone');
    spindle.chat = mutes;
    if (!had) granted.delete('chat_mutation');
}

const cleanup = setup(ctx);
assert.deepEqual(sentToBackend[0], { type: 'hello' });
activate();
assert.equal(sentToBackend.length, 2);
state = (await front({ type: 'hello' })).find(p => p.type === 'state');
backendHandler(state);
let checks = 0; let numbers = 0; let selects = 0;
tabRoot.walk(node => { if (node.tagName === 'input' && node.attrs.type === 'checkbox') checks++; if (node.attrs.type === 'number') numbers++; if (node.tagName === 'select') selects++; });
console.log(`tab: ${checks} checkboxes, ${numbers} number boxes, ${selects} menus, status injected (${injected.at(-1).length} chars)`);
assert.ok(checks >= 30 && numbers >= 15 && selects === 3);
const node = id => { let hit = null; tabRoot.walk(x => { if (x.attrs.id === id) hit = x; }); return hit; };
node('mha-swaps').value = 'Shoto Todoroki = Shoko';
node('mha-swaps').fire('change');
assert.deepEqual(sentToBackend.at(-1), { type: 'swaps', text: 'Shoto Todoroki = Shoko', everywhere: false, chatId: 'chat-1' });
const offered = []; node('mha-whatif-add').walk(x => { if (x.tagName === 'option' && x.attrs.value) offered.push(x); });
assert.ok(offered.length >= 30 && offered.some(x => x.attrs.value === 'MAGNE_ALIVE' && /Magne lives/.test(x.textContent)), 'the what-ifs to add');
node('mha-whatif-add').value = 'MAGNE_ALIVE';
node('mha-whatif-add').fire('change');
assert.deepEqual(sentToBackend.at(-1), { type: 'whatif', id: 'MAGNE_ALIVE', do: 'add', chatId: 'chat-1' });
backendHandler({ ...state, whatIfs: { ...state.whatIfs, on: [{ id: 'MAGNE_ALIVE', label: 'Magne lives (from your facts)' }] }, swaps: { ...state.swaps, found: [{ id: 'x', label: 'Izuku Midoriya is female (from your facts)' }] } });
const removes = []; tabRoot.walk(x => { if (x.tagName === 'button' && x.textContent === 'Remove') removes.push(x); });
for (const b of removes) b.fire('click');
assert.deepEqual(sentToBackend.slice(-2), [{ type: 'swap', id: 'x', do: 'remove', chatId: 'chat-1' }, { type: 'whatif', id: 'MAGNE_ALIVE', do: 'remove', chatId: 'chat-1' }]);
let maxScenesBox = null;
tabRoot.walk(node => { if (node.attrs.id === 'mha-set-maxScenes') maxScenesBox = node; });
assert.equal(maxScenesBox.value, '5', 'settings shown');
maxScenesBox.value = '7';
maxScenesBox.fire('change');
assert.deepEqual(sentToBackend.at(-1), { type: 'set', key: 'maxScenes', value: 7 });
assert.equal(node('mha-set-maxEveryday').value, '2');
node('mha-set-maxEveryday').value = '3';
node('mha-set-maxEveryday').fire('change');
assert.deepEqual(sentToBackend.at(-1), { type: 'set', key: 'maxEveryday', value: 3 });
backendHandler({ type: 'found', results: [{ uid: 5, label: 'MHA-05 · Test' }], note: '' });
let pinButton = null;
tabRoot.walk(node => { if (node.tagName === 'button' && node.textContent === 'Pin') pinButton = node; });
pinButton.fire('click');
assert.deepEqual(sentToBackend.at(-1), { type: 'pin', uid: 5, chatId: 'chat-1' });
backendHandler({ type: 'notice', text: 'Hello', level: 'warning' });
cleanup();
console.log('\nall checks passed');
process.exit(0);
