/**
 * MHA - Helper Bot Extension — Lumiverse (Spindle) backend.
 *
 * A port of the SillyTavern extension's index.js. The routing itself is the same code (everything in lib/,
 * unchanged); only the glue to the app is new:
 *   - a world info interceptor, which runs just before Lumiverse activates its lorebooks: it reads the era, scene,
 *     cast and state codes from the chat, picks what fits from the three MHA books, sends the picks of each book
 *     as one entry and leaves the rest of those books out of the scan. Other lorebooks are untouched;
 *   - a prompt interceptor, which adds the scene menu, the state menu and the player's facts for the story as a
 *     note inside the chat history (SillyTavern's "extension prompt");
 *   - messages to and from the drawer tab (frontend.js), which replaces SillyTavern's settings panel and the slash
 *     commands /mha-story, /mha-pin, /mha-era, /mha-fact, /mha-changed, /mha-whatif, /mha-swap and /mha-dossier.
 * Whom the player plays is read from the persona in use, and what the card is about through Lumiverse's own macros
 * ({{description}} and so on). From 1.3.0 on Lumiverse gives the card only to extensions with the permission "characters",
 * which this one does not ask for: the messages then have to say what the chat is about.
 *
 * Lumiverse keeps a lorebook entry's text and its extensions when it imports a SillyTavern book, but not its
 * number (uid) or its insertion order, which the rules use to break ties. A book whose entries carry
 * extensions.mha_st = { uid, order } gives both back exactly; without it the import's display order stands in.
 */
import { CHARS_PER_TOKEN, roomWarning, DEFAULT_SETTINGS, SENSITIVITY, buildIndex, showsThisWorld, isNotEnglish, isFewWords, isTooLittle, NOT_SURE_NOTE, readState, earlierCodes, readChanges, readProgress, mainEventOver, sceneTrail, isManual, startScene, parseCurrent, parseHud, isAside, stageIn, readTracker, select, rankScenes, searchTitles, storyView, normalizeEra, scenesElsewhere, earlierYears, memoryScene, afterFlashback, ELSEWHERE_NOTE, MEMORY_NOTE, cleanFacts, factsLeftOut, formatFacts, FACTS_LIMIT, quirkRulesText, quirkRulesAbout, withoutTheirs } from '../lib/core.js';
import { CHARACTER_DEFAULTS, buildCharacterIndex, playerIn, withoutNames, withoutSharedNames, selectCharacters, findDossier, dossierPagesToKeep, dossierPageExtras, findMentions, namesSomeone, normalizeName, addRecordInfo, addStartingStates, cutRecord, whatIfsNow, whoIsPlayed } from '../lib/characters.js';
import { WORLD_DEFAULTS, buildWorldIndex, buildPlaceIndex, selectWorld, worldView, matchTextOf, hideLaterLines, periodNumber, undatedQuirkPage } from '../lib/world.js';
import { FRONTS_DEFAULTS, readTimetables, frontsNow, leftBehind, battleNow, deadNames, eventStates, spanOf } from '../lib/fronts.js';
import { hasEmbeddedRules, charactersFactsFromEntries, worldFactsFromEntries } from '../lib/embedded.js';
import { WHATIF_DEFAULTS, WHAT_IFS, BY_ID, BRANCHES, allowed, applyEdits, withoutGone } from '../lib/whatif.js';
import { LOOKS_MAX, canonNames, formatSwaps, pageOwners, parseSwaps, peopleTable, personOf, recastText, renameIn, swapsNow } from '../lib/recast.js';
// What was worked out line by line for people whose pages are often read in the other sex (see recastText in lib/recast.js).
import WORD_TABLES from '../lib/shoto-girl.json';
// The Hero notebook: the story so far, the names of the periods, and how its data travels to the window.
import { RECAP_MAX, RECAP_SIZES, ownEnd, ownRecap, readDiary, recapNote, recapPart, recapText, slimText } from '../lib/diary.js';
import { cleanStars, starred } from '../lib/chronicle.js';
import { NOTEBOOK_DEFAULTS, sideOf } from '../lib/looks.js';
import { wornIn } from '../lib/pictures.js';
import { PERIODS } from '../lib/periods.js';
import { AHEAD, pack } from '../lib/wire.js';
// Its maps, its fonts and its newspaper (assets/), written into the script by tools/bundle.mjs.
import ASSETS from '../assets/all.json';
import { NUMBERS } from './numbers.js';
import { titleHash } from './titles.js';

const MODULE = 'mha_story_router';
/** The router logic this port carries (the SillyTavern extension's version). */
const ROUTER_VERSION = '1.50.0';
/** The version of this port, the same as in spindle.json. */
const PORT_VERSION = '0.9.0';
const SCENE_BASE_ORDER = 210;
/** A decision older than this is not used for the scene menu of a generation. */
const FRESH_MS = 120000;
const SITUATION_ERA = 'WORLD';
const SITUATION_MIN_SCORE = 35;
const ALL_DEFAULTS = Object.freeze({ ...DEFAULT_SETTINGS, ...CHARACTER_DEFAULTS, ...WORLD_DEFAULTS, ...FRONTS_DEFAULTS, ...WHATIF_DEFAULTS, ...NOTEBOOK_DEFAULTS,
    // Lumiverse has no place for a bar above the chat.
    sceneBar: false,
    // The lines of the "Gender swap" field that count in every chat that has none of its own.
    swapsEverywhere: Object.freeze([]),
});

/**
 * Order of the story book's entry kinds when a book carries no insertion order of its own (see the header):
 * what the SillyTavern book uses for each kind.
 */
const STORY_KIND_ORDER = { reference: 200, scene: 210, interlude: 210, aftermath: 210, transition: 210, overview: 215, routing: 220, outcome: 224, later: 224, plan: 224, field: 224, continuity: 225 };

/** What the settings may be set to from the drawer tab. */
const SETTING_RULES = {
    enabled: 'bool', neighbourEras: 'bool', sceneMenu: 'bool', holdAhead: 'bool', playedScenes: 'bool', skipHint: 'bool',
    leadOnMatch: 'bool', leadWhenOver: 'bool', guardFromMatch: 'bool', moveOnStall: 'bool', markElsewhere: 'bool', otherFronts: 'bool', disclosures: 'bool',
    trackerPresence: 'bool', creaturesPresent: 'bool', contactsPresent: 'bool', notify: 'bool', routeCharacters: 'bool', mentionEntries: 'bool',
    mentionCards: 'bool', stateMenu: 'bool', menuNeedFirst: 'bool', standInStates: 'bool', bookStarts: 'bool',
    placePictures: 'bool', episodePictures: 'bool', notebookLook: ['auto', 'day', 'night', 'vigilante', 'villain'],
    storyChanges: 'bool', playerCharacter: 'bool', autoWhatIfs: 'bool',
    backstory: 'bool', mannerWhenThin: 'bool', namedCountsAsPresent: 'bool', routeWorld: 'bool', ownOrganisation: 'bool',
    hideLater: 'bool',
    maxScenes: [0, 12], readDepth: [1, 10], lookahead: [0, 3], menuNext: [0, 8], menuOthers: [0, 12], chosenLookahead: [0, 3],
    menuDepth: [0, 6], aheadChapters: [0, 20], maxPeople: [0, 60], maxMentions: [0, 60], maxQuirks: [0, 60], maxWorld: [0, 30],
    maxSituations: [0, 6], maxRules: [0, 6], maxTheory: [0, 6], maxEveryday: [0, 6], frontsEvery: [0, 20], frontsAhead: [0, 20],
    sensitivity: ['strict', 'balanced', 'high', 'loose'], dossiers: ['off', 'request', 'always'],
};

const log = {
    info: msg => { try { spindle.log.info(String(msg)); } catch { /* no log */ } },
    warn: msg => { try { spindle.log.warn(String(msg)); } catch { /* no log */ } },
    error: (msg, error) => { try { spindle.log.error(`${msg}${error ? `: ${error?.stack ?? error}` : ''}`); } catch { /* no log */ } },
};
const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

/** How long Lumiverse may take over anything it is asked for: some questions are never answered, and nothing may stand still for them. */
const ASK_MS = 10000;
/** Null when it takes longer. */
const within = (work, ms) => {
    let timer;
    return Promise.race([work, new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
};
/** The same, but no answer in time is a fault. */
const inTime = (work, ms = ASK_MS) => {
    let timer;
    return Promise.race([work, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Lumiverse has not answered'), { late: true })), ms); })]).finally(() => clearTimeout(timer));
};

// ---------------------------------------------------------------------------------------------------------------
// Settings (per user) and the facts of each chat (in the chat's metadata)
// ---------------------------------------------------------------------------------------------------------------

/** @type {Map<string, object>} */
const settingsByUser = new Map();
/** The last user seen, for the rare call that comes without one (a single-user install has only this one). */
let lastUser = '';
const userOf = userId => {
    if (userId) lastUser = userId;
    return userId || lastUser || undefined;
};

/** The saved settings as they stand, {} when there are none yet. A file that is there and cannot be read is a fault, and no empty one. */
async function savedSettings(userId) {
    const saved = await spindle.userStorage.getJson('settings.json', { fallback: null, ...(userId ? { userId } : {}) });
    if (saved || !await spindle.userStorage.exists?.('settings.json', userId)) return saved ?? {};
    const text = await spindle.userStorage.read('settings.json', userId);
    try { return JSON.parse(text) ?? {}; } catch { log.warn('the saved settings are damaged, using the defaults'); return {}; }
}
/** Settings being read, and those that only stand in for them: these are never saved. */
const settingsRead = new Map(), standIns = new WeakSet();
const SETTINGS_MS = 3000, READ_ANEW_MS = 60000;

async function settingsFor(rawUserId) {
    const userId = userOf(rawUserId);
    const key = userId ?? '';
    if (settingsByUser.has(key)) return settingsByUser.get(key);
    const withDefaults = saved => {
        const cfg = { ...ALL_DEFAULTS };
        for (const [k, v] of Object.entries(saved)) if (k in ALL_DEFAULTS || k === 'version') cfg[k] = v;
        if (!SENSITIVITY[cfg.sensitivity]) cfg.sensitivity = DEFAULT_SETTINGS.sensitivity;
        return cfg;
    };
    let run = settingsRead.get(key);
    if (!run || Date.now() - run.at > READ_ANEW_MS) {
        const done = savedSettings(userId).then(saved => { if (!settingsByUser.has(key)) settingsByUser.set(key, withDefaults(saved)); });
        settingsRead.set(key, run = { at: Date.now(), done });
        const over = () => { if (settingsRead.get(key) === run) settingsRead.delete(key); };
        done.then(over, over);
    }
    try {
        await inTime(run.done, Math.max(0, SETTINGS_MS - (Date.now() - run.at)));
    } catch (error) {
        log.warn(`could not read the saved settings, using the defaults for now (${error?.message ?? error})`);
    }
    if (settingsByUser.has(key)) return settingsByUser.get(key);
    const cfg = withDefaults({});
    standIns.add(cfg);
    return cfg;
}

async function saveSettings(rawUserId, cfg) {
    if (standIns.has(cfg)) throw new Error('Your saved settings could not be read just now, so nothing was changed. Try again in a moment.');
    const userId = userOf(rawUserId);
    await inTime(spindle.userStorage.setJson('settings.json', cfg, { indent: 2, ...(userId ? { userId } : {}) }));
}

function setSetting(cfg, key, value) {
    const rule = SETTING_RULES[key];
    if (!rule) return false;
    if (rule === 'bool') cfg[key] = !!value;
    else if (Array.isArray(rule) && typeof rule[0] === 'number') {
        const n = Number(value);
        cfg[key] = Number.isFinite(n) ? Math.min(rule[1], Math.max(rule[0], Math.round(n))) : ALL_DEFAULTS[key];
    } else if (Array.isArray(rule)) {
        cfg[key] = rule.includes(value) ? value : ALL_DEFAULTS[key];
    }
    return true;
}

function prefsFrom(metadata) {
    const saved = metadata?.[MODULE] ?? {};
    return {
        // What only the notebook uses (diary, map, newspaper, license) is kept as it stands: lib/desk.js looks it through.
        ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}),
        eraOverride: typeof saved.eraOverride === 'string' ? saved.eraOverride : '',
        pins: Array.isArray(saved.pins) ? saved.pins : [],
        branches: Array.isArray(saved.branches) ? saved.branches : [],
        facts: cleanFacts(Array.isArray(saved.facts) ? saved.facts : []),
        // Changes the bot has noted (see readChanges in lib/core.js) that the player has struck out.
        struck: Array.isArray(saved.struck) ? saved.struck.map(String) : [],
        // What-ifs the player has switched off: nothing in the chat switches them on again (see lib/whatif.js).
        off: Array.isArray(saved.off) ? saved.off.map(String) : [],
        // Who is of the other sex or goes by another name here, line by line (see lib/recast.js); null: whoever is in every chat.
        swaps: Array.isArray(saved.swaps) ? saved.swaps.map(String) : null,
        swapsOff: Array.isArray(saved.swapsOff) ? saved.swapsOff.map(String) : [],
        // How often the bot was asked about a turning point that this chat had behind it before it could be asked.
        asked: saved.asked && typeof saved.asked === 'object' && !Array.isArray(saved.asked) ? { ...saved.asked } : {},
    };
}

/** The lines of the "Gender swap" field that count in this chat. */
const swapLines = (cfg, prefs) => prefs.swaps ?? (Array.isArray(cfg.swapsEverywhere) ? cfg.swapsEverywhere.map(String) : []);

/** What a struck-out change is remembered by: the same note under the same name, wherever it stands in the chat. */
const changeKey = c => `${c.name}|${c.text}`;

/**
 * What is saved with a chat, read once and kept. Null when it cannot be read now: then nothing is kept, so that it is read
 * again next time, and an answer that comes late still counts.
 */
async function prefsOf(chatId, userId, ms = ASK_MS) {
    const state = chatState(chatId);
    if (state.prefs) return state.prefs;
    if (!state.reading || Date.now() - state.reading.at > READ_ANEW_MS) {
        const run = state.reading = { at: Date.now(), done: Promise.resolve().then(() => spindle.chats.get(chatId, userOf(userId))).then(chat => { if (!chat) throw new Error('the chat was not found'); state.prefs ??= prefsFrom(chat.metadata); }) };
        const over = () => { if (state.reading === run) state.reading = null; };
        run.done.then(over, over);
    }
    try {
        await inTime(state.reading.done, Math.max(0, ms - (Date.now() - state.reading.at)));
    } catch (error) {
        log.warn(`what is saved with this chat could not be read (${error?.message ?? error})`);
    }
    return state.prefs;
}
/** The same for whoever is about to change it. What only stands in for it would take the place of the player's own. */
async function prefsToChange(chatId, userId) {
    const prefs = await prefsOf(chatId, userId);
    if (!prefs) throw new Error(allowedTo('chats') ? 'What is saved with this chat could not be read just now, so nothing was changed. Try again in a moment.' : `Nothing can be saved with this chat. ${NOT_ALLOWED.chats}`);
    return prefs;
}

/** Applies a change to the newest settings of the chat at once, then stores them: a second request may come while the first is being stored. */
async function savePrefs(chatId, userId, change) {
    const state = chatState(chatId);
    if (!state.prefs) await prefsToChange(chatId, userId);
    const before = state.prefs;
    const next = state.prefs = { ...before, ...change(before) };
    state.savedAt = Date.now();
    let sent = false;
    try {
        const chat = await inTime(spindle.chats.get(chatId, userId));
        if (!chat) throw new Error('the chat is gone');
        const stored = spindle.chats.update(chatId, { metadata: { ...(chat.metadata ?? {}), [MODULE]: state.prefs } }, userId);
        sent = true;
        await inTime(stored);
        state.savedAt = Date.now();
    } catch (error) {
        // (One that is only late to say so has most likely been stored.)
        if (state.prefs === next && !(sent && error?.late)) state.prefs = before;
        throw error;
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The lorebooks: what each one is, and its indexes
// ---------------------------------------------------------------------------------------------------------------

/** The three books. */
const KINDS = ['story', 'characters', 'world'];

const isStoryEntry = e => !!(e && typeof e === 'object' && e.extensions && typeof e.extensions.mha_story === 'object' && e.extensions.mha_story);

/**
 * Everything known about one lorebook, by its id. `key` says which version of the book it was worked out from.
 * @type {Map<string, {key: string, name: string, kind: string, source: string, entries: object[], byId: Map<string, object>, rules: any, story: any, situations: any, places: any, dated: Map<number, string>, exact: boolean}>}
 */
const books = new Map();
/** Names of the lorebooks, by id, when they can be looked up. */
const bookNames = new Map();
/** The known characters each chosen story scene names, by book and entry number. */
const scenePeople = new Map();

/** Whether a book is still as it was read: the same entries with the same titles, texts and switches. */
function unchanged(info, list) {
    return list.length === info.entries.length && list.every(e => {
        const was = info.byId.get(e.id);
        return !!was && was.disable === !!e.disabled && was.constant === !!e.constant && was.content === String(e.content ?? '') && was.comment === String(e.comment ?? '');
    });
}

let numberTables = null;

/**
 * The numbers and orders of a normal (SillyTavern) MHA book, which Lumiverse's import drops: found again by the entries'
 * titles. Entries of the player's own in the same book get numbers after all of these. Null when it is no MHA book, or
 * so old or changed that the titles no longer fit.
 */
function numbersByTitle(list) {
    numberTables ??= NUMBERS.map(text => {
        const byTitle = new Map(), rows = text.split(' ');
        for (const row of rows) {
            const [h, uid, order] = row.split('.').map(x => parseInt(x, 36));
            if (byTitle.has(h)) byTitle.get(h).push({ uid, order }); else byTitle.set(h, [{ uid, order }]);
        }
        return { size: rows.length, byTitle };
    });
    // Titles used more than once are told apart by their place in the book.
    const inOrder = list.map(e => ({ id: e.id, at: Number(e.order_value) || 0, h: titleHash(String(e.comment ?? '')) })).sort((a, b) => a.at - b.at);
    for (const { size, byTitle } of numberTables) {
        const used = new Map(), found = new Map();
        for (const { id, h } of inOrder) {
            const n = used.get(h) ?? 0, hit = byTitle.get(h)?.[n];
            if (hit) { found.set(id, hit); used.set(h, n + 1); }
        }
        if (found.size < size * 0.9) continue;
        found.known = found.size;
        let next = 1000000;
        for (const { id, at } of inOrder) if (!found.has(id)) found.set(id, { uid: next++, order: at });
        return found;
    }
    return null;
}

/** Lumiverse's entries of one book in the shape the rules were written for (SillyTavern's). */
function normalizeBook(list) {
    const stored = list.length > 0 && list.every(e => Number.isFinite(Number(e.extensions?.mha_st?.uid)));
    const byTitle = stored ? null : numbersByTitle(list);
    const stOf = byTitle ? e => byTitle.get(e.id) : e => e.extensions?.mha_st;
    const exact = stored || !!byTitle;
    let uidOf;
    if (exact) {
        uidOf = e => Number(stOf(e).uid);
    } else {
        // The import's display order: SillyTavern's displayIndex, which follows the book's insertion order.
        const values = list.map(e => Number(e.order_value));
        const unique = values.every(Number.isInteger) && new Set(values).size === values.length;
        if (unique) {
            uidOf = e => Number(e.order_value);
        } else {
            const ranked = [...list].sort((a, b) => (Number(a.order_value) || 0) - (Number(b.order_value) || 0) || String(a.id).localeCompare(String(b.id)));
            const rank = new Map(ranked.map((e, i) => [e.id, i]));
            uidOf = e => rank.get(e.id);
        }
    }
    const orderOf = e => {
        if (exact && Number.isFinite(Number(stOf(e).order))) return Number(stOf(e).order);
        const kind = e.extensions?.mha_story?.kind;
        if (kind && STORY_KIND_ORDER[kind] !== undefined) return STORY_KIND_ORDER[kind];
        return Number(e.order_value) || 0;
    };
    return {
        exact,
        known: stored ? list.length : byTitle?.known ?? 0,
        entries: list.map(e => ({
            id: e.id,
            uid: uidOf(e),
            order: orderOf(e),
            comment: String(e.comment ?? ''),
            content: String(e.content ?? ''),
            extensions: e.extensions ?? {},
            key: Array.isArray(e.key) ? e.key.map(String) : [],
            key2: Array.isArray(e.keysecondary) ? e.keysecondary.map(String) : [],
            disable: !!e.disabled,
            constant: !!e.constant,
            group: String(e.group_name ?? ''),
            world: e.world_book_id,
        })),
    };
}

/** Works out what a book is and builds its indexes, once per version of the book. */
function bookFor(bookId, list, userId) {
    const known = books.get(bookId);
    if (known && unchanged(known, list)) return known;
    const started = now();
    const { exact, known: pages, entries } = normalizeBook(list);
    const info = { user: userId ?? '', name: bookNames.get(bookId) ?? '', kind: 'other', source: '', entries, byId: new Map(entries.map(e => [e.id, e])), rules: null, story: null, timetables: null, situations: null, places: null, dated: new Map(), exact, pages };
    if (entries.some(isStoryEntry)) {
        info.kind = 'story';
        // The timetables of the events fought on several fronts are not scenes: they are read apart (see lib/fronts.js).
        const isTimetable = e => e.extensions.mha_story.kind === 'timetable';
        const stories = entries.filter(isStoryEntry);
        info.story = buildIndex(stories.filter(e => !isTimetable(e)).map(e => ({ uid: e.uid, comment: e.comment, content: e.content, meta: e.extensions.mha_story })));
        info.timetables = readTimetables(stories.filter(isTimetable).map(e => ({ uid: e.uid, meta: e.extensions.mha_story })));
    } else if (hasEmbeddedRules(entries, 'characters')) {
        const facts = charactersFactsFromEntries(entries);
        facts.dossierKeepsPage = dossierPagesToKeep(entries);
        facts.dossierPageExtras = dossierPageExtras(entries);
        Object.assign(info, { kind: 'characters', source: 'rules on the entries', rules: buildCharacterIndex(facts) });
        try {
            addRecordInfo(info.rules, entries);
        } catch (error) {
            log.error('could not read the long records; no sections of them will be sent', error);
        }
        try {
            addStartingStates(info.rules, entries);
        } catch (error) {
            log.error('could not read the tables of starting states; the entries\' own periods decide', error);
        }
    } else if (hasEmbeddedRules(entries, 'world')) {
        Object.assign(info, { kind: 'world', source: 'rules on the entries', rules: buildWorldIndex(worldFactsFromEntries(entries)) });
        const notes = entries.filter(e => { const fact = info.rules.byUid.get(e.uid); return fact && fact.kind === 's' && fact.comment === e.comment; });
        const docs = notes.map(e => ({ uid: e.uid, comment: e.comment, content: matchTextOf(e), meta: { id: `world-${e.uid}`, era: SITUATION_ERA, kind: 'scene', dossier: { chapter: 0, title: '', position: 0 } } }));
        info.situations = buildIndex(docs);
        for (const e of notes) { const doc = info.situations.docs.get(e.uid); if (doc) doc.chars = e.content.length; }
        info.places = buildPlaceIndex(info.rules, entries);
    }
    if (info.kind === 'world' || info.kind === 'characters') {
        info.dated = new Map(entries.filter(e => e.extensions?.mha_router?.dated === true).map(e => [e.uid, e.content]));
    }
    for (const k of [...scenePeople.keys()]) if (k.startsWith(`${bookId}.`)) scenePeople.delete(k);
    books.set(bookId, info);
    if (info.kind !== 'other') log.info(`"${info.name || bookId}" is the ${info.kind} book (${entries.length} entries${exact ? '' : ', an older or changed copy'}), read in ${Math.round(now() - started)} ms`);
    return info;
}

async function nameOf(bookId, userId) {
    if (bookNames.has(bookId)) return bookNames.get(bookId);
    try {
        const book = await inTime(spindle.world_books.get(bookId, userOf(userId)), WHO_MS);
        if (book?.name) {
            bookNames.set(bookId, book.name);
            const info = books.get(bookId);
            if (info) info.name = book.name;
            return book.name;
        }
    } catch {
        // Without the world_books permission the book is shown by its kind.
    }
    return '';
}

// ---------------------------------------------------------------------------------------------------------------
// Chats
// ---------------------------------------------------------------------------------------------------------------

/**
 * What is known of each chat: its messages as last seen by the interceptor, the books in play, the last decision,
 * the dossiers asked for, and the note for the prompt.
 * @type {Map<string, {messages: object[]|null, worlds: any, decision: any, decidedAt: number, dossierAsk: string[], prefs: any, note: string, who: any, userId?: string}>}
 */
const chats = new Map();

/** So many chats keep what was last read of them. The one left longest ago is read again when it is opened. */
const CHATS_READ = 20;
function chatState(chatId) {
    const known = chats.get(chatId);
    // The chats in order of use, the newest last.
    if (known) { chats.delete(chatId); chats.set(chatId, known); return known; }
    for (const [, old] of [...chats].slice(0, Math.max(0, chats.size + 1 - CHATS_READ))) Object.assign(old, { messages: null, whole: null, decision: null, answer: null, note: '', worlds: null, decidedAt: 0 });
    chats.set(chatId, { messages: null, worlds: null, decision: null, decidedAt: 0, dossierAsk: [], prefs: null, note: '', who: null });
    return chats.get(chatId);
}

/** The chat the user has open, as the frontend last told Lumiverse. */
async function activeChatId(userId) {
    try {
        const chat = await inTime(spindle.chats.getActive(userOf(userId)));
        if (chat?.id) return chat.id;
    } catch (error) {
        log.warn(`could not tell which chat is open (${error?.message ?? error})`);
    }
    return null;
}

/** The chats the player's windows have said they show, by user: Lumiverse itself remembers one chat per player, whatever other devices show. */
const windows = new Map();
/**
 * The chat a window shows, as it says itself (`here`), or the one Lumiverse remembers when it does not say. The first time
 * Lumiverse is asked whether that chat is this player's.
 */
async function chatIn(userId, here) {
    if (typeof here !== 'string' || !here) return activeChatId(userId);
    const who = userOf(userId) ?? '', shown = windows.get(who) ?? windows.set(who, new Set()).get(who);
    if (!shown.has(here)) {
        const chat = await inTime(spindle.chats.get(here, userOf(userId))).catch(() => null);
        if (!chat) return activeChatId(userId);
    }
    shown.delete(here);
    shown.add(here);
    if (shown.size > 20) shown.delete(shown.values().next().value);
    return here;
}

// ---------------------------------------------------------------------------------------------------------------
// Routing (decide is index.js's decide with the messages passed in)
// ---------------------------------------------------------------------------------------------------------------

/** How long to wait for Lumiverse to fill in the macros; a reply is never held up for them. */
const WHO_MS = 1500;
const WHO_FIELDS = ['user', 'persona', 'isGroupChat', 'char', 'description', 'personality', 'scenario', 'system', 'mesExamples', 'charPostHistoryInstructions'];
const WHO_SPLIT = '\n@@mha-story-router@@\n';

/**
 * The persona in use: {} when there is none. Lumiverse remembers one per account, and each reply says for which one it is
 * written (`used`), which can be another. That one counts from then on, until the player switches the account's.
 */
async function personaInUse(userId, chatId, used) {
    const user = userOf(userId), state = chatState(chatId), active = await spindle.personas.getActive(user) ?? {};
    if (used) state.persona = { active: active.id ?? '', used };
    const id = state.persona?.active === (active.id ?? '') ? state.persona.used : active.id;
    if (!id || id === active.id || !spindle.personas.get) return active;
    return await Promise.resolve(spindle.personas.get(id, user)).catch(() => null) ?? active;
}

/**
 * The player's persona, and the card's text through Lumiverse's macros. `card` is null when it cannot be read in full (no
 * answer in time, or a group, where the macros give one member only), and the name is '' when the persona cannot be read.
 */
async function whoIsHere(ctx) {
    const failed = error => { log.info(`the persona or the card could not be read (${error?.message ?? error})`); return null; };
    const ask = work => inTime(Promise.resolve().then(work), WHO_MS).catch(failed), user = userOf(ctx.userId);
    const [answer, persona, metadata] = await Promise.all([
        // Not said for which character: Lumiverse takes the chat's own, and from 1.3.0 on it would turn the whole question down.
        ask(() => spindle.macros.resolve(WHO_FIELDS.map(f => `{{${f}}}`).join(WHO_SPLIT), {
            chatId: ctx.chatId, commit: false,
            // An extension installed by the owner acts for everyone, and has to say for whom it asks.
            ...(user ? { userId: user } : {}),
        })),
        // The macros answer for the persona marked as default, so the one in use is asked for apart.
        spindle.personas?.getActive ? ask(() => personaInUse(ctx.userId, ctx.chatId, ctx.personaId)) : null,
        ctx.chatMetadata ?? ask(async () => (await spindle.chats.get(ctx.chatId, user))?.metadata),
    ]);
    const parts = String(answer?.text ?? '').split(WHO_SPLIT.trim()).map(s => s.trim()), whole = parts.length === WHO_FIELDS.length;
    // A macro this Lumiverse does not know stays as it was written.
    const got = Object.fromEntries(WHO_FIELDS.map((f, i) => [f, !whole || parts[i] === `{{${f}}}` ? null : parts[i]]));
    const readable = got.isGroupChat !== null && !/^(?:yes|true|1)$/i.test(got.isGroupChat) && got.description !== null;
    // From 1.3.0 on Lumiverse keeps the card to itself and answers with an empty one. What the bot is called stands at its messages too.
    const first = readable && !got.description ? await ask(() => spindle.chat.getMessages(ctx.chatId, { limit: 3, offset: 0, light: true, includeExtra: false })) : null;
    const char = first?.find(m => m.role === 'assistant' && m.name)?.name ?? got.char ?? '';
    const written = String(persona?.description ?? '');
    return {
        id: persona?.id, name: persona ? persona.name ?? got.user ?? '' : '', written,
        text: !persona ? '' : persona.name === undefined || persona.is_default ? got.persona ?? written : written,
        card: readable ? [char, got.description, got.personality, got.scenario, got.system, got.mesExamples, got.charPostHistoryInstructions].filter(Boolean).join('\n') : null,
        char,
        // The author's note of this chat.
        note: typeof metadata?.authors_note?.content === 'string' ? metadata.authors_note.content : '',
    };
}

/** How many messages at the start and at the end of a chat are looked at for any sign of this world. */
const SIGN_FIRST = 6;
const SIGN_LAST = 12;
/** In so many messages of the rest any sign will do: one "Hawks" in a long chat says nothing, a story full of first names does. */
const SIGN_MIDDLE = 3;

/**
 * Whether the chat is a story of this world (index.js's isThisWorld). A card that could not be read says nothing either way:
 * the messages and the persona decide. 'unsure' is said when too little is there to tell.
 */
function isThisWorld(worlds, era, prefs, dossiers, messages, who) {
    if (era || worlds.attached || prefs.facts.length || prefs.pins.length || prefs.branches.length || dossiers.length) return true;
    who = { ...who, card: who?.card ?? '' };
    const long = messages.length > SIGN_FIRST + SIGN_LAST;
    const near = long ? [...messages.slice(0, SIGN_FIRST), ...messages.slice(-SIGN_LAST)] : messages;
    const texts = [who.card, who.name, who.text, who.note, ...near.map(m => m.mes)].filter(x => typeof x === 'string' && x);
    if (showsThisWorld(texts.join('\n'))) return true;
    const said = near.map(m => String(m.mes ?? ''));
    // The player's language goes by what they write. A persona without English words may be a mere list ("Pirate. Eyepatch. Rum."),
    // so that alone says something only as long as they have hardly said a word.
    const own = near.filter(m => m.is_user).map(m => m.mes ?? '').join('\n');
    if ([who.card, said.join('\n'), own].some(x => isNotEnglish(x)) || [own, who.text].some(x => isNotEnglish(x, true)) || (isFewWords(own) && isNotEnglish(`${who.text ?? ''}\n${own}`))) return true;
    let some = 0;
    if (long && messages.slice(SIGN_FIRST, -SIGN_LAST).some(m => showsThisWorld(m.mes, true) || (showsThisWorld(m.mes) && ++some === SIGN_MIDDLE))) return true;
    if (worlds.ownLore?.()) return true;
    // Without the characters book in this chat, any one read before knows the names; with none, nobody can tell, and only books somebody has attached stay in.
    const rules = books.get(worlds.characters[0])?.rules ?? [...books.values()].find(b => b.kind === 'characters')?.rules;
    if (rules ? texts.some(x => namesSomeone(rules, x)) : !worlds.library) return true;
    // A card that is one of these people: "Toga", or a name of the book on a card that speaks of heroes or villains.
    const name = String(who.char ?? '').trim();
    if (/^(?:Toga|Twice|Stain|Overhaul|Eri)\b/.test(name) || (name && !name.includes(' ') && rules?.byName?.has(normalizeName(name)) && /\b(?:hero(?:es)?|villains?)\b/i.test(who.card))) return true;
    return isTooLittle([who.card, ...messages.map(m => String(m.mes ?? ''))]) ? 'unsure' : false;
}

/** What the player opened the chat with. */
const firstWords = messages => messages.filter(m => m?.is_user).slice(0, 2).map(m => String(m.mes ?? '').slice(0, 6000)).join('\n');

/** "I ask Aizawa if there is a Team-Up Mission for us": the one who is asked is not the one who is to go along. */
const RE_ASKED_OF = /\b(?:ask(?:s|ed|ing)?|tell(?:s|ing)?|told|(?:say|says|said|turn|turns|turned|walk|walks|walked|go|goes|went|talk|talks) (?:up )?to|(?:look|looks|looked|nod|nods|nodded) (?:at|to))\s+(?:Mr\.?\s+|Ms\.?\s+)?[A-Z][\w'’-]*(?:[ -](?:sensei|san|kun|[A-Z][\w'’-]*))*/g;
/**
 * Who is to be in the side story the player asks for: those named in that sentence, and the character the player plays.
 * @returns {{names: string[], weight: number}[]} Each with all of their names
 */
function sideCompany(people, text, kin, played) {
    if (!people?.byName) return [];
    const withNames = (name, weight) => ({ names: [...new Set([name, ...(people.byName.get(normalizeName(name)) ?? []).flatMap(e => e.names)])], weight });
    const asked = String(text ?? '').split(/(?<=[.!?])\s+|\n+/).filter(s => kin.some(k => s.toLowerCase().includes(k))).join('\n').replace(RE_ASKED_OF, ' ');
    return [...findMentions(people, asked, null, '', true).map(n => withNames(n, 2)), ...(played?.name ? [withNames(played.name, 1)] : [])];
}

/**
 * Who is of the other sex in this chat, or goes by another name (index.js's whoIsRecast, see lib/recast.js).
 * @returns {{swaps: object[], names: ((text: string) => string)|null, say: (text: string, owner?: string) => string}} `names`
 *   puts the names of the books back into what the chat says, `say` turns a text of the books into this story's
 */
function whoIsRecast(people, cfg, prefs, messages, persona) {
    const none = { swaps: [], names: null, say: text => text };
    if (!people?.byName || !people.eras) return none;
    try {
        const raw = readChanges(messages);
        const setup = firstWords(messages);
        const played = cfg.playerCharacter ? whoIsPlayed(people, raw.players, persona, setup) : null;
        const swaps = swapsNow(people, { set: parseSwaps(swapLines(cfg, prefs)), shared: prefs.swaps === null, off: prefs.swapsOff, facts: prefs.facts, persona, setup, played, notes: [...raw.players, ...raw.notes] });
        if (!swaps.length) return none;
        const table = peopleTable(people);
        return { swaps, names: canonNames(swaps, table), say: (text, owner) => recastText(text, swaps, table, { kind: owner ? 'characters' : 'story', owners: owner ? pageOwners(table, [owner]) : undefined }, WORD_TABLES) };
    } catch (error) {
        log.error('could not work out who is of the other sex here', error);
        return none;
    }
}

/**
 * A story that goes on in a new chat takes its last messages along. Of those that stay behind this much is saved with the new
 * chat: the clock, the scene line and the routing comment of each reply, and what the player wrote where it set the stage or
 * stood beside the story. From it come the scenes already played, how far a battle has got and the states given to people, as
 * SillyTavern has them from its hidden messages. Of what lies far back only the replies count that named a scene for the first
 * time, gave somebody the code they have now or began a period.
 */
const PAST_CHARS = 40000, PAST_OLD = 200;
/** A note as it can stand in a comment of its own. The past has it in the same words, so that the two are known for one. */
const plainNote = text => String(text ?? '').replace(/--+/g, '-').replace(/[<>]/g, '');
const pastIn = prefs => (Array.isArray(prefs.past) ? prefs.past.filter(m => typeof m?.mes === 'string').map(m => ({ mes: m.mes, is_user: !!m.is_user })) : []);
function pastOf(prefs, left) {
    const all = [...pastIn(prefs)];
    for (const m of left) {
        if (m.aside) continue;
        if (m.is_user) {
            if (stageIn(m.mes) || isAside(m.mes)) all.push({ mes: slimText(m), is_user: true });
            continue;
        }
        // (Only the last comment of a reply: those before it may be notes that came along from a chat before this one.)
        const now = parseCurrent(m.mes), { time, scene, stage } = parseHud(m.mes)?.fields ?? {}, branches = m.mes.match(/<!--\s*MHA_BRANCHES:[^>]*-->/g)?.at(-1);
        if (!now?.era) continue;
        const line = (name, x) => (x ? `**${name}:** ${String(x).replace(/\*+/g, '').trim().slice(0, 120)}\n` : '');
        all.push({ mes: `### WORLD STATE ###\n${line('Time', time)}${line('Scene', scene ?? stage)}***\n<!-- MHA_CURRENT ${now.era} |${plainNote(now.body)} -->${branches ?? ''}`, is_user: false });
    }
    let from = all.length;
    for (let n = 0; from > 0 && (n += all[from - 1].mes.length) <= PAST_CHARS;) from--;
    const old = all.slice(0, from), keep = new Set(), scenes = new Set(), codes = new Set();
    let era = null;
    const read = old.map(m => (m.is_user ? null : sceneTrail([m])[0]));
    read.forEach((r, i) => {
        if (!r) return void (stageIn(old[i].mes) && keep.add(i));
        if (r.era !== era || (r.code && !scenes.has(`${r.era} ${r.code}`))) keep.add(i);
        era = r.era;
        scenes.add(`${r.era} ${r.code}`);
    });
    for (let i = old.length - 1; i >= 0; i--) for (const c of read[i]?.codes ?? []) {
        const who = `${read[i].era} ${c.names.join('/').toLowerCase()}`;
        if (!codes.has(who)) keep.add(i);
        codes.add(who);
    }
    return [...old.filter((_m, i) => keep.has(i)).slice(-PAST_OLD), ...all.slice(from)];
}
/** The newest notes stand in the first reply of the new chat as well, for the player to see (see withNotes). Where the past has one, it counts from where it was made. */
function withoutCopies(changes, past, chat) {
    const at = past ? past + chat.findIndex(m => !m.is_user && /MHA_CURRENT/.test(m.mes)) : -1;
    if (at < past) return changes;
    const once = (list, key) => { const had = new Set(list.filter(x => x.at < past).map(key)); return list.filter(x => x.at !== at || !had.has(key(x))); };
    return { ...changes, notes: once(changes.notes, n => `${n.era}|${changeKey(n)}`), answers: once(changes.answers, a => `${a.era}|${a.yes}|${a.name}`) };
}

function decide(worlds, messages, cfg, prefs, dossierAsk, who, type) {
    const started = now();
    // Who is of the other sex here, or goes by another name. The chat calls them by that name and the books do not, so
    // everything below reads it with the name of the books.
    let people = books.get(worlds.characters[0])?.rules ?? null;
    const recast = whoIsRecast(people, cfg, prefs, messages, { name: who?.name ?? '', text: who?.text ?? '' });
    const named = list => (recast.names ? list.map(m => ({ ...m, mes: recast.names(m.mes) })) : list), chat = named(messages);
    // A story that went on here from another chat: where it has been stands in what was noted of that one (see pastOf).
    const past = named(pastIn(prefs)), whole = past.length ? [...past, ...chat] : chat;
    const me = recast.names ? { name: recast.names(who?.name ?? ''), text: recast.names(who?.text ?? '') } : { name: who?.name ?? '', text: who?.text ?? '' };
    // A greeting that is a page of the bot's manual names half the world and says nothing of the scene.
    const manual = messages.map(isManual);
    // (What the player has hidden says where the story has been, and nothing of the moment.)
    const current = chat.map((m, i) => ({ mes: manual[i] ? '' : m.mes, is_user: m.is_user })).filter((_m, i) => !chat[i].is_system);
    // The reply that ends a flashback is written in the present again: read the chat as it stood before it.
    const backNow = cfg.enabled && cfg.sceneMenu && !normalizeEra(prefs.eraOverride) ? afterFlashback(current) : null;
    const read = backNow ?? current;
    const state = readState(read, { readDepth: cfg.readDepth });
    state.quirkRules = withoutTheirs(state.quirkRules, chat, () => [me.text, ...(prefs.facts ?? []), who?.card], (prefs.diary?.part ?? 1) > 1);
    state.earlierCodes = earlierCodes(backNow ?? whole, normalizeEra(prefs.eraOverride) ?? state.era);
    if (backNow) state.eraSource = 'return from flashback';
    let era = normalizeEra(prefs.eraOverride) ?? state.era;
    // The years long before the story are periods of their own. The bot hears of them when the moment calls for
    // it, and a story with no period yet starts in the one the player's message describes.
    const storyBook = cfg.enabled && cfg.sceneMenu ? books.get(worlds.story[0])?.story : null;
    // A memory of those years comes along as one scene, while the story stays where it is.
    const before = read.slice(0, -1).filter(m => m.is_user).pop()?.mes ?? '';
    const memory = storyBook ? memoryScene(storyBook, era, state, before) : null;
    let earlier = storyBook ? earlierYears(storyBook, era, state, chat.filter(m => m && !m.is_user).length, memory) : null;
    // A period guessed from "I was a child" and an everyday name says nothing about the world the chat is set in.
    const settled = era ?? (earlier?.sure ? earlier.guess : null);
    const seen = isThisWorld(worlds, settled, prefs, dossierAsk, messages, who);
    // When in doubt the books stay in. Those nobody has attached are not in yet, so for them "not sure" counts as no.
    const here = seen === 'unsure' && worlds.library ? false : seen;
    // Nor does it as long as nothing at all has pointed to this one.
    if (here !== true) earlier = null;
    if (!era && earlier?.guess) {
        era = state.era = earlier.guess;
        state.eraSource = 'your message';
        earlier = earlierYears(storyBook, era, state);
    }
    // A chat from another world, with the books switched on for every chat: nothing of them goes along.
    if (!here) return {
        at: Date.now(), ms: now() - started, otherWorld: true, worlds, sources: {},
        storyOn: !!cfg.enabled, charactersOn: !!cfg.routeCharacters, worldOn: !!cfg.routeWorld,
        books: [], characters: [], atlas: [], present: [],
        fronts: null, earlier: null, backTo: null, tracker: null, removed: null, changed: null, player: null, on: new Set(), whatIfs: [], asked: [], swaps: [], swapNote: '',
        state: { era: null, eraSource: state.eraSource, sceneTitle: '', beat: '', location: '', cast: [] },
    };
    // A story about to begin with an episode the player has named: it is loaded for the first reply already.
    if (cfg.enabled && cfg.sceneMenu && !state.scene) state.scene = startScene(books.get(worlds.story[0])?.story, era, chat);
    const tracker = readTracker(backNow ?? chat);
    const chatTexts = () => chat.filter((_m, i) => !manual[i]).map(m => String(m.mes ?? ''));
    const changes = cfg.storyChanges || cfg.playerCharacter || cfg.autoWhatIfs ? withoutCopies(readChanges(whole), past.length, chat) : null;
    if (changes) changes.struck = prefs.struck;
    // The second half of a reply that was cut off: whoever the player has just named or gone to see belongs to it as well. (A jump in
    // time or a "Set stage" has been carried out by the first half.)
    const half = type === 'continue' && !state.userText && read.at(-2)?.is_user ? read.at(-2).mes : '';
    const routed = { ...state, ...(half ? { userText: half } : {}), era, changes, persona: me, setup: firstWords(chat), askedBefore: prefs.asked, dossierRequests: dossierAsk, trackerPresent: cfg.trackerPresence ? tracker.present : [], trackerSeen: tracker.present, chatTexts, facts: prefs.facts ?? [] };
    // "Kai" is the player's own character here and not Kai Chisaki.
    if (people?.byName) people = withoutNames(people, playerIn(people, routed, cfg).shared);
    const matched = withoutSharedNames(people, state);
    const rulesOf = id => books.get(id)?.rules ?? null;
    // What-ifs: where this story has left canon for good, from the player's choices and from what the chat shows.
    const whatIfs = cfg.autoWhatIfs ? whatIfsNow(people, routed, prefs)
        : new Map([...prefs.branches.map(id => [id, 'you']), ...(state.branches ?? []).filter(id => !prefs.off.includes(id) && !prefs.branches.includes(id)).map(id => [id, 'the bot'])]);
    routed.whatIfs = whatIfs;
    const on = new Set(whatIfs.keys());

    const out = [];
    // Where the events fought on several fronts stand, by the scenes the bot has named and the story's own clock.
    const timetables = cfg.enabled ? books.get(worlds.story[0])?.timetables : null;
    const trail = timetables?.has(era) ? sceneTrail(whole) : null;
    // What this story has changed for good, for what a battle takes for granted.
    const story = trail ? { notes: cfg.storyChanges ? (changes?.notes ?? []).filter(n => !(prefs.struck ?? []).includes(`${n.name}|${n.text}`)) : [], facts: prefs.facts ?? [], quirks: state.quirks } : null;
    const behind = trail && cfg.sceneMenu ? leftBehind(timetables, trail, era, cfg, on, story) : null;
    // How far each part of those events has come, for the map and for whose states fit.
    const events = trail ? eventStates(timetables, trail, era, cfg, on, story) : null;
    // Those that have not begun: nobody is led into the middle of one.
    const [waiting, begun] = [true, false].map(before => (timetables?.get(era) ?? []).filter(arc => events?.some(x => x.id === arc.id && (x.state === 'before') === before)));
    const progress = cfg.enabled && cfg.sceneMenu ? readProgress(whole, era) : null;
    routed.eventOver = mainEventOver(era, progress, timetables?.get(era), events ?? []);
    // Scenes that need somebody who is dead here are the last to be offered.
    const dead = cfg.enabled && cfg.sceneMenu ? deadNames({ notes: cfg.storyChanges ? (changes?.notes ?? []).filter(n => !(prefs.struck ?? []).includes(changeKey(n))) : [], facts: prefs.facts ?? [] }, people, name => personOf(people, name)) : [];
    const castRules = rulesOf(worlds.characters[0]);
    const cast = castRules ? selectCharacters(castRules, routed, cfg) : null;
    // Also with the other fronts switched off: nobody is sent on to the next arc in the middle of a battle.
    const fight = trail && cfg.sceneMenu ? battleNow(timetables, trail, era, new Set(cast?.physical ?? []), cfg, on) : null, battle = cfg.otherFronts ? fight : null;
    if (cfg.enabled) {
        const seenIds = new Set();
        for (const id of worlds.story) {
            const index = books.get(id)?.story;
            if (!index) continue;
            const whom = () => whoIsPlayed(people, changes?.players, me, routed.setup), companyFor = kin => sideCompany(people, state.userText, kin, cfg.playerCharacter ? whom() : null);
            const sideFor = () => sideOf({ affiliation: state.affiliation, player: whom(), persona: me.text }).side;
            const result = select(storyView(index, on), matched, cfg, { ...prefs, active: [...on], progress, companyFor, sideFor, dead, behind, battle, fight, waiting, begun, before: { messages: read, clean: s => withoutSharedNames(people, s) } });
            if (result.menu?.text) result.menu.text = recast.say(result.menu.text);
            if (memory && index === storyBook && !result.picks.some(p => p.uid === memory.doc.uid)) {
                const { uid, id: sceneId, era: from, kind, title, chapterTitle, chapter, position, chars } = memory.doc;
                result.picks.push({ uid, id: sceneId, era: from, kind, title, chapterTitle, chapter, position, chars: chars + MEMORY_NOTE.length + 1, reason: 'a memory in your message', score: memory.score, memory: true });
            }
            result.picks = result.picks.filter(p => !seenIds.has(p.id));
            for (const p of result.picks) seenIds.add(p.id);
            out.push({ world: id, result, total: books.get(id).entries.filter(isStoryEntry).length });
        }
    }

    const characters = [];
    if (cfg.routeCharacters) {
        worlds.characters.forEach((id, i) => {
            const rules = rulesOf(id);
            if (!rules) return;
            const result = i === 0 ? { ...cast } : selectCharacters(rules, routed, cfg);
            if (i > 0) result.picks = [];
            if (result.stateMenuText) result.stateMenuText = result.stateMenuText.split('\n').map(line => recast.say(line, /^([^:[]{2,60}?)(?: \([^)]*\))?:/.exec(line)?.[1])).join('\n');
            characters.push({ world: id, result });
        });
    }

    const atlas = [];
    if (cfg.routeWorld) {
        worlds.world.forEach((id, i) => {
            const book = books.get(id);
            const rules = book?.rules;
            if (!rules) return;
            const eraIdx = era ? rules.eraIndex.get(era) : undefined;
            const result = selectWorld(worldView(rules, on), routed, cfg, { presentPeople: cast?.presentPeople ?? [], places: book.places });
            const situations = book.situations;
            if (result.active && situations && cfg.maxSituations > 0) {
                const matching = rankScenes(situations, SITUATION_ERA, matched, { ...cfg, neighbourEras: false })
                    .filter(x => x.passes && x.combined >= SITUATION_MIN_SCORE && allowed(rules.byUid.get(x.doc.uid).whatIf, on) && ((rules.byUid.get(x.doc.uid).def >> BigInt(eraIdx)) & 1n) === 1n);
                const progress = cfg.holdAhead ? out.find(b => b.result?.progress)?.result.progress : null;
                const tooFar = x => { const ch = rules.byUid.get(x.doc.uid).chapters?.[era]; return !!progress && ch !== undefined && ch > progress.limit; };
                if (progress) progress.heldNotes = matching.slice(0, cfg.maxSituations).filter(tooFar).length;
                const fits = matching.filter(x => !tooFar(x)).slice(0, cfg.maxSituations);
                for (const x of fits) {
                    result.picks.push({ uid: x.doc.uid, title: x.doc.title, chars: x.doc.chars, reason: 'matches the moment', score: x.combined, hits: x.hits.map(t => situations.labels.get(t) ?? t) });
                }
            }
            if (i > 0) result.picks = [];
            atlas.push({ world: id, result });
        });
    }

    // What is happening on the other fronts of a battle at this moment, for the fronts the player is not on. Who is
    // on a front is read from the Cast line (and a scene tracker) only: someone the reply merely mentions is not.
    const fronts = trail && cfg.otherFronts ? frontsNow(timetables, trail, era, new Set(cast?.physical ?? []), cfg, on, { played: cast?.player?.name, alias: n => (people?.byName?.get(normalizeName(n)) ?? []).flatMap(e => e.names ?? []) }, story) : null;
    if (fronts?.text) fronts.text = recast.say(fronts.text);
    // The note on who is of the other sex goes into detail for people who are in the scene or spoken of.
    const about = new Set(cast?.around ?? []), lately = `${state.userText ?? ''}\n${state.botText ?? ''}`;
    const isHere = s => s.names.some(n => about.has(normalizeName(n)) || lately.includes(n));

    return {
        unsure: here === 'unsure',
        at: Date.now(),
        ms: now() - started,
        fronts,
        events,
        earlier,
        // The period a flashback has just been left for, which the bot's own last replies do not carry.
        backTo: backNow && era ? era : null,
        worlds,
        sources: Object.fromEntries([...worlds.characters, ...worlds.world].map(w => [w, books.get(w)?.source ?? ''])),
        storyOn: !!cfg.enabled,
        charactersOn: !!cfg.routeCharacters,
        worldOn: !!cfg.routeWorld,
        books: out, characters, atlas,
        present: (tracker.used ? cast?.physical : cast?.around) ?? [],
        tracker: tracker.used ? tracker.present.length : null,
        removed: null,
        changed: cast ? { list: cast.changes ?? [], text: cast.changesText ?? '' } : null,
        // The what-ifs that hold, each with what switched it on, and who is of the other sex or goes by another name.
        on, whatIfs: [...whatIfs],
        asked: cast?.asked ?? [],
        swaps: recast.swaps,
        swapNote: formatSwaps(recast.swaps, isHere, era),
        player: cast?.player ? { ...cast.player, note: cast.playerText } : null,
        // (The period in use: one fixed by hand counts, and not what the bot's HUD goes on saying.)
        state: { era, eraSource: state.eraSource, sceneTitle: state.sceneTitle, beat: state.beat, location: state.location, cast: state.cast, time: state.time, affiliation: state.affiliation, quirkRules: state.quirkRules },
    };
}

/** How much of the chosen entries is dated later than the story's period (index.js's countLater). */
function countLater(decision, cfg) {
    const later = { lines: 0, entries: 0, portraitLines: 0, portraits: 0 };
    const period = cfg.hideLater ? periodNumber(decision.state?.era) : null;
    if (period === null) return later;
    const count = (list, lines, entries) => {
        for (const { world, result } of list ?? []) {
            const texts = books.get(world)?.dated;
            if (!texts || !result.active) continue;
            for (const p of result.picks) {
                const text = texts.get(p.uid);
                if (text === undefined || p.cut || p.ahead) continue;
                const hidden = hideLaterLines(text, p.asOf ?? period).hidden;
                if (!hidden) continue;
                p.hidden = hidden;
                later[lines] += hidden;
                later[entries]++;
            }
        }
    };
    count(decision.atlas, 'lines', 'entries');
    count(decision.characters, 'portraitLines', 'portraits');
    return later;
}

function markElsewhere(decision, cfg) {
    const present = new Set(decision.present ?? []);
    for (const { world, result } of decision.books ?? []) {
        const index = books.get(world)?.story;
        const away = cfg.markElsewhere && index ? scenesElsewhere(index, result, decision.state, present, uid => scenePeople.get(`${world}.${uid}`)) : new Set();
        for (const p of result.picks) p.elsewhere = away.has(p.uid);
    }
}

const anyRouting = cfg => !!(cfg.enabled || cfg.routeCharacters || cfg.routeWorld);

/** Notes with every chosen state what it says of the clothes, for the pictures on the cards (index.js's dress). */
function dress(decision) {
    for (const { world, result } of decision.characters) for (const pick of result.picks ?? []) {
        if (!/^state /.test(pick.reason ?? '')) continue;
        const info = books.get(world), page = (info.byUid ??= new Map(info.entries.map(e => [e.uid, e]))).get(pick.uid);
        if (page) pick.wears = wornIn(applyEdits(page.content, page.extensions?.mha_router?.edits, decision.on));
    }
}

/** The scene menu, the state menu and the facts of the story, as one note (index.js's applyMenu). */
function noteOf(decision, cfg, prefs) {
    const menu = cfg.enabled && cfg.sceneMenu ? decision?.books?.[0]?.result?.menu : null;
    const states = cfg.routeCharacters && cfg.stateMenu ? decision?.characters?.[0]?.result?.stateMenuText : '';
    const facts = decision ? formatFacts(prefs.facts) : '';
    if (decision) decision.facts = facts ? { lines: prefs.facts.length, chars: facts.length } : null;
    // What is happening on the other fronts of a battle goes before the menu, whose instructions stay last.
    const fronts = cfg.enabled && cfg.otherFronts ? decision?.fronts?.text : '';
    const earlier = cfg.enabled && cfg.sceneMenu ? decision?.earlier?.text : '';
    const back = cfg.enabled && cfg.sceneMenu && decision?.backTo ? `[The flashback is over and the scene is back in ${decision.backTo}: write that code in the HUD's Scene line and in the MHA_CURRENT comment again, with the people and the states of the present.]` : '';
    // What the story has changed about people and whom the player plays have switches of their own: a player who wants no canon scenes keeps them.
    const on = anyRouting(cfg);
    const changed = on && cfg.storyChanges ? decision?.changed?.text : '';
    // Whom the player plays: the question, or their own version of a canon person.
    const played = on && cfg.playerCharacter && decision && decision.worlds.story.length + decision.worlds.characters.length ? decision.player?.note : '';
    // Who is of the other sex here goes with every reply, right after the player's facts. The other notes call them by their
    // new name; the facts are the player's own words and stay as they are.
    const pairs = (decision?.swaps ?? []).flatMap(s => s.rename);
    const named = [played, changed, fronts, earlier, back, menu?.text, states].map(x => (x && pairs.length ? renameIn(x, pairs) : x));
    const parts = [facts, decision?.swapNote, ...named, cfg.routeWorld ? quirkRulesText(decision?.state) : ''].filter(Boolean);
    if (decision?.unsure && parts.length) parts.unshift(NOT_SURE_NOTE);
    return parts.join('\n');
}

/** An entry with no mark of its own, such as the characters book's always-on page, says in its title that it is one of these ("MHA — ...", or a period's code). */
const SAYS_MHA = /^\s*MHA(?: Story)?\s*[—–-]|\bMHA-(?:FILM-|VIG-(?:FB-)?)?\d\d(?!\d)/;

/** Whether an entry of one of these books is a page of theirs. A player's own entries, merged into the same lorebook, are not. */
const isOurs = (e, rules) => isStoryEntry(e) || !!e.extensions?.mha_router || !!e.extensions?.mha_atlas || (!!rules && rules.byUid.get(e.uid)?.comment === e.comment) || SAYS_MHA.test(e.comment ?? '');

/** The answer for a chat from another world: every MHA entry left out (index.js's takeOut). */
function takeOut(decision, cfg) {
    const removed = { story: 0, characters: 0, world: 0 };
    const disabled = [];
    const kinds = [...(cfg.enabled ? ['story'] : []), ...(cfg.routeCharacters ? ['characters'] : []), ...(cfg.routeWorld ? ['world'] : [])];
    for (const kind of kinds) for (const id of decision.worlds[kind]) {
        const { entries, rules } = books.get(id);
        for (const e of entries) {
            if (!isOurs(e, rules)) continue;
            removed[kind]++;
            if (!e.disable) disabled.push(e.id);
        }
    }
    return { disabled, forced: [], mutated: [], sent: [], removed, pages: [] };
}

/** Pages already read for the people who are of the other sex, for the last few sets of such people: the same pages go out reply after reply. */
const turnedPages = new Map();
function pagesFor(table, swaps) {
    const who = JSON.stringify(swaps.map(s => [s.id, s.to, s.rename]));
    const known = turnedPages.get(who);
    const kept = known?.table === table ? known : { table, pages: new Map() };
    turnedPages.delete(who);
    turnedPages.set(who, kept);
    while (turnedPages.size > 4) turnedPages.delete(turnedPages.keys().next().value);
    return kept.pages;
}

/**
 * Every page reads as this story has it: the what-ifs that hold, then who is of the other sex or has another name
 * (index.js's asHere).
 */
function readerFor(decision) {
    const table = decision.swaps.length ? peopleTable(books.get(decision.worlds.characters[0]).rules) : null;
    const pages = table ? pagesFor(table, decision.swaps) : null;
    return (e, text, edited = false) => {
        const meta = e.extensions?.mha_router;
        let out = edited ? text : applyEdits(text, (e.extensions?.mha_story || meta)?.edits, decision.on);
        // In a story where somebody is dead or missing, the pages about everybody else do not have them at work any more. A page
        // written for that story, or made ready for it by hand, already says it right.
        if (!edited && meta && ![].concat(meta.if ?? []).some(id => BRANCHES[id]) && !(meta.edits ?? []).some(d => Object.keys(d.p ?? {}).some(k => BRANCHES[k] && decision.on.has(k)))) out = withoutGone(out, { label: String(e.comment ?? ''), eras: meta.code_eras ?? meta.eras, state: meta.kind === 'state' }, decision.on);
        if (!table) return out;
        const kind = isStoryEntry(e) ? 'story' : e.extensions?.mha_router?.book === 'world' ? 'world' : 'characters';
        const label = String(e.comment ?? '').split(/\s+[—–]\s+/)[0];
        const owners = kind === 'characters' ? [label, ...label.split(/\s+\/\s+/)] : kind === 'world' ? books.get(e.world)?.rules?.byUid.get(e.uid)?.owners ?? [] : [];
        const key = `${e.world}.${e.uid}`, kept = pages.get(key);
        if (kept?.from === out) return kept.text;
        const ids = pageOwners(table, owners);
        const read = recastText(out, decision.swaps, table, { kind, owners: ids.size > 2 ? undefined : ids, ownerSex: ids.size === 1 ? table.get(normalizeName(label))?.sex : '' }, WORD_TABLES);
        if (pages.size >= 600) pages.clear();
        pages.set(key, { from: out, text: read });
        return read;
    };
}

/**
 * Whether Lumiverse may find a page by itself: its keys are looked for in the latest messages here, because turning all
 * the long pages that have keys for every reply would take seconds (index.js's mayFire).
 */
function mayFireIn(messages, who) {
    const latest = ` ${(messages ?? []).slice(-20).map(m => m.mes).join('\n')}\n${who?.text ?? ''} `, latestLow = latest.toLowerCase();
    return e => e.constant || e.key.some(k => {
        const re = /^\/(.+)\/([a-z]*)$/s.exec(k);
        if (!re) return latestLow.includes(k.toLowerCase());
        try { return new RegExp(re[1], re[2].replace(/[gy]/g, '')).test(latest); } catch { return true; }
    });
}

/** SillyTavern puts lorebook text in insertion order, lowest first; equal orders come out last-listed first. */
const byInsertion = (a, b) => a.order - b.order || b.uid - a.uid;

/**
 * Turns a decision into the interceptor's answer: for each routed book, the entries it sends, joined into one
 * entry (the "carrier") in SillyTavern's order, and every other entry of the book its rules cover left out.
 * Joining keeps the book's text together and in order, and makes sure Lumiverse's entry groups cannot drop a pick.
 */
function answerFor(decision, cfg, messages, who) {
    const disabled = [];
    const forced = [];
    const mutated = [];
    const sent = [];
    /** Every page that goes along, in order: to be able to tell in the finished prompt whether it got there. */
    const pages = [];
    const removed = { story: 0, characters: 0, world: 0 };
    const period = cfg.hideLater ? periodNumber(decision.state?.era) : null;

    const asHere = readerFor(decision);
    const mayFire = mayFireIn(messages, who);
    // A page that keeps its own keys reads as this story has it too, if Lumiverse may find it. What the player has written
    // in a lorebook of their own already says it their way, and stays as it is.
    const keptPage = (e, rules) => {
        if (!(decision.on.size || decision.swaps.length) || !e.content || e.disable || !isOurs(e, rules) || !mayFire(e)) return;
        const content = asHere(e, e.content);
        if (content !== e.content) mutated.push({ id: e.id, content });
    };

    const carry = (bookId, parts, counter) => {
        if (!parts.length) return;
        parts.sort(byInsertion);
        const carrier = parts.find(p => p.entry.constant && !p.entry.group) ?? parts.find(p => !p.entry.group) ?? parts[0];
        const content = parts.map(p => p.text).join('\n');
        forced.push(carrier.entry.id);
        mutated.push({ id: carrier.entry.id, content });
        for (const p of parts) if (p !== carrier) disabled.push(p.entry.id);
        pages.push(...parts.map(p => ({ id: p.entry.id, book: bookId, text: p.text })));
        sent.push({ book: bookId, counter, carrier: carrier.entry.id, parts: parts.map(p => ({ uid: p.entry.uid, title: p.entry.comment, chars: p.text.length })), chars: content.length });
    };

    for (const { world, result } of decision.books) {
        const book = books.get(world);
        const picks = new Map(result.picks.map(p => [p.uid, p]));
        const native = new Set(book.story.special.reference.map(doc => doc.uid));
        const rank = new Map();
        result.picks.filter(p => p.era && p.kind !== 'overview').forEach((p, i) => rank.set(p.uid, i));
        const parts = [];
        for (const e of book.entries) {
            if (!isStoryEntry(e)) {
                keptPage(e, null);
                continue;
            }
            const pick = picks.get(e.uid);
            // A reference page that was not chosen keeps its own keys.
            if (native.has(e.uid) && !pick) {
                keptPage(e, null);
                continue;
            }
            if (!pick || e.disable) {
                if (pick) pick.skipped = 'disabled in the lorebook';
                removed.story++;
                if (!e.disable) disabled.push(e.id);
                continue;
            }
            // (The text of a page cut to fit the moment has its what-ifs in already, see storyView.)
            let text = asHere(e, pick.text ?? e.content, !!pick.text);
            if (pick.text) pick.chars = text.length;
            else if (pick.memory) text = `${MEMORY_NOTE}\n${text}`;
            else if (pick.elsewhere) {
                text = `${ELSEWHERE_NOTE}\n${text}`;
                pick.chars = text.length;
            }
            const order = rank.has(e.uid) ? SCENE_BASE_ORDER + rank.get(e.uid) / 100 : e.order;
            parts.push({ entry: e, text, order, uid: e.uid });
        }
        carry(world, parts, 'story');
    }

    const tables = [];
    for (const { world, result } of decision.characters) {
        if (!result.active) continue;
        const rules = books.get(world).rules;
        const picks = new Map(result.picks.map(p => [p.uid, p]));
        tables.push({ world, rules, picks, counter: 'characters', covers: e => { const rule = rules.byUid.get(e.uid); return rule?.comment === e.comment && (rules.routable.has(e.uid) || picks.has(e.uid) || !!rule.whatIf?.when.length); }, whatIfOf: e => rules.byUid.get(e.uid)?.whatIf });
    }
    for (const { world, result } of decision.atlas) {
        if (!result.active) continue;
        const rules = books.get(world).rules;
        tables.push({ world, rules, picks: new Map(result.picks.map(p => [p.uid, p])), counter: 'world', covers: e => rules.byUid.get(e.uid)?.comment === e.comment, whatIfOf: () => null });
    }
    for (const table of tables) {
        const parts = [];
        for (const e of books.get(table.world).entries) {
            if (!table.covers(e)) {
                // One that tells canon's course of somebody whose course is another here stays out as well.
                if (!allowed(table.whatIfOf(e), decision.on)) {
                    removed[table.counter]++;
                    if (!e.disable) disabled.push(e.id);
                } else {
                    keptPage(e, table.rules);
                }
                continue;
            }
            const pick = table.picks.get(e.uid);
            if (!pick || e.disable) {
                if (pick) pick.skipped = 'disabled in the lorebook';
                removed[table.counter]++;
                if (!e.disable) disabled.push(e.id);
                continue;
            }
            let text;
            if (pick.cut) {
                // (What a dossier leaves out of its page is read once for all chats, so it is turned afterwards.)
                text = pick.cut.besideDossier ? asHere(e, cutRecord(table.rules, e.content, pick.cut)) : cutRecord(table.rules, asHere(e, e.content), pick.cut);
                if (!text) {
                    pick.skipped = 'nothing of it may go out yet';
                    removed[table.counter]++;
                    disabled.push(e.id);
                    continue;
                }
                pick.chars = text.length;
            } else {
                text = asHere(e, e.content);
            }
            // A Quirk page of a later period, for someone who has those powers already in this story.
            if (pick.ahead) {
                text = undatedQuirkPage(text);
                pick.chars = text.length;
                parts.push({ entry: e, text, order: e.order, uid: e.uid });
                continue;
            }
            // Someone held before a turning point of canon (see lib/characters.js) is shown as of then.
            const until = pick.asOf ?? period;
            if (until !== null && e.extensions?.mha_router?.dated === true) {
                const cut = hideLaterLines(text, until);
                if (cut.hidden) {
                    text = cut.text;
                    pick.chars = text.length;
                }
            }
            parts.push({ entry: e, text, order: e.order, uid: e.uid });
        }
        carry(table.world, parts, table.counter);
    }
    // Books that are not routed, or not yet because no period is known: whatever comes up by its own keys.
    const routed = new Set([...decision.books.map(b => b.world), ...tables.map(t => t.world)]);
    for (const id of [...decision.worlds.story, ...decision.worlds.characters, ...decision.worlds.world]) {
        if (!routed.has(id)) for (const e of books.get(id).entries) keptPage(e, books.get(id).rules);
    }
    return { disabled, forced, mutated, sent, removed, pages };
}

/** Which of the chat's books are the MHA story, characters and world books, building their indexes as needed. */
function worldsOf(entries, userId) {
    const byBook = new Map();
    for (const e of entries) {
        if (!e || typeof e !== 'object' || !e.world_book_id) continue;
        if (!byBook.has(e.world_book_id)) byBook.set(e.world_book_id, []);
        byBook.get(e.world_book_id).push(e);
    }
    const worlds = { story: [], characters: [], world: [], attached: false };
    const own = [];
    for (const [id, list] of byBook) {
        const { kind } = bookFor(id, list, userId);
        if (!Array.isArray(worlds[kind])) {
            if (list.some(e => e.book_source && e.book_source !== 'global')) own.push(...list);
            continue;
        }
        worlds[kind].push(id);
        // A book attached to the character, the chat or the persona is meant for this chat, whatever the chat shows.
        // A Lumiverse that does not say where a book comes from counts as such too.
        if (list.some(e => e.book_source !== 'global')) worlds.attached = true;
    }
    // Of several copies of a book the newest is used: it has the most pages with rules of their own, the first ones had fewer or none.
    const withRules = id => byBook.get(id).filter(e => e.extensions?.mha_router || e.extensions?.mha_story).length;
    worlds.doubles = [];
    for (const kind of KINDS) if (worlds[kind].length > 1) {
        worlds[kind].sort((a, b) => withRules(b) - withRules(a));
        worlds.doubles.push({ kind, used: worlds[kind][0], off: worlds[kind].slice(1) });
    }
    // A lorebook of the player's own that is attached to the character, the chat or the persona may say it. Read only when nothing else has.
    if (own.length) worlds.ownLore = () => own.some(e => !e.disabled && showsThisWorld(`${e.comment}\n${e.content}`, true));
    return worlds;
}

/** Who each chosen story scene names, worked out once per scene, for marking scenes that happen elsewhere. */
function notePeople(decision, cfg) {
    const castRules = books.get(decision.worlds.characters[0])?.rules;
    if (!castRules || !cfg.markElsewhere) return;
    for (const { world, result } of decision.books) {
        const book = books.get(world);
        const wanted = new Set(result.picks.filter(p => p.era).map(p => p.uid));
        for (const e of book.entries) {
            const key = `${world}.${e.uid}`;
            if (wanted.has(e.uid) && !scenePeople.has(key)) scenePeople.set(key, [...new Set(findMentions(castRules, e.content, true).map(normalizeName))]);
        }
    }
}

/**
 * What a reply answers: the messages up to it. Another version of the same reply answers the same ones, and so does its second half.
 * (The type is not known before the second hook.)
 */
function answering(messages, type) {
    const seen = messages.filter(m => !m.is_system), upTo = type === 'continue' && seen.length && !seen.at(-1).is_user ? seen.slice(0, -1) : seen;
    return `${upTo.length}|${upTo.at(-1)?.mes ?? ''}`;
}

/** Works out everything for one chat from its messages and the books in play. `type`: what kind of reply it is for, where that is known. */
async function route(chatId, userId, worlds, messages, metadata, who, type) {
    const cfg = await settingsFor(userId);
    const state = chatState(chatId);
    // What only stands in for the saved settings of this chat is not kept (see prefsOf).
    if (metadata) state.prefs = prefsFrom(metadata);
    const prefs = state.prefs ?? prefsFrom(null);
    state.userId = userId;
    state.worlds = worlds;
    state.messages = messages;
    // What could not be read this time stays as it was last read in this chat: the card, and the persona.
    if (who) {
        const { id, name, text, written, card } = state.who ?? {};
        state.who = { ...who, ...(!who.name && name ? { id, name, text, written } : {}), ...(who.card === null && typeof card === 'string' ? { card, char: state.who.char } : {}) };
    }
    // A dossier that went out with a reply belongs to every version of it.
    const after = answering(messages, type), dossiers = [...new Set([...(state.sent?.after === after ? state.sent.names : []), ...state.dossierAsk])];
    state.going = { names: dossiers, after };
    const decision = decide(worlds, messages, cfg, prefs, dossiers, state.who, type), shown = messages.filter(m => !m.is_system);
    dress(decision);
    notePeople(decision, cfg);
    markElsewhere(decision, cfg);
    const answer = decision.otherWorld ? takeOut(decision, cfg) : answerFor(decision, cfg, shown, state.who);
    // Books of the library go out by the extension's own hand, and so do the pages their keys bring up.
    if (!decision.otherWorld && worlds.lent) answer.pages = decision.unsure ? answer.pages.filter(p => !worlds.lent.has(p.book)) : [...answer.pages, ...byOwnKeys(decision, answer, shown, worlds.lent)];
    decision.removed = answer.removed;
    decision.sent = answer.sent;
    decision.later = countLater(decision, cfg);
    state.note = noteOf(decision, cfg, prefs);
    decision.menuShown = !!state.note;
    state.decision = decision;
    state.answer = answer;
    state.decidedAt = Date.now();
    return { decision, answer, cfg };
}

// ---------------------------------------------------------------------------------------------------------------
// The status shown in the drawer tab (index.js's renderStatus, as HTML text)
// ---------------------------------------------------------------------------------------------------------------

function escapeHtml(text) {
    return String(text ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[ch]));
}

function progressText(result) {
    const p = result.progress;
    if (!p) return '';
    const where = p.moved ? `the bot named no scene in its last reply, and the best matches agree that the story has moved on to chapter ${p.chapter}`
        : p.named ? `the story has reached chapter ${p.chapter}`
        : p.own ? `the bot names no scene in ${result.era} (a story of its own), so its place is taken from the best match of the moment (chapter ${p.chapter})`
        : `the bot has named no scene in ${result.era} yet, so the story counts as at its start (chapter ${p.chapter})`;
    const held = p.heldBack ? ` ${p.heldBack} ${p.heldBack === 1 ? 'scene' : 'scenes'} from later chapters held back.` : '';
    const notes = p.heldNotes ? ` ${p.heldNotes} moment ${p.heldNotes === 1 ? 'note' : 'notes'} of the world book held back with them.` : '';
    return ` Chapter guard: ${where}; scenes found by wording load up to chapter ${p.limit}.${held}${notes}`;
}

function endingText(result) {
    const next = result.menu.ending.era;
    if (result.menu.ending.skip) return `Time skip: the menu shows the bot the periods that follow ${result.era} and asks it to set the one the story now stands in. To set it yourself, write "Set stage ${next}." (or another code) in your message.`;
    const over = result.menu.ending.over, how = `To go there at once, press "Next arc" in the Hero notebook or write "Set stage ${next}." in your message.`;
    if (over?.kind === 'missed') return `A new day begins, and no scene of ${result.era} has come up for a while: the bot is asked whether the story has moved on to ${next}. ${how}`;
    if (over) return `${result.era} is over in this story: the bot is asked to go on to ${next} ${over.gap && over.reached !== true ? 'when the story gets to that time' : over.morning || over.reached ? 'now' : 'with the next new day'}, also in a scene of your own. ${how}`;
    if (result.menu.ending.byMatch) return `What is happening matches scenes of ${next}, the period after ${result.era}: the menu shows them to the bot and asks it to switch the code if its reply plays one. To switch it yourself, write "Set stage ${next}." in your message.`;
    return `${result.era} is ending: the menu also shows the bot where ${next} begins and asks it to switch the code when the story gets there. To switch it yourself, write "Set stage ${next}." in your message.`;
}

function sectionsText(pick) {
    if (pick.cut.besideDossier) return `only what the dossier does not tell, about ${Math.round(pick.chars / 4).toLocaleString('en-US')} tokens`;
    const names = pick.cut.sections.map(s => s.charAt(0) + s.slice(1).toLowerCase());
    return `${names.join(', ')} only, about ${Math.round(pick.chars / 4).toLocaleString('en-US')} tokens`;
}

function heldText(result) {
    return (result.sections ?? []).filter(s => s.held?.length).map(s =>
        `Backstory of ${s.label} held back: it would bring up ${s.held.join(', ')} before the story has. To release it, name that in your facts for this story.`);
}

function choiceLine(result) {
    const c = result.choice;
    if (!c) return '';
    if (c.status === 'chosen') {
        const when = c.age === 0 ? '' : c.age === 1 ? ' one reply ago' : ` ${c.age} replies ago`;
        const held = c.heldBack ? ` ${c.heldBack} later ${c.heldBack === 1 ? 'beat' : 'beats'} of that chapter held back.` : '';
        const next = c.nextHeld ? ' The beat after it in the book has nothing to do with the conversation yet and was left out.' : '';
        return `The bot named scene ${c.code}${when}: ${c.title}.${c.loaded ? '' : ' That is too long ago to load it.'}${held}${next}`;
    }
    if (c.status === 'none') return 'The bot marked its last reply as an original scene (Scene=none).';
    if (c.status === 'unknown') return `The bot wrote Scene=${c.raw}, which is not a scene of ${result.era}. It is ignored.`;
    return 'The bot has not named a scene yet (no Scene= in its last routing comment).';
}

function choiceText(result) {
    const line = choiceLine(result);
    return line ? line + progressText(result) : line;
}

/** One line on the periods long before the story that the bot is told of. */
function earlierLine(e) {
    return `Years long before the story, shown to the bot with their codes: ${e.periods.map(p => `${p.era} ${p.title}`).join(', ')}. To go there yourself, write "Set stage ${e.periods[0].era}." in your message.`;
}

/** One line on where an event on several fronts stands. */
function frontsHead(f) {
    if (f.over) return `Other fronts: ${f.title}: over ${f.said ? 'in this story' : "by the story's clock"}. Nothing is sent.`;
    const clock = f.passed ? `, moved on by the story's clock (${spanOf(f.passed)})` : '';
    const by = f.moved ? `, ${f.moved} ${f.moved === 1 ? 'step' : 'steps'} on by itself${f.held ? ', now it waits for the story' : ''}` : f.told ? ', as the bot says' : '';
    return `Other fronts: ${f.title}, step ${f.step + 1} of ${f.steps}${clock}${by}: ${f.label}`;
}

/** Whom the player plays, as the bot has said it. */
const playedLine = p => (!p ? '' : p.kind === 'custom' ? `You play ${p.name}, not as in canon: ${p.text}` : p.kind === 'canon' ? `You play ${p.name}, as in canon.` : p.kind === 'own' ? 'You play a character of your own.' : p.name ? `You play ${p.name}, by the name of your persona. The bot is asked what is different about them.` : 'The bot is asked whom you play.');

/** Where a what-if or a swap comes from; what the player has set themself needs no word. */
const comesFrom = from => (from === 'you' ? '' : ` (from ${from})`);
const swapText = s => `${s.shown ?? s.label}${s.to !== s.sex ? ` is ${s.to === 'f' ? 'female' : 'male'}` : ''}${s.rename.length ? `${s.to !== s.sex ? ',' : ' is'} called ${s.rename.map(([, to]) => to).join(' ')}` : ''}${s.looks ? ', with your description' : ''}${comesFrom(s.from)}`;
/** A canon name as somebody may type it, for the lines of the "Gender swap" field. */
const swapPerson = (people, line) => { const s = parseSwaps([line])[0]; return people?.byName && s ? personOf(people, s.name) : null; };

/** The what-ifs the books in use have pages for, by code: their title and the period from which on they matter. */
function whatIfsHere(people, story) {
    const out = new Map();
    const written = new Set([...(people?.whatIfs ?? []), ...(story?.whatIfs ?? []), ...(story?.branches.keys() ?? [])]);
    const era = n => `MHA-${String(n).padStart(2, '0')}`;
    for (const w of WHAT_IFS) if (written.has(w.id)) out.set(w.id, { title: w.title, era: era(w.war ? w.from + 1 : w.from) });
    for (const [code, docs] of story?.branches ?? []) if (!out.has(code)) out.set(code, BRANCHES[code] ? { title: BRANCHES[code][0], era: era(BRANCHES[code][1]) } : { title: docs[0]?.chapterTitle ?? code, era: '' });
    return out;
}
/** What a what-if is called; one from another version of the books goes by its code. */
const whatIfTitle = (id, all) => BY_ID.get(id)?.title ?? all?.get(id)?.title ?? BRANCHES[id]?.[0] ?? id;
const whatIfLine = (d, all) => `What-ifs that hold: ${d.whatIfs.map(([id, from]) => `${whatIfTitle(id, all)}${comesFrom(from)}`).join('; ')}.`;

/** Said in the tab in a chat that shows no sign of this world. */
const OTHER_WORLD = 'Nothing here points to My Hero Academia (not the character, not your persona, not the chat), so the MHA lorebooks stay out of this chat. If it is an MHA story after all, enter its era above.';
const UNSURE = 'Nothing here points to My Hero Academia yet, but too little has been said to tell, so the MHA lorebooks stay in for now.';
const OTHER_WORLD_ALL_OFF = 'Nothing here points to My Hero Academia (not the character, not your persona, not the chat).';
/** What to say in such a chat: the books stay out, but for those whose routing is off (index.js's otherWorldLines). */
function otherWorldLines(d) {
    const books = [['story', d.worlds.story, d.storyOn], ['characters', d.worlds.characters, d.charactersOn], ['world', d.worlds.world, d.worldOn]].filter(([, ids]) => ids.length);
    const off = books.filter(([, , on]) => !on);
    return [off.length < books.length ? OTHER_WORLD : OTHER_WORLD_ALL_OFF, ...off.map(([kind, ids]) => `${ids.map(id => bookLabel(id, kind)).join(', ')}: its routing is off, so this book is using its own keys here too.`)];
}

const bookLabel = (id, kind) => books.get(id)?.name || bookNames.get(id) || `${kind[0].toUpperCase()}${kind.slice(1)} book`;

/** Permissions without which chats go without their pages, and what each is for. */
const NEEDED = ['generation', 'interceptor', 'chats', 'world_books'];
const NOT_ALLOWED = {
    generation: 'The permission "generation" is not granted: without it the extension does not see the lorebooks attached to a chat.',
    interceptor: 'The permission "interceptor" is not granted: without it nothing the extension picks gets to the bot.',
    chats: 'The permission "chats" is not granted: without it the extension cannot tell which chat is open, and cannot keep your facts, pins and era.',
    world_books: 'The permission "world_books" is not granted: without it the extension cannot read the MHA lorebooks in your library.',
};
const notAllowed = () => NEEDED.filter(name => !allowedTo(name)).map(name => NOT_ALLOWED[name]);
/** Said where the tab has nothing to show for want of a permission; '' when none is missing. */
function permissionsHtml() {
    const lines = notAllowed();
    return lines.length ? `${lines.map(line => `<div class="mha-warn">${escapeHtml(line)}</div>`).join('')}<div>Allow it in Lumiverse: Extensions, MHA - Helper Bot Extension, permissions.</div>` : '';
}
const noChatHtml = () => permissionsHtml() || '<div>Open a chat to see what the router picks.</div>';

/** What a chat goes without when one of the three books is neither attached to it nor in the library (index.js's missingBooks). */
const BOOK_GIVES = { story: ['enabled', 'the bot gets no scenes and no scene menu, and the story map stays empty'], characters: ['routeCharacters', 'people get no portraits, no states and no pages of their own'], world: ['routeWorld', 'places, groups, Quirks and everyday life get no pages'] };
function missingBooks(state, cfg) {
    const d = state?.decision;
    if (!d || d.otherWorld || !KINDS.some(kind => d.worlds[kind].length)) return [];
    return KINDS.filter(kind => !d.worlds[kind].length && cfg[BOOK_GIVES[kind][0]]).map(kind => `The ${kind} lorebook is ${allowedTo('world_books') ? 'neither attached to this chat nor in your library' : 'not attached to this chat'}, so ${BOOK_GIVES[kind][1]}. ${allowedTo('world_books') ? 'Import it in Lumiverse; it need not be attached.' : NOT_ALLOWED.world_books}`);
}
/** A story book from before the timetables said who can come has none of it, and nothing else tells. */
function isOldStory(d) {
    const arcs = [...(books.get(d.worlds.story[0])?.timetables?.values() ?? [])].flat();
    return arcs.length > 0 && !arcs.some(arc => arc.help?.length);
}
const OLD_STORY = 'This story lorebook is from before version 1.48.0, so in a battle the bot is not told who is near enough to come. Import the newest MHA lorebooks in place of the old ones.';

/** What else keeps the bot from getting what it should, and what the player can do (index.js's advice). */
function adviceOf(state, cfg) {
    const d = state?.decision, out = [];
    if (!d || d.otherWorld) return out;
    const full = roomWarning({ pages: (state.answer?.pages ?? []).reduce((n, p) => n + p.text.length, 0) / CHARS_PER_TOKEN, room: state.room?.budget ?? 0, limit: cfg?.maxPeople ?? 0, characters: d.characters });
    if (full) out.push(full);
    for (const { kind, used, off } of d.worlds.doubles ?? []) out.push(`The ${kind} lorebook is attached to this chat more than once. Used: ${bookLabel(used, kind)}. Detach: ${off.map(id => bookLabel(id, kind)).join(', ')}.`);
    if (d.worlds.story.length && isOldStory(d)) out.push(OLD_STORY);
    return out;
}

function statusHtml(state, cfg) {
    const d = state?.decision;
    const worlds = d?.worlds ?? state?.worlds;
    if (!d || !worlds || !(worlds.story.length + worlds.characters.length + worlds.world.length)) {
        if (state?.bare && fromLibrary(state.userId)) return '<div>No MHA story, characters or world lorebook is attached to this chat. That is fine: they are in your library, and their pages come along with your next message.</div>';
        return permissionsHtml() || (booksOf(state?.userId).some(b => KINDS.includes(b.kind)) || !readFor.has(userOf(state?.userId) ?? '') ? '<div>Open an MHA chat and send a message, or press Check now, to see what the router picks.</div>'
            : '<div>No MHA story, characters or world lorebook was found, neither attached to this chat nor in your library, so there is nothing to route. Import the three books; whether you also attach them does not matter.</div>');
    }
    if (d.otherWorld) return otherWorldLines(d).map(line => `<div>${escapeHtml(line)}</div>`).join('');
    const how = state.how === 'late' ? 'Lumiverse did not wait for the extension this time (it allows ten seconds), so the extension put its pages into the prompt itself. Replies start sooner if you take the three MHA lorebooks off the character, the chat and the global list: the extension then reads them from your library.'
        : state.how === 'library' ? 'The MHA lorebooks are not attached to this chat. That is fine, and the fastest way: the extension reads them from your library and puts the pages into the prompt itself.'
            : worlds.lent && !worlds.library ? `Not every MHA lorebook is attached to this chat. That is fine: ${[...worlds.lent].map(id => bookLabel(id, books.get(id)?.kind ?? 'other')).join(' and ')} ${worlds.lent.size === 1 ? 'comes' : 'come'} from your library.` : '';
    const lines = [...(permissionsHtml() ? [permissionsHtml()] : []), ...missingBooks(state, cfg).map(line => `<div class="mha-warn">${escapeHtml(line)}</div>`), ...adviceOf(state, cfg).map(line => `<div class="mha-warn">${escapeHtml(line)}</div>`), ...(how ? [`<div class="mha-dim">${escapeHtml(how)}</div>`] : []), ...(d.unsure ? [`<div class="mha-dim">${UNSURE}</div>`] : [])];
    const off = (ids, kind, what) => `<div class="mha-book">${escapeHtml(ids.map(id => bookLabel(id, kind)).join(', '))}</div><div class="mha-dim">${what} routing is off. The book is using its own keys.</div>`;
    const inexact = [...d.worlds.story, ...d.worlds.characters, ...d.worlds.world].filter(id => books.get(id) && !books.get(id).exact);
    if (inexact.length) lines.push(`<div class="mha-warn">${escapeHtml(inexact.map(id => bookLabel(id, books.get(id).kind)).join(', '))}: ${inexact.length === 1 ? 'this is an older or changed copy of the MHA lorebook' : 'these are older or changed copies of the MHA lorebooks'}. The story still works, but now and then a page can be missing. Import the newest MHA lorebooks to fix it.</div>`);

    if (d.player) lines.push(`<div class="mha-pick">${escapeHtml(playedLine(d.player))}</div>`);
    for (const s of d.swaps ?? []) lines.push(`<div class="mha-pick">${escapeHtml(swapText(s))}</div>`);
    if (d.whatIfs?.length) lines.push(`<div class="mha-pick">${escapeHtml(whatIfLine(d, whatIfsHere(books.get(d.worlds.characters[0])?.rules, books.get(d.worlds.story[0])?.story)))}</div>`);
    if (d.worlds.story.length && !d.storyOn) lines.push(off(d.worlds.story, 'story', 'Story'));
    for (const book of d.books) {
        const r = book.result;
        const eraLine = r.era
            ? (r.eraKnown ? `Era ${r.era}, from ${r.eraSource}.` : `Era ${r.era} (from ${r.eraSource}) is not in the story book, so only the always-on entry is active.`)
            : 'No era found yet: the bot has not written a HUD or routing comment in this chat.';
        lines.push(`<div class="mha-book">${escapeHtml(bookLabel(book.world, 'story'))}</div>`);
        lines.push(`<div>${escapeHtml(eraLine)}</div>`);
        if (d.state.beat || d.state.sceneTitle) lines.push(`<div class="mha-dim">HUD: ${escapeHtml([d.state.sceneTitle, d.state.beat].filter(Boolean).join(' | '))}</div>`);
        if (r.eraKnown && r.choice && r.choice.status !== 'off') lines.push(`<div class="mha-dim">${escapeHtml(choiceText(r))}</div>`);
        for (const p of r.picks) {
            const detail = p.score ? ` <span class="mha-dim">score ${p.score.toFixed(0)} · ${escapeHtml((p.hits ?? []).slice(0, 6).join(', '))}</span>` : '';
            const skipped = p.skipped ? ` <span class="mha-warn">(${escapeHtml(p.skipped)})</span>` : '';
            const away = p.elsewhere ? ' <span class="mha-dim">(marked: elsewhere)</span>' : '';
            lines.push(`<div class="mha-pick"><span class="mha-tag">${escapeHtml(p.reason)}</span> ${escapeHtml(p.era ? `${p.era} · ` : '')}${escapeHtml(p.title)}${away}${detail}${skipped}</div>`);
        }
        if (d.earlier) lines.push(`<div class="mha-dim">${escapeHtml(earlierLine(d.earlier))}</div>`);
        const sceneCount = r.picks.filter(p => p.era && p.kind !== 'overview').length;
        if (r.eraKnown && !sceneCount) lines.push('<div class="mha-dim">No canon scene matches this moment closely enough.</div>');
        if (r.menu?.text) {
            const offered = (r.menu.current ? 1 : 0) + r.menu.next.length + r.menu.opening.length + r.menu.others.length + (r.menu.ending?.scenes.length ?? 0);
            const playedCount = (r.menu.played?.length ?? 0) + (r.menu.playedEarlier ?? 0);
            if (playedCount) lines.push(`<div class="mha-dim">${escapeHtml(`${playedCount} ${playedCount === 1 ? 'scene' : 'scenes'} of ${r.era} already played in this chat: not offered again.`)}</div>`);
            if (r.menu.ending) lines.push(`<div class="mha-dim">${escapeHtml(endingText(r))}</div>`);
            lines.push(`<details><summary>Scene menu sent to the bot (${offered} scenes)</summary><div class="mha-menu">${escapeHtml(r.menu.text)}</div></details>`);
        }
        if (r.nearMisses.length) {
            lines.push(`<details><summary>Closest scenes not picked</summary>${r.nearMisses.map(n => `<div class="mha-dim">${escapeHtml(`${n.era} · ${n.title}`)} — score ${n.score.toFixed(0)}, ${escapeHtml(n.hits.slice(0, 5).join(', '))}</div>`).join('')}</details>`);
        }
    }
    if (d.fronts) {
        const f = d.fronts;
        lines.push(`<div class="mha-pick"><b>${escapeHtml(frontsHead(f))}</b></div>`);
        if (f.here.length) lines.push(`<div class="mha-dim">${escapeHtml(`Left out, the player is there: ${f.here.join('; ')}`)}</div>`);
        if (f.near?.length) lines.push(`<div class="mha-dim">${escapeHtml(`Near enough to come to the player: ${f.near.join(', ')}`)}</div>`);
        if (f.text && d.menuShown) lines.push(`<details><summary>Sent to the bot (${f.shown.length} ${f.shown.length === 1 ? 'front' : 'fronts'})</summary><div class="mha-menu">${escapeHtml(f.text)}</div></details>`);
        else if (!f.text && !f.over) lines.push('<div class="mha-dim">Every front with a line at this step is one the player is on: nothing to send.</div>');
    }
    if (d.worlds.characters.length && !d.charactersOn) lines.push(off(d.worlds.characters, 'characters', 'Character'));
    for (const { world, result } of d.characters) {
        lines.push(`<div class="mha-book">${escapeHtml(bookLabel(world, 'characters'))}</div>`);
        if (!result.active) {
            lines.push('<div class="mha-dim">No era yet, so nothing from the characters book is routed for now.</div>');
            continue;
        }
        const byUid = new Map(result.picks.map(p => [p.uid, p]));
        const listed = new Set();
        for (const person of result.people ?? []) {
            const note = person.skipped ? ` <span class="mha-warn">(${escapeHtml(person.skipped)})</span>` : '';
            lines.push(`<div class="mha-pick"><b>${escapeHtml(person.label)}</b> <span class="mha-dim">${escapeHtml(person.source)}</span>${note}</div>`);
            for (const uid of person.entries ?? []) {
                const p = byUid.get(uid);
                if (!p) continue;
                listed.add(uid);
                const skipped = p.skipped ? ` <span class="mha-warn">(${escapeHtml(p.skipped)})</span>` : '';
                const part = p.cut ? ` <span class="mha-dim">(${escapeHtml(sectionsText(p))})</span>` : '';
                lines.push(`<div class="mha-sub"><span class="mha-tag">${escapeHtml(p.reason)}</span> ${escapeHtml(p.title)}${part}${skipped}</div>`);
            }
        }
        for (const line of heldText(result)) lines.push(`<div class="mha-dim">${escapeHtml(line)}</div>`);
        const mentioned = (result.picks ?? []).filter(p => !listed.has(p.uid));
        if (mentioned.length) {
            lines.push('<div class="mha-pick"><b>Only mentioned</b></div>');
            for (const p of mentioned) lines.push(`<div class="mha-sub">${escapeHtml(p.title)}${p.cut ? ` <span class="mha-dim">(${escapeHtml(sectionsText(p))})</span>` : ''}</div>`);
        }
        if (!(result.people ?? []).length && !mentioned.length) lines.push('<div class="mha-dim">Nobody from the book is in this scene.</div>');
        if ((result.unknown ?? []).length) lines.push(`<div class="mha-dim">Not in the book: ${escapeHtml(result.unknown.join(', '))}</div>`);
        if ((result.dossierMisses ?? []).length) lines.push(`<div class="mha-dim">No dossier exists for: ${escapeHtml(result.dossierMisses.join(', '))}</div>`);
        if (cfg.stateMenu && result.stateMenuText) {
            const n = result.stateMenu.length;
            lines.push(`<details><summary>State menu sent to the bot (${n} ${n === 1 ? 'person' : 'people'})</summary><div class="mha-menu">${escapeHtml(result.stateMenuText)}</div></details>`);
        }
    }
    if (state.dossierAsk.length) lines.push(`<div class="mha-dim">Dossier going out with the next reply: ${escapeHtml(state.dossierAsk.join(', '))}</div>`);
    if (cfg.routeWorld && d.state?.quirkRules?.length) lines.push(`<div class="mha-dim">Sent beside the scene menu: ${escapeHtml(quirkRulesAbout(d.state))}.</div>`);
    if (d.facts) lines.push(`<div class="mha-dim">Facts of this story: ${d.facts.lines} sent with every reply (about ${Math.round(d.facts.chars / 4)} tokens).</div>`);

    if (d.worlds.world.length && !d.worldOn) lines.push(off(d.worlds.world, 'world', 'World'));
    for (const { world, result } of d.atlas) {
        lines.push(`<div class="mha-book">${escapeHtml(bookLabel(world, 'world'))}</div>`);
        if (!result.active) {
            lines.push('<div class="mha-dim">No era yet, so nothing from the world book is routed for now.</div>');
            continue;
        }
        for (const p of result.picks) {
            const why = p.term ? `${p.reason}: ${p.term}` : p.reason;
            const detail = p.hits ? ` <span class="mha-dim">score ${p.score.toFixed(0)} · ${escapeHtml(p.hits.slice(0, 5).join(', '))}</span>` : '';
            const skipped = p.skipped ? ` <span class="mha-warn">(${escapeHtml(p.skipped)})</span>` : '';
            lines.push(`<div class="mha-pick"><span class="mha-tag">${escapeHtml(why)}</span> ${escapeHtml(p.title)}${detail}${skipped}</div>`);
        }
        if (!result.picks.length) lines.push('<div class="mha-dim">Nothing from the world book is in play right now.</div>');
    }
    if (d.later?.lines) lines.push(`<div class="mha-dim">Left out of ${d.later.entries} world ${d.later.entries === 1 ? 'entry' : 'entries'}: ${d.later.lines} ${d.later.lines === 1 ? 'line' : 'lines'} dated later than ${escapeHtml(d.state?.era ?? 'now')}.</div>`);
    if (d.later?.portraitLines) lines.push(`<div class="mha-dim">Left out of ${d.later.portraits} character ${d.later.portraits === 1 ? 'portrait' : 'portraits'}: ${d.later.portraitLines} ${d.later.portraitLines === 1 ? 'line' : 'lines'} dated later than ${escapeHtml(d.state?.era ?? 'now')}.</div>`);
    const sentLine = (d.sent ?? []).map(s => `${s.parts.length} ${s.counter}`).join(', ');
    const left = d.removed === null ? 'Preview' : `Sent: ${sentLine || 'nothing'} · left out: ${d.removed.story} story, ${d.removed.characters} character and ${d.removed.world} world entries`;
    lines.push(`<div class="mha-dim">${escapeHtml(left)} · decided in ${d.ms.toFixed(0)} ms · router ${ROUTER_VERSION}, Lumiverse port ${PORT_VERSION}</div>`);
    return lines.join('');
}

// ---------------------------------------------------------------------------------------------------------------
// The drawer tab
// ---------------------------------------------------------------------------------------------------------------

/** The books read for one user: the tab shows nobody the books of another. */
const booksOf = userId => [...books.values()].filter(b => !b.user || b.user === userOf(userId));

function storyIndexOf(state, userId) {
    const id = state?.worlds?.story?.[0];
    if (id && books.get(id)?.story) return books.get(id).story;
    for (const book of booksOf(userId)) if (book.story) return book.story;
    return null;
}

function charactersRulesOf(state, userId) {
    const id = state?.worlds?.characters?.[0];
    if (id && books.get(id)?.rules) return books.get(id).rules;
    for (const book of booksOf(userId)) if (book.kind === 'characters') return book.rules;
    return null;
}

/** What the tab shows of the what-ifs: those that hold, those switched off, and the ones that can be added, by period. */
function whatIfState(cfg, prefs, decision, people, story) {
    const all = whatIfsHere(people, story);
    const now = new Map((decision?.whatIfs ?? []).filter(([id]) => !prefs.off.includes(id)));
    for (const id of prefs.branches) if (!now.has(id)) now.set(id, 'you');
    const groups = new Map();
    for (const [id, w] of all) if (!now.has(id) && !prefs.off.includes(id)) groups.set(w.era, [...(groups.get(w.era) ?? []), { id, title: w.title }]);
    return {
        any: all.size > 0,
        auto: cfg.autoWhatIfs !== false,
        on: [...now].map(([id, from]) => ({ id, label: `${whatIfTitle(id, all)}${comesFrom(from)}` })),
        off: prefs.off.map(id => ({ id, label: `As in canon here: not "${whatIfTitle(id, all)}"` })),
        add: [...groups].sort((a, b) => String(a[0]).localeCompare(String(b[0]))).map(([era, items]) => ({ label: [era, story?.eras.get(era)?.overview?.title].filter(Boolean).join(' · ') || 'Other', items })),
    };
}

/** What the tab shows of who is of the other sex: the lines of the field, what the chat itself says, and what was taken back. */
function swapState(cfg, prefs, decision, people) {
    const lines = swapLines(cfg, prefs);
    return {
        lines,
        everywhere: prefs.swaps === null && lines.length > 0,
        found: (decision?.swaps ?? []).filter(s => s.from !== 'you').map(s => ({ id: s.id, label: swapText(s) })),
        unknown: people?.byName ? [
            ...lines.filter(line => line.trim() && !swapPerson(people, line)).map(line => `Not in the books: ${parseSwaps([line])[0]?.name ?? line}. Use the name canon has.`),
            ...parseSwaps(lines).filter(s => s.cut).map(s => `${s.newName || s.name}: the description is longer than ${LOOKS_MAX.toLocaleString('en')} characters. The rest is left out.`),
        ] : [],
        off: prefs.swapsOff.map(id => ({ id, label: `As in canon here: ${(people?.byName ? personOf(people, id)?.label : null) ?? id}` })),
    };
}

async function sendState(userId, chatId) {
    const cfg = await settingsFor(userId);
    const id = chatId ?? await activeChatId(userId);
    const state = id ? chatState(id) : null;
    const prefs = (id && await prefsOf(id, userId)) || prefsFrom(null);
    const index = storyIndexOf(state, userId);
    const pins = prefs.pins.map(uid => {
        const doc = index?.docs.get(Number(uid));
        return { uid: Number(uid), label: doc ? `${doc.era ?? ''} ${doc.title}`.trim() : `entry ${uid}` };
    });
    const people = charactersRulesOf(state, userId);
    const factsNote = formatFacts(prefs.facts);
    for (const w of [...(state?.worlds?.story ?? []), ...(state?.worlds?.characters ?? []), ...(state?.worlds?.world ?? [])]) await nameOf(w, userId);
    spindle.sendToFrontend({
        type: 'state',
        version: PORT_VERSION,
        routerVersion: ROUTER_VERSION,
        settings: cfg,
        chatId: id,
        prefs: { eraOverride: prefs.eraOverride, facts: prefs.facts },
        factsNote: prefs.facts.length ? `${prefs.facts.length} ${prefs.facts.length === 1 ? 'fact' : 'facts'}, about ${Math.round(factsNote.length / 4)} tokens with every reply.` : 'Nothing is sent while this is empty.',
        factsLimit: FACTS_LIMIT,
        pins,
        whatIfs: whatIfState(cfg, prefs, state?.decision, people, index),
        swaps: swapState(cfg, prefs, state?.decision, people),
        changed: (state?.decision?.changed?.list ?? []).map(c => ({ key: changeKey(c), label: `${c.name}: ${c.text}${c.era ? ` (since ${c.era})` : ''}` })),
        played: state?.decision?.player?.said ? { key: state.decision.player.said, label: playedLine(state.decision.player) } : null,
        struck: prefs.struck.length,
        dossierAsk: state?.dossierAsk ?? [],
        reading: waiting.has(userOf(userId) ?? ''),
        statusHtml: id ? statusHtml(state, cfg) : noChatHtml(),
    }, userId);
}

function notice(userId, text, level = 'info') {
    spindle.sendToFrontend({ type: 'notice', text, level }, userId);
}

/**
 * A trial run of the next prompt: it goes through the interceptor, and no model is called. Up to 1.1.6 Lumiverse takes
 * only the connection marked as default for it, and answers "No connection profile found" to a player who chats with one
 * that is not. Then one of the player's own is named: for a trial run it does not matter which.
 */
async function askTrial(userId, chatId) {
    try {
        roomOfTrial(chatId, await spindle.generate.dryRun({ chatId }, userId));
    } catch (error) {
        if (!/no connection profile/i.test(String(error?.message ?? error))) throw error;
        const all = await Promise.resolve(spindle.connections?.list?.(userId)).catch(() => null);
        if (!Array.isArray(all)) throw error;
        if (!all.length) throw new Error('Lumiverse has no connection to an AI yet: add one under Connections');
        const [one] = [...all].sort((a, b) => !!b.is_default - !!a.is_default || !!b.has_api_key - !!a.has_api_key || (b.updated_at ?? 0) - (a.updated_at ?? 0));
        roomOfTrial(chatId, await spindle.generate.dryRun({ chatId, connectionId: one.id }, userId));
    }
}

/** How long a button waits for a trial run, and how long one that has not come back keeps the next from starting. */
const TRIAL_MS = 8000, TRIAL_SHORT_MS = 2500, TRIAL_STUCK_MS = 300000;
const trials = new Map();
/**
 * Waits for a trial run, but not for long: some never come back, and in 0.7.3 the notebook, a pin and "Check now" waited
 * with them. One that is late still counts: the tab and the notebook are told when it is there.
 */
async function trialRun(userId, chatId, wait = TRIAL_MS) {
    let run = trials.get(chatId);
    if (!run || Date.now() - run.at > TRIAL_STUCK_MS) {
        run = { at: Date.now(), done: askTrial(userId, chatId) };
        trials.set(chatId, run);
        const over = () => { if (trials.get(chatId) === run) trials.delete(chatId); };
        run.done.then(() => { over(); deskChanged(userId, chatId); }, over);
    }
    let timer;
    try {
        await Promise.race([run.done, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Lumiverse has not answered yet')), Math.max(0, wait - (Date.now() - run.at))); })]);
    } finally {
        clearTimeout(timer);
    }
}

/** The MHA lorebooks of the player's library, for a chat they are not attached to; null when there are none. `library`: nobody has attached any of them, `lent`: which come from here. */
function fromLibrary(userId) {
    // Of several copies the one with the most MHA pages, of these the one with the fewest others, and then the newest.
    const kind = name => [...books.entries()].filter(([, b]) => b.kind === name && (!b.user || b.user === userOf(userId))).sort((a, b) => b[1].pages - a[1].pages || (b[1].pages ? a[1].entries.length - b[1].entries.length : b[1].entries.length - a[1].entries.length) || (b[1].changed ?? 0) - (a[1].changed ?? 0)).slice(0, 1).map(([id]) => id);
    const worlds = { story: kind('story'), characters: kind('characters'), world: kind('world'), attached: false, library: true };
    worlds.lent = new Set(KINDS.flatMap(k => worlds[k]));
    return worlds.lent.size ? worlds : null;
}
const isIncomplete = worlds => KINDS.some(kind => !worlds[kind].length);
/** With one or two of the three books attached, the others come from the library. The same object when it has nothing to add. */
function filledUp(worlds, userId) {
    const own = isIncomplete(worlds) ? fromLibrary(userId) : null, added = own ? KINDS.filter(kind => !worlds[kind].length && own[kind].length) : [];
    return added.length ? { ...worlds, ...Object.fromEntries(added.map(kind => [kind, own[kind]])), lent: new Set([...(worlds.lent ?? []), ...added.flatMap(kind => own[kind])]) } : worlds;
}

/**
 * Works out a chat no reply has gone through yet without asking Lumiverse for a trial run: from the chat itself and the MHA
 * books in the library. Which of them are switched on only a reply or a trial run can say, and that then counts.
 * @returns {Promise<boolean>} false when the chat cannot be read, is not of this bot, or there are no books
 */
async function ownLook(userId, chatId) {
    const whole = await wholeChat(chatId);
    if (!whole?.some(m => !m.is_user && /MHA_CURRENT|### WORLD STATE/.test(m.mes))) return false;
    const state = chatState(chatId);
    if (!state.worlds) await booksReady(userId);
    let worlds = state.worlds;
    if (!worlds) {
        worlds = fromLibrary(userId);
        if (!worlds) return false;
    }
    const [who] = await Promise.all([state.who ?? whoIsHere({ chatId, userId }), prefsOf(chatId, userId)]);
    // A reply that came in the meantime knows better.
    if (state.worlds && state.worlds !== worlds) return true;
    await route(chatId, userId, worlds, heard(whole), null, who);
    return true;
}

/**
 * Recomputes the status from what the interceptor saw last, with the current settings and facts. A chat not seen yet is
 * worked out from what stands in it (see ownLook), and Lumiverse is asked for a trial run, which nothing waits for then.
 */
async function refresh(userId, chatId, look = false) {
    const state = chatState(chatId);
    if (!look && state.messages && state.worlds) {
        try {
            await route(chatId, userId, state.worlds, state.messages, null);
        } catch (error) {
            log.error('could not recompute the status', error);
        }
        return;
    }
    const seen = await ownLook(userId, chatId).catch(error => { log.warn(`could not work the chat out (${error?.message ?? error})`); return false; });
    if (seen && !look) return;
    const failed = async error => {
        const why = error?.message ?? error, open = await activeChatId(userId);
        if (open && open !== chatId) return;
        notice(userId, seen ? `This was worked out from the chat itself, because Lumiverse could not check it now (${why}). The next reply shows which of your lorebooks are switched on.`
            : `Could not check this chat now (${why}). The status updates with the next reply.`, seen ? 'info' : 'warning');
    };
    if (seen) return void trialRun(userId, chatId).catch(failed);
    // The next button is not held up for longer than a moment, even if the answer comes later.
    let timer;
    await Promise.race([
        trialRun(userId, chatId).catch(async error => { await failed(error); return look && state.messages && state.worlds ? refresh(userId, chatId) : null; }),
        new Promise(resolve => { timer = setTimeout(resolve, TRIAL_SHORT_MS); }),
    ]);
    clearTimeout(timer);
}

async function onFrontend(payload, userId) {
    const type = payload?.type;
    if (type === 'hello') {
        const chatId = await chatIn(userId, payload.here), had = booksOf(userId).length, read = prepare(userOf(userId));
        await sendState(userId, chatId);
        // Books that were still being read then: the tab is told once more when they are in.
        read.then(async () => { if (booksOf(userId).length !== had) await sendState(userId, await chatIn(userId, payload.here)); }).catch(() => {});
        return undefined;
    }
    const chatId = await chatIn(userId, payload?.here);
    if (type === 'set') {
        const cfg = await settingsFor(userId);
        if (!setSetting(cfg, payload.key, payload.value)) return;
        try {
            await saveSettings(userId, cfg);
        } catch (error) {
            notice(userId, `The setting could not be saved (${error?.message ?? error}).`, 'error');
        }
        if (chatId) await refresh(userId, chatId);
        return chatId ? showIfOpen(userId, chatId) : sendState(userId, chatId);
    }
    if (!chatId) return notice(userId, allowedTo('chats') ? 'Open a chat first.' : NOT_ALLOWED.chats, 'warning');
    // The tab still showed another chat when this was pressed: nothing of that belongs in the one now open.
    if (payload.chatId && payload.chatId !== chatId) {
        notice(userId, 'Another chat was opened in the meantime, so nothing was changed. The tab now shows this one.', 'warning');
        return sendState(userId, chatId);
    }
    const state = chatState(chatId);
    if (!['find', 'dossier', 'refresh'].includes(type)) await prefsToChange(chatId, userId);
    const save = async change => {
        try {
            await savePrefs(chatId, userId, change);
        } catch (error) {
            notice(userId, `This chat's settings could not be saved (${error?.message ?? error}).`, 'error');
        }
    };
    switch (type) {
        case 'era': {
            const raw = String(payload.value ?? '').trim();
            const auto = !raw || /^auto(matic)?$/i.test(raw), index = storyIndexOf(state, userId);
            // "MHA-09", "mha 9" or just "9", and only a period the story book has (index.js's eraAsked).
            const code = auto ? '' : normalizeEra(/^\d{1,2}$/.test(raw) ? `MHA-${raw.padStart(2, '0')}` : raw), era = code && (!index || index.eras.has(code)) ? code : '';
            if (!auto && !era) {
                notice(userId, `The books have no period "${raw.slice(0, 40)}". Use a code such as MHA-09, MHA-FILM-02 or MHA-VIG-03, or leave the box empty.`, 'warning');
                break;
            }
            await save(() => ({ eraOverride: era ?? '' }));
            break;
        }
        case 'facts': {
            const over = factsLeftOut(String(payload.text ?? ''));
            await save(() => ({ facts: cleanFacts(String(payload.text ?? '')) }));
            if (over) notice(userId, `Your facts: ${over}`, 'warning');
            break;
        }
        case 'find': {
            const index = storyIndexOf(state, userId);
            if (!index) {
                spindle.sendToFrontend({ type: 'found', results: [], note: 'Send a message in an MHA chat first so the story book is loaded.' }, userId);
                return;
            }
            const results = searchTitles(index, String(payload.query ?? '')).map(r => ({ uid: r.uid, label: `${r.era ?? 'What-if'} · ${r.title}` }));
            spindle.sendToFrontend({ type: 'found', results, note: results.length ? '' : 'No scene title matches that.' }, userId);
            return;
        }
        case 'pin': {
            const uid = Number(payload.uid);
            if (!Number.isFinite(uid)) return;
            await save(prefs => ({ pins: [...new Set([...prefs.pins.map(Number), uid])] }));
            break;
        }
        case 'unpin': {
            const uid = Number(payload.uid);
            await save(prefs => ({ pins: payload.all ? [] : prefs.pins.filter(x => Number(x) !== uid) }));
            break;
        }
        case 'whatif': {
            const id = String(payload.id ?? '');
            if (!id) return;
            // One that the chat itself has switched on stays off only if that is remembered.
            const from = new Map(state.decision?.whatIfs ?? []).get(id);
            await save(prefs => (payload.do === 'add' ? { branches: [...new Set([...prefs.branches, id])], off: prefs.off.filter(x => x !== id) }
                : payload.do === 'undo' ? { off: prefs.off.filter(x => x !== id) }
                    : { branches: prefs.branches.filter(x => x !== id), ...(from && from !== 'you' ? { off: [...new Set([...prefs.off, id])] } : {}) }));
            break;
        }
        case 'swaps': {
            // The lines of the field belong to this chat, or to every chat that has none of its own while the box is ticked.
            const cfg = await settingsFor(userId);
            const mine = String(payload.text ?? '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 40);
            if (payload.everywhere || state.prefs.swaps === null) {
                cfg.swapsEverywhere = payload.everywhere ? mine : [];
                try {
                    await saveSettings(userId, cfg);
                } catch (error) {
                    notice(userId, `The setting could not be saved (${error?.message ?? error}).`, 'error');
                    // The lines have found no place there, so what this chat has of its own stays as it is.
                    if (standIns.has(cfg)) break;
                }
            }
            // Somebody written into the field again is meant.
            const people = charactersRulesOf(state, userId);
            const meant = new Set(mine.map(l => swapPerson(people, l)?.id));
            await save(prefs => ({ swaps: payload.everywhere ? null : mine, swapsOff: prefs.swapsOff.filter(id => !meant.has(id)) }));
            break;
        }
        case 'swap': {
            // What the chat says of somebody, taken back or brought back.
            const id = String(payload.id ?? '');
            if (!id) return;
            await save(prefs => ({ swapsOff: payload.do === 'undo' ? prefs.swapsOff.filter(x => x !== id) : [...new Set([...prefs.swapsOff, id])] }));
            break;
        }
        case 'strike': {
            // A note of the bot's that is wrong, or whom it took the player for: struck out, so that it is not used again.
            const key = String(payload.key ?? '');
            if (!key) return;
            await save(prefs => ({ struck: [...new Set([...prefs.struck, key])] }));
            break;
        }
        case 'restore': {
            await save(() => ({ struck: [] }));
            break;
        }
        case 'dossier': {
            const raw = String(payload.name ?? '').trim();
            if (!raw || /^(?:clear|none|cancel)$/i.test(raw)) {
                state.dossierAsk = [];
                break;
            }
            const cfg = await settingsFor(userId);
            if (cfg.dossiers === 'off') {
                notice(userId, 'Dossiers are switched off (Characters lorebook → Dossiers).', 'warning');
                return;
            }
            const rules = charactersRulesOf(state, userId);
            if (!rules) {
                notice(userId, 'Send a message in an MHA chat first so the characters book is loaded.', 'warning');
                return;
            }
            const dossier = findDossier(rules, raw);
            if (!dossier) {
                notice(userId, `There is no dossier for "${raw}". Dossiers exist for side characters; the main cast use portraits and states.`, 'warning');
                return;
            }
            if (!state.dossierAsk.includes(dossier.person)) state.dossierAsk = [...state.dossierAsk, dossier.person];
            const shown = normalizeName(dossier.person).includes(normalizeName(raw)) ? dossier.person : `${raw} (${dossier.person})`;
            notice(userId, `${shown}: the dossier goes out with your next message (about ${Math.round(dossier.chars / 4).toLocaleString('en-US')} tokens). It tells this person's whole story, later events included.`);
            break;
        }
        case 'refresh':
            break;
        default:
            return;
    }
    await refresh(userId, chatId, type === 'refresh');
    return showIfOpen(userId, chatId);
}

// ---------------------------------------------------------------------------------------------------------------
// The Hero notebook (src/window.js): what it asks for, and what it changes
// ---------------------------------------------------------------------------------------------------------------

/** What only choosing scenes needs is left out of the story's index: the notebook searches titles and lists periods. */
const STORY_LEFT_OUT = new Set(['tf', 'sig', 'sigSum', 'sigNames', 'anchors', 'anchorSum', 'titleTerms', 'df', 'cues', 'text']);
/** An answer goes out in pieces of this many characters. */
const PIECE = 256 * 1024;
const PICTURE_NAME = /^MHA-(?:Portraits|Places|Episodes)~[^\\/:*?"<>|]{1,200}\.(?:png|jpe?g|webp|gif|avif)$/i;
const PICTURE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif' };
const PICTURE_MOST = 12 * 1024 * 1024;

/** Whether a permission is there; a Lumiverse that does not say is asked by trying. */
const allowedTo = name => { try { return spindle.permissions?.has?.(name) !== false; } catch { return true; } };
/** An extension installed by the owner acts for everyone, and has to say for whom it asks. */
const forUser = userId => (userOf(userId) ? { userId: userOf(userId) } : {});

/** The chat as it stands, or null when it cannot be read: then the messages of the last reply have to do. */
async function wholeChat(chatId, ms = ASK_MS) {
    if (!allowedTo('chat_mutation') || !spindle.chat?.getMessages) return null;
    try {
        const list = await inTime(spindle.chat.getMessages(chatId, { light: true, includeExtra: false }), ms);
        // Without knowing "light" an older Lumiverse sends everything; the pages of a first message are kept either way.
        return list.map(m => ({ id: m.id, mes: String(m.content ?? ''), is_user: m.role === 'user', is_system: !!(m.hidden ?? m.extra?.hidden) || m.role === 'system', ...(m.role === 'system' ? { aside: true } : {}), ...(m.name ? { name: String(m.name) } : {}), ...(Number.isInteger(m.swipe_id) ? { swipe_id: m.swipe_id } : {}) }));
    } catch (error) {
        log.info(`the chat could not be read (${error?.message ?? error})`);
        return null;
    }
}

/** What the rules read of it: hidden messages with their mark, as in SillyTavern, and nothing that neither the player nor the bot has said. */
const heard = whole => whole.filter(m => !m.aside).map(m => ({ mes: m.mes, is_user: m.is_user, ...(m.is_system ? { is_system: true } : {}) }));

/** Every version of the first message: the quick start looks for the bot's command and its empty greeting there. */
async function firstPages(chatId) {
    try {
        const [first] = await inTime(spindle.chat.getMessages(chatId, { limit: 1, offset: 0, includeExtra: false }));
        return Array.isArray(first?.swipes) ? first.swipes.map(x => String(x ?? '')) : [];
    } catch {
        return [];
    }
}

/** Works the decision out anew from the chat as it stands, also of a chat no reply has gone through yet. `anew`: the persona is read again too. */
async function lookAgain(userId, chatId, anew = false) {
    const state = chatState(chatId);
    if (state.worlds) {
        const [whole, who] = await Promise.all([wholeChat(chatId), anew ? whoIsHere({ chatId, userId }) : state.who, prefsOf(chatId, userId)]);
        if (whole) state.messages = heard(whole);
        if (state.messages && state.worlds) {
            await route(chatId, userId, state.worlds, state.messages, null, who);
            return;
        }
    }
    const seen = await ownLook(userId, chatId).catch(error => { log.warn(`could not work the chat out (${error?.message ?? error})`); return false; });
    // Once for each chat, and without waiting: which of the books are switched on.
    const asked = state.tried;
    state.tried = true;
    if (!seen) await trialRun(userId, chatId, TRIAL_SHORT_MS);
    else if (!asked) trialRun(userId, chatId).catch(error => log.info(`no trial run (${error?.message ?? error})`));
}

const deskBook = (state, userId, kind) => {
    const seen = books.get(state?.worlds?.[kind]?.[0]);
    return seen?.kind === kind ? seen : booksOf(userId).find(b => b.kind === kind) ?? null;
};
/** Which books the notebook would get, and in which version. */
const versionOf = new WeakMap();
let versions = 0;
const deskBooks = (state, userId) => ['story', 'characters', 'world'].map(kind => {
    const book = deskBook(state, userId, kind);
    if (book && !versionOf.has(book)) versionOf.set(book, ++versions);
    return book ? versionOf.get(book) : 0;
}).join('.');

function deskBookData(state, userId, kind) {
    const book = deskBook(state, userId, kind === 'wording' ? 'world' : kind);
    if (!book) return null;
    if (kind === 'story') return pack(book.story, name => STORY_LEFT_OUT.has(name));
    if (kind === 'characters') return pack(Object.assign(charactersFactsFromEntries(book.entries), { dossierKeepsPage: dossierPagesToKeep(book.entries), dossierPageExtras: dossierPageExtras(book.entries) }));
    if (kind === 'world') return pack(worldFactsFromEntries(book.entries));
    return pack((book.places?.docs ?? []).map(d => ({ uid: d.uid, name: d.name, body: d.body })));
}

/** The persona in use at this moment; null when there is none or it cannot be read. */
const personaNow = (userId, chatId) => (spindle.personas?.getActive ? within(Promise.resolve().then(() => (chatId ? personaInUse(userId, chatId) : spindle.personas.getActive(userOf(userId)))).catch(() => null), WHO_MS) : null);
/** Whether that is still the one the last decision was made with. */
const isSame = (persona, who) => !!who && who.name === persona.name && (who.written ?? '') === String(persona.description ?? '');

/** Everything small the notebook shows, at once. */
async function deskState(userId, chatId) {
    const cfg = await settingsFor(userId), state = chatId ? chatState(chatId) : null;
    const [saved, active] = await Promise.all([chatId ? prefsOf(chatId, userId) : null, personaNow(userId, chatId)]);
    const prefs = saved ?? prefsFrom(null), who = state?.who;
    const persona = active?.name && !isSame(active, who) ? { name: String(active.name), text: String(active.description ?? '').replaceAll('{{user}}', String(active.name)) } : { name: who?.name ?? '', text: who?.text ?? '' };
    for (const id of KINDS.flatMap(k => state?.worlds?.[k] ?? [])) await nameOf(id, userId);
    const factsNote = formatFacts(prefs.facts);
    return {
        chatId: chatId ?? null, settings: cfg, prefs: { ...prefs, past: undefined }, persona, busy: !!state?.busy,
        can: { messages: allowedTo('chat_mutation'), images: allowedTo('images') && !!spindle.images, chats: allowedTo('chats'), books: allowedTo('world_books') },
        problem: notAllowed().join(' '), missing: missingBooks(state, cfg), advice: adviceOf(state, cfg),
        factsNote: prefs.facts.length ? `${prefs.facts.length} ${prefs.facts.length === 1 ? 'fact' : 'facts'}, about ${Math.round(factsNote.length / 4)} tokens with every reply.` : 'Nothing is sent while this is empty.',
        dossiers: state?.dossierAsk ?? [], books: deskBooks(state, userId), carry: await carryOf(userId),
        decision: state?.decision ? pack(state.decision, name => name === 'ownLore') : null,
        statusHtml: chatId ? statusHtml(state, cfg) : noChatHtml(),
    };
}

/**
 * A story that goes on in a new chat. An extension cannot open one, so the player does: the notebook of the old chat
 * notes what to take along, and the notebook of a chat nobody has written in yet offers to go on from there.
 */
const carries = new Map(), COPY_MS = 30000;
async function carryOf(userId) {
    const who = userOf(userId) ?? '';
    if (!carries.has(who)) {
        const read = await inTime(spindle.userStorage.getJson('carry.json', { fallback: null, ...forUser(userId) }), WHO_MS).catch(() => undefined);
        if (read === undefined) return null;
        carries.set(who, read);
    }
    return carries.get(who);
}
async function noteCarry(userId, carry) {
    carries.set(userOf(userId) ?? '', carry);
    await inTime(spindle.userStorage.setJson('carry.json', carry, forUser(userId))).catch(error => log.warn(`could not note the story to go on with (${error?.message ?? error})`));
}
const NO_CHAT = 'This needs the permission "chat_mutation" (reading and writing messages). Allow it for this extension in Lumiverse, then try again.';

/**
 * What the bot has noted about people and whom the player plays stands in the bot's replies, once each, and the older of
 * them stay behind. The newest word on each is put into the first reply that comes along, as comments of the bot's own kind
 * before the one it has: one for each period, because the rules go by when something was noted.
 */
function withNotes(kept, old, struck) {
    const said = readChanges(old), out = new Set(struck), first = old.indexOf(kept[0]), latest = new Map();
    const own = said.players.filter(p => p.at < first).at(-1), text = plainNote;
    // (A note may close more brackets than it opens, and would end the field there.)
    const inside = x => { let depth = 0; const t = [...text(x)].filter(c => (c === '(' ? ++depth : c !== ')' || (depth && depth--))).join(''); return t + ')'.repeat(depth); };
    for (const n of said.notes) if (n.at < first && !out.has(changeKey(n))) latest.set(`n ${normalizeName(n.name)}`, { ...n, field: 'Changed', words: `${text(n.name)} (${inside(n.text) || 'back to normal'})` });
    for (const a of said.answers) if (a.at < first) latest.set(`a ${normalizeName(a.name)} ${a.era}`, { ...a, field: 'Happened', words: `${text(a.name)} (${a.yes ? 'yes' : 'no'}${a.text ? `, ${inside(a.text)}` : ''})` });
    if (own && !said.players.some(p => p.at >= first)) latest.set('p', { ...own, field: 'Player', words: `${text(own.name)}${own.text ? ` (${inside(own.text)})` : ''}` });
    const periods = [];
    for (const x of [...latest.values()].sort((a, b) => a.at - b.at)) {
        if (!x.era) continue;
        if (periods.at(-1)?.era !== x.era) periods.push({ era: x.era, Changed: [], Happened: [], Player: [] });
        periods.at(-1)[x.field].push(x.words);
    }
    if (!periods.length) return kept;
    const notes = periods.map(p => `<!-- MHA_CURRENT ${p.era} | Scene=none; ${['Changed', 'Happened', 'Player'].filter(f => p[f].length).map(f => `${f}: ${p[f].join(', ')}`).join('; ')} -->`).join('\n');
    const marked = m => !m.is_user && /<!--\s*MHA_CURRENT/.test(m.mes), to = kept.find(marked) ?? kept.find(m => !m.is_user);
    if (!to) return kept;
    // The last comment of a reply says where the story stands, so the notes go before it.
    const era = readState(old.slice(0, old.indexOf(to) + 1).filter(m => !m.aside), { readDepth: 2 }).era;
    const mes = marked(to) ? to.mes.replace(/<!--\s*MHA_CURRENT/, x => `${notes}\n${x}`) : `${to.mes}\n\n${notes}${era ? `\n<!-- MHA_CURRENT ${era} | Scene=none -->` : ''}`;
    return kept.map(m => (m === to ? { ...m, mes } : m));
}

/** A line of the "Gender swap" field that says the same as a swap the chat itself has brought about: "Shoto Todoroki (female) = Shoko". */
function lineOf(people, s) {
    const names = [s.label, ...s.names], looks = s.looks ? `: ${s.looks.replace(/\s+/g, ' ')}` : '', lines = [];
    for (const name of names) for (const called of new Set(s.rename.length ? [s.rename.map(([, to]) => to).join(' '), renameIn(name, s.rename)] : [''])) lines.push(`${name} (${s.to === 'f' ? 'female' : 'male'})${called ? ` = ${called}` : ''}`);
    const line = lines.find(l => swapsNow(people, { set: parseSwaps([l]) }).some(n => isSameSwap(n, s))) ?? lines[0];
    return line + looks;
}
const isSameSwap = (a, b) => a.id === b.id && a.to === b.to && JSON.stringify(a.rename.map(r => r.slice(0, 2))) === JSON.stringify(b.rename.map(r => r.slice(0, 2)));

/**
 * What the player said at the start of a story ("Shoto is a girl called Shoko", "Magne was never killed") stays behind with
 * those messages, and so does a note of the bot's that a later one on the same person has replaced. Whatever of it held in
 * the old chat and would not in the new one is saved with the new one, as if the player had entered it there.
 */
async function withWhatHeld(prefs, userId, [oldId, old, had], [chatId, messages]) {
    try {
        if (!charactersRulesOf(chatState(oldId), userId)) await within(booksReady(userId), COPY_MS);
        const was = chatState(oldId), is = chatState(chatId), worlds = was.worlds ?? is.worlds ?? fromLibrary(userId), people = books.get(worlds?.characters[0])?.rules;
        if (!people) return prefs;
        const cfg = await settingsFor(userId), who = was.who ?? is.who ?? await whoIsHere({ chatId, userId });
        const before = decide(worlds, heard(old), cfg, had, [], who), now = decide(worlds, heard(messages), cfg, prefs, [], who);
        const lines = before.swaps.filter(s => !now.swaps.some(n => isSameSwap(n, s))).map(s => lineOf(people, s)), on = before.whatIfs.map(([id]) => id).filter(id => !now.on.has(id));
        // With lines of its own a chat no longer takes those for every chat, so these come along. One that was taken back here stays so.
        const own = prefs.swaps ?? swapLines(cfg, prefs).filter(l => !prefs.swapsOff.includes(swapPerson(people, l)?.id));
        return { ...prefs, ...(lines.length ? { swaps: [...own, ...lines] } : {}), ...(on.length ? { branches: [...new Set([...prefs.branches, ...on])] } : {}) };
    } catch (error) {
        log.warn(`what the old chat had set at its start could not be taken along (${error?.message ?? error})`);
        return prefs;
    }
}

async function goOnHere(userId, chatId) {
    const carry = await carryOf(userId);
    if (!carry) throw new Error('There is no story to go on with.');
    const [old, here, from] = [await wholeChat(carry.chatId, COPY_MS), await wholeChat(chatId, COPY_MS), await inTime(spindle.chats.get(carry.chatId, userOf(userId)))];
    if (!old || !here) throw new Error(NO_CHAT);
    if (!from || !old.length) throw new Error('The old chat is not there any more.');
    if (carry.chatId === chatId || here.some(m => m.is_user)) throw new Error('Open a new chat first: this one has begun already.');
    const prefs = prefsFrom(from.metadata), own = prefs.diary ?? {}, seen = old.filter(m => !m.is_system), kept = seen.slice(-carry.keep), first = old.indexOf(kept[0]);
    const { moments } = readDiary(old), index = books.get(chatState(chatId).worlds?.story?.[0])?.story ?? storyIndexOf(null, userId);
    // What stands in the messages that come along need not be told again.
    const before = moments.filter(m => m.at < first), end = ownEnd(moments, endOf(own)), how = { size: carry.recap, upTo: Math.max(0, end), name: era => PERIODS[era] ?? index?.eras.get(era)?.overview?.title ?? era ?? '', stars: starred(moments, cleanStars(own.stars)) };
    const written = end < 0 ? '' : String(own.text ?? '').trim(), text = !Object.hasOwn(RECAP_SIZES, carry.recap) ? '' : written ? ownRecap(written, before, how) : recapText(before, how);
    const part = Math.max(1, Math.round(Number(own.part)) || 1) + 1;
    const messages = withNotes(kept, old, prefs.struck), next = prefsFrom({ [MODULE]: { ...prefs, struck: [...new Set([...(prefs.struck ?? []), ...(prefs.struck ?? []).map(plainNote)])], past: pastOf(prefs, old.slice(0, first)), opener: [], diary: { recap: carry.recap, text: text.slice(0, RECAP_MAX), upTo: 0, part, stars: [] } } });
    const saved = await withWhatHeld(next, userId, [carry.chatId, old, prefs], [chatId, messages]);
    await savePrefs(chatId, userId, () => saved);
    // The new chat's own greeting is not part of this story.
    await inTime(Promise.resolve(spindle.chat.setMessagesHidden?.(chatId, here.map(m => m.id), true))).catch(error => log.info(`the greeting could not be hidden (${error?.message ?? error})`));
    // (Without a name Lumiverse writes "User" and "Assistant" over them. Before 1.3.0 it does so anyway.)
    for (const m of messages) await inTime(spindle.chat.appendMessage(chatId, { role: m.is_user ? 'user' : 'assistant', content: m.mes, ...(m.name ? { name: m.name } : {}) }), COPY_MS);
    await noteCarry(userId, null);
    return `This is part ${part}. The last ${kept.length} messages have come along, and the old chat is as it was.`;
}

const plainObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const bytesOf = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

async function listPictures(userId) {
    const out = [];
    if (!allowedTo('images') || !spindle.images) return out;
    for (let offset = 0; ; offset += 200) {
        const page = await spindle.images.list({ onlyOwned: true, specificity: 'full', limit: 200, offset, ...forUser(userId) });
        for (const p of page.data ?? []) if (PICTURE_NAME.test(p.original_filename ?? '')) out.push({ id: p.id, name: p.original_filename, url: p.url });
        if (!page.data?.length || offset + 200 >= (page.total ?? 0)) return out;
    }
}
/** The ids behind the names, per user: a picture saved under a name that is taken replaces the one there. */
const pictureIds = new Map();
async function idsFor(userId, anew = false) {
    const who = userOf(userId) ?? '';
    if (anew || !pictureIds.has(who)) {
        const map = new Map();
        for (const p of await listPictures(userId)) map.set(p.name, [...(map.get(p.name) ?? []), p.id]);
        pictureIds.set(who, map);
    }
    return pictureIds.get(who);
}
const NO_PICTURES = 'Pictures need the permission "images". Allow it for this extension in Lumiverse, then try again.';

/** One request of the notebook. What is returned goes back to it. */
async function onDesk({ want, ...ask }, userId) {
    const open = await chatIn(userId, ask.here), chatId = ask.chatId || open;
    switch (want) {
        case 'open': {
            await booksReady(userId);
            // Seen for the first time, or not by the version of the books now in use: the notebook has nothing to show yet.
            // After a reply, what fits the moment it has led to.
            const active = open && chatState(open).who ? await personaNow(userId, open) : null, other = !!active?.name && !isSame(active, chatState(open).who);
            if (open && (ask.anew || other || !chatState(open).decision)) await lookAgain(userId, open, other).catch(error => log.info(`this chat could not be looked at yet (${error?.message ?? error})`));
            return deskState(userId, open);
        }
        case 'rescan': {
            if (!open) return deskState(userId, null);
            const state = chatState(open);
            if (Array.isArray(ask.dossiers)) state.dossierAsk = [...new Set(ask.dossiers.map(String))].slice(0, 20);
            await lookAgain(userId, open, true);
            setTimeout(() => { showIfOpen(userId, open).catch(() => {}); }, 0);
            return deskState(userId, open);
        }
        case 'chat': {
            const whole = open ? await wholeChat(open, COPY_MS) : null, state = open ? chatState(open) : null;
            if (whole?.[0] && !whole[0].is_user && whole.length < 3) whole[0].swipes = await firstPages(open);
            return { chatId: open, messages: whole ?? (state?.messages ?? []).map((m, i) => ({ id: `seen-${i}`, ...m, is_system: !!m.is_system })), card: whole && whole.length > 2 ? '' : state?.who?.card ?? '' };
        }
        case 'book':
            return deskBookData(open ? chatState(open) : null, userId, String(ask.kind));
        case 'prefs': {
            if (!chatId || !plainObject(ask.changes)) throw new Error('Open a chat first.');
            await prefsToChange(chatId, userId);
            // "asked" is counted here, reply by reply; the notebook only passes on what it was shown.
            const { asked, ...changes } = ask.changes;
            await savePrefs(chatId, userId, before => prefsFrom({ [MODULE]: { ...before, ...changes } }));
            if (chatId === open) {
                await lookAgain(userId, open);
                setTimeout(() => { showIfOpen(userId, open).catch(() => {}); }, 0);
            }
            return deskState(userId, open);
        }
        case 'settings': {
            const cfg = await settingsFor(userId);
            for (const [key, value] of Object.entries(plainObject(ask.changes) ? ask.changes : {})) {
                if (key === 'swapsEverywhere' && Array.isArray(value)) cfg.swapsEverywhere = value.map(l => String(l).trim()).filter(Boolean).slice(0, 40);
                else setSetting(cfg, key, value);
            }
            await saveSettings(userId, cfg);
            if (open && chatState(open).worlds) await lookAgain(userId, open);
            setTimeout(() => { sendState(userId, open).catch(() => {}); }, 0);
            return deskState(userId, open);
        }
        case 'greeting': {
            // The bot's empty greeting instead of the pages of its manual, before anybody has written.
            if (!open || !Number.isInteger(ask.page)) return null;
            const [first, second] = await inTime(spindle.chat.getMessages(open, { limit: 2, offset: 0, light: true, includeExtra: false }));
            if (first && first.role !== 'user' && !second && ask.page >= 0 && ask.page < (first.swipes?.length ?? 0)) await inTime(spindle.chat.updateMessage(open, first.id, { swipe_id: ask.page }));
            return null;
        }
        case 'carry': {
            if (ask.drop) { await noteCarry(userId, null); return null; }
            const whole = open ? await wholeChat(open, COPY_MS) : null, keep = Math.min(400, Math.max(2, Math.round(Number(ask.keep)) || 20));
            if (!open) throw new Error('No chat is open.');
            if (!whole) throw new Error(NO_CHAT);
            if (whole.length <= keep) throw new Error('This chat is shorter than what you want to keep whole.');
            const chat = await inTime(spindle.chats.get(open, userOf(userId)));
            await noteCarry(userId, { chatId: open, name: String(chat?.name ?? '').slice(0, 120), keep, recap: Object.hasOwn(RECAP_SIZES, ask.recap) ? ask.recap : '' });
            return null;
        }
        case 'carry-on':
            if (!open) throw new Error('No chat is open.');
            return goOnHere(userId, open);
        case 'asset':
            if (!Object.hasOwn(ASSETS, String(ask.name))) throw new Error(`There is no ${ask.name}.`);
            return ASSETS[ask.name];
        case 'pictures': {
            const list = await listPictures(userId), map = new Map();
            for (const p of list) map.set(p.name, [...(map.get(p.name) ?? []), p.id]);
            pictureIds.set(userOf(userId) ?? '', map);
            return list.map(({ name, url }) => ({ name, url }));
        }
        case 'save': {
            if (!allowedTo('images') || !spindle.images) throw new Error(NO_PICTURES);
            const name = String(ask.name), type = PICTURE_TYPES[name.split('.').pop().toLowerCase()];
            if (!PICTURE_NAME.test(name) || !type || typeof ask.data !== 'string' || ask.data.length > PICTURE_MOST) throw new Error('This picture cannot be saved.');
            const ids = await idsFor(userId), [saved] = await spindle.images.uploadMany([{ data: bytesOf(ask.data), filename: name, mime_type: type, skip_thumbnail_processing: true }], forUser(userId));
            if (!saved?.id) throw new Error(saved?.error ?? 'The picture was not saved.');
            const old = ids.get(name) ?? [];
            ids.set(name, [saved.id]);
            if (old.length) await spindle.images.deleteMany(old, forUser(userId));
            return null;
        }
        case 'remove': {
            if (!allowedTo('images') || !spindle.images) throw new Error(NO_PICTURES);
            const ids = await idsFor(userId, true), old = PICTURE_NAME.test(String(ask.name)) ? ids.get(String(ask.name)) ?? [] : [];
            if (old.length) await spindle.images.deleteMany(old, forUser(userId));
            ids.delete(String(ask.name));
            return null;
        }
        case 'toast':
            spindle.toast?.info?.(String(ask.text).slice(0, 600), { title: String(ask.title ?? '').slice(0, 80), duration: 6000, ...forUser(userId) });
            return null;
        default:
            throw new Error(`The notebook asked for something unknown (${want}).`);
    }
}
/** What changes something waits its turn; the rest is answered at once. */
const IN_TURN = new Set(['open', 'rescan', 'prefs', 'settings', 'greeting', 'carry', 'carry-on']);

/** Answers of the last moments, whole: a piece that was lost on the way is asked for again, and so is one that has not come at all. */
const going = new Map(), GOING_MS = 90000;
/** Requests that have been taken on. The page sends one again until it hears that it is here, and it is carried out once. */
const taken = new Map(), TAKEN_MS = 600000;
function isNew(payload, userId) {
    const key = `${userOf(userId) ?? ''}|${payload.id}`, at = Date.now(), known = taken.has(key);
    if (taken.size > 400) for (const [k, t] of taken) if (at - t > TAKEN_MS) taken.delete(k);
    taken.set(key, at);
    spindle.sendToFrontend({ type: 'desk-got', id: payload.id }, userId);
    return !known;
}
function moreOf({ id, at }, userId) {
    const rest = going.get(`${userOf(userId) ?? ''}|${id}`);
    if (!rest || !Number.isInteger(at) || at < 0 || at >= rest.of) return;
    rest.touch();
    rest.send(at);
}

async function answerDesk(payload, userId) {
    const { type: _type, id, ...ask } = payload, key = `${userOf(userId) ?? ''}|${id}`;
    const keep = (of, send) => {
        const rest = { send, of, touch() { clearTimeout(this.timer); this.timer = setTimeout(() => going.delete(key), GOING_MS); } };
        going.set(key, rest);
        rest.touch();
    };
    try {
        const text = JSON.stringify(await onDesk(ask, userId) ?? null), of = Math.max(1, Math.ceil(text.length / PIECE));
        const send = at => spindle.sendToFrontend({ type: 'desk-answer', id, at, of, text: text.slice(at * PIECE, (at + 1) * PIECE) }, userId);
        // Lumiverse hangs up when more than 8 MB are waiting to be sent, which a phone or a slow line would reach. So the rest goes out as the page asks for it.
        keep(of, send);
        for (let at = 0; at < Math.min(of, AHEAD); at++) send(at);
    } catch (error) {
        const said = String(error?.message ?? error);
        log.warn(`the notebook asked for "${ask.want}": ${said}`);
        const send = () => spindle.sendToFrontend({ type: 'desk-answer', id, error: /^PERMISSION_DENIED:?\s*images/.test(said) ? NO_PICTURES : said }, userId);
        keep(1, send);
        send();
    }
}

/** Tells an open notebook that a chat has moved on, once for everything that happens together. `edited`: something that stood there has changed or is gone. */
const deskCalls = new Map();
function deskChanged(userId, chatId, busy, { ended = false, edited = false } = {}) {
    const user = userOf(userId), key = `${user ?? ''}|${chatId ?? ''}`, call = deskCalls.get(key) ?? { ended: false, edited: false };
    call.ended ||= ended;
    call.edited ||= edited;
    if (chatId && busy !== undefined) chatState(chatId).busy = busy;
    clearTimeout(call.timer);
    call.timer = setTimeout(() => { deskCalls.delete(key); spindle.sendToFrontend({ type: 'desk-changed', chatId: chatId ?? null, busy: !!(chatId && chats.get(chatId)?.busy), ended: call.ended, edited: call.edited }, user); }, 250);
    deskCalls.set(key, call);
}

/** Where the player's own wording of it ends, as it was saved (see ownEnd in lib/diary.js). */
const endOf = own => ({ upTo: Math.max(0, Math.round(Number(own?.upTo)) || 0), end: typeof own?.end === 'string' ? own.end : '' });
/** "The story so far" (lib/diary.js), as the player has set it on the notebook's diary page. */
const recaps = new WeakMap();
function recapFor(state) {
    const own = state.prefs?.diary, size = own?.recap;
    if (!size || !Object.hasOwn(RECAP_SIZES, size)) return '';
    const messages = state.whole ?? state.messages ?? [], mark = JSON.stringify([size, own.text, own.upTo, own.end, own.stars]), known = recaps.get(messages);
    if (known?.mark === mark) return known.text;
    const { moments } = readDiary(messages), part = recapPart(moments), index = books.get(state.worlds?.story?.[0])?.story;
    // The wording may end at a moment that is no longer in the chat: it would tell of things that have not happened. Only the whole chat can say so.
    const end = state.whole ? ownEnd(moments, endOf(own)) : endOf(own).upTo;
    const how = { size, upTo: Math.max(0, end), name: era => PERIODS[era] ?? index?.eras.get(era)?.overview?.title ?? era ?? '', stars: starred(moments, cleanStars(own.stars)) };
    const written = end < 0 ? '' : String(own.text ?? '').slice(0, RECAP_MAX), text = recapNote(written.trim() ? ownRecap(written, part, how) : recapText(part, how));
    recaps.set(messages, { mark, text });
    return text;
}
/** It is old news and goes before the chat itself. */
function recapIndex(messages) {
    const at = messages.findIndex(m => m && m.__isChatHistory);
    if (at >= 0) return at;
    const first = messages.findIndex(m => m && m.role !== 'system');
    return first < 0 ? messages.length : first;
}

// ---------------------------------------------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------------------------------------------

const SAVED_JUST_NOW_MS = 60000;

/** Sends the tab what was picked for a chat, unless another one has been opened since. */
async function showIfOpen(userId, chatId) {
    // A window that shows another chat leaves it alone (see frontend.js).
    if (windows.get(userOf(userId) ?? '')?.has(chatId)) return sendState(userId, chatId);
    const open = await activeChatId(userId);
    if (!open || open === chatId) await sendState(userId, chatId);
    return undefined;
}

/** What Lumiverse has handed over for a chat's next prompt: the second hook waits for it, however long Lumiverse itself did. */
const handedOver = new Map();

function onWorldInfo(ctx) {
    const at = Date.now(), work = lookAtEntries(ctx);
    handedOver.set(ctx.chatId, { at, work });
    return work;
}

/** Runs before Lumiverse activates its lorebooks, with every candidate entry and the chat's messages. */
async function lookAtEntries(ctx) {
    try {
        const given = worldsOf(ctx.entries ?? [], userOf(ctx.userId)), worlds = KINDS.some(kind => given[kind].length) ? filledUp(given, ctx.userId) : given;
        if (!(worlds.story.length + worlds.characters.length + worlds.world.length)) {
            const state = chats.get(ctx.chatId);
            if (state) { state.decision = null; state.note = ''; state.worlds = null; state.bare = true; }
            return undefined;
        }
        const messages = (ctx.messages ?? []).map(m => ({ mes: String(m.content ?? ''), is_user: !!m.is_user }));
        // The chat's settings as handed over are older than whatever is changed in the tab from here on, and than what was
        // saved a moment ago; so they are taken over before waiting for anything, and not after a fresh save.
        const state = chatState(ctx.chatId);
        if (ctx.chatMetadata && (!state.prefs || Date.now() - (state.savedAt ?? 0) > SAVED_JUST_NOW_MS)) state.prefs = prefsFrom(ctx.chatMetadata);
        // The story so far is made from the whole chat, hidden messages included.
        const [who, whole] = await Promise.all([whoIsHere(ctx), state.prefs?.diary?.recap ? wholeChat(ctx.chatId) : null, prefsOf(ctx.chatId, ctx.userId, WHO_MS)]);
        state.whole = whole;
        // (Of a reply that was stopped nothing is heard again.)
        state.sending = null;
        const { answer } = await route(ctx.chatId, ctx.userId, worlds, messages, null, who);
        setTimeout(() => { showIfOpen(ctx.userId, ctx.chatId).catch(() => {}); }, 0);
        if (!worlds.lent) return { disabled: answer.disabled, forced: answer.forced, mutated: answer.mutated };
        // Of the books that come from the library Lumiverse knows nothing here.
        const theirs = new Set(ctx.entries.map(e => e.id));
        return { disabled: answer.disabled.filter(id => theirs.has(id)), forced: answer.forced.filter(id => theirs.has(id)), mutated: answer.mutated.filter(m => theirs.has(m.id)) };
    } catch (error) {
        // Never block a reply: on any failure the books keep their own keys.
        log.error('routing failed, leaving the lorebooks untouched', error);
        return undefined;
    }
}

/** Where a note "n messages from the end" of the chat history goes in the assembled prompt. */
function noteIndex(messages, depth) {
    const history = [];
    messages.forEach((m, i) => { if (m && m.__isChatHistory) history.push(i); });
    if (history.length) {
        if (depth <= 0) return history[history.length - 1] + 1;
        if (depth >= history.length) return history[0];
        return history[history.length - depth];
    }
    // No marked chat history: count user and assistant messages from the end.
    let seen = 0;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.role === 'system') continue;
        if (seen === depth) return i + 1;
        seen++;
    }
    return 0;
}

function notify(decision, userId) {
    const scenes = decision.books.flatMap(b => b.result.picks).filter(p => p.reason.startsWith('matches') || p.reason.startsWith('chosen') || p.reason === 'pinned' || p.reason === 'next beat' || p.memory);
    const people = decision.characters.flatMap(c => c.result.people ?? []).filter(p => p.entries?.length).map(p => p.label);
    const topics = decision.atlas.flatMap(a => a.result.picks).length;
    const lines = [];
    if (decision.books.length) lines.push(scenes.length ? scenes.map(p => p.title).join('\n') : 'No canon scene matches this moment.');
    if (people.length) lines.push(people.join(', '));
    if (topics) lines.push(`${topics} world ${topics === 1 ? 'entry' : 'entries'}`);
    if (!lines.length) return;
    try {
        spindle.toast.info(lines.join('\n'), { title: `Story router · ${decision.books[0]?.result.era ?? decision.state.era ?? 'no era'}`, duration: 6000, ...(userId ? { userId } : {}) });
    } catch {
        // No toast: nothing else to do.
    }
}

/** How long a reply may wait for the books to be read. Lumiverse gives this hook as long as spindle.json asks for. */
const READY_MS = 200000;

/** A few lines of a page to know it by in the finished prompt, where names are filled in and scripts may have changed a line. */
function isIn(prompt, text) {
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length >= 40 && !l.includes('{{'));
    const step = Math.max(1, Math.ceil(lines.length / 6)), known = lines.filter((_l, i) => i % step === 0);
    if (!known.length) return prompt.includes(text.trim().split('{{')[0].slice(0, 40));
    return known.filter(l => prompt.includes(l)).length * 2 >= known.length;
}

/**
 * The chat worked out from the MHA books in the library: for a prompt Lumiverse has not handed them over for, because they
 * are not attached to the chat. Whether the chat is one of this bot at all is decided like for books switched on everywhere.
 * @returns {Promise<boolean>} whether there is a decision for this prompt now
 */
async function lookFromLibrary(given, context) {
    const { chatId, userId } = context, cfg = await settingsFor(userId);
    if (!anyRouting(cfg)) return false;
    await booksReady(userId);
    const worlds = fromLibrary(userId);
    if (!worlds) return false;
    const [chat, who] = await Promise.all([wholeChat(chatId), whoIsHere({ chatId, userId, personaId: context.personaId }), prefsOf(chatId, userId)]);
    // Without a word of the chat itself, the messages of the prompt have to do.
    const whole = chat ?? given.filter(m => m?.__isChatHistory && typeof m.content === 'string' && m.role !== 'system').map(m => ({ id: m.sourceMessageId, mes: m.content, is_user: m.role === 'user', is_system: false }));
    if (!chat && !whole.length) return false;
    // As far as this prompt goes: a reply that is being made anew is not part of it.
    const last = given.filter(m => m?.__isChatHistory && m.sourceMessageId).pop()?.sourceMessageId;
    const at = last ? whole.findIndex(m => m.id === last) : -1;
    let read = at >= 0 ? whole.slice(0, at + 1) : whole;
    if (chat && at < 0 && ['regenerate', 'swipe'].includes(context.generationType) && read.length > 1 && !read[read.length - 1].is_user) read = read.slice(0, -1);
    const state = chatState(chatId);
    state.whole = state.prefs?.diary?.recap ? whole : null;
    state.begins = chat?.find(m => !m.is_system)?.id ?? null;
    await route(chatId, userId, worlds, heard(read), null, who, context.generationType);
    return true;
}

/**
 * What the first hook could not know yet: which persona the reply is written for, whether it is the second half of one, and the books that are not attached while
 * others are, when they had not been read by then. The chat is worked out once more with that.
 */
async function lookOnceMore(state, context) {
    const { chatId, userId, personaId } = context;
    if (isIncomplete(state.worlds) && !readFor.has(userOf(userId) ?? '')) await within(prepare(userOf(userId)), READY_MS);
    const worlds = filledUp(state.worlds, userId), other = !!personaId && !!state.who && state.who.id !== personaId;
    const who = other ? await whoIsHere({ chatId, userId, personaId }) : null, turned = !!who?.name && !(who.name === state.who.name && who.text === state.who.text);
    const goesOn = context.generationType === 'continue' && !state.messages.findLast(m => !m.is_system)?.is_user;
    if (worlds !== state.worlds || turned || goesOn) await route(chatId, userId, worlds, state.messages, null, who, context.generationType);
}

/**
 * Whether a page's own keys are in the last two messages: one of its keys, and one of its second keys where it has any. The
 * long dossiers have second keys that are only there when the player asks for one. The latest message comes first, each
 * behind a \x01, which is how the books' patterns expect them.
 */
function firesIn(messages) {
    const text = messages.slice(-2).reverse().map(m => `\x01${m.mes}`).join('\n');
    const found = k => {
        const re = /^\/(.+)\/([a-z]*)$/s.exec(k);
        try { return (re ? new RegExp(re[1], re[2].replace(/[gy]/g, '')) : new RegExp(`(?<![\\p{L}\\p{N}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')).test(text); } catch { return false; }
    };
    return e => e.constant || (e.key.some(found) && (!e.key2.length || e.key2.some(found)));
}

/** The pages the rules leave to their own keys, as Lumiverse would find them, in the given books. */
function byOwnKeys(decision, answer, messages, only) {
    const gone = new Set([...answer.disabled, ...answer.pages.map(p => p.id)]), changed = new Map(answer.mutated.map(m => [m.id, m.content]));
    const fires = firesIn(messages), out = [];
    for (const id of only) for (const e of books.get(id)?.entries ?? []) {
        if (e.disable || !e.content || gone.has(e.id) || !fires(e)) continue;
        out.push({ id: e.id, book: id, text: changed.get(e.id) ?? e.content });
    }
    return out;
}

/**
 * Puts the chosen pages into the prompt that did not get there: Lumiverse gives the first hook ten seconds and then goes
 * on without it, and it hands over no books that are not attached to the chat.
 */
async function withPages(given, state, context, all, others = 0) {
    const answer = state.answer;
    if (!answer || context.generationType === 'quiet') return { messages: given, added: [] };
    const prompt = given.map(textOf).join('\n');
    const missing = answer.pages.filter(p => !isIn(prompt, p.text));
    const name = state.who?.name || 'the player';
    let text = missing.map(p => p.text).join('\n');
    // Asked for the name, Lumiverse would give the default persona's.
    if (state.who?.name) text = text.replaceAll('{{user}}', name);
    if (text.includes('{{')) {
        const asked = within(Promise.resolve(spindle.macros.resolve(text, { chatId: context.chatId, commit: false, ...forUser(context.userId) })).catch(() => null), ASK_MS);
        text = String((await asked)?.text || text).replaceAll('{{user}}', name);
    }
    // Without the extension's answer Lumiverse went by the books' own keys: what these brought up and the rules leave out goes again.
    let messages = [...given];
    if (!all) {
        const out = new Set(answer.disabled), byId = id => { for (const b of books.values()) if (b.byId.has(id)) return b.byId.get(id); };
        for (const id of (context.activatedWorldInfo ?? []).map(e => e?.id).filter(id => out.has(id))) {
            const page = (byId(id)?.content ?? '').replaceAll('{{user}}', name).trim();
            if (page.length < 40 || missing.some(p => p.id === id)) continue;
            messages = messages.map(m => (typeof m?.content === 'string' && !m.__isChatHistory && m.content.includes(page) ? { ...m, content: m.content.replace(page, () => '') } : m));
        }
        messages = messages.filter((m, i) => m === given[i] || String(m.content).trim() || !m.__isWorldInfoEntry);
    }
    messages = await makeRoom(messages, state, context, text.length, others, all ? state.begins : undefined);
    // With nothing added and nothing taken out the prompt goes on as it came.
    if (!missing.length) return { messages: messages.length === given.length && messages.every((m, i) => m === given[i]) ? given : messages, added: [] };
    const at = recapIndex(messages);
    messages.splice(at, 0, { role: 'system', content: text });
    log.info(`${missing.length} of ${answer.pages.length} pages were not in the prompt and were added (${text.length} characters)`);
    return { messages, added: [at], lent: !!state.worlds?.lent && missing.every(p => state.worlds.lent.has(p.book)) };
}

/** How long a prompt waits for the chat, only to see whether Lumiverse has left some of it out. */
const BEGINS_MS = 2000;
const textOf = m => (typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.map(p => p?.text ?? '').join('\n') : '');
const sizeOf = messages => messages.reduce((n, m) => n + textOf(m).length, 0);

/**
 * How much text a prompt may have, by what Lumiverse says of one: its limit in tokens (0: none is set), and how many
 * characters went into one of its tokens. Null when it does not say. Of a prompt that was far from full it is noted where its
 * chat began and how long it was: what was missing there is kept out by the player's own "Message Limit" and not by the size.
 */
function roomFrom(stats, chars, began) {
    if (!stats) return null;
    if (!stats.enabled) return { budget: 0, perToken: 4, began };
    const tokens = Number(stats.fixedTokens) + Number(stats.chatHistoryTokensAfter), budget = Number(stats.inputBudget);
    return chars && tokens > 0 && budget > 0 ? { budget, perToken: Math.min(6, Math.max(1.5, chars / tokens)), began: tokens < budget * 0.9 ? began : undefined } : null;
}
const beginOf = messages => { const history = messages.filter(m => m?.__isChatHistory); return { id: history[0]?.sourceMessageId, count: history.length }; };
/**
 * A trial run tells it before the first reply of a chat does, and after the player has changed the preset. Some go by another
 * preset than the replies do: one that says what the last reply has shown to be wrong changes nothing.
 */
function roomOfTrial(chatId, result) {
    const state = chats.get(chatId), room = state ? roomFrom(result?.contextClipStats, state.trialChars, state.trialBegan) : null;
    if (!room) return;
    state.trialSaid = room.budget;
    if (state.room && !state.room.guess && (room.budget === state.room.budget || room.budget === state.trialWrong)) return;
    state.room = { ...room, guess: true };
}

/** The room of each player's last reply, in whatever chat: kept for the first one of the next chat, and over a restart. */
const rooms = new Map(), ROOM_MS = 800;
async function lastRoom(userId) {
    const who = userOf(userId) ?? '';
    if (!rooms.has(who)) {
        rooms.set(who, null);
        const read = await within(Promise.resolve(spindle.userStorage.getJson('room.json', { fallback: null, ...forUser(userId) })).catch(() => null), ROOM_MS);
        if (!rooms.get(who) && Number(read?.budget) >= 0 && Number(read?.perToken) > 0) rooms.set(who, { budget: Number(read.budget), perToken: Number(read.perToken), limited: read.limited === true });
    }
    return rooms.get(who);
}
function keepRoom(userId, room) {
    const who = userOf(userId) ?? '', had = rooms.get(who);
    rooms.set(who, room);
    // (The characters in a token differ a little from reply to reply. That is no reason to write it down again.)
    if (had?.budget === room.budget && !!had.limited === !!room.limited && Math.abs(had.perToken / room.perToken - 1) < 0.1) return;
    Promise.resolve(spindle.userStorage.setJson('room.json', room, forUser(userId))).catch(error => log.warn(`could not note the context size (${error?.message ?? error})`));
}

/**
 * Lumiverse shortens the chat to the context size of the preset before the extension adds anything. So the oldest messages
 * give way for what comes on top, as many as its limit calls for.
 */
async function makeRoom(messages, state, context, pages, others, begins) {
    const history = messages.filter(m => m?.__isChatHistory), size = sizeOf(messages), more = pages + others;
    if (history.length <= 8 || !more) return messages;
    // The limit as the last reply of this chat has told it. Before the first one that of a trial run or of the last reply elsewhere
    // stands in for it. The player may have changed it since: a prompt that is larger already has a preset with more room.
    const room = state.room ?? await lastRoom(context.userId), most = room?.budget ? room.budget * room.perToken : 0, fits = most && size <= most * 1.05;
    // (It had less room in the last reply of this chat: how much it has now is not known yet, but what Lumiverse has put together does fit.)
    let over = fits ? Math.ceil(size + more - most) : most && state.room && !state.room.guess ? more : 0;
    // So full that the next older message would not have gone in: the limit is still the one the last reply has told.
    const full = fits && !!state.room && !state.room.guess && size + Math.max(...history.map(m => textOf(m).length)) >= most * 0.97;
    // Where Lumiverse has left messages out itself, the prompt is full as it is.
    if (!full && over < more && history[0].sourceMessageId) {
        // (Read a moment ago, or not to be had: then it is not asked for a second time.)
        const first = begins !== undefined ? begins : (await wholeChat(context.chatId, BEGINS_MS))?.find(m => !m.is_system)?.id;
        // (With the player's own "Message Limit" it does so every time, however much room there is.)
        state.firstId = first;
        const limited = state.room ? state.room.began?.id && state.room.began.id !== first && history.length >= state.room.began.count - 1 : room?.limited && (!most || size + more < most * 0.9);
        if (first && first !== history[0].sourceMessageId && !limited) over = more;
    }
    const drop = new Set();
    for (let i = 0, n = 0; i < history.length - 8 && n < over; i++) { drop.add(history[i]); n += textOf(history[i]).length; }
    if (drop.size) log.info(`${drop.size} of the oldest messages were left out of the prompt to make room`);
    return drop.size ? messages.filter(m => !drop.has(m)) : messages;
}

/** What Lumiverse says about the prompt it has just sent off: its size limit, and how many tokens the text had without what was added here. */
function onProgress(payload, userId) {
    const state = chats.get(payload?.chatId), room = state ? roomFrom(payload?.contextClipStats, state.promptChars, state.promptBegan) : null;
    if (!state || !payload?.contextClipStats) return;
    state.promptChars = 0;
    if (!room) return;
    if (state.trialSaid !== undefined) state.trialWrong = state.trialSaid === room.budget ? undefined : state.trialSaid;
    state.trialSaid = undefined;
    state.room = room;
    keepRoom(userId, { budget: room.budget, perToken: room.perToken, limited: !!(room.began?.id && state.firstId && room.began.id !== state.firstId) });
}

/** Runs after the prompt is assembled: adds the note with the menus and the facts inside the chat history. */
async function onPrompt(given, context) {
    try {
        const handed = handedOver.get(context?.chatId);
        handedOver.delete(context?.chatId);
        if (handed) await within(handed.work, READY_MS);
        let state = chats.get(context?.chatId), how = '';
        if (!(handed && state?.decision && state.decidedAt >= handed.at) && context?.chatId && context.generationType !== 'quiet') {
            if (await lookFromLibrary(given, context).catch(error => { log.warn(`could not work the chat out (${error?.message ?? error})`); return false; })) how = 'library';
            state = chats.get(context.chatId);
        } else if (state?.decision && state.worlds && context?.chatId && context.generationType !== 'quiet') {
            await lookOnceMore(state, context).catch(error => log.warn(`could not work the chat out once more (${error?.message ?? error})`));
        }
        if (!state?.decision || Date.now() - state.decidedAt > FRESH_MS) return given;
        const cfg = await settingsFor(context.userId);
        const recap = anyRouting(cfg) && !state.decision.otherWorld ? recapFor(state) : '';
        const { messages, added, lent } = await withPages(given, state, context, how === 'library', state.note.length + recap.length);
        state.how = added.length ? how || (lent ? '' : 'late') : '';
        const real = !(context.isDryRun ?? context.dryRun) && context.generationType !== 'quiet';
        if (real) { state.promptChars = sizeOf(given); state.promptBegan = beginOf(given); state.sending = state.going; state.sendingType = context.generationType; }
        else if (context.generationType !== 'quiet') { state.trialChars = sizeOf(given); state.trialBegan = beginOf(given); }
        if (cfg.notify && real) notify(state.decision, context.userId);
        // A turning point this chat had long behind it is asked about a few times and no more, so that is counted: once for a reply,
        // however many versions of it there are.
        const late = (state.decision.asked ?? []).filter(x => x.late), reply = answering(state.messages ?? [], context.generationType);
        if (real && context.generationType !== 'impersonate' && state.note && late.length && state.countedFor !== reply) {
            state.countedFor = reply;
            setTimeout(() => {
                savePrefs(context.chatId, userOf(context.userId), prefs => ({ asked: { ...prefs.asked, ...Object.fromEntries(late.map(x => [x.key, (prefs.asked[x.key] ?? 0) + 1])) } }))
                    .catch(error => log.warn(`could not count a question to the bot (${error?.message ?? error})`));
            }, 0);
        }
        if (!state.note && !recap && !added.length) return messages;
        const out = [...messages], breakdown = added.map(at => ({ messageIndex: at, name: 'MHA lorebook pages' }));
        if (state.note) {
            const at = noteIndex(messages, Math.max(0, Math.round(Number(cfg.menuDepth)) || 0));
            out.splice(at, 0, { role: 'system', content: state.note });
            for (const b of breakdown) if (b.messageIndex >= at) b.messageIndex++;
            breakdown.push({ messageIndex: at, name: 'MHA scene menu and facts' });
        }
        if (recap) {
            const at = recapIndex(messages);
            out.splice(at, 0, { role: 'system', content: recap });
            for (const b of breakdown) if (b.messageIndex >= at) b.messageIndex++;
            breakdown.push({ messageIndex: at, name: 'MHA story so far' });
        }
        return { messages: out, breakdown };
    } catch (error) {
        log.error('could not add the scene menu', error);
        return given;
    }
}

/** A book that was changed or deleted in the library: whatever was worked out from it goes with it. */
function forget(bookId) {
    books.delete(bookId);
    for (const state of chats.values()) if (['story', 'characters', 'world'].some(k => state.worlds?.[k]?.includes(bookId))) Object.assign(state, { worlds: null, decision: null, answer: null, note: '' });
}

/** Books found not to be MHA books, so they are not read again. */
const otherBooks = new Set();
let preparing = Promise.resolve();
/** The books of the library, as far as they get there in time. Those that have been read do not wait long to hear whether there are new ones. */
function booksReady(userId) {
    const had = fromLibrary(userId);
    return within(prepare(userOf(userId)), had && !isIncomplete(had) ? ASK_MS : READY_MS);
}

/** Users whose books are being read ahead or wait for it, and those whose library has been read once. */
const waiting = new Set(), readFor = new Set();
/** How long one page of a list may take. One that never came would keep every later reading waiting. */
const PAGE_MS = 60000;
const pause = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Reads the MHA books in the library ahead of the first reply, so that the first reply does not have to build
 * every index inside Lumiverse's ten seconds. Runs when the extension starts, when a chat is opened and when the
 * tab is opened; reads only books it has not read yet, and lets a reply in between. Needs the world_books
 * permission; without it the books are read with the first reply instead.
 */
function prepare(userId) {
    const who = userId ?? '';
    if (waiting.has(who)) return preparing;
    waiting.add(who);
    preparing = preparing.then(async () => {
        try {
            const found = [];
            for (let offset = 0; ; offset += 200) {
                const page = await inTime(spindle.world_books.list({ limit: 200, offset, ...(userId ? { userId } : {}) }), PAGE_MS);
                for (const book of page.data ?? []) {
                    bookNames.set(book.id, book.name);
                    const known = books.get(book.id);
                    if (known) {
                        known.name = book.name;
                        // Edited since it was read: read again.
                        if (known.changed && book.updated_at && known.changed !== book.updated_at) forget(book.id);
                        else { known.changed = book.updated_at; known.listed = true; }
                    }
                    found.push(book);
                }
                if (!page.data?.length || offset + 200 >= (page.total ?? 0)) break;
            }
            const there = new Set(found.map(b => b.id));
            for (const [id, b] of books) if (b.listed && b.user === who && !there.has(id)) forget(id);
            for (const book of found) {
                if (books.has(book.id) || otherBooks.has(book.id)) continue;
                const first = await inTime(spindle.world_books.entries.list(book.id, { limit: 200, offset: 0, ...(userId ? { userId } : {}) }), PAGE_MS);
                const looksMha = (first.data ?? []).some(e => isStoryEntry(e) || ['characters', 'world'].includes(e.extensions?.mha_router?.book));
                if (!looksMha) {
                    otherBooks.add(book.id);
                    continue;
                }
                const all = [...(first.data ?? [])];
                for (let offset = 200; offset < (first.total ?? 0); offset += 200) {
                    const page = await inTime(spindle.world_books.entries.list(book.id, { limit: 200, offset, ...(userId ? { userId } : {}) }), PAGE_MS);
                    all.push(...(page.data ?? []));
                    if (!page.data?.length) break;
                }
                await pause();
                // A reply may have read the book in the meantime.
                if (!books.has(book.id)) Object.assign(bookFor(book.id, all, userId), { changed: book.updated_at, listed: true });
            }
            readFor.add(who);
        } catch (error) {
            log.info(`books not read ahead (${error?.message ?? error}); they are read with the first reply instead`);
        } finally {
            waiting.delete(who);
        }
    });
    return preparing;
}

/**
 * What needs a permission is turned away while it is not granted, and Lumiverse does not ask for it again: someone who
 * switches the extension on first and allows the permissions afterwards would get no routing until the next restart.
 */
let offEnded = null, offDesk = [], offChats = [];
const signUp = {
    generation() {
        spindle.registerWorldInfoInterceptor(onWorldInfo, 100);
        offEnded?.();
        offEnded = spindle.on('GENERATION_ENDED', onEnded);
        for (const off of offDesk) off?.();
        offDesk = [['GENERATION_STARTED', true], ['GENERATION_STOPPED', false]].map(([name, busy]) => spindle.on(name, (payload, userId) => deskChanged(userId, payload?.chatId, busy)));
        offDesk.push(spindle.on('GENERATION_IN_PROGRESS', onProgress));
    },
    chats() {
        for (const off of offChats) off?.();
        offChats = ['MESSAGE_SENT', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED'].map(name => spindle.on(name, (payload, userId) => deskChanged(userId, payload?.chatId, undefined, { edited: name !== 'MESSAGE_SENT' })));
    },
    interceptor() { spindle.registerInterceptor(onPrompt, 100); },
    world_books() { return prepare(userOf()); },
};
function onEnded(payload, userId) {
    // A dossier asked for in the tab goes out until a reply has come: one that failed does not use it up. Dry runs do not end in this event.
    const state = chats.get(payload?.chatId);
    // One asked for while the reply was being written is still to go out.
    const went = state?.sending ?? state?.going;
    // The player's own line, written for them, is no reply of the bot's: what was asked for is still to go out with that.
    if (state && !payload.error && went?.names.length && (payload.generationType ?? state.sendingType) !== 'impersonate') {
        state.sent = went;
        state.dossierAsk = state.dossierAsk.filter(name => !went.names.includes(name));
    }
    if (state) state.sending = null;
    deskChanged(userId, payload?.chatId, false, { ended: true });
}
signUp.generation();
signUp.interceptor();
signUp.chats();
spindle.permissions?.onChanged?.(({ permission, granted }) => {
    const work = granted && Object.hasOwn(signUp, permission) ? signUp[permission]() : null;
    // The tab says what is missing, and no longer once it is there.
    if (lastUser) Promise.resolve(work).then(() => sendState(lastUser)).catch(() => {});
});
/** What the tab asks for, one after another: of two quick changes to the same field the last one stays. */
const inLine = new Map();
const IN_LINE_MS = 15000;
spindle.onFrontendMessage((payload, userId) => {
    if (payload?.type === 'desk-more') return moreOf(payload, userId);
    if (payload?.type === 'desk' && !isNew(payload, userId)) return moreOf({ id: payload.id, at: 0 }, userId);
    if (payload?.type === 'desk' && !IN_TURN.has(payload.want)) return void answerDesk(payload, userId);
    const before = inLine.get(userId);
    const turn = (async () => {
        if (before) {
            // One that never comes back does not hold up the others for good.
            let timer;
            await Promise.race([before, new Promise(resolve => { timer = setTimeout(resolve, IN_LINE_MS); })]);
            clearTimeout(timer);
        }
        await (payload?.type === 'desk' ? answerDesk(payload, userId) : onFrontend(payload, userId));
    })().catch(error => {
        log.error('could not handle a request from the tab', error);
        notice(userId, `Something went wrong: ${error?.message ?? error}`, 'error');
    }).finally(() => { if (inLine.get(userId) === turn) inLine.delete(userId); });
    inLine.set(userId, turn);
});
spindle.on('CHAT_SWITCHED', (payload, userId) => {
    sendState(userOf(userId), payload?.chatId ?? null).catch(() => {});
    if (payload?.chatId) prepare(userOf(userId));
    deskChanged(userId, payload?.chatId);
});
setTimeout(() => { prepare(); }, 2000);
log.info(`ready, router ${ROUTER_VERSION}, Lumiverse port ${PORT_VERSION}`);
