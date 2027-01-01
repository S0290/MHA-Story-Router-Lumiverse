/**
 * The notebook's share of the SillyTavern extension's index.js, cut out by tools/desk.mjs; do not edit. What touches the
 * app goes through `host` (src/window.js), which also stands in for `document` where the message box is meant.
 */
import { EPISODE_FOLDER, chooseEpisode, sortEpisodes } from './episodes.js';
import { FOLDER, LOOK_TITLES, choosePicture, fileNameFor, lookNow, lookOfPlace, plainName, readFileName, sortPictures, stateCode } from './pictures.js';
import { PLACE_FOLDER, choosePlace, sortPlaces } from './places.js';
import { BRANCHES, BY_ID, WHAT_IFS } from './whatif.js';
import { LOOKS_MAX, canonNames, idOf, pageOwners, parseSwaps, peopleTable, personOf, recastText, renameIn, swapsNow } from './recast.js';
import { asMessage, guessYou, newsPrefs } from './news.js';
import { mapPrefs, placeOf } from './map.js';
import { LICENSES, drawLicense, guessLicense, licenseMessage, licenseNow, licensePrefs, licenseText } from './license.js';
import { bookHtml, cleanStars, findMoments, glanceOf, numbersOf, peopleMet, starOf, starred, toggleStar, turnsOf } from './chronicle.js';
import { OPENING, RECAP_MAX, RECAP_SIZES, endMark, ownEnd, ownRecap, readDiary, recapPart, recapText, tokensOf } from './diary.js';
import { ERA_CALENDAR, MAIN_EVENT, cleanFacts, factsLeftOut, followingEra, parseHud, readChanges, restage, searchTitles } from './core.js';
import { findDossier, isEverydayName, whoIsPlayed } from './characters.js';
import { spanOf } from './fronts.js';
import { placesOfLocation, worldView } from './world.js';
import { PACK_FAULTS, addPack } from './pack.js';
import { FREEDOMS, RE_NO_NAME, blankGreeting, changesOf, commandOf, rolesIn, startMessage } from './quickstart.js';
import { createNotebook } from './notebook.js';
import { shortPlace } from './scenebar.js';

export function createDesk(host) {
const { document, globalThis, $, createSceneBar } = host;
const ctx = () => host.context();
const createPictureFolder = ({ folder } = {}) => host.pictures(folder ?? FOLDER);
const cardText = () => host.cardText();
const showNotebookButton = () => {};
const renderChatControls = () => {};
const peopleBook = () => host.books.characters;
const firstIndex = () => host.books.story;
const rescan = () => host.rescan();
function saveChatPrefs(prefs) {
    if (prefs.opener?.length) prefs.opener = prefs.opener.filter(f => prefs.facts.includes(f));
    host.savePrefs(prefs);
}
const settings = () => host.settings();
const worldNow = () => ({ index: host.books.world, wording: host.books.wording });
const persona = () => host.persona();
const staleText = () => '';
const advice = () => host.advice();
const missingBooks = () => host.missing();
const nothingToShow = () => host.nothing(lastDecision);
const VERSION = host.version;
const turnTo = (_message, page) => host.turnTo(page);
const continueStory = what => host.continueStory(what);
const summarized = () => false;

const MODULE = 'mha_story_router';

const LOG = '[MHA - Helper Bot Extension]';

const FRESH_MS = 120000;

/** @type {Map<string, {index: object, count: number}>} */
const indexCache = new Map();

/** What was worked out line by line for people whose pages are often read in the other sex (see recastText in recast.js). */
let wordTables = {};

/** The generation currently in flight, so the scan can use exactly the messages SillyTavern will send. */
let generation = null;

/** Names given to /mha-dossier: their dossiers go out with the next reply, then the list is emptied. */
let dossierAsk = [];

/** What the last scan decided, for the status panel and /mha-story. */
let lastDecision = null;

/** The version in manifest.json on disk when it is not the one running here, else null. */
let installedVersion = null;

function chatPrefs() {
    const saved = ctx().chatMetadata?.[MODULE] ?? {};
    return {
        eraOverride: typeof saved.eraOverride === 'string' ? saved.eraOverride : '',
        pins: Array.isArray(saved.pins) ? saved.pins : [],
        branches: Array.isArray(saved.branches) ? saved.branches : [],
        // Where this story differs from canon, in the player's words (see formatFacts in core.js).
        facts: cleanFacts(Array.isArray(saved.facts) ? saved.facts : []),
        // Which of them came with the first message of the quick start.
        opener: Array.isArray(saved.opener) ? saved.opener.map(String) : [],
        // Changes the bot has noted (see readChanges in core.js) that the player has struck out.
        struck: Array.isArray(saved.struck) ? saved.struck.map(String) : [],
        // What-ifs the player has switched off: nothing in the chat switches them on again (see whatif.js).
        off: Array.isArray(saved.off) ? saved.off.map(String) : [],
        // Who is of the other sex or goes by another name here, line by line (see recast.js); null: whoever is in every chat.
        swaps: Array.isArray(saved.swaps) ? saved.swaps.map(String) : null,
        swapsOff: Array.isArray(saved.swapsOff) ? saved.swapsOff.map(String) : [],
        // How often the bot was asked about a turning point that this chat had behind it before it could be asked.
        asked: saved.asked && typeof saved.asked === 'object' && !Array.isArray(saved.asked) ? { ...saved.asked } : {},
        // "The story so far" for the bot (diary.js): how long, the player's own wording of it, and which part of the story this chat is.
        diary: {
            recap: Object.hasOwn(RECAP_SIZES, saved.diary?.recap) ? saved.diary.recap : '',
            text: typeof saved.diary?.text === 'string' ? saved.diary.text.slice(0, RECAP_MAX) : '',
            upTo: Math.max(0, Math.round(Number(saved.diary?.upTo)) || 0),
            // The moment that wording ends at.
            end: typeof saved.diary?.end === 'string' ? saved.diary.end.slice(0, 400) : '',
            part: Math.max(1, Math.round(Number(saved.diary?.part)) || 1),
            // The moments the player has marked (chronicle.js).
            stars: cleanStars(saved.diary?.stars),
        },
        // What the player has written on their hero license by hand (license.js).
        license: licensePrefs(saved.license),
        // What the player has set on the map of Japan by hand (map.js).
        map: mapPrefs(saved.map),
        // What the newspaper knows about the player, and the articles they have struck out (news.js).
        news: newsPrefs(saved.news),
    };
}

/** What a struck-out change is remembered by: the same note under the same name, wherever it stands in the chat. */
const changeKey = c => `${c.name}|${c.text}`;

/** The lines of the "Gender swap" field that count in this chat. */
const swapLines = prefs => prefs.swaps ?? (Array.isArray(settings().swapsEverywhere) ? settings().swapsEverywhere.map(String) : []);

/**
 * What tells one edition of a book from another: how long every entry is, and what its rules hold. SillyTavern says nothing
 * when a new edition is imported over the old one, and both usually have the same number of entries.
 */
const marks = new WeakMap();

function markOf(entries) {
    let mark = marks.get(entries);
    if (mark !== undefined) return mark;
    mark = entries.length;
    for (const e of entries) {
        const meta = e?.extensions?.mha_story ?? e?.extensions?.mha_router;
        let size = (e?.content?.length ?? 0) * 31 + (e?.comment?.length ?? 0);
        if (meta?.kind === 'timetable') size += JSON.stringify(meta).length;
        else for (const key in meta) { const v = meta[key]; size += typeof v === 'string' ? v.length : Array.isArray(v) ? 7 * v.length + (typeof v[0] === 'string' ? v[0].length : 0) : typeof v === 'number' ? v : 1; }
        mark = (mark + Math.imul((Number(e?.uid) || 0) + 1, 2 * size + 1)) | 0;
    }
    marks.set(entries, mark);
    return mark;
}

/** Books whose text something else changes for every scan are not read again and again: after three times in a row their number of entries has to do. */
const rereads = new Map();

/** What is known of a book already, as long as it is still the same one. */
function known(what, cache, world, entries) {
    const cached = cache.get(world);
    if (!cached || cached.count !== entries.length) return null;
    const key = `${what} ${world}`, times = rereads.get(key) ?? 0;
    if (cached.mark === markOf(entries)) { rereads.delete(key); return cached; }
    if (times >= 3) return cached;
    rereads.set(key, times + 1);
    return null;
}

/**
 * Every message of the chat, hidden ones included: where the story has been, as opposed to what is being read
 * for the next reply. Used to see how far the bot has taken the story in the current era.
 */
function wholeChat() {
    let messages = (ctx().chat ?? []).filter(m => m && typeof m === 'object');
    const fresh = generation && Date.now() - generation.at < FRESH_MS;
    // On a swipe the reply being replaced does not count: it is about to be discarded.
    if (fresh && generation.type === 'swipe' && messages.length && !messages[messages.length - 1].is_user) messages = messages.slice(0, -1);
    return messages;
}

/** What the player opened the chat with. */
const firstWords = messages => messages.filter(m => m?.is_user).slice(0, OPENING.messages).map(m => String(m.mes ?? '').slice(0, OPENING.chars)).join('\n');

/**
 * Who is of the other sex in this chat, or goes by another name (see recast.js).
 * @returns {{swaps: object[], names: ((text: string) => string)|null, say: (text: string, owner?: string) => string}} `names`
 *   puts the names of the books back into what the chat says, `say` turns a text of the books into this story's
 */
function whoIsRecast(people, prefs) {
    const none = { swaps: [], names: null, say: text => text };
    if (!people?.byName || !people.eras) return none;
    try {
        const cfg = settings();
        const raw = readChanges(wholeChat());
        const p = persona(), setup = firstWords(wholeChat());
        const played = cfg.playerCharacter ? whoIsPlayed(people, raw.players, p, setup) : null;
        const swaps = swapsNow(people, { set: parseSwaps(swapLines(prefs)), shared: prefs.swaps === null, off: prefs.swapsOff, facts: prefs.facts, persona: p, setup, played, notes: [...raw.players, ...raw.notes] });
        if (!swaps.length) return none;
        const table = peopleTable(people);
        return { swaps, names: canonNames(swaps, table), say: (text, owner) => recastText(text, swaps, table, { kind: owner ? 'characters' : 'story', owners: owner ? pageOwners(table, [owner]) : undefined }, wordTables) };
    } catch (error) {
        console.error(LOG, 'could not work out who is of the other sex here', error);
        return none;
    }
}

/** The diary of this chat, read anew once a message has come, gone or changed. */
let diaryRead = { mark: '', diary: null };

function diaryNow() {
    // The texts themselves are compared: an edit may leave a message just as long as it was.
    const chat = ctx().chat ?? [], id = ctx().chatId, had = diaryRead.of ?? [], same = !!diaryRead.diary && diaryRead.id === id && had.length === chat.length && chat.every((m, i) => had[i].mes === m?.mes && had[i].hidden === !!m?.is_system);
    if (!same) diaryRead = { id, of: chat.map(m => ({ mes: m?.mes, hidden: !!m?.is_system })), diary: readDiary(chat) };
    return diaryRead.diary;
}

/** The moments with a star. */
let starsRead = { diary: null, mark: '', stars: new Set() };

function starsNow() {
    const diary = diaryNow(), own = chatPrefs().diary.stars, mark = own.join();
    if (starsRead.diary !== diary || starsRead.mark !== mark) starsRead = { diary, mark, stars: starred(diary.moments, own) };
    return starsRead.stars;
}

/** The recap the bot gets: the player's own wording, or one made from the diary in the length they chose. */
function recapNow(own = chatPrefs().diary) {
    if (!own.recap) return '';
    const { moments } = diaryNow(), part = recapPart(moments), upTo = ownEnd(moments, own), how = { size: own.recap, upTo: Math.max(0, upTo), name: notebook.periodName, stars: starsNow() };
    // The wording ends at a moment that is no longer in the chat: it would tell of things that have not happened.
    return own.text.trim() && upTo >= 0 ? ownRecap(own.text, part, how) : recapText(part, how);
}

const told = new Set();

/** Whom the player plays, as the bot has said it. */
const playedLine = p => (!p ? '' : p.kind === 'custom' ? `You play ${p.name}, not as in canon: ${p.text}` : p.kind === 'canon' ? `You play ${p.name}, as in canon.` : p.kind === 'own' ? 'You play a character of your own.' : p.name ? `You play ${p.name}, by the name of your persona. The bot is asked what is different about them.` : 'The bot is asked whom you play.');

const whatIfLine = d => `What-ifs that hold: ${d.whatIfs.map(([id, from]) => `${whatIfTitle(id)}${comesFrom(from)}`).join('; ')}.`;

/** What of the facts typed last there was no room for (see factsLeftOut in core.js). */
let factsOver = { chat: null, text: '' };

const keepFacts = typed => { factsOver = { chat: ctx().chatId, text: factsLeftOut(typed) }; return cleanFacts(typed); };

const changePrefs = async change => {
    const next = chatPrefs();
    change(next);
    saveChatPrefs(next);
    renderChatControls();
    await rescan();
};

const comesFrom = from => (from === 'you' ? '' : ` (from ${from})`);

const swapText = s => `${s.shown ?? s.label}${s.to !== s.sex ? ` is ${s.to === 'f' ? 'female' : 'male'}` : ''}${s.rename.length ? `${s.to !== s.sex ? ',' : ' is'} called ${s.rename.map(([, to]) => to).join(' ')}` : ''}${s.looks ? ', with your description' : ''}${comesFrom(s.from)}`;

/** A canon name as somebody may type it, for the lines of the "Gender swap" field. */
const swapPerson = line => { const p = peopleBook(), s = parseSwaps([line])[0]; return p?.byName && s ? personOf(p, s.name) : null; };

/** The what-ifs the books in use have pages for, by code: their title and the period from which on they matter. */
function whatIfsHere() {
    const story = firstIndex();
    const out = new Map();
    const written = new Set([...(peopleBook()?.whatIfs ?? []), ...(story?.whatIfs ?? []), ...(story?.branches.keys() ?? [])]);
    const era = n => `MHA-${String(n).padStart(2, '0')}`;
    for (const w of WHAT_IFS) if (written.has(w.id)) out.set(w.id, { title: w.title, era: era(w.war ? w.from + 1 : w.from) });
    for (const [code, docs] of story?.branches ?? []) if (!out.has(code)) out.set(code, BRANCHES[code] ? { title: BRANCHES[code][0], era: era(BRANCHES[code][1]) } : { title: docs[0]?.chapterTitle ?? code, era: '' });
    return out;
}

const whatIfTitle = id => BY_ID.get(id)?.title ?? whatIfsHere().get(id)?.title ?? id;

function frontsHead(f) {
    if (f.over) return `Other fronts: ${f.title}: over ${f.said ? 'in this story' : "by the story's clock"}. Nothing is sent.`;
    const clock = f.passed ? `, moved on by the story's clock (${spanOf(f.passed)})` : '';
    const by = f.moved ? `, ${f.moved} ${f.moved === 1 ? 'step' : 'steps'} on by itself${f.held ? ', now it waits for the story' : ''}` : f.told ? ', as the bot says' : '';
    return `Other fronts: ${f.title}, step ${f.step + 1} of ${f.steps}${clock}${by}: ${f.label}`;
}

const UNSURE = 'Nothing here points to My Hero Academia yet, but too little has been said to tell, so the MHA lorebooks stay in for now.';

/** "In every chat" was ticked before there was a line to count anywhere. */
let swapsForAll = false;

/** The lines of the "Gender swap" field belong to this chat, or to every chat that has none of its own while the box is ticked. */
function setSwaps(lines, everywhere) {
    swapsForAll = !!everywhere;
    const cfg = settings(), next = chatPrefs();
    const mine = lines.map(l => l.trim()).filter(Boolean);
    if (everywhere) cfg.swapsEverywhere = mine;
    next.swaps = everywhere ? null : mine;
    // Somebody written into the field again is meant.
    const meant = new Set(mine.map(l => swapPerson(l)?.id));
    next.swapsOff = next.swapsOff.filter(id => !meant.has(id));
    saveChatPrefs(next);
    ctx().saveSettingsDebounced();
    renderChatControls();
    rescan();
}

/** The switch "in every chat": the lines of this chat join the shared ones, or the shared ones are copied into this chat. Other stories keep theirs either way. */
function shareSwaps(on) {
    const cfg = settings(), next = chatPrefs(), mine = swapLines(next).map(l => l.trim()).filter(Boolean), idOfLine = l => swapPerson(l)?.id;
    if (on) {
        // Somebody in both lists goes by the line of this chat.
        const ids = new Set(mine.map(idOfLine).filter(Boolean));
        cfg.swapsEverywhere = [...(next.swaps === null ? [] : (cfg.swapsEverywhere ?? []).filter(l => !mine.includes(l) && !ids.has(idOfLine(l)))), ...mine];
        next.swaps = null;
    } else next.swaps = mine.filter(l => !next.swapsOff.includes(idOfLine(l)));
    swapsForAll = !!on;
    saveChatPrefs(next);
    ctx().saveSettingsDebounced();
    renderChatControls();
    rescan();
}

/** Whether the open chat is one for the notebook: as the last scan saw it, or by its card and messages before the first scan and while none of the books is on. */
function isMhaChat() {
    const d = lastDecision;
    if (d && !d.stale && d.worlds.story.length + d.worlds.characters.length + d.worlds.world.length) return !d.otherWorld;
    return !!ctx().chat?.length && saysMha();
}

/** Whether the card or the latest messages speak of this world by name. */
function saysMha() {
    const says = /My Hero Academia|\bMHA[-_](?:\d\d|FILM|VIG|CURRENT)/i;
    return says.test(cardText() ?? '') || (ctx().chat ?? []).slice(-10).some(m => says.test(String(m?.mes ?? '')));
}

/** The pictures on the cards (pictures.js), sorted anew when the folder or the book has changed. */
const folder = createPictureFolder({ headers: () => ctx().getRequestHeaders() });

let sorted = { files: null, book: null };

function picturesNow() {
    const files = folder.files(), people = peopleBook();
    // ("book", because sortPictures gives its own "people": under that name the list was made anew for every single face.)
    if (sorted.files !== files || sorted.book !== people) sorted = { files, book: people, ...sortPictures(files ?? [], name => ({ id: idOf(people, name) })) };
    return sorted;
}

/** Who is of the other sex in the open chat. In a chat just opened it is worked out from the chat itself, once, until the books are looked at. */
let swapsFound = { mark: '', people: null, swaps: [], at: -1000 };

function swapsHere() {
    if (lastDecision && !lastDecision.stale) return lastDecision.swaps ?? [];
    // One drawing asks for every name on the page.
    if (performance.now() - swapsFound.at < 100) return swapsFound.swaps;
    const people = peopleBook(), prefs = chatPrefs(), mark = JSON.stringify([ctx().chatId, ctx().chat?.length, swapLines(prefs), prefs.swapsOff, prefs.facts, ctx().name1]);
    if (swapsFound.mark !== mark || swapsFound.people !== people) swapsFound = { mark, people, swaps: isMhaChat() ? whoIsRecast(people, prefs).swaps : [] };
    swapsFound.at = performance.now();
    return swapsFound.swaps;
}

/** The what-ifs of the open chat, as far as they are known. */
const switchedOn = () => (lastDecision && !lastDecision.stale ? lastDecision.on : undefined);

const swapOf = label => { const id = idOf(peopleBook(), label); return id ? swapsHere().find(s => s.id === id) : undefined; };

const isSwapped = label => !!swapOf(label);

/** The name a picture of somebody goes by: told as the other sex, they need pictures of their own. */
const pictureName = (label, shownName) => (!isSwapped(label) ? label : plainName(shownName) === plainName(label) ? `${label} (swapped)` : shownName);

/** The pictures of somebody told as the other sex: under the name written, under the whole name this story gives them, or as "Shoto Todoroki (swapped)". */
const swappedPictures = (swap, shownName) => [shownName, renameIn(swap.label, swap.rename ?? []), `${swap.label} (swapped)`].map(name => (name && plainName(name) !== plainName(swap.label) ? picturesNow().others.get(plainName(name)) : undefined)).find(Boolean);

/** The bot's last reply without its notes, and the names to look for in it: theirs, and those of the others on the page. */
function lastReply(label, shownName) {
    const said = String((ctx().chat ?? []).findLast(m => m && !m.is_user && !m.is_system)?.mes ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').slice(-6000);
    const calls = name => [name, ...String(name).split(' ').filter(w => w.length > 3)], names = [...new Set([label, shownName].flatMap(calls))];
    const others = (lastDecision?.characters ?? []).flatMap(c => c.result?.people ?? []).map(p => p.label).filter(l => l !== label).flatMap(calls).filter(n => !names.includes(n));
    return { said, names, others };
}

/** The scene of the story the bot says it is playing, as its pictures name it ("MHA-18.04.31"), or null in a scene of the player's own. */
function sceneNow() {
    const d = lastDecision, r = d?.books?.[0]?.result;
    return r && !d.stale && r.choice?.status === 'chosen' && r.choice.code ? { era: r.era, code: r.choice.code } : null;
}

/** The picture for a card. */
function pictureOf(label, shownName, title, wears) {
    const all = picturesNow(), id = idOf(peopleBook(), label), d = lastDecision, swap = swapOf(label);
    const era = d?.books?.[0]?.result?.era ?? d?.state?.era ?? null;
    const pics = swap ? swappedPictures(swap, shownName) : all.people.get(id) ?? all.others.get(plainName(label)) ?? (/\bNomu\b/.test(label) ? all.people.get(idOf(peopleBook(), 'Nomu')) : undefined);
    const look = pics?.some(p => p.look) ? lookNow({ wears, has: pics.map(p => p.look).filter(Boolean), location: era === 'MHA-22' ? '' : d?.state?.location, ...lastReply(label, shownName) }) : null;
    const pic = choosePicture(pics, { era, code: stateCode(title), scene: sceneNow()?.code, look });
    return pic ? { ...pic, url: folder.urlOf(pic.file), again: () => folder.again(pic.file) } : null;
}

/** The picture of the place the scene is in (places.js), sorted anew when the folder or the book has changed. */
const placeFolder = createPictureFolder({ headers: () => ctx().getRequestHeaders(), folder: PLACE_FOLDER, most: 1280 });

let placed = { files: null, index: null };

function placesNow() {
    const files = placeFolder.files(), { index } = worldNow();
    if (placed.files !== files || placed.index !== index) placed = { files, index, ...sortPlaces(files ?? [], index) };
    return placed;
}

let spotted = { key: '', pic: null };

function placeNow() {
    const d = lastDecision, location = d?.state?.location;
    if (!location || d.stale || settings().placePictures === false || !placeFolder.files()?.length) return null;
    const now = placesNow(), { index, wording } = worldNow(), era = d.books?.[0]?.result?.era ?? d.state.era ?? null, key = [era, location, ...(d.on ?? [])].join('|');
    if (spotted.key !== key || spotted.now !== now || spotted.wording !== wording) spotted = { key, now, wording, pic: choosePlace(now.places, { location, era, index: index && worldView(index, d.on), wording }) };
    return spotted.pic ? { label: spotted.pic.label, url: placeFolder.urlOf(spotted.pic.file), again: () => placeFolder.again(spotted.pic.file) } : null;
}

/** The picture of a place of the map in a period, whether or not the first page shows pictures of places. */
function placePicture(name, era, ruined = false) {
    if (!placeFolder.files()?.length) return null;
    const { index, wording } = worldNow(), view = index && worldView(index, switchedOn()), find = location => choosePlace(placesNow().places, { location, era, index: view, wording });
    // A picture of its own ruins when it lies in ruins, not one of ruins anywhere.
    const plain = find(name), ruins = ruined ? find(`${name} → Ruins`) : null, pic = ruins && (!plain || ruins.place === plain.place) && plainName(name).includes(plainName(ruins.place)) ? ruins : plain;
    return pic ? { label: pic.label, url: placeFolder.urlOf(pic.file), again: () => placeFolder.again(pic.file) } : null;
}

/** The place of the map the story is at (map.js), by the HUD's line; what the line does not name itself the world book may know. */
function mapPlaceNow() {
    const d = lastDecision, location = d?.state?.location;
    if (!location || d.stale) return null;
    const { index, wording } = worldNow(), era = d.books?.[0]?.result?.era ?? d.state.era ?? null;
    const known = index ? placesOfLocation(index, location, era, wording).sort((a, b) => b.tier - a.tier).flatMap(p => [...p.names, ...p.around]) : [];
    return { location, id: placeOf(location, known) };
}

/** The picture of the episode the story is in (episodes.js), while the bot names the scene it plays. */
const episodeFolder = createPictureFolder({ headers: () => ctx().getRequestHeaders(), folder: EPISODE_FOLDER, most: 1280 });

let aired = { files: null, episodes: null, strangers: [] };

function episodesNow() {
    const files = episodeFolder.files();
    if (aired.files !== files) aired = { files, ...sortEpisodes(files ?? []) };
    return aired;
}

/** Whether somebody who is told as the other sex here is in this episode: its picture would have them as canon does. Before the story book has been read nobody can say. */
function showsSwapped(era, chapter) {
    const swaps = swapsHere().filter(s => s.to !== s.sex);
    if (!swaps.length) return false;
    const index = firstIndex(), about = index?.eras.get(era)?.chapterNames?.get(chapter);
    return !index || (!!about && swaps.some(s => plainName(s.label).split(' ').some(word => word.length > 2 && about.has(word))));
}

function episodeNow() {
    const d = lastDecision, book = d?.books?.[0], r = book?.result;
    if (!r || d.stale || r.choice?.status !== 'chosen' || settings().episodePictures === false || !episodeFolder.files()?.length) return null;
    const pic = chooseEpisode(episodesNow().episodes, r.era, r.choice.code);
    if (!pic || showsSwapped(r.era, pic.chapter)) return null;
    const period = firstIndex()?.eras.get(r.era);
    return { label: period?.byCode.get(r.choice.code)?.chapterTitle || r.choice.title, url: episodeFolder.urlOf(pic.file), again: () => episodeFolder.again(pic.file) };
}

const PICTURE_FAULT = 'Lumiverse did not take the picture.';

const unreadable = file => `Your browser cannot read ${file.name}. Save it as JPG or PNG and choose it again.`;

/** The file the last picture of a person was saved as. */
let savedPicture = '';

/** The file name for a new picture of somebody in a look: that of the one it replaces now, or with a period where an undated one would not be shown. */
function lookName(name, look) {
    const all = picturesNow(), pics = all.people.get(idOf(peopleBook(), name)) ?? all.others.get(plainName(name)) ?? [], d = lastDecision, title = `${name} - ${LOOK_TITLES[look]}`;
    const era = d?.books?.[0]?.result?.era ?? d?.state?.era ?? null, now = choosePicture(pics, { era, look });
    if (now?.look === look) return fileNameFor(title, now.mark);
    const fresh = { file: 'new', name, look, era: null, until: null, code: null, mark: null };
    return fileNameFor(title, choosePicture([...pics, fresh], { era, look })?.file === 'new' ? null : era);
}

/** Several files at once: the file names say what they show. */
async function addPictures(into, files) {
    let done = 0;
    const wrong = [], unread = [];
    for (const file of files) {
        const read = readFileName(file.name);
        try {
            if (!read) throw new Error('no picture');
            await into.save(fileNameFor(read.name, read.mark), file);
            done++;
        } catch (error) { console.warn('[MHA - Helper Bot Extension]', file.name, error); (error?.unread ? unread : wrong).push(file.name); }
    }
    await readFolder(into);
    return { done, wrong, unread };
}

const readFolder = which => which.read().catch(error => { console.warn('[MHA - Helper Bot Extension]', 'the picture folder could not be read', error); });

const pictures = {
    folder: FOLDER,
    of: pictureOf,
    count: () => (folder.files() ? folder.files().filter(readFileName).length : null),
    strangers: () => (peopleBook()?.byName ? picturesNow().strangers.filter(f => !/\(swapped\)|^License - /.test(f)) : []),
    nameFor: pictureName,
    stateCode,
    sceneMark: () => { const s = sceneNow(); return s ? `${s.era}.${s.code}` : null; },
    looks: LOOK_TITLES,
    load: () => readFolder(folder),
    add: files => addPictures(folder, files),
    /** One picture for one person: `mark` is a period, a state or nothing (always). */
    async set(name, mark, file) {
        try { savedPicture = await folder.save(LOOK_TITLES[mark] ? lookName(name, mark) : fileNameFor(name, mark), file); } catch (error) { console.warn('[MHA - Helper Bot Extension]', error); return error?.unread ? unreadable(file) : PICTURE_FAULT; }
        await pictures.load();
        return '';
    },
    saved: () => savedPicture,
    async remove(file) {
        try { await folder.remove(file); } catch (error) { console.warn('[MHA - Helper Bot Extension]', error); return error?.message || 'Lumiverse did not remove the picture.'; }
        await pictures.load();
        return '';
    },
};

const places = {
    folder: PLACE_FOLDER,
    now: placeNow,
    count: () => (placeFolder.files() ? placeFolder.files().filter(readFileName).length : null),
    strangers: () => (worldNow().index ? placesNow().own : []),
    load: () => readFolder(placeFolder),
    add: files => addPictures(placeFolder, files),
    on: () => settings().placePictures !== false,
    setOn: on => { settings().placePictures = on; ctx().saveSettingsDebounced(); notebook.refresh(); },
};

const episodes = {
    folder: EPISODE_FOLDER,
    now: episodeNow,
    count: () => (episodeFolder.files() ? episodeFolder.files().length - episodesNow().strangers.length : null),
    strangers: () => (episodeFolder.files() ? episodesNow().strangers : []),
    load: () => readFolder(episodeFolder),
    add: files => addPictures(episodeFolder, files),
    on: () => settings().episodePictures !== false,
    setOn: on => { settings().episodePictures = on; ctx().saveSettingsDebounced(); notebook.refresh(); },
};

/** The picture pack (pack.js): one ZIP with the pictures of people, places and episodes. */
const pack = {
    async add(file, step) {
        let result = null, fault = '';
        try { result = await addPack(file, { [FOLDER]: folder, [PLACE_FOLDER]: placeFolder, [EPISODE_FOLDER]: episodeFolder }, step); } catch (error) {
            console.warn('[MHA - Helper Bot Extension]', error);
            fault = Object.values(PACK_FAULTS).includes(error?.message) ? error.message : 'The pack could not be read. Try it again, or unpack it by hand as the README says.';
        }
        await Promise.all([folder, placeFolder, episodeFolder].map(readFolder));
        return { ...result, fault };
    },
};

/** What the diary shows of a chapter: the episode it played, or else the place it was in. */
const chapterPictures = new WeakMap();

function chapterPicture(chapter) {
    const cfg = settings(), files = [episodeFolder.files()?.length, placeFolder.files()?.length, cfg.episodePictures, cfg.placePictures, swapsHere().map(s => s.id + s.to).join(), [...(switchedOn() ?? [])].join(), !!worldNow().index, !!firstIndex()].join('|'), known = chapterPictures.get(chapter);
    if (known?.files === files) return known.pic;
    let pic = null;
    if (settings().episodePictures !== false && episodeFolder.files()?.length) {
        const hit = chapter.moments.map(m => m.code && chooseEpisode(episodesNow().episodes, chapter.era, m.code)).find(x => x && !showsSwapped(chapter.era, x.chapter));
        if (hit) pic = { url: episodeFolder.urlOf(hit.file), again: () => episodeFolder.again(hit.file) };
    }
    if (!pic && settings().placePictures !== false && placeFolder.files()?.length) {
        const { index, wording } = worldNow(), hit = choosePlace(placesNow().places, { location: chapter.moments.at(-1).location || chapter.place, era: chapter.era, index: index && worldView(index, switchedOn()), wording });
        if (hit) pic = { url: placeFolder.urlOf(hit.file), again: () => placeFolder.again(hit.file) };
    }
    chapterPictures.set(chapter, { files, pic });
    return pic;
}

/** The person of the books behind a name in the diary, a name given by the gender swap included. */
let metKnown = { people: null, swaps: '', names: new Map() };

function metAs(name) {
    const people = peopleBook();
    if (!people?.byName) return null;
    const swaps = swapsHere(), mark = JSON.stringify(swaps.map(s => [s.id, s.rename]));
    if (metKnown.people !== people || metKnown.swaps !== mark) metKnown = { people, swaps: mark, names: new Map() };
    if (!metKnown.names.has(name)) {
        // "Shoko" and "Shoko Todoroki" are both Shoto Todoroki under his new name.
        const plain = plainName(name), swap = swaps.find(s => s.rename?.length && (s.rename.some(([, to]) => plainName(to) === plain) || [s.label, ...s.names].some(n => { const now = plainName(renameIn(n, s.rename)); return now === plain && now !== plainName(n); })));
        const person = swap ?? personOf(people, name);
        metKnown.names.set(name, person ? { id: person.id, label: person.label, names: [person.label, ...(person.names ?? [])] } : null);
    }
    return metKnown.names.get(name);
}

/** The person of the books the player's persona goes by with a part of the name ("Toga", "Deku"). An everyday name says nothing, and what the bot has noted counts. */
let personaKnown = { mark: '', people: null, id: null };

function personaId() {
    const people = peopleBook(), name = persona().name, kind = lastDecision?.stale ? '' : lastDecision?.player?.kind ?? '', mark = `${name}|${kind}`;
    if (personaKnown.mark !== mark || personaKnown.people !== people) personaKnown = { mark, people, id: !people?.byName || !name || kind === 'own' || isEverydayName(name) ? null : personOf(people, name)?.id ?? null };
    return personaKnown.id;
}

/** Whether a name in the diary is the player's own. */
function isMe(name) {
    const words = plainName(name).split(' ').filter(Boolean), mine = [persona().name, lastDecision?.stale ? '' : lastDecision?.player?.name, chatPrefs().license.name].map(x => plainName(x).split(' ').filter(Boolean)).filter(x => x.length);
    if (!words.length || /^(?:you|user|me|player)$/.test(words.join(' '))) return true;
    const own = personaId();
    if (own && idOf(peopleBook(), name) === own) return true;
    // "Kai" is the player's Kai; "Kai Chisaki" is not.
    return mine.some(m => words.every(w => m.includes(w)) || (m.every(w => words.includes(w)) && !personOf(peopleBook(), name)));
}

/** Hands the browser a file to save. */
function saveFile(blob, name) {
    const url = URL.createObjectURL(blob), a = Object.assign(document.createElement('a'), { href: url, download: name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Loads a picture of ours, with a second try when the first request is lost; null when there is none to be had. */
async function loadImage(pic) {
    for (let url = pic?.url; url; url = pic.again?.()) {
        const image = new Image();
        image.src = url;
        try { await image.decode(); return image; } catch { /* the second try, or none */ }
    }
    return null;
}

/** The colour the pictures of the saved story stand on (BOOK_STYLE in chronicle.js). */
const PAPER = '#f8f3e7';

/** The whole diary as one HTML file with its pictures inside. `step` is told how far it is. */
async function storyFile({ whole = true, pictures: withPictures = true, step = () => {} } = {}) {
    const { moments, chapters } = diaryNow(), stars = starsNow(), struck = new Set(chatPrefs().struck), shown = new Set();
    if (!moments.length) return 'There is nothing in the diary yet.';
    const wanted = new Map(), note = (pic, most) => { if (!withPictures || !pic) return null; if (!wanted.has(pic.url)) wanted.set(pic.url, { pic, most }); return pic.url; };
    const periods = [];
    for (const c of chapters) {
        const at = c.moments.at(-1), all = [];
        shown.clear();
        for (const name of c.people) {
            const p = metAs(name), id = p?.id ?? name;
            if (isMe(name) || (p && isMe(p.label)) || shown.has(id)) continue;
            shown.add(id);
            all.push({ label: name, pic: note(diary.face(name, at), 160) });
        }
        const chapter = { place: c.place, region: c.region, times: c.times, pic: note(chapterPicture(c), 900), people: all, moments: c.moments, turns: turnsOf(c.moments, struck) };
        if (periods.at(-1)?.era === c.era) periods.at(-1).chapters.push(chapter); else periods.push({ era: c.era, name: notebook.periodName(c.era), chapters: [chapter] });
    }
    for (const p of periods) p.glance = glanceOf(p.chapters.flatMap(c => c.moments), { who: metAs, me: isMe, struck, stars });
    const data = new Map(), list = [...wanted.values()], id = ctx().chatId;
    let done = 0;
    const work = async () => {
        for (let x = list.shift(); x; x = list.shift()) {
            const image = await loadImage(x.pic);
            if (image) {
                const s = Math.min(1, x.most / Math.max(image.naturalWidth, image.naturalHeight)), canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(image.naturalWidth * s)), height: Math.max(1, Math.round(image.naturalHeight * s)) });
                const paper = canvas.getContext('2d');
                // A cut-out portrait stands on the page's own colour: a JPEG would make it black.
                paper.fillStyle = PAPER;
                paper.fillRect(0, 0, canvas.width, canvas.height);
                paper.drawImage(image, 0, 0, canvas.width, canvas.height);
                data.set(x.pic.url, canvas.toDataURL('image/jpeg', 0.82));
            }
            step(++done, wanted.size);
        }
    };
    await Promise.all([1, 2, 3, 4].map(work));
    const font = await host.font().then(b => b && new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(''); r.readAsDataURL(b); })).catch(() => '');
    if (ctx().chatId !== id) return 'Another chat was opened meanwhile. Nothing was saved.';
    const name = chatPrefs().license.name || start.playerName(), title = name ? `The story of ${name}` : 'My story';
    const text = bookHtml({ title, about: `${periods.length === 1 ? periods[0].name : `${periods[0].name} to ${periods.at(-1).name}`} · ${moments.length.toLocaleString('en-US')} moments`, periods, stars, whole, pictures: data, font: font || '' });
    saveFile(new Blob([text], { type: 'text/html' }), `${title}.html`);
    const lost = wanted.size - data.size;
    return `Saved as "${title}.html", ${(text.length / 1e6).toFixed(1)} MB. Your browser has put it into its folder for downloads.${lost ? ` ${lost} ${lost === 1 ? 'picture' : 'pictures'} could not be loaded.` : ''}`;
}

const diary = {
    read: diaryNow,
    chat: () => ctx().chatId,
    sizes: Object.keys(RECAP_SIZES),
    most: RECAP_MAX,
    prefs: () => chatPrefs().diary,
    /** The recap as it would go out in this length, or as it does. */
    recap: size => recapNow(size === undefined ? undefined : { recap: size, text: '' }),
    tokens: tokensOf,
    /** Who somebody in the diary is, also under the name they have in this story; null for somebody the books do not know. */
    who: metAs,
    isMe,
    struck: () => new Set(chatPrefs().struck),
    stars: starsNow,
    star(moment) {
        // The page may be older than the diary: while a reply comes in, the chat is read anew.
        const next = chatPrefs(), { moments } = diaryNow(), now = moments.find(m => m === moment) ?? moments.find(m => m.at === moment.at && starOf(m) === starOf(moment));
        if (!now) return notebook.refresh();
        next.diary.stars = toggleStar(moments, next.diary.stars, now);
        saveChatPrefs(next);
        notebook.refresh();
    },
    people: () => peopleMet(diaryNow().moments, metAs, isMe, new Set(chatPrefs().struck)),
    turns: moments => turnsOf(moments, new Set(chatPrefs().struck)),
    glance: moments => glanceOf(moments, { who: metAs, me: isMe, struck: new Set(chatPrefs().struck), stars: starsNow() }),
    numbers: () => numbersOf(diaryNow().moments, { who: metAs, me: isMe, struck: new Set(chatPrefs().struck), stars: starsNow() }),
    find: query => findMoments(diaryNow().moments, query, m => [notebook.periodName(m.era), ...m.cast.flatMap(name => metAs(name)?.names ?? [])].filter(Boolean).join(' / ')),
    book: storyFile,
    set(change) { return changePrefs(next => {
        const { at, ...what } = change, { moments } = diaryNow(), here = at && ownEnd(moments, at) >= 0 ? at : this.mark();
        Object.assign(next.diary, what, 'text' in what ? (what.text ? here : { upTo: 0, end: '' }) : {});
    }); },
    /** Where a recap of the story as it stands now ends. */
    mark() { const { moments } = diaryNow(), upTo = recapPart(moments).length; return { upTo, end: endMark(moments[upTo - 1]) }; },
    /** The player's own wording is set aside, as the moment it ends at is gone. */
    aside: () => { const own = chatPrefs().diary; return !!own.text.trim() && ownEnd(diaryNow().moments, own) < 0; },
    picture: chapter => chapterPicture(chapter),
    /** The picture of somebody as they were then. */
    face(name, moment) {
        // "Shoko" is whoever has that name in this story, and goes by the picture made for them.
        const all = picturesNow(), who = metAs(name), swap = who && swapsHere().find(s => s.id === who.id);
        const pics = swap ? swappedPictures(swap, name) : all.people.get(who?.id ?? idOf(peopleBook(), name)) ?? all.others.get(plainName(name)), pic = choosePicture(pics, { era: moment.era, scene: moment.code, look: lookOfPlace(moment.location) });
        return pic ? { url: folder.urlOf(pic.file), again: () => folder.again(pic.file) } : null;
    },
    async goTo(at) {
        notebook.close();
        const find = () => host.messageElement(at);
        // An old message may not be drawn yet; SillyTavern's own command draws what is missing.
        if (!find()) {
            const wait = globalThis.toastr?.info?.('Going there…', 'Diary', { timeOut: 0, extendedTimeOut: 0 });
            await Promise.resolve(host.jump(at)).catch(error => console.warn(LOG, 'could not go to the message', error));
            if (wait) globalThis.toastr.clear(wait);
        }
        find()?.scrollIntoView({ block: 'start', behavior: 'instant' });
    },
    /** What the form starts with: whoever hides old messages has them summed up up to there, so nothing after that is hidden. */
    offer() {
        const chat = ctx().chat ?? [], hidden = chat.findLastIndex(m => m?.is_system), own = summarized();
        return { messages: chat.length, keep: own && hidden >= 0 ? Math.min(200, Math.max(10, chat.length - 1 - hidden)) : 20, summarized: own, group: !!ctx().groupId };
    },
    start: continueStory,
};

/** The newspaper (news.js). undefined: not loaded yet; null: the file is missing. */
let newsFile, newsLoading = null;

/** What the bot has noted about people, a line each, without what the player has struck out. */
const notesNow = () => { const struck = new Set(chatPrefs().struck); return diaryNow().moments.flatMap(m => m.changed.filter(x => !struck.has(changeKey(x))).map(x => `${x.name}: ${x.text}`)); };

const news = {
    load: () => newsLoading ??= host.news()
        .then(x => { newsFile = x; }, error => { newsFile = null; newsLoading = null; console.error(LOG, 'could not load the newspaper', error); }),
    data: () => newsFile,
    prefs: () => chatPrefs().news,
    set: change => changePrefs(next => { next.news = newsPrefs({ ...next.news, ...change }); }),
    guess: state => guessYou({ affiliation: state?.affiliation, location: state?.location, persona: persona().text, name: start.playerName() }),
    /** The periods this chat has been through. */
    played: () => new Set((ctx().chat ?? []).filter(m => m && !m.is_user).map(m => /MHA_CURRENT\s+(MHA-\d\d)\b/.exec(String(m.mes ?? ''))?.[1]).filter(Boolean)),
    /** The player's facts and what the bot has noted about people, a line each. */
    said: () => [...chatPrefs().facts, ...notesNow()].join('\n'),
    quote: article => intoMessage(asMessage(article)),
};

/** Puts a line into the message box, after what stands there. */
function intoMessage(text) {
    const box = document.getElementById('send_textarea');
    if (!box) return;
    box.value = [box.value.trim(), text].filter(Boolean).join('\n\n');
    box.dispatchEvent(new Event('input', { bubbles: true }));
    notebook.close();
    box.focus();
}

/** Going on to another arc by hand: a line in the player's message, which is what they would have to type otherwise. */
const arcs = {
    /** The arcs after this one, the next one first. Nothing follows a film or a flashback. */
    after(era) {
        const index = firstIndex(), list = [];
        for (let next = index && era ? followingEra(index, era) : null; next && list.length < 40; next = followingEra(index, next)) list.push(next);
        return list;
    },
    /** Whether the bot is told to go on by itself when this arc is over. */
    alone: era => !!settings().sceneMenu && !!settings().leadWhenOver && MAIN_EVENT[followingEra(firstIndex(), era)]?.from !== 'never',
    go(era) {
        const box = document.getElementById('send_textarea'), changed = box && restage(box.value, era);
        if (!changed) return intoMessage(`[Set stage: ${era}]`);
        // The message sets a stage already, typed or from this button: only the arc in it changes.
        box.value = changed;
        intoMessage('');
    },
};

/** SillyTavern's own module for personas, for the picture of the one in use. */
let personas = null;

/** The hero license (license.js). */
const license = {
    states: LICENSES,
    prefs: () => chatPrefs().license,
    set(change) {
        const next = chatPrefs();
        next.license = licensePrefs({ ...next.license, ...change });
        saveChatPrefs(next);
        notebook.refresh();
    },
    guess() {
        const d = lastDecision, here = d && !d.stale && !d.otherWorld ? d : null, chat = ctx().chat ?? [], hud = parseHud(String(chat.findLast(m => m && !m.is_user && parseHud(String(m.mes ?? '')))?.mes ?? ''))?.fields ?? {};
        return guessLicense({
            era: here?.books?.[0]?.result?.era ?? here?.state?.era ?? diaryNow().moments.at(-1)?.era ?? null, affiliation: hud.affiliation ?? here?.state?.affiliation ?? '', quirk: hud.quirk ?? '',
            persona: persona().text, name: chatPrefs().license.name || start.playerName(), player: here?.player ?? null, news: chatPrefs().news, said: notesNow(), facts: chatPrefs().facts, location: hud.location ?? here?.state?.location ?? '',
        });
    },
    now: () => licenseNow(license.prefs(), license.guess()),
    text: licenseText,
    draw: drawLicense,
    /** The photo: the one chosen for it, that of the person of canon who is played, or the persona's. */
    photo(name) {
        const own = name && picturesNow().others.get(plainName(photoName(name)))?.[0], played = lastDecision?.stale ? null : lastDecision?.player?.name;
        if (own) return { url: folder.urlOf(own.file), again: () => folder.again(own.file), file: own.file };
        const pic = played && pictureOf(played, played), avatar = personas?.user_avatar;
        return pic || (avatar && !/^user-default\.png$/i.test(avatar) ? { url: `User Avatars/${encodeURIComponent(avatar)}` } : null);
    },
    load: loadImage,
    async setPhoto(name, file) {
        try { await folder.save(fileNameFor(photoName(name), null), file); } catch (error) { console.warn(LOG, error); return PICTURE_FAULT; }
        await pictures.load();
        return '';
    },
    removePhoto: file => pictures.remove(file),
    save: (canvas, card) => new Promise(ok => canvas.toBlob(blob => { if (blob) saveFile(blob, `${LICENSES.find(x => x[0] === card.state)?.[1] ?? 'License'} - ${card.name || 'my character'}.png`); ok(!!blob); }, 'image/png')),
    quote: card => intoMessage(licenseMessage(card)),
};

const photoName = name => `License - ${name}`;

/** The picture behind the bar: the place of the last reply, or else its episode. */
let barPlace = { key: '', pic: null };

function barPicture(last, era) {
    const cfg = settings(), { index, wording } = worldNow(), key = [era, last.location, last.code, placeFolder.files()?.length, episodeFolder.files()?.length, cfg.placePictures, cfg.episodePictures, !!index, !!firstIndex(), swapsHere().map(s => s.id + s.to).join(), [...(switchedOn() ?? [])].join()].join('|');
    if (barPlace.key === key) return barPlace.pic;
    const hit = cfg.placePictures !== false && placeFolder.files()?.length && last.location ? choosePlace(placesNow().places, { location: last.location, era, index: index && worldView(index, switchedOn()), wording }) : null;
    const played = !hit && cfg.episodePictures !== false && last.code && episodeFolder.files()?.length ? chooseEpisode(episodesNow().episodes, era, last.code) : null, scene = played && !showsSwapped(era, played.chapter) ? played : null;
    barPlace = { key, pic: hit ? { url: placeFolder.urlOf(hit.file), again: () => placeFolder.again(hit.file) } : scene ? { url: episodeFolder.urlOf(scene.file), again: () => episodeFolder.again(scene.file) } : null };
    return barPlace.pic;
}

/**
 * What the bar above the chat shows: the last reply's HUD and those its note names as present. It is read from the chat
 * alone. A look at the books after every reply would hold up a slow device for seconds.
 */
function barNow() {
    if (settings().sceneBar === false || !(ctx().chat ?? []).some(m => m?.is_user) || !isMhaChat()) return null;
    const last = diaryNow().moments.at(-1), d = lastDecision && !lastDecision.stale && !lastDecision.otherWorld ? lastDecision : null;
    if (!last) return null;
    const era = chatPrefs().eraOverride || last.era, met = new Set(), people = [], states = new Map();
    // The state somebody is in is known from the reply before, and picks the better picture.
    if (d && (d.books?.[0]?.result?.era ?? d.state?.era) === era) for (const { result } of d.characters ?? []) {
        const by = new Map((result.picks ?? []).map(p => [p.uid, p]));
        for (const p of result.people ?? []) { const state = (p.entries ?? []).map(uid => by.get(uid)).find(x => /^state /.test(x?.reason ?? '')); if (state) states.set(idOf(peopleBook(), p.label), { label: p.label, state }); }
    }
    for (const name of last.cast) {
        const who = metAs(name);
        // "two police officers" are nobody one could show.
        if (isMe(name) || (who && isMe(who.label)) || (!who && !/^\p{Lu}/u.test(name)) || met.has(who?.id ?? name)) continue;
        met.add(who?.id ?? name);
        const now = who && states.get(who.id);
        people.push({ name, pic: now ? pictureOf(now.label, name, now.state.title, now.state.wears) : diary.face(name, last) });
    }
    return { title: `${era} · ${notebook.periodName(era)}`, place: shortPlace(last.location), time: last.time, pic: barPicture(last, era), people };
}

const sceneBar = createSceneBar({
    now: barNow,
    open: () => notebook.open('now'),
    off: () => { bar.setOn(false); globalThis.toastr?.info('The bar can be switched on again in the notebook, under Settings.', 'MHA - Helper Bot Extension'); },
});

const bar = {
    on: () => settings().sceneBar !== false,
    setOn(on) { settings().sceneBar = on; ctx().saveSettingsDebounced(); showBar(); notebook.refresh(); if (on) lookForBar(); },
};

function showBar() {
    try { sceneBar.refresh(); } catch (error) { console.error(LOG, 'the scene bar could not be drawn', error); }
}

/** Draws the bar anew once a message has come, gone or changed, and has the lists of the pictures read first. */
let looking = null;

function lookForBar() {
    clearTimeout(looking);
    if (!bar.on()) return;
    looking = setTimeout(async () => {
        if (!isMhaChat()) return showBar();
        showBar();
        const missing = [folder, placeFolder, episodeFolder].filter(which => !which.files());
        if (missing.length) { await Promise.all(missing.map(readFolder)); showBar(); }
    }, 150);
}

/** What may stand in front of a fact in the first message, with a colon: the form's own word for it, and what players make of that. "Rumor:" is none. */
const SAYS_SO = /(?:^|[\n.!?;])[\s"“”*_•(\[-]*(?:lore[\s-]?choices?|(?:what (?:is|was) |what['’]s )?(?:different|changed)(?: here| in this story)?|changes?|differences?|divergences?|facts?|what[\s-]?ifs?|au|setting)\s*\d{0,2}\s*:$/;

/** The quick start: a form that writes the first message of a new story (quickstart.js). */
const start = {
    freedoms: FREEDOMS,
    roles: rolesIn,
    /** Whether the open chat is an MHA chat in which the player has not said anything yet. */
    fresh() { const c = ctx(); return !c.groupId && !!c.chat?.length && !c.chat.some(m => m?.is_user) && isMhaChat(); },
    playerName: () => { const name = String(ctx().name1 ?? '').trim(); return RE_NO_NAME.test(name) ? '' : name; },
    message: choice => startMessage(choice, commandOf([cardText(), ...(ctx().chat?.[0]?.swipes ?? []), ctx().chat?.[0]?.mes])),
    episode(era, code) {
        const all = code && settings().episodePictures !== false && episodeFolder.files()?.length ? episodesNow().episodes : null;
        // While choosing, the picture stands for the whole episode: one of a later scene will do.
        const pic = all && (chooseEpisode(all, era, code) ?? all.get(`${era}.${Number(code.split('.')[0])}`)?.[0]);
        return pic ? { label: pic.label, url: episodeFolder.urlOf(pic.file), again: () => episodeFolder.again(pic.file) } : null;
    },
    /** The person of canon the persona stands for, '' for somebody else: a player's own Kai is not Kai Chisaki. */
    personaIs() {
        const people = peopleBook(), who = people?.byName ? whoIsPlayed(people, [], persona(), '') : null;
        return who?.name ? personOf(people, who.name)?.label ?? '' : '';
    },
    /** The person of canon who goes by this name. null: nobody; undefined: there is no book to look in. */
    known(name) { const people = peopleBook(); return people?.byName ? personOf(people, name)?.label ?? null : undefined; },
    face: (name, era) => diary.face(name, { era, code: null, location: '' }),
    /** Puts the message into the message box and sends it, if asked to. */
    async begin(what) {
        if (start.busy) return '';
        start.busy = true;
        try { return await start.write(what); } finally { start.busy = false; }
    },
    async write({ message, changes, send }) {
        if (!document.getElementById('send_textarea')) return 'The message box was not found. Open the chat first.';
        if (!start.fresh()) return 'This chat has already begun. Open a new one first.';
        const id = ctx().getCurrentChatId?.(), first = ctx().chat[0];
        // A card whose greetings are the pages of a manual: with the empty one, the manual does not go out with every reply.
        const page = blankGreeting(first);
        if (page >= 0) await turnTo(first, page);
        if (ctx().getCurrentChatId?.() !== id || ctx().chat[0] !== first || !start.fresh()) return 'Another chat was opened meanwhile. Nothing was sent.';
        // The player has taken the first message back and begins again: what it had noted goes with it.
        start.recheck();
        if (ctx().getCurrentChatId?.() !== id) return 'Another chat was opened meanwhile. Nothing was sent.';
        // What the form wrote itself is replaced as long as nobody has touched it. Everything else in the box is the player's, and stays.
        const box = document.getElementById('send_textarea'), own = start.put?.id === id && box.value === start.put.box, theirs = own ? start.put.theirs : box.value.trim();
        box.value = [theirs, message].filter(Boolean).join('\n\n');
        start.put = { id, theirs, box: box.value, facts: changesOf(changes) };
        start.writing = true;
        try { box.dispatchEvent(new Event('input', { bubbles: true })); } finally { start.writing = false; }
        notebook.close();
        if (theirs) globalThis.toastr?.info(`There was something in the message box already. It stands above the new start now: look it over${send ? ', then send it yourself' : ''}.`, 'MHA - Helper Bot Extension');
        if (send && !theirs) document.getElementById('send_but')?.click();
        else box.focus();
        return '';
    },
    /** Sent, or typed into: what stands in the message box from now on is the player's, even if it reads the same. */
    letGo() { if (start.put && !start.writing) start.put.box = null; },
    /** The first message is out: what it says is different here becomes a fact of the chat. Only what still stands in it, and nothing before. */
    sent() {
        const put = start.put, c = ctx();
        if (!put || put.noted || c.getCurrentChatId?.() !== put.id) return;
        const mine = (c.chat ?? []).filter(m => m?.is_user);
        if (mine.length !== 1) return;
        const next = chatPrefs();
        put.noted = put.facts.filter(f => start.stands(f, mine[0].mes)).flatMap(f => cleanFacts(f)).filter(f => !next.facts.includes(f));
        if (!put.noted.length) return;
        next.facts = cleanFacts([...next.facts, ...put.noted].join('\n'));
        // Kept with the chat: whatever the first message has brought along goes when the message goes.
        next.opener = put.noted;
        saveChatPrefs(next);
        renderChatControls();
    },
    /**
     * Whether a message still says this, as a sentence of its own: "I doubt Twice is alive" does not say "Twice is alive",
     * and neither do "Rumor: Twice is alive" and '"Twice is alive," they say'. Quotation marks, brackets and list marks around it do not matter.
     */
    stands(fact, message) {
        const text = String(message ?? '').toLowerCase();
        // SillyTavern has filled in {{user}} and the like on sending.
        return [fact, ctx().substituteParams?.(fact) ?? fact].map(x => String(x).toLowerCase().trim().replace(/[.!]+$/, '')).filter(Boolean).some(x => {
            for (let at = text.indexOf(x); at >= 0; at = text.indexOf(x, at + 1)) {
                const before = text.slice(0, at), head = before.replace(/["“”„«»*_•()[\]\s–—-]+$/, ''), after = text.slice(at + x.length);
                const opens = !head || /[.!?;]$/.test(head) || (!head.endsWith(':') && before.slice(head.length).includes('\n')) || SAYS_SO.test(head);
                if (opens && /^\s*(?:[.!;\n"“”»*_)\]]|$)/.test(after) && !/^[.!,]?["”»]\s*[a-z]/.test(after)) return true;
            }
            return false;
        });
    },
    /** The first message was taken back or written anew: what it no longer says is no fact of this chat any more. */
    recheck() {
        const c = ctx(), next = chatPrefs(), first = (c.chat ?? []).find(m => m?.is_user);
        // Sent again, it brings them along again, also when a rewording had taken them out before.
        if (!first && start.put?.id === c.getCurrentChatId?.()) start.put.noted = null;
        if (!next.opener.length || c.groupId) return;
        const gone = next.opener.filter(f => !first || !start.stands(f, first.mes));
        if (!gone.length) return;
        next.opener = next.opener.filter(f => !gone.includes(f));
        next.facts = next.facts.filter(f => !gone.includes(f));
        saveChatPrefs(next);
        renderChatControls();
    },
};

const notebook = createNotebook({
    diary,
    news,
    license,
    bar,
    start,
    pictures,
    pack,
    places,
    episodes,
    version: VERSION,
    looksMax: LOOKS_MAX,
    unsureText: UNSURE,
    decision: () => lastDecision,
    problem: nothingToShow,
    missing: missingBooks,
    advice: () => advice().map(x => x[1]),
    notice: () => (installedVersion ? staleText() : ''),
    prefs: chatPrefs,
    persona: () => persona().text,
    index: firstIndex,
    calendar: era => ERA_CALENDAR[era] ?? '',
    rescan: anew => rescan(anew === true),
    /** Texts of the books as this story tells them: another name, "she" for "he". */
    sayer: () => whoIsRecast(peopleBook(), chatPrefs()).say,
    map: {
        file: name => host.map(name),
        here: mapPlaceNow,
        picture: placePicture,
        /** `what`: a place or 'country'; `state`: '' for what canon says. It counts from the period the story is in. */
        set: (what, state, era) => {
            const next = chatPrefs(), own = state ? { state, from: era } : null;
            if (what === 'country') next.map.country = own;
            else if (own) next.map.places[what] = own;
            else delete next.map.places[what];
            saveChatPrefs(next);
            notebook.refresh();
        },
    },
    find: text => searchTitles(firstIndex(), text),
    pin: (uid, on) => changePrefs(next => { const rest = next.pins.map(Number).filter(x => x !== Number(uid)); next.pins = on ? [...rest, Number(uid)] : rest; }),
    arcs,
    setEra: era => changePrefs(next => { next.eraOverride = era; }),
    setFacts: text => changePrefs(next => { next.facts = keepFacts(text); }),
    factsNote: () => $('#mha_router_facts_note').text(),
    strike: change => changePrefs(next => { next.struck = [...new Set([...next.struck, changeKey(change)])]; }),
    playedLine, whatIfLine, swapText, frontsHead,
    restoreChanges: () => changePrefs(next => { next.struck = []; }),
    askPlayerAgain: () => { const said = lastDecision?.player?.said; if (said) changePrefs(next => { next.struck = [...new Set([...next.struck, said])]; }); },
    dossierOf: name => { const people = peopleBook(); return settings().dossiers !== 'off' && people?.dossiers ? findDossier(people, name) : null; },
    dossiersAsked: () => dossierAsk,
    dossierNames: () => (settings().dossiers === 'off' ? [] : [...new Set([...(peopleBook()?.dossiers?.values() ?? [])].map(d => d.person))].sort((a, b) => a.localeCompare(b))),
    askDossier: (person, on) => { dossierAsk = on ? [...new Set([...dossierAsk, person])] : dossierAsk.filter(x => x !== person); rescan(); },
    names: portraitNames,
    swaps: () => swapLines(chatPrefs()).filter(l => l.trim() && !(chatPrefs().swaps === null && chatPrefs().swapsOff.includes(swapPerson(l)?.id))).map(raw => {
        const s = parseSwaps([raw])[0], who = swapPerson(raw);
        return { raw, name: s?.name ?? raw, label: who?.label ?? s?.name ?? raw, newName: s?.newName ?? '', looks: s?.looks ?? '', cut: !!s?.cut, known: !!who || !peopleBook()?.byName };
    }),
    swapsEverywhere: () => { const p = chatPrefs(); return p.swaps === null && (swapLines(p).length > 0 || swapsForAll); },
    setSwapsEverywhere: shareSwaps,
    /** Whether a line for somebody stands in the list all chats share, and the way to take it out for good. */
    sharesSwap: id => (settings().swapsEverywhere ?? []).some(l => swapPerson(l)?.id === id),
    dropSwap: id => { const cfg = settings(); cfg.swapsEverywhere = (cfg.swapsEverywhere ?? []).filter(l => swapPerson(l)?.id !== id); ctx().saveSettingsDebounced(); changePrefs(next => { next.swapsOff = next.swapsOff.filter(x => x !== id); }); },
    addSwap({ name, newName, looks }) {
        const clean = text => String(text ?? '').replace(/\s+/g, ' ').trim();
        const who = clean(name).replace(/[=:;,]+/g, ' ').trim(), called = clean(newName).replace(/[=:;,()]+/g, ' ').trim(), told = clean(looks);
        if (!who) return { ok: false, text: 'Say first who it is.' };
        const people = peopleBook(), person = people?.byName ? personOf(people, who) : null;
        if (people?.byName && !person) return { ok: false, text: `"${who}" is not in the books. Use the name canon has.` };
        const p = chatPrefs(), id = person?.id, line = `${person?.label ?? who}${called ? ` = ${called}` : ''}${told ? `; ${told}` : ''}`;
        const rest = swapLines(p).filter(l => l.trim() && !(id && swapPerson(l)?.id === id));
        setSwaps([...rest, line], p.swaps === null && (swapsForAll || swapLines(p).some(l => l.trim())));
        return { ok: true, text: `${person?.label ?? who} is ${called || 'of the other sex'} now, on every page.` };
    },
    /** Takes a swap back in this story. In a list that all chats share the line stays for the others. */
    removeSwap: raw => {
        const p = chatPrefs(), id = p.swaps === null ? swapPerson(raw)?.id : null;
        if (id) changePrefs(next => { next.swapsOff = [...new Set([...next.swapsOff, id])]; }); else setSwaps(swapLines(p).filter(l => l !== raw), p.swaps === null);
    },
    stopSwap: (id, stop) => changePrefs(next => { next.swapsOff = stop ? [...new Set([...next.swapsOff, id])] : next.swapsOff.filter(x => x !== id); }),
    personLabel: id => { const people = peopleBook(); return (people?.byName && personOf(people, id)?.label) || id; },
    whatIfs() {
        const p = chatPrefs(), now = new Map((lastDecision?.stale ? [] : lastDecision?.whatIfs ?? []).filter(([id]) => !p.off.includes(id)));
        for (const id of p.branches) if (!now.has(id)) now.set(id, 'you');
        return [...whatIfsHere()].map(([id, w]) => ({ id, title: w.title, era: w.era, on: now.has(id), from: now.get(id) ?? null, off: p.off.includes(id) }));
    },
    setWhatIf: (id, on, from) => changePrefs(next => {
        next.branches = on ? [...new Set([...next.branches, id])] : next.branches.filter(x => x !== id);
        next.off = on ? next.off.filter(x => x !== id) : from && from !== 'you' ? [...new Set([...next.off, id])] : next.off;
    }),
    autoWhatIfs: () => settings().autoWhatIfs !== false,
    setAutoWhatIfs: on => { settings().autoWhatIfs = on; ctx().saveSettingsDebounced(); rescan().then(renderChatControls); },
    mount: dialog => host.mount(dialog), pick: (field, key) => host.pick(field, key), pictureFault: () => host.pictureFault(), panel: () => document.getElementById('mha_router_plain'),
    /** The lines of "Last scan" as the plain panel shows them. */
    lastScan: () => [...(document.getElementById('mha_router_status')?.childNodes ?? [])].map(x => x.cloneNode(true)),
    otherWorld: () => !!lastDecision?.otherWorld && !lastDecision.stale,
    /** Sets a field of the settings panel as if by hand, so that its own rules (limits, saving) apply. */
    setInput: (input, value) => $(input).prop(input.type === 'checkbox' ? 'checked' : 'value', value).trigger('change'),
    look: () => settings().notebookLook,
    setLook: look => { settings().notebookLook = look; ctx().saveSettingsDebounced(); notebook.refresh(); },
    buttonOn: () => settings().notebookButton !== false,
    setButton: on => { settings().notebookButton = on; ctx().saveSettingsDebounced(); showNotebookButton(); notebook.refresh(); },
});

/** Everybody with a portrait, by the first of their names, for the name field of the gender swap. */
let portraitList = { people: null, names: [] };

function portraitNames() {
    const people = peopleBook();
    if (!people?.byUid) return [];
    if (portraitList.people !== people) portraitList = { people, names: [...new Set([...people.byUid.values()].filter(e => e.kind === 'p' && e.names?.length).map(e => e.names[0]))].sort((a, b) => a.localeCompare(b)) };
    return portraitList.names;
}

return { notebook, sceneBar, start, folder, placeFolder, episodeFolder, barNow, isMhaChat, chatPrefs, changePrefs,
    take: decision => { lastDecision = decision; }, recapNow, asked: () => dossierAsk, dossiers: list => { dossierAsk = list; } };
}
