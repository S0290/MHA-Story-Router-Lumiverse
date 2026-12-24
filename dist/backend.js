// MHA - Helper Bot Extension, Lumiverse port 0.5.4. Built by tools/bundle.mjs from lib/ and src/; edit those, not this file.
'use strict';
// ---- lib/whatif.js ----
const __mha_whatif = (() => {

/**
 * MHA - Helper Bot Extension — what-ifs.
 *
 * The three books tell canon. In many stories something canon does to somebody for good never happens: Magne comes
 * out of the meeting with Overhaul alive, Mr. Compress keeps his arm. Every page written for later takes canon's
 * outcome for granted, and a small model believes the page over the chat. So each of the usual divergences has a
 * switch, and the pages carry what they say while it is on:
 *
 *   "edits":  [{ "f": "a sentence of the page", "p": { "MAGNE_ALIVE": "the sentence with her alive", "A+B": "…" },
 *                "n": { "MAGNE_ALIVE": "a line of its own to follow the one that sentence stands in" } }]
 *   "titles": { "COMPRESS_ARM": "the state's title then" }
 *   "unless": "MAGNE_ALIVE"   canon's page, which stays out while the switch is on
 *   "if":     "MAGNE_ALIVE"   a page that exists only then (its rule says `book: "whatif", of: "characters"`, so that
 *                             versions before this one leave it alone)
 *
 * A switch goes on by itself when the chat says so: the bot's answer that a turning point did not happen, its
 * MHA_BRANCHES or Changed note, one of the player's facts, their persona or first messages, or a person whom canon has
 * dead by now standing in one scene after the other. The player can switch any of them on or off by hand.
 *
 * Pure logic, no SillyTavern or DOM dependencies.
 */

const WHATIF_DEFAULTS = Object.freeze({
    // Switch a what-if on when the chat shows that it holds. Off: only what the player or the bot's comment switches on.
    autoWhatIfs: true,
});

// ---- the table ------------------------------------------------------------------------------------------------------

/** A list of names between the one that matters and what is said of them: "Magne, Twice and Midnight are alive". */
const LIST = String.raw`(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+|\s*[&/]\s*)[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}){0,7}`;
const NOT = String.raw`(?:never|not|did ?n[o'’]?t|does ?n[o'’]?t|do ?n[o'’]?t|was ?n[o'’]?t|is ?n[o'’]?t|were ?n[o'’]?t|has ?n[o'’]?t)`;
const IS = String.raw`(?:(?:is|are|was|were|has|have|had|been|stays?|stayed|remains?|remained|kept|keeps?|still|all|both|actually|very much|['’]s)\s+)*`;
const ALIVE = String.raw`(?:${IS}(?:alive|living|spared|saved|rescued)\b(?!\s+(?:in|with|at|by herself|alone))|${IS}(?:lives|lived)\b(?=\s*(?:[.,;!)]|$|instead|on\b|through|and (?:is|stays|remains|continues)|because|thanks|after))|${IS}surviv(?:ed|es|e|ing)\b(?!\s+(?:on|by|alone))|${IS}${NOT}\s+(?:actually\s+|really\s+)?(?:die[ds]?|dead|killed|be killed|get killed|murdered)\b|makes? it out\b|made it (?:out|through)\b|pulled through\b)`;
const SAVED = String.raw`(?:sav(?:e|ed|es|ing)|rescu(?:e|ed|es|ing)|spar(?:e|ed|es|ing)|reviv(?:e|ed|es|ing)|resurrect\w*|brought back|kept alive|keeps? alive)\s+(?:(?:Big Sis|both|her|him)\s+)?(?:[A-Z][\w.'’-]*(?:\s*,\s*|\s+and\s+|\s*&\s*)){0,4}`;
const NO_DEATH = who => String.raw`(?:prevent|avert|avoid|stop|undo|undid|cheat)\w*\s+(?:the\s+)?(?:death|murder|killing)s?\s+of\s+(?:${who})|(?:prevent|avert|avoid|stop)\w*\s+(?:${who})(?:['’]s)?\s+(?:death|murder|from (?:dying|being killed))|(?:${who})(?:['’]s)?\s+(?:death|murder)\s+(?:never|did ?n[o'’]?t|was (?:prevented|averted|avoided|stopped))`;
const FREE = String.raw`(?:${IS}(?:${NOT}\s+(?:been\s+|get\s+|got\s+)?(?:captured|caught|arrested|imprisoned|jailed|taken(?=\s*(?:[.,;)]|$)))|(?:avoid|evad|escap|dodg)(?:e|ed|es|ing)\s+(?:capture|arrest|the (?:raids?|heroes|police))|got away\b|gets away\b|(?:still\s+)?(?:free|at large)\b(?!\s+(?:to|from|of|time|spirit|will))))`;
const WHOLE = part => String.raw`(?:(?:still\s+|now\s+)?(?:has|have|had|keeps?|kept|retains?|retained)\s+(?:still\s+)?(?:both\s+(?:of\s+)?|all\s+(?:of\s+)?)?(?:(?:his|her|their)\s+)?(?:(?:left|right|real|own|original|two)\s+)*(?:${part})\b(?!\s+(?:blown|cut|torn|replaced|amputated|destroyed|missing|gone))|${NOT}\s+(?:lose|lost|loses)\s+(?:(?:his|her|their|an?|the|any|either)\s+)?(?:(?:left|right|own|lower)\s+)*(?:${part})\b|(?:both\s+)?(?:(?:his|her|their|the)\s+)?(?:(?:left|right)\s+)?(?:${part})\s+(?:is|are|was|were|stays?|remains?|being)?\s*(?:still\s+)?(?:intact|whole|fine|unharmed|unhurt|spared|saved|restored|healed|regrown|regrew|back)\b)`;
const HEALED = (who, part) => String.raw`(?:heal|restor|sav|regr[eo]w|reattach|fix|kept)\w*\s+(?:${who})['’]s\s+(?:\w+\s+){0,2}(?:${part})\b`;

/**
 * Every what-if the books are written for.
 *   from   the last period in which canon has not done it yet, or does it: what the switch changes shows from there on
 *   who    the names it is about, as a pattern; `says` what is said behind the name (or in the bot's note on them);
 *          `also` whole phrases; `later` what counts only in a note made after the turning point
 *   tell   what is true then, for the note to the bot
 *   dead   canon has the person dead from the turning point on
 */
const WHAT_IFS = Object.freeze([
    { id: 'TENSEI_WHOLE', from: 5, title: 'Tensei Iida is not crippled', name: 'Tensei Iida', tell: 'never crippled; still Ingenium, on duty as before', who: 'Tensei(?: Iida)?', says: `${WHOLE('legs?')}|(?:still\\s+)?(?:walks|can (?:still )?walk)|${IS}${NOT}\\s+(?:paraly[sz]ed|crippled|maimed)|(?:is\\s+)?still (?:Ingenium|a hero|an active hero)`, also: w => `(?:sav|rescu)\\w*\\s+(?:${w})\\s+from\\s+(?:Stain|the Hero Killer)` },
    { id: 'DABI_KNOWN', from: 5, title: 'The Todorokis know that Dabi is Toya', name: 'Dabi', tell: 'his family has known for a long time that he is Toya; the public has not', who: 'Dabi|Toya|Touya', says: `(?:['’]s\\s+)?(?:his\\s+)?(?:whole\\s+)?family (?:already\\s+)?(?:knows?|found out|has learn(?:ed|t))`, also: () => `(?:[Tt]he Todorokis?|(?:[Tt]he|whole|entire|Todoroki) family|Endeavor and (?:the|his) (?:family|kids|children))\\s+(?:already\\s+|all\\s+)?(?:knows?|knew|found out|has learn(?:ed|t)|learn(?:ed|t))\\s+(?:that\\s+)?(?:Dabi|Toya|Touya)\\b` },
    { id: 'STAIN_FREE', from: 6, title: 'Stain gets away in Hosu', name: 'Stain', tell: 'free; he was never arrested in Hosu', who: 'Stain|the Hero Killer|Chizome(?: Akaguro)?', says: FREE },
    { id: 'RAGDOLL_QUIRK', from: 8, title: 'Ragdoll keeps her Quirk', name: 'Ragdoll', tell: 'never carried off by the League; she still has Search', who: 'Ragdoll|Tomoko Shiretoko', says: `${WHOLE('Quirk|Search')}|${NOT}\\s+(?:been\\s+|get\\s+)?(?:kidnapped|abducted|captured|taken)` },
    { id: 'MAGNE_ALIVE', from: 11, title: 'Magne lives', name: 'Magne', tell: 'alive; she came away from the League\'s first meeting with Overhaul and is with the League', who: '(?:Big Sis )?Magne|Kenji Hikiishi|Hikiishi', says: ALIVE, dead: true, later: '(?:still |back )?(?:with|in) the League' },
    { id: 'COMPRESS_ARM', from: 11, title: 'Mr. Compress keeps his left arm', name: 'Mr. Compress', tell: 'still has both of his own arms; his Quirk works through either hand', who: '(?:Mr\\.? )?Compress|Atsuhiro(?: Sako)?|Sako', says: WHOLE('arms?|hands?'), also: w => HEALED(w, 'arms?'), later: '(?:both arms|(?:left )?arm (?:regrown|restored|healed|whole|intact)|unhurt|unharmed|unmaimed)' },
    { id: 'KUROGIRI_FREE', from: 11, title: 'Kurogiri is never caught', name: 'Kurogiri', tell: 'free and with the League; the heroes never caught him and do not know who he was', who: 'Kurogiri', says: FREE, later: '(?:still |back )?(?:free|with the League|at the League)' },
    { id: 'NIGHTEYE_ALIVE', from: 11, title: 'Sir Nighteye lives', name: 'Sir Nighteye', tell: 'alive; he came through the wounds from the raid on the Shie Hassaikai without his left arm, and heads his agency', who: '(?:Sir )?Nighteye|Mirai(?: Sasaki)?', says: ALIVE, dead: true },
    { id: 'MIRIO_QUIRK', from: 11, title: 'Mirio keeps his Quirk', name: 'Mirio Togata', tell: 'never lost Permeation', who: 'Mirio(?: Togata)?|Lemillion|Togata', says: WHOLE('Quirk|powers?|Permeation'), also: w => HEALED(w, 'Quirk|powers?'), later: '(?:Quirk|Permeation) (?:intact|never lost|not lost)' },
    { id: 'GENTLE_FREE', from: 13, title: 'Gentle and La Brava are let go', name: 'Gentle Criminal', tell: 'free, and La Brava with him; they were never arrested', who: 'Gentle(?: Criminal)?|Danjuro(?: Tobita)?|La Brava|Manami(?: Aiba)?', says: `${FREE}|(?:was|were|been)\\s+let go`, also: w => `let\\s+(?:${w})(?:\\s+and\\s+\\w+(?: \\w+)?)?\\s+(?:go|get away|escape)`, later: '(?:free|let go|at large)' },
    { id: 'CURIOUS_ALIVE', from: 16, title: 'Curious lives', name: 'Curious', tell: 'alive; Toga did not kill her at Deika', who: 'Curious|Chitose(?: Kizuki)?|Kizuki', says: ALIVE, dead: true },
    { id: 'REDESTRO_LEGS', from: 16, title: 'Re-Destro keeps his legs', name: 'Re-Destro', tell: 'still has both of his own legs', who: 'Re-?Destro|Rikiya(?: Yotsubashi)?', says: WHOLE('legs?'), also: w => HEALED(w, 'legs?'), later: '(?:both legs|legs (?:regrown|restored|healed|whole|intact)|unhurt|unmaimed)' },
    { id: 'TWICE_ALIVE', from: 18, title: 'Twice lives', name: 'Twice', tell: 'alive; Hawks tried to kill him at Gunga and did not succeed', who: 'Twice|Jin(?: Bubaigawara)?|Bubaigawara', says: ALIVE, dead: true },
    { id: 'HAWKS_WINGS', from: 18, title: 'Hawks\'s wings are not burned', name: 'Hawks', tell: 'his wings were not burned at Gunga; he has all his feathers', who: 'Hawks|Keigo(?: Takami)?', says: WHOLE('wings?|feathers'), also: w => HEALED(w, 'wings?'), later: '(?:both wings|wings (?:regrown|restored|healed|whole|intact|full))' },
    { id: 'COMPRESS_FREE', from: 18, title: 'Mr. Compress gets away from Jaku', name: 'Mr. Compress', tell: 'free; he got away from Jaku with the League', who: '(?:Mr\\.? )?Compress|Atsuhiro(?: Sako)?|Sako', says: FREE, later: '(?:free|escaped|with the League|at the hideout)' },
    { id: 'PLF_FREE', from: 18, title: 'Re-Destro, Geten and Trumpet escape', name: 'Re-Destro', tell: 'free, with Geten and Trumpet; they were not caught at Gunga and lead what is left of the Front from hiding', who: 'Re-?Destro|Rikiya(?: Yotsubashi)?', says: FREE, needs: 2, later: '(?:free|escaped|in hiding|at large)' },
    { id: 'MACHIA_FREE', from: 18, title: 'Gigantomachia is not captured', name: 'Gigantomachia', tell: 'free, hidden in the mountains; he was not captured', who: '(?:Giganto)?[Mm]achia', says: FREE, later: '(?:free|escaped|awake|at large)' },
    { id: 'MIDNIGHT_ALIVE', from: 18, title: 'Midnight lives', name: 'Midnight', tell: 'alive; she was found badly wounded near Gunga and has recovered', who: 'Midnight|Nemuri(?: Kayama)?|Kayama', says: ALIVE, dead: true },
    { id: 'AIZAWA_WHOLE', from: 18, title: 'Aizawa keeps his leg and his eye', name: 'Shota Aizawa', tell: 'still has both legs and both eyes', who: 'Aizawa|Shota Aizawa|Eraser ?[Hh]ead', says: WHOLE('legs?|eyes?'), also: w => HEALED(w, 'legs?|eyes?'), later: '(?:unhurt|unharmed|both (?:legs|eyes))' },
    { id: 'MIRKO_WHOLE', from: 18, title: 'Mirko keeps her arms and legs', name: 'Mirko', tell: 'still has both arms and both legs of her own', who: 'Mirko|Rumi(?: Usagiyama)?|Usagiyama', says: WHOLE('arms?|legs?|limbs?'), also: w => HEALED(w, 'arms?|legs?|limbs?'), later: '(?:unhurt|unharmed|both (?:arms|legs)|all (?:her )?limbs)' },
    { id: 'TORINO_WHOLE', from: 18, title: 'Gran Torino is not crippled', name: 'Gran Torino', tell: 'was not run through at Jaku; he is on his feet', who: '(?:Gran )?Torino|Sorahiko(?: Torino)?', says: `${IS}${NOT}\\s+(?:wounded|crippled|injured|hurt|run through|impaled|bedridden)|(?:is|was|came (?:away|out))\\s+(?:unhurt|unharmed|on his feet)`, later: '(?:unhurt|unharmed|on his feet|came away unhurt)' },
    { id: 'STAR_ALIVE', from: 20, title: 'Star and Stripe lives', name: 'Star and Stripe', tell: 'alive; she came out of the fight with Shigaraki over the sea and reached Japan, and still has New Order', who: 'Star(?: and Stripe)?|Cathleen(?: Bate)?', says: ALIVE, dead: true },
    { id: 'KUROGIRI_LIVES', from: 22, title: 'Kurogiri survives the final war', name: 'Kurogiri', tell: 'alive after the final war, in custody', who: 'Kurogiri', says: ALIVE, dead: true, war: true },
    { id: 'TOGA_ALIVE', from: 22, title: 'Toga survives the final war', name: 'Himiko Toga', tell: 'alive; she was brought to hospital in time', who: '(?:Himiko )?Toga|Himiko', says: ALIVE, dead: true, war: true },
    { id: 'TOMURA_ALIVE', from: 22, title: 'Shigaraki survives the final war', name: 'Tomura Shigaraki', tell: 'alive after the final war, without any Quirk, under guard', who: '(?:Tomura )?Shigaraki|Tomura|Tenko(?: Shimura)?', says: ALIVE, dead: true, war: true },
    { id: 'IZUKU_OFA', from: 22, title: 'Izuku keeps One For All', name: 'Izuku Midoriya', tell: 'still has One For All and all its Quirks', who: 'Izuku(?: Midoriya)?|Deku|Midoriya', says: `${WHOLE('One For All|OFA|Quirks?')}|${NOT}\\s+(?:gave|give|given)\\s+(?:up|away)\\s+(?:One For All|OFA|his Quirk)`, war: true },
    { id: 'BAKUGO_WHOLE', from: 22, title: 'Bakugo\'s heart never stops', name: 'Katsuki Bakugo', tell: 'his heart was never stopped and his right arm never crushed', who: '(?:Katsuki )?Bakugou?|Katsuki|Kacchan', says: `${NOT}\\s+(?:die[ds]?|killed)\\b|heart never stopped|${WHOLE('arms?')}`, war: true },
    { id: 'HAWKS_QUIRK', from: 22, title: 'Hawks keeps his Quirk', name: 'Hawks', tell: 'still has Fierce Wings after the final war', who: 'Hawks|Keigo(?: Takami)?', says: WHOLE('Quirk|Fierce Wings'), war: true },
    { id: 'ENDEAVOR_ARM', from: 22, title: 'Endeavor keeps his right arm', name: 'Endeavor', tell: 'still has both arms after the final war', who: 'Endeavor|Enji(?: Todoroki)?', says: WHOLE('arms?'), also: w => HEALED(w, 'arms?'), war: true },
    { id: 'JIRO_EAR', from: 22, title: 'Jiro keeps her ear', name: 'Kyoka Jiro', tell: 'still has both ears and both Earphone Jacks', who: '(?:Kyoka )?Jiro|Kyoka', says: WHOLE('ears?|(?:Earphone )?Jacks?'), war: true },
].map(Object.freeze));

const BY_ID = new Map(WHAT_IFS.map(w => [w.id, w]));

/** The story book's other branches: scenes of their own, but no changes on anybody's page. Only what the panel calls them, and from which period on. */
const BRANCHES = {
    IZUKU_NO_OFA: ['Izuku never gets One For All', 1],
    MIRIO_OFA: ['Mirio is given One For All', 3],
    USJ_CUSTODY: ['Shigaraki is arrested at the U.S.J.', 4],
    KAMINO_AFO: ['All For One kills All Might at Kamino', 9],
    KAMINO_TOMURA: ['Shigaraki kills All Might at Kamino', 9],
    ERI_MISSING: ['Eri is not found at the Shie Hassaikai', 11],
    HOOD_END: ['Hood kills Endeavor at Hakata', 14],
    STAR_EARLY: ['Star and Stripe reaches Japan early', 20],
};

const compiled = new Map();
/** The patterns of one what-if, made once. */
function patterns(w) {
    if (compiled.has(w.id)) return compiled.get(w.id);
    const who = `(?<![\\p{L}])(?:${w.who})(?![\\p{L}])`;
    const p = {
        // "Magne (Kenji Hikiishi), Twice and Midnight are alive"
        said: new RegExp(`${who}(?:\\s*\\([^)]{0,60}\\))?${LIST}(?:\\s*,)?\\s+(?:(?:who|and (?:she|he|they))\\s+)?(?:${w.says})`, 'u'),
        done: w.dead ? new RegExp(`(?:${SAVED}${who}(?!['’]s\\s+(?!life))|${NO_DEATH(w.who)})`, 'u') : null,
        also: w.also ? new RegExp(w.also(who), 'u') : null,
        // In a note on the person themself the name is not said again.
        note: new RegExp(`(?:^|[\\s,;(])(?:${w.says}${w.later ? `|${w.later}` : ''})`, 'iu'),
    };
    compiled.set(w.id, p);
    return p;
}

/** Not a statement of what is so: a wish, a rumour, a condition. */
const UNREAL = /\b(?:if|unless|wish(?:es|ed)?|hop(?:es|ed|ing)|wants?|wanted|would|could|might|maybe|perhaps|dream\w*|pretend\w*|imagin\w*|believ\w*|thinks?|thought|rumou?r\w*|as though|until|try(?:ing)?|tries|tried|goal|plans? to|swore|vow\w*|before)\b/i;
/** "survived the raid at Kamino" says nothing about the final war. */
const OTHER_EVENT = /\bsurviv\w*\s+(?:the|an?|his|her|their)\s+(?!final\b|last\b|war\b|end\b)/i;
const sentences = text => String(text ?? '').split(/(?<=[.!?])\s+|[\n;]+/).map(s => s.trim()).filter(Boolean);

/** Whether a text of the player's says that a what-if holds. `plain` for their list of facts, where every line is one. */
function saysSo(w, text, plain = false) {
    const p = patterns(w);
    return sentences(text).some(s => {
        const m = p.said.exec(s) ?? p.done?.exec(s) ?? p.also?.exec(s);
        if (!m) return false;
        if (w.war && OTHER_EVENT.test(m[0] + s.slice(m.index + m[0].length))) return false;
        return plain ? !/\b(?:if|unless|wish\w*|hop(?:es|ed|ing)|thinks?|believes?)\b/i.test(s.slice(0, m.index)) : !UNREAL.test(s.slice(0, m.index + m[0].length));
    });
}

/** Words that take somebody further off canon's course than their what-if does. */
const MORE = /\b(?:wound\w*|injur\w*|hurt|crippled|paraly[sz]ed|bedridden|coma|blind|lost|loses|lacks|missing|gone|without|captur\w*|arrested|jailed|prison\w*|custody|cells?|left|leaves|quit|joined|betray\w*|defected|switched|quirkless|dead|died|dies|killed|expelled|retired|corrupted|possessed|brainwashed|pregnant)\b/i;

/**
 * What a note says of a person beyond the what-if that already holds for them: "alive, leads a regiment with Twice"
 * adds nothing that takes them off the course of the what-if's own pages, "alive, lost both legs at Deika" does.
 * @param {Iterable<string>} ids The what-ifs that hold for this person
 * @param {string} text
 * @param {boolean} [answer] The text is the bot's answer to whether the turning point happened: "no, she got away"
 * @returns {boolean} True when the what-if's pages can stand beside the note
 */
function coveredBy(ids, text, answer = false) {
    const own = [...ids].map(id => BY_ID.get(id)).filter(Boolean);
    if (!own.length) return false;
    const clauses = String(text ?? '').split(/[,;.]|\bbut\b|\band\b/).map(s => s.trim()).filter(Boolean);
    let hit = answer;
    const rest = clauses.filter(c => {
        const said = own.some(w => patterns(w).note.test(c) || patterns(w).said.test(c));
        hit ||= said;
        return !said;
    });
    return hit && !rest.some(c => MORE.test(c) && !new RegExp(`${NOT}\\s+(?:\\w+\\s+){0,3}(?:${MORE.source})`, 'i').test(c));
}

/** Whether a note the bot made on this person says that a what-if holds. */
const noteSays = (w, text) => patterns(w).note.test(` ${String(text ?? '')}`) && !UNREAL.test(String(text ?? '').slice(0, 40));

// ---- pages ----------------------------------------------------------------------------------------------------------

const asList = v => (Array.isArray(v) ? v : String(v ?? '').split(/[\s,+]+/)).map(x => String(x).trim()).filter(Boolean);

/** Reads what a page's rule says about what-ifs; null for a page that has nothing to say. */
function whatIfsOf(meta) {
    const when = asList(meta?.if), unless = asList(meta?.unless);
    const by = x => (x && typeof x === 'object' ? Object.entries(x).map(([k, v]) => [asList(k), String(v)]) : []);
    const titles = by(meta?.titles), more = by(meta?.with);
    return when.length || unless.length || titles.length || more.length ? { when, unless, titles, ...(more.length ? { more } : {}) } : null;
}

/** The variant for the switches that are on: the one with the most of them wins. */
function variant(list, active) {
    let best = null;
    for (const [codes, text] of list) if (codes.length && codes.every(c => active.has(c)) && (!best || codes.length > best[0].length)) best = [codes, text];
    return best?.[1];
}

const WORDS = /\s+|[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*|[^\s]/gu;

/** Where `to` differs from `from`, as [start, end, words instead] in the words of `from`. */
function hunks(from, to) {
    const n = from.length, m = to.length;
    const len = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i][j] = from[i] === to[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
    const out = [];
    let i = 0, j = 0, open = null;
    while (i < n || j < m) {
        if (i < n && j < m && from[i] === to[j]) { open = null; i++; j++; continue; }
        if (!open) out.push(open = [i, i, []]);
        if (j < m && (i >= n || len[i][j + 1] >= len[i + 1][j])) open[2].push(to[j++]);
        else open[1] = ++i;
    }
    // Changes with less than three words between them are one change: what lines up there does so by chance.
    const joined = [];
    for (const h of out) {
        const last = joined.at(-1), between = last ? from.slice(last[1], h[0]) : [];
        if (last && between.filter(w => /[\p{L}\p{N}]/u.test(w)).length < 3) { last[2].push(...between, ...h[2]); last[1] = h[1]; } else joined.push([h[0], h[1], [...h[2]]]);
    }
    for (const h of joined) {
        while (h[1] > h[0] && h[2].length && from[h[1] - 1] === h[2].at(-1)) { h[1]--; h[2].pop(); }
        while (h[1] > h[0] && h[2].length && from[h[0]] === h[2][0]) { h[0]++; h[2].shift(); }
    }
    return joined;
}

/**
 * One sentence changed in two ways, put together: both changes, when they are in different places of it.
 * @param {string} base The sentence as it stands
 * @param {string} a One changed version
 * @param {string} b The other
 * @returns {string|null} null when both change the same words
 */
function mergeWords(base, a, b) {
    if (a === b) return a;
    const words = base.match(WORDS) ?? [];
    const one = hunks(words, a.match(WORDS) ?? []), two = hunks(words, b.match(WORDS) ?? []);
    const same = (x, y) => x[0] === y[0] && x[1] === y[1] && x[2].join('') === y[2].join('');
    // Two names put into one list at the same place: "Dabi, Toga, Twice, Spinner" and "Dabi, Toga, Magne, Spinner".
    const names = (x, y) => x[0] === x[1] && y[0] === y[1] && x[0] === y[0] && x[2].includes(',') && y[2].includes(',') && !!x[2][0].trim() === !!y[2][0].trim();
    for (const x of one) for (const y of two) {
        if (same(x, y) || names(x, y)) continue;
        // They need a word between them that stays.
        const gap = x[1] <= y[0] ? words.slice(x[1], y[0]) : y[1] <= x[0] ? words.slice(y[1], x[0]) : [];
        if (!gap.some(w => /[\p{L}\p{N}]/u.test(w))) return null;
    }
    const all = [...one, ...two.filter(y => !one.some(x => same(x, y)))].sort((x, y) => x[0] - y[0]);
    let out = '', from = 0;
    for (const [start, end, put] of all) { out += words.slice(from, start).join('') + put.join(''); from = end; }
    return out + words.slice(from).join('');
}

/**
 * What stands for a sentence with these switches on: the text for the most of them at once, and the changes of the
 * others with it. `missed`, when given, collects the switches whose change could not be put in.
 */
function together(f, list, active, missed = null) {
    const fits = list.filter(([codes]) => codes.length && codes.every(c => active.has(c))).sort((a, b) => b[0].length - a[0].length);
    if (!fits.length) return undefined;
    let [codes, text] = fits[0];
    codes = new Set(codes);
    for (const [more, other] of fits.slice(1)) {
        if (more.every(c => codes.has(c))) continue;
        for (const c of more) codes.add(c);
        // What did not happen for one of them did not happen at all.
        if (!text || !other) text = '';
        else {
            const both = mergeWords(f, text, other);
            if (both === null) missed?.push(more.join('+'));
            else text = both;
        }
    }
    return text;
}

/** Whether a page may go out with these switches on. */
const allowed = (w, active) => !w || (w.when.every(c => active.has(c)) && !w.unless.some(c => active.has(c)));
/** The periods (as a mask) in which the page also counts with these switches on. */
const alsoIn = (w, active) => (w?.more ?? []).reduce((mask, [codes, eras]) => (codes.every(c => active.has(c)) ? mask | BigInt('0x' + eras) : mask), 0n);
/** The page's title then, or null for its own. */
const titleThen = (w, active) => (w?.titles.length && active.size ? variant(w.titles, active) ?? null : null);

/** A line that is only its label by now, or only its dash: "- Capture (MHA-19):". */
const BARE = /^\s*[-•*]\s*$|^\s*(?:[-•*]\s+)?(?:\*\*[^*]{1,90}\*\*:?|[^.!?:]{1,90}(?:\([^)]*\)\s*)*:)\s*$/;

/**
 * A page's text with the switches that are on.
 * @param {string} text
 * @param {{f: string, p?: Record<string, string>, n?: Record<string, string>}[]|undefined} edits The page's rule's "edits"
 * @param {Set<string>} active
 * @returns {string}
 */
function applyEdits(text, edits, active) {
    if (!Array.isArray(edits) || !active?.size) return text;
    const jobs = [], more = [];
    for (const e of edits) {
        if (!e?.f) continue;
        const put = together(String(e.f), Object.entries(e.p ?? {}).map(([k, v]) => [asList(k), String(v)]), active);
        if (put !== undefined) jobs.push([String(e.f), put]);
        // A line made for two at once stands in for the ones made for either.
        const next = Object.entries(e.n ?? {}).map(([k, v]) => [asList(k), String(v)]).filter(([codes]) => codes.every(c => active.has(c)));
        for (const [codes, line] of next) if (!next.some(([other]) => other.length > codes.length && codes.every(c => other.includes(c)))) more.push([String(e.f), line]);
    }
    if (!jobs.length && !more.length) return text;
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    // The longest first, so that a sentence inside a longer one that is replaced whole is left alone.
    jobs.sort((a, b) => b[0].length - a[0].length);
    const out = [];
    for (const line of text.split(/\r?\n/)) {
        let now = line;
        const hits = [];
        for (const [f, put] of jobs) {
            for (let at = line.indexOf(f); at >= 0; at = line.indexOf(f, at + f.length)) {
                const end = at + f.length;
                if (!hits.some(h => at < h.end && end > h.at)) hits.push({ at, end, put });
            }
        }
        if (hits.length) {
            hits.sort((a, b) => a.at - b.at);
            let from = 0;
            now = '';
            for (const h of hits) {
                now += line.slice(from, h.at);
                from = h.end;
                if (h.put) now += h.put;
                // A sentence taken out takes the space behind it along.
                else while (line[from] === ' ') from++;
            }
            now = (now + line.slice(from)).replace(/[ \t]+$/, '');
        }
        if (!hits.length || (now.trim() && !(BARE.test(now) && !BARE.test(line)))) out.push(now);
        for (const [f, next] of more) if (line.includes(f)) out.push(next);
    }
    // Text put in for a line may bring lines of its own.
    return out.join(nl).replace(/\r?\n/g, nl).replace(nl === '\n' ? /\n{3,}/g : /(?:\r\n){3,}/g, nl + nl);
}

// ---- which are on ---------------------------------------------------------------------------------------------------

/** So many replies in which somebody canon has dead stands in the scene say that they live in this story. */
const STANDS_THERE = 8;

/**
 * Works out which what-ifs hold in this chat.
 * @param {object} x
 * @param {string[]} [x.on] Switched on by the player
 * @param {string[]} [x.off] Switched off by the player: nothing in the chat switches them on again
 * @param {string[]} [x.declared] What the bot's MHA_BRANCHES comments say
 * @param {string[]} [x.facts] The player's facts of this story
 * @param {string} [x.persona] The persona's text
 * @param {string} [x.setup] The player's first messages
 * @param {{name: string, text: string, place: number|null, at: number}[]} [x.notes] The bot's Changed notes, oldest first
 * @param {{id: string, yes: boolean, at: number, name: string}[]} [x.answers] Its answers to whether a turning point happened, oldest first
 * @param {(name: string, w: object) => boolean} [x.isAbout] Whether a name in a note is this what-if's person
 * @param {(w: object) => number} [x.stood] In how many replies after the turning point the person was in the scene
 * @returns {Map<string, string>} The ids that are on, each with where that comes from
 */
function activeWhatIfs(x) {
    const out = new Map();
    const off = new Set(x.off ?? []);
    const put = (id, from) => { if (!off.has(id) && !out.has(id)) out.set(id, from); };
    for (const id of x.on ?? []) put(id, 'you');
    for (const w of WHAT_IFS) {
        if (off.has(w.id) || out.has(w.id)) continue;
        if ((x.facts ?? []).some(line => saysSo(w, line, true))) { put(w.id, 'your facts'); continue; }
        if (saysSo(w, x.persona)) { put(w.id, 'your persona'); continue; }
        if (saysSo(w, x.setup)) { put(w.id, 'your first messages'); continue; }
        // The bot's word: its answer when it was asked, or what it noted by itself, whichever is later.
        const answers = (x.answers ?? []).filter(a => a.id === w.id);
        const last = answers.at(-1);
        const noted = (x.notes ?? []).filter(n => x.isAbout?.(n.name, w) && noteSays(w, n.text) && (n.place === null || n.place >= w.from)).at(-1);
        if (last && !last.yes && (!w.needs || new Set(answers.filter(a => !a.yes).map(a => a.name)).size >= w.needs || new RegExp(`^(?:${w.who})$`, 'u').test(last.name))) { put(w.id, 'the bot\'s answer'); continue; }
        if (noted && !(last?.yes && last.at > noted.at)) { put(w.id, 'the bot\'s note'); continue; }
        if (last?.yes) continue;
        if (w.dead && (x.stood?.(w) ?? 0) >= STANDS_THERE) put(w.id, 'the scenes so far');
    }
    for (const id of x.declared ?? []) put(id, 'the bot');
    return out;
}

return { WHATIF_DEFAULTS, WHAT_IFS, BY_ID, BRANCHES, saysSo, coveredBy, noteSays, whatIfsOf, mergeWords, together, allowed, alsoIn, titleThen, applyEdits, activeWhatIfs };
})();

// ---- lib/core.js ----
const __mha_core = (() => {
const { BY_ID, allowed, applyEdits, titleThen, whatIfsOf } = __mha_whatif;
/**
 * MHA - Helper Bot Extension — selection core.
 *
 * Pure logic with no SillyTavern, DOM or network dependencies, so it can be unit-tested in Node.
 *
 * The story lorebook marks every entry with `extensions.mha_story` ({ id, era, kind, dossier: { chapter, title,
 * position, opens } }). This module reads the current era and scene from the bot's World State HUD and routing
 * comment, then ranks that era's entries against the recent conversation and picks the few that describe what is
 * happening now.
 */


const DEFAULT_SETTINGS = Object.freeze({
    enabled: true,
    maxScenes: 5,
    sensitivity: 'high',
    readDepth: 4,
    neighbourEras: true,
    lookahead: 0,
    maxSceneChars: 9000,
    notify: false,
    // SillyTavern stops adding lorebook entries once its own budget is full (World Info, "Context %") and says
    // nothing. With this on, the entries chosen here are marked to load regardless, so a full scene is not cut.
    pastBudget: true,
    // Scene menu: the bot is shown a short list of canon scenes and names the one in play in its routing comment.
    sceneMenu: true,
    menuNext: 3,
    menuOthers: 4,
    menuDepth: 1,
    chosenLookahead: 1,
    // Chapter guard: a scene found by wording stays out while it lies more than this many chapters past the
    // furthest chapter the bot has named in the current era. It needs the scene menu, which is how the bot names.
    holdAhead: true,
    aheadChapters: 1,
    // A loaded scene whose people are not in the current scene, and which is somewhere else, is sent with a line
    // saying so (see sceneIsElsewhere).
    markElsewhere: true,
    // The book's page on who knows which secret is sent, cut to the current period, when a secret is in play.
    disclosures: true,
    // When the player asks for a time skip, or the last reply made one, the menu shows the periods that follow.
    skipHint: true,
    // In a story of its own (the bot named no scene two replies in a row): when a scene of the following period
    // matches the moment well enough to be loaded, or the player's newest message points at one, the menu shows
    // that period's matching scenes and says how to move the story on to it.
    leadOnMatch: true,
    // A story of its own names no scenes, so the chapter guard has nothing to go by. With this on its place in
    // the period is then taken from the scene that matches the moment best, not from the period's first chapter.
    guardFromMatch: true,
    // A story that followed the book and then left the chapter it was in answers the menu with Scene=none. With
    // this on, once the last scene named lies near the end of its chapter, it is moved on to the later chapter the
    // best matches agree on (see stalledAt).
    moveOnStall: true,
    // Scenes the bot has already named in this chat are not offered again, and the menu says what has been played.
    playedScenes: true,
});

/** Thresholds a scene has to clear before it is injected. */
const SENSITIVITY = Object.freeze({
    strict: { minScore: 35, minCoverage: 0.42, minNames: 3, minAnchors: 0.75, relative: 0.60, lineCoverage: 0.85, lineNames: 2 },
    balanced: { minScore: 20, minCoverage: 0.30, minNames: 2, minAnchors: 0.55, relative: 0.45, lineCoverage: 0.70, lineNames: 2 },
    // The default. The loosest thresholds that still injected nothing on the off-canon turns of the test chats.
    high: { minScore: 12, minCoverage: 0.22, minNames: 2, minAnchors: 0.55, relative: 0.40, lineCoverage: 0.60, lineNames: 1 },
    loose: { minScore: 10, minCoverage: 0.20, minNames: 1, minAnchors: 0.40, relative: 0.35, lineCoverage: 0.55, lineNames: 1 },
});

/** Scenes from the same chapter as the best match are preferred, so the picks describe one coherent situation. */
const SAME_CHAPTER_BONUS = 1.2;

/** How far a neighbouring era's scene must outscore the labelled era's best before it is used. */
const NEIGHBOUR_MARGIN = 1.15;

/** How much a scene's score rises when it contains the HUD's own description of the moment. */
const LINE_BOOST = 1.0;

/** A scene the bot chose stays loaded for this many of its replies when a later reply has no routing comment. */
const CHOICE_MAX_AGE = 2;

/**
 * Once the bot has said which scene is in play, later beats of that chapter stay out until the story reaches
 * them, unless the conversation matches one of them this much better than it matches the chosen scene.
 */
const AHEAD_MARGIN = 1.25;

/**
 * The beat that follows the bot's scene in the book is loaded with it, so the story can move on. In a chapter
 * that cuts between several places the next beat can be somewhere else entirely ("Giran discovers he survived
 * the fall" after a street scene with Spinner). It is left out when the conversation shares this little of its
 * wording and names none of its people.
 */
const NEXT_MIN_COVERAGE = 0.10;

// ---------------------------------------------------------------------------------------------------------------
// Text handling
// ---------------------------------------------------------------------------------------------------------------

/** Multi-word names collapsed into one token so that "All Might" does not vanish as two stop words. */
const PHRASES = [
    [/\ball[\s-]+for[\s-]+one\b/g, ' allforone '],
    [/\bone[\s-]+for[\s-]+all\b/g, ' oneforall '],
    [/\ball[\s-]+might\b/g, ' allmight '],
    [/\beraser[\s-]*head\b/g, ' aizawa '],
    [/\bpresent[\s-]+mic\b/g, ' presentmic '],
    [/\bbest[\s-]+jeanist\b/g, ' jeanist '],
    [/\bgang[\s-]+orca\b/g, ' gangorca '],
    [/\brecovery[\s-]+girl\b/g, ' recoverygirl '],
    [/\b(?:mt\.?|mount)[\s-]+lady\b/g, ' mtlady '],
    [/\bsir[\s-]+nighteye\b/g, ' nighteye '],
    [/\bfat[\s-]*gum\b/g, ' fatgum '],
    [/\bgran[\s-]+torino\b/g, ' torino '],
    [/\bstar[\s-]+(?:and|&)[\s-]+stripe\b/g, ' starstripe '],
    [/\bdark[\s-]+shadow\b/g, ' darkshadow '],
    [/\bhigh[\s-]+end\b/g, ' highend '],
    [/\blady[\s-]+nagant\b/g, ' nagant '],
    [/\bre[\s-]?destro\b/g, ' redestro '],
    [/\bmr\.?[\s-]+compress\b/g, ' compress '],
    [/\bgentle[\s-]+criminal\b/g, ' gentle '],
    [/\bla[\s-]+brava\b/g, ' labrava '],
    [/\bedge[\s-]?shot\b/g, ' edgeshot '],
    [/\bkamui[\s-]+woods\b/g, ' kamui '],
    [/\bheights[\s-]+alliance\b/g, ' heightsalliance '],
    [/\bground[\s-]+(alpha|beta|gamma|omega)\b/g, ' ground$1 '],
    [/\bsports[\s-]+festival\b/g, ' sportsfestival '],
    [/\bu\.?s\.?j\b\.?/g, ' usj '],
    [/\b(?:class[\s-]+)?1[\s-]?a\b/g, ' class1a '],
    [/\b(?:class[\s-]+)?1[\s-]?b\b/g, ' class1b '],
];

/** Alternate names for the same person, mapped onto one token on both sides of the comparison. */
const ALIASES = {
    deku: 'izuku', midoriya: 'izuku',
    kacchan: 'bakugo', katsuki: 'bakugo', bakugou: 'bakugo', dynamight: 'bakugo',
    uraraka: 'ochaco', ochako: 'ochaco', uravity: 'ochaco',
    tenya: 'iida',
    tsuyu: 'asui', froppy: 'asui',
    shota: 'aizawa', shouta: 'aizawa',
    toshinori: 'allmight', yagi: 'allmight',
    tomura: 'shigaraki', tenko: 'shigaraki',
    jin: 'twice', bubaigawara: 'twice',
    himiko: 'toga',
    enji: 'endeavor', endeavour: 'endeavor',
    keigo: 'hawks',
    atsuhiro: 'compress', sako: 'compress',
    iguchi: 'spinner', shuichi: 'spinner',
    chisaki: 'overhaul',
    togata: 'mirio', lemillion: 'mirio',
    amajiki: 'tamaki', suneater: 'tamaki',
    hado: 'nejire',
    eijiro: 'kirishima', denki: 'kaminari', kyoka: 'jiro', momo: 'yaoyorozu',
    fumikage: 'tokoyami', mezo: 'shoji', hanta: 'sero', mina: 'ashido', yuga: 'aoyama',
    toru: 'hagakure', minoru: 'mineta', mashirao: 'ojiro',
    hitoshi: 'shinso', shinsou: 'shinso',
    neito: 'monoma', itsuka: 'kendo', yoarashi: 'inasa', utsushimi: 'camie',
    naomasa: 'tsukauchi', usagiyama: 'mirko', rumi: 'mirko',
    todoroki: 'shoto', shouto: 'shoto',
    toya: 'dabi', touya: 'dabi',
    nighteye: 'nighteye', sasaki: 'nighteye',
    taishiro: 'fatgum', toyomitsu: 'fatgum',
    yokumiru: 'mera',
    cathleen: 'starstripe', bate: 'starstripe',
};

const STOP = new Set(`a about above after again against all also although always am among an and another any anyone
anything are aren around as at away back be became because become been before behind being below beside between
both but by came can cannot come comes could couldn did didn do does doesn doing don done down during each either
else even ever every everyone everything few for from further get gets getting go goes going gone got had hadn has
hasn have haven having he her here hers herself him himself his how however i if in into is isn it its itself just
keep keeps kept know knows let like made make makes many may maybe me might more most much must my myself near need
never no nor not nothing now of off often on once one only onto or other others our ours ourselves out over own
rather really same say says said see seen seem seems she should shouldn since so some someone something still such
take takes taken than that the their theirs them themselves then there these they thing things this those though
through thus to too took toward towards under until up upon us very want wants was wasn way we well went were weren
what when where whether which while who whom whose why will with within without won would wouldn yet you your yours
yourself already able across actually almost along anyway around became being cant couldnt didnt doesnt dont hadnt
hasnt havent isnt shouldnt thats theres theyre wasnt werent wont wouldnt youre ive youve weve theyve hes shes its
mha scene state world time season location affiliation quirk condition cast`.split(/\s+/));

function stem(w) {
    if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
    else if (w.length > 4 && w.endsWith('sses')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1);
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    if (w.length > 4 && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(?:ll|ss|ff|zz)$/.test(w)) w = w.slice(0, -1);
    if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
    return w;
}

/**
 * Splits text into comparable terms: lower-cased, names unified, stop words dropped, lightly stemmed.
 * @param {string} text
 * @returns {string[]}
 */
function tokenize(text) {
    return analyse(text).map(x => x.t);
}

const PHRASES_ANY_CASE = PHRASES.map(([re, rep]) => [new RegExp(re.source, 'gi'), rep]);
/** How the tokenizer's own compound tokens are shown to the player. */
const TOKEN_LABELS = {
    allforone: 'All For One', oneforall: 'One For All', allmight: 'All Might', presentmic: 'Present Mic', jeanist: 'Best Jeanist',
    gangorca: 'Gang Orca', recoverygirl: 'Recovery Girl', mtlady: 'Mt. Lady', torino: 'Gran Torino', starstripe: 'Star and Stripe',
    darkshadow: 'Dark Shadow', highend: 'High-End', nagant: 'Lady Nagant', redestro: 'Re-Destro', labrava: 'La Brava',
    heightsalliance: 'Heights Alliance', sportsfestival: 'Sports Festival', usj: 'U.S.J.', class1a: 'Class 1-A', class1b: 'Class 1-B',
    groundalpha: 'Ground Alpha', groundbeta: 'Ground Beta', groundgamma: 'Ground Gamma', groundomega: 'Ground Omega',
};
const TOKEN_LABEL_VALUES = new Set([
    ...Object.values(TOKEN_LABELS),
    ...Object.values(ALIASES).map(name => TOKEN_LABELS[name] ?? name[0].toUpperCase() + name.slice(1)),
]);
const WORD = /[A-Za-z0-9]+/g;
const MARKED_LETTERS = /[\u00c0-\u024f\u1e00-\u1eff]/g;
/**
 * The text with plain letters: "Kyōka Jirō" is Kyoka Jiro, "Café" is Cafe and "Pop☆Step" is Pop Step. The books write
 * most names plain, players and bots do not always. Used wherever the chat is compared with the books, on both sides;
 * nothing that is sent goes through it. Every letter stays one letter, so places in the text stay where they are.
 */
function plainLetters(text) {
    const s = String(text ?? '');
    if (!/[\u00c0-\u024f\u0300-\u036f\u1e00-\u1eff☆★]/.test(s)) return s;
    return s.replace(/([A-Za-z])[\u0300-\u036f]+/g, '$1').replace(MARKED_LETTERS, c => c.normalize('NFD')[0]).replace(/[☆★]/g, ' ');
}
const SENTENCE_BREAK = /[.!?:;\n[\]()|—]|--/;

/** Names the tokenizer produces itself; these always count as proper nouns. */
const ALWAYS_PROPER = new Set([
    ...Object.values(ALIASES),
    'allforone', 'oneforall', 'allmight', 'presentmic', 'jeanist', 'gangorca', 'recoverygirl', 'mtlady', 'torino',
    'darkshadow', 'highend', 'nagant', 'redestro', 'labrava', 'edgeshot', 'kamui', 'heightsalliance', 'sportsfestival',
    'usj', 'class1a', 'class1b', 'groundalpha', 'groundbeta', 'groundgamma', 'groundomega',
].map(stem));

/**
 * Tokenizes while remembering how each word was written, so the index can tell names from ordinary vocabulary.
 * @param {string} text
 * @returns {{t: string, cap: boolean, low: boolean, word: string}[]} `cap`: capitalised in mid-sentence; `low`: written in
 * lower case; `word`: a readable form for the status panel
 */
function analyse(text) {
    let s = plainLetters(text).replace(/[‘’`]/g, '\'');
    for (const [re, rep] of PHRASES_ANY_CASE) s = s.replace(re, rep);
    s = s.replace(/'s\b/gi, ' ').replace(/(\w)'(\w)/g, '$1$2');
    const out = [];
    let prevEnd = 0;
    let first = true;
    let m;
    WORD.lastIndex = 0;
    while ((m = WORD.exec(s)) !== null) {
        const raw = m[0];
        const initial = first || SENTENCE_BREAK.test(s.slice(prevEnd, m.index));
        prevEnd = m.index + raw.length;
        first = false;
        const lower = raw.toLowerCase();
        if (lower.length < 3 || STOP.has(lower) || /^\d+$/.test(lower)) continue;
        const t = stem(ALIASES[lower] ?? lower);
        if (t.length < 3 || STOP.has(t)) continue;
        const capitalised = raw[0] !== lower[0] && raw !== raw.toUpperCase();
        const canonical = ALIASES[lower] ?? lower;
        const word = TOKEN_LABELS[canonical] ?? (ALIASES[lower] ? canonical[0].toUpperCase() + canonical.slice(1) : raw);
        out.push({ t, cap: capitalised && !initial, low: raw === lower, word });
    }
    return out;
}

/**
 * What stands for this world however it is written: the title in its usual spellings and slips ("my-hero-academia" as a
 * tag, "Hero Academy"), the places, and names no other story is likely to have. The first few are found inside longer
 * words too ("KatsukiBakugo", "the Todorokis", "Bakugos Schwester").
 */
const RE_THIS_WORLD = /hero[\s_-]*ac+ad[aei]m|boku[\s_-]*no[\s_-]*hero|izuku|midoriya|bakugo|todoroki|uraraka|ochac?[ck]o|shigaraki|yaoyorozu|(?<![a-z])(?:(?:mha|bnha)(?:rpg|rp|ocs?|au|verse)?|my hero (?:rpg?|roleplay|ocs?|fic|au)|shiketsu|ketsubutsu|heights alliance|hero licen[sc]e|humarise|otheon|lemillion|suneater|chargebolt|kamui woods|wild wild pussycats|froppy|tentacole|musutafu|naruhata|quirkless|plus ultra|class[ -]?1-?[ab]|u\.a\. (?:high|academy)|ua (?:high|academy|students?|school|campus|teachers?|dorms?|entrance)|yuu?ei|hero(?:ics)? course|pro[- ]heroe?s?|league of villains|(?:paranormal|meta) liberation|hassaikai|nomu|kacchan|aizawa|eraser ?head|present mic|toshinori|tokoyami|kirishima|kaminari|ashido|mineta|jirou? kyouka|kyouka jirou?|kyoka jiro|tsuyu asui|asui tsuyu|tenya iida|iida tenya|mirio|togata|amajiki|nejire|shinsou?|monoma|tetsutetsu|himiko toga|toga himiko|dabi|kurogiri|gigantomachia|re-destro|bubaigawara|kai chisaki|chisaki kai|usagiyama|mirko|jeanist|edgeshot|nighteye|fat ?gum|gang orca|nezu|star and stripe|lady nagant|gran torino|m(?:oun)?t\.? lady|recovery girl|vlad king|cementoss|knuckleduster|haimawari|uravity|dynamight|all-?might)s?(?![a-z])/i;
/** The title and the best-known names in other scripts and languages. */
const RE_THIS_WORLD_ABROAD = /ヒーローアカデミア|ヒロアカ|雄英|緑谷|爆豪|轟焦凍|麗日お茶子|死柄木|オールマイト|히어로\s*아카데미아|나히아|미도리야|바쿠고|토도로키|시가라키|올마이트|英雄[学學]院|[绿綠]谷出久|геройск\S+\s+академ|геройськ\S+\s+академ|академи\S+\s+геро[еї]в|мидори[яеию]|мідорі[яї]|бакуго|изуку|ізуку|тодороки|шигараки|урарака|academia de hero[ei]s/i;
/** Names that do only as they are written here: "all might be lost" is not All Might, hawks circle, and Zelda has a Deku Tree. */
const RE_THIS_WORLD_AS_WRITTEN = /(?<![A-Za-z]|[A-Za-z]\.)U\.A\b(?!\.?[A-Z]\b)|\bRed Riot\b|\bEarphone Jack\b|\bAll Might\b|\bALL MIGHT\b(?! (?:BE|HAVE|AS)\b)/;
/** Names that may turn up elsewhere too, but hardly do: in 202 chats with other bots a "UA" stood in none and one of these names in three. */
const RE_THIS_WORLD_LIKELY = /\bOne [Ff]or All\b|\bAll [Ff]or One\b|\bHawks\b(?! (?:circle|circled|fly|flew|soar|soared|wheel|wheeled|glide|hunt|nest|scream|above|over|and|are|were|have)\b)|\b(?:Deku|DEKU)\b(?! (?:Tree|Shield|Nut|Stick|Baba|Scrub|Link|Leaf|Mask|Palace|Princess|Sprout)s?\b)|\bEndeavor\b(?! (?:to|of)\b)|(?<![A-Za-z'’])[a-z]+ Endeavors\b(?! (?:to|of)\b)|\bEndeavors (?!(?:to|of|and|or|in|with|for|are|were|have|include|such|that|which|as|at|on|like|will|can)\b)[A-Za-z]|\bSymbol of Peace\b|\bIngenium\b|\bCreati\b|\bToga\b[\s\S]{0,200}\b(?:blood|knife|knives|villains?|League)\b|\bkatsuki\b|\bdeku\b(?! (?:tree|shield|nut|stick|baba|scrub|link|leaf|mask|palace|princess|sprout)s?\b)|(?<!\b(?:we|you|they|it|that|this|these|those) )\ball might(?:['’]?s)?\b(?!\s+(?!(?:is|was|has|and|when|who|in|at|on|to|from|with|(?!as\b|always\b|sometimes\b|perhaps\b)[a-z]+[^s\W]s)\b)[a-z])|(?<!, ?)\bUA\b(?![- ]?\d)|\b(?:at|to|into|in|inside|outside|from|for|of|enter|attend) (?:ua|u\.a)\b(?![-@\d]|\.\w)|\b(?:himiko|kyou?ka|iida|hagakure|ojiro|natsuo|fuyumi|tou?ya|hatsume|shou?to|tomura|eijirou?|tsuyu|denki|fumikage|mashirao|keigo)(?:['’]?s)?\b|\b(?:Izuku|Ochac?[ck]o|Himiko|Momo|Kyou?ka|Hanta|Sero|Iida|Hagakure|Ojiro|Shou?ji|Koda|Natsuo|Fuyumi|Tou?ya|Itsuka|Setsuna|Ibara|Tamaki|Hatsume|Hosu|Katsuki|Shou?to|Tomura|Eijirou?|Tsuyu|Denki|Fumikage|Tenya|Mashirao|Keigo)\b/;
/**
 * "Quirk": the word for a power here. In those 202 chats the singular stood in none; what is left out is what a face does
 * ("a quirk of his lips", "her brows quirk up"). "Quirks" heads many a list of habits, so it counts beside heroes or villains,
 * as a name in the middle of a sentence ("in a world with Quirks") or where it is said to be a power.
 */
const RE_QUIRK = /(?<!\b(?:lips?|mouth|brows?|eyebrows?|smile) )\bquirk\b(?! of (?:his|her|their|my|your|the|an?) (?:lips?|mouth|brows?|eyebrows?)\b)(?! (?:up|upwards?|an? (?:eye)?brow)\b)/i;
const HABITS = '\\b(?:Personality|Character|Behaviou?r(?:al|s)?|Speech|Physical|Habits?|Traits?|Mannerisms?|Flaws?|Likes|Dislikes|Hobb(?:y|ies)|Accent|Tics|Kinks?|Peeves|Facts|Preferences|Appearance|Unique|Little|Weird|Odd|Cute|Funny|Strange|Endearing|Notable|Random|Minor)\\b';
/** "Quirks" as a name inside a sentence ("Without Quirks, you are nobody"), not in a heading about habits ("Personality Quirks and Habits"). */
const RE_QUIRKS_NAMED = new RegExp('[a-z,%] ["“]?Quirks\\b(?!["”*]*\\s*(?:[:=([\\n–—-]|$))(?<!' + HABITS + '[^.:\\n]{0,40}Quirks)(?![^.:\\n]{0,40}' + HABITS + ')');
const HERO_WORLD = String.raw`\b(?:heroes|villains?|pro[- ]?hero|hero (?:agency|school|student|training|society)|(?:number|no\.?) ?(?:one|1) hero|sidekick)\b`;
const RE_QUIRKS = new RegExp(String.raw`\bquirks\b(?! (?:up|an? |his|her|their)\b)[\s\S]{0,150}${HERO_WORLD}|${HERO_WORLD}[\s\S]{0,150}\bquirks\b|\bborn with (?:\w+ )?quirks\b|\b(?:powers?|abilit(?:y|ies))\b,? (?:\w+ )?(?:called|known as|named) [\"“']?quirks\b`, 'i');
/** Each of these alone is found in other stories as well; two different ones together are a sign. */
const WEAK_SIGNS = /\b(?:Toga|Overhaul|Endeavor|Eri|Hero Killer|(?<=[a-z,] )(?:Twice|Stain))\b/g;
/**
 * Whether a text shows that a story is set in My Hero Academia. Generous on purpose: taking another chat for one of
 * this world only leaves things as they were, while the reverse would keep the books out of a story that needs them.
 * @param {string} text
 * @param {boolean} [clearOnly] Only the title and names no other story has: for looking through a whole long chat, where
 *   a single "Hawks" somewhere would otherwise decide
 */
function showsThisWorld(text, clearOnly = false) {
    const s = plainLetters(String(text ?? '').normalize('NFC'));
    if (RE_THIS_WORLD.test(s) || RE_THIS_WORLD_ABROAD.test(s) || RE_THIS_WORLD_AS_WRITTEN.test(s)) return true;
    if (clearOnly) return false;
    return RE_THIS_WORLD_LIKELY.test(s) || RE_QUIRKS_NAMED.test(s) || RE_QUIRK.test(s) || RE_QUIRKS.test(s) || new Set(s.match(WEAK_SIGNS) ?? []).size > 1;
}

/** Words hardly any English text of some length does without, and hardly any other language has. */
const ENGLISH = new Set(('the and of with you your yours his her hers my that these those this are for she it its they them their from have what which who whose when where how why here there not but him our some would could should were being very too much many more never always about because'
    + ' into onto out down off away around through toward towards behind near then than until while though again soon already almost maybe only please thanks ll didn doesn wasn isn aren couldn wouldn shouldn wanna gonna gotta cant didnt ive idk'
    + ' does did goes going gone went gets getting got make makes making made takes took saw seen looking looked says said tell tells told asked know knows knew think thinks thought wants wanted need needs keep keeps kept gives finds found feels felt leaves sits sitting standing stood walk walks walking walked runs running turns turned holding opens opened wait waits waiting grabs pulls pushes try tries trying helps hear hears heard nod nods shrug shrugs sigh sighs laughs raise raises reaches watches wake wakes sleeps eats drinks buy buys draw draws throw throws picks talk talks writes'
    + ' something nothing anything everything someone anyone nobody everyone today tonight tomorrow yesterday morning evening hours weeks two three five seven eight early good').split(' '));
/** Small English words that other languages have too: two of them say English only where nothing says otherwise ("I go on."). */
const SMALL = new Set('i a an in on is to at up me no so as or if all go can be do am by us we he just will was has had get let one'.split(' '));
/** What a mere list is made of, where all of those may be missing: "Tall, dark hair. Quiet." One alone may be part of a hero's name in any language. */
const TRAITS = new Set(('hair haired eyes eyed year years old young tall short height weight likes loves hates dislikes works lives wears wearing plays carries speaks owns girl boy woman female guy kid kids friend friends brother sister mother father brown quiet shy smart funny lazy brave calm clumsy clothes glasses job he'
    + ' personality hobbies skills night day room house door money food coffee street town city car big small little cold hot loud dark black white blue green red grey gray tired happy nice great open run start stop play drink hands head face voice').split(' '));
/**
 * Little words of other languages, and what a description there is made of ("Haare: braun"), for a text too short to go by
 * missing English ones: "When I was a child, Manami lived next door", "Pirate. Eyepatch. Parrot named Biscuit. Loud."
 */
const ABROAD = new Set(('ich und ist der das ein eine mit nicht sie je suis est les une dans mon mes et soy los una quiero ser es que como con eu sou uma com quero meu minha é io sono il che di mio jestem jest się nie moja chcę moje je být ik een het mijn wil jag är och min vill minun olen ja haluan én lenni ben bir ve aku saya dan yang ingin tôi là muốn și vreau să ako ang sa'
    + ' jahre haare haar augen eigenart klasse ans nom taille caractère cheveux yeux fille años edad nombre pelo cabello ojos anos idade nome cabelo olhos anni capelli occhi ragazza lat wiek oczy klasa jaar leeftijd naam ogen meisje år namn navn hår ögon klass nimi ikä hiukset haj szem vlasy oči yaş saç göz tahun nama umur usia rambut kelas nume ani ochi godina kosa oči').split(' '));
/**
 * Whether a text is plainly not in English. The names of this world are written in many ways then ("Академия героев",
 * "sa particularité"), and whether they are missing cannot be told.
 * @param {string} text
 * @param {boolean} [short] For a few words, or a persona that may be a mere list of them: asks for two of another language
 */
function isNotEnglish(text, short = false) {
    const s = stripMarkup(String(text ?? '').slice(0, 60000)).normalize('NFC');
    const written = s.match(/\p{L}+/gu) ?? [], words = written.map(w => w.toLowerCase());
    const letters = words.join('');
    if (letters.replace(/\p{Script=Latin}/gu, '').length * 4 > letters.length) return true;
    if (words.filter(w => ENGLISH.has(w)).length >= words.length * 0.04) return false;
    // A letter English does not have counts in small letters only: Zoë and Kyōko are names.
    const abroad = words.filter((w, i) => ABROAD.has(w) || (/[^a-z]/.test(w) && /^\p{Ll}/u.test(written[i])));
    if (short) return new Set(abroad).size > 1;
    if (words.length < 8 || (!abroad.length && new Set(words.filter(w => SMALL.has(w))).size > 1)) return false;
    // An English list of traits, unless there is more of another language in it than of English.
    const traits = words.filter(w => TRAITS.has(w));
    return new Set(traits).size < 2 || abroad.length >= traits.length;
}

/** Whether a player has said too little yet to go by its language: "Hello!" */
const isFewWords = text => (stripMarkup(text).match(/\p{L}+/gu) ?? []).length < 8;

/**
 * Whether so little has been said, on the card and in the chat, that a missing sign means nothing. "i wake up late for my
 * first day" to a card of two lines may be any world. In 163 chats with other bots there were 7,800 characters or more to go by
 * at the first message already.
 * @param {string[]} texts
 */
function isTooLittle(texts) {
    let said = 0;
    return !texts.some(x => (said += stripMarkup(x).length) >= 4000);
}
/** Goes in front of the note as long as that is so. A model that takes it for granted would write the MHA_CURRENT comment, and the chat would count as one of this world for good. */
const NOT_SURE_NOTE = '[Nothing here says yet that this story is set in My Hero Academia. If it is set in another world, or in the ordinary one, leave the pages on My Hero Academia and the rest of this note aside, and write no MHA_CURRENT comment.]';

/** Removes trackers, comments, tags and code so only narration and dialogue are compared. */
function stripMarkup(text) {
    return String(text ?? '')
        .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
        .replace(/<(Blocks|World_State|World_Update|Notebook|Notebook_Update|turn_notes|think|thinking|details)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
        .replace(/```[\s\S]*?(?:```|$)/g, ' ')
        .replace(/<[^>\n]{1,200}>/g, ' ')
        .replace(/https?:\/\/\S+/g, ' ');
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the current state out of the chat
// ---------------------------------------------------------------------------------------------------------------

const ERA_TOKEN = String.raw`MHA[- ]?(?:(?:FILM|VIG[- ]?FB|VIG)[- ]?)?\d{1,3}(?![\w])`;
const RE_ERA_PARTS = /MHA[- ]?(?:(FILM|VIG[- ]?FB|VIG)[- ]?)?(\d{1,3})(?![\w])/i;
const RE_CURRENT = new RegExp(String.raw`<!--\s*MHA_CURRENT\s+(${ERA_TOKEN})([^>]*?)-->`, 'gi');
const RE_BRANCHES = /<!--\s*MHA_BRANCHES:\s*([A-Z_ \t]+?)\s*-->/gi;
const RE_FILM_RETURN = new RegExp(String.raw`FILM_RETURN:\s*(${ERA_TOKEN})`, 'i');
const RE_RETURN_CMD = /\b(?:return\s+from\s+(?:the\s+|this\s+)?(?:film|movie|flashback)|cut\s+to\s+the\s+saved\s+main\s+scene)\b/i;
const RE_USER_STAGE = new RegExp(
    String.raw`(?:\bset\s+(?:the\s+)?stage(?:\s+to)?|\bstart\s+(?:at|in|from)|\bcurrent\s+era\s*:|\bMHA_Start_Handler\b[^\n]{0,200}?)[\s:]*(${ERA_TOKEN})`
    + String.raw`|^[ \t]*(?:#{1,3}[ \t]*)?(${ERA_TOKEN})[ \t]*$`, 'im');
/** A note after a name in Cast that puts the person at the other end of a phone, a chat or a radio. */
/** A note after a name in Cast that says the person is not there in the flesh. */
const RE_NOT_THERE = /\b(?:vision|echo\w*|ghost|spirit|vestige|memor\w+|flashback|dream\w*|nightmare|hallucinat\w*|imagin\w*|illusion|apparition|photo\w*|picture|statue|graves?|body|corpse|remains|dead|deceased|absent|mentioned|off-?screen|double|clone|cop(?:y|ies)|impersonat\w*|disguise\w*|transformed|news|TV|broadcast)\b/i;
/** Whether someone listed in Cast ("Magne (vision)") is there in person. */
const isThere = label => !((/\([^)]*\)?/.exec(String(label ?? '')) ?? [''])[0].match(RE_NOT_THERE) || (/\([^)]*\)?/.exec(String(label ?? '')) ?? [''])[0].match(RE_REMOTE_NOTE));
const RE_REMOTE_NOTE = /\b(?:phone|call(?:ing)?|text(?:s|ing)?|messag\w*|chat|DMs?|online|radio|comms?|earpiece|video|voice(?:mail)?|remote(?:ly)?)\b/i;
const RE_HUD_HEAD = /#{2,4}[ \t]*WORLD[ \t]+STATE[ \t]*#{0,4}/i;
const RE_HUD_FIELD = /^\s*\*{0,2}(Time|Season|Location|Affiliation|Quirk|Scene|Stage|Condition)\*{0,2}\s*:\s*\*{0,2}\s*(.*?)\s*$/i;

/**
 * Normalises any spelling of an era code ("mha 5", "MHA-FILM-1", "MHA VIG FB 02") to the lorebook's form.
 * @param {string} raw
 * @returns {string|null}
 */
function normalizeEra(raw) {
    const m = RE_ERA_PARTS.exec(String(raw ?? ''));
    if (!m) return null;
    const family = (m[1] ?? '').toUpperCase().replace(/[- ]/g, '');
    const n = String(Number(m[2])).padStart(2, '0');
    if (family === 'FILM') return `MHA-FILM-${n}`;
    if (family === 'VIGFB') return `MHA-VIG-FB-${n}`;
    if (family === 'VIG') return `MHA-VIG-${n}`;
    return `MHA-${n}`;
}

/**
 * Parses the World State HUD block at the top of a bot reply.
 * @param {string} mes
 * @returns {{ fields: Record<string,string>, end: number }|null} The fields and the offset where the prose starts
 */
function parseHud(mes) {
    const head = RE_HUD_HEAD.exec(mes);
    if (!head) return null;
    const afterHead = head.index + head[0].length;
    const rest = mes.slice(afterHead, afterHead + 3000);
    const divider = /^[ \t]*\*{3,}[ \t]*$/m.exec(rest);
    const block = divider ? rest.slice(0, divider.index) : rest.split(/\r?\n\s*\r?\n/)[0];
    const fields = {};
    for (const line of block.split(/\r?\n/)) {
        const m = RE_HUD_FIELD.exec(line);
        if (m) fields[m[1].toLowerCase()] = m[2];
    }
    if (!Object.keys(fields).length) return null;
    return { fields, end: afterHead + (divider ? divider.index + divider[0].length : block.length) };
}

function lastMatch(re, text) {
    re.lastIndex = 0;
    let m, last = null;
    while ((m = re.exec(text)) !== null) {
        last = m;
        if (m[0] === '') re.lastIndex++;
    }
    return last;
}

const pad2 = n => String(Number(n)).padStart(2, '0');
const RE_SCENE_FIELD = /(?:^|[|;,])\s*Scene\s*[=:]\s*([^;|>]*)/i;

/**
 * Reads the scene the bot named in its routing comment: `Scene=05.02` (chapter.position) or `Scene=none`.
 * @param {string} rest The routing comment after the era
 * @returns {{raw: string, code: string|null, none: boolean}|null} null when the comment has no Scene field
 */
function parseSceneChoice(rest) {
    const m = RE_SCENE_FIELD.exec(String(rest ?? ''));
    if (!m) return null;
    // The value ends at a comma or at "Cast:" when the bot left the semicolon out.
    const raw = m[1].split(/\bCast\s*:/i)[0].split(',')[0].trim();
    const code = /(\d{1,3})\s*[.:·]\s*(\d{1,2})(?!\d)/.exec(raw);
    if (code) return { raw, code: `${pad2(code[1])}.${pad2(code[2])}`, none: false };
    return { raw, code: null, none: /^(?:none|no|null|n\/?a|original|free\s*play|off[- ]?canon|[-—]*)$/i.test(raw) };
}

/**
 * Chapters from this number on are side stories: a visit from another school, a match against another agency. They
 * can be played or left out, and have no place in the order of the period. One comes up when the player asks for it or
 * the story reaches its place; from its first scene its own scenes follow, and after the last one the story goes on
 * where it had left off.
 * From `SHARED_FROM` up the number is the same in the whole book, and the side story can be played in several periods: a
 * Team-Up Mission has no fixed day. It is offered at its place in one of them, and in the others when asked for.
 */
const SIDE_FROM = 90;
const SHARED_FROM = 100;
const isSide = doc => doc.chapter >= SIDE_FROM;

/**
 * How far the bot has taken the story inside an era, read from every routing comment in the chat: the highest
 * chapter it has named with a Scene code. Scenes it named in other eras do not count, and a scene of a side story
 * says nothing about how far the period has got: it is the latest scene, never the furthest.
 * @param {{mes: string, is_user?: boolean}[]} messages The whole chat, hidden messages included, oldest first
 * @param {string|null} era The current era
 * @returns {{chapter: number, code: string|null, named: number, furthest: string|null, played: string[], latest: string|null, originals: number, streak: number, shared: number[]}|null}
 *   `furthest` is the code named in this era that lies furthest on in the book, `played` every code named in
 *   it in the order they were first named, `latest` the one named most recently, `originals` how many replies
 *   in this era answered the menu with no scene of the book, `streak` how many replies in a row up to the
 *   newest did so, whatever their era, `shared` the side stories without a fixed period that have been begun in any
 *   era. null when no routing comment in
 *   the chat has a Scene field, which means the bot is not using the scene menu and nothing can be said about
 *   progress
 */
function readProgress(messages, era) {
    let chapter = 0, code = null, named = 0, usesMenu = false, furthest = null, furthestAt = -1, latest = null, originals = 0, streak = 0;
    const played = [];
    const shared = new Set();
    for (const m of messages ?? []) {
        if (!m || m.is_user) continue;
        const mes = String(m.mes ?? '');
        if (!mes.includes('MHA_CURRENT')) continue;
        const current = lastMatch(RE_CURRENT, mes);
        const choice = current ? parseSceneChoice(current[2]) : null;
        if (!choice) continue;
        usesMenu = true;
        // How many replies in a row, up to the newest and whatever their era, named no scene of the book.
        streak = choice.code ? 0 : streak + 1;
        if (choice.code && Number(choice.code.split('.')[0]) >= SHARED_FROM) shared.add(Number(choice.code.split('.')[0]));
        if (normalizeEra(current[1]) !== era) continue;
        // A reply in this era that answered the menu with no scene of the book: Scene=none.
        if (!choice.code) {
            originals++;
            continue;
        }
        named++;
        if (!played.includes(choice.code)) played.push(choice.code);
        latest = choice.code;
        const [ch, pos] = choice.code.split('.').map(Number);
        if (ch >= SIDE_FROM) continue;
        if (ch * 100 + pos > furthestAt) {
            furthestAt = ch * 100 + pos;
            furthest = choice.code;
        }
        if (ch > chapter) {
            chapter = ch;
            code = choice.code;
        }
    }
    return usesMenu ? { chapter, code, named, furthest, played, latest, originals, streak, shared: [...shared] } : null;
}

/** How many changes are kept in front of the bot, and how long one may be. */
const CHANGES_LIMIT = Object.freeze({ lines: 30, chars: 220, player: 900 });
const RE_CHANGED = /\bChanged\s*[:=]\s*/gi;
const RE_HAPPENED = /\bHappened\s*[:=]\s*/gi;
const RE_PLAYER = /\bPlayer\s*[:=]\s*/i;
const RE_UNCHANGED = /^(?:back to (?:normal|canon)|as in canon|none|nothing|no change|cleared)\b[^a-z]*$/i;

/**
 * The "Changed" field of a routing comment: "Changed: Gran Torino (chest decayed, cannot fight), Victor (U.S.J.) (free)".
 * The last bracket behind a name is what is true of that person; brackets before it belong to the name.
 * @param {string} body What follows the era in the comment
 * @returns {{name: string, text: string}[]} `text` is empty for someone who is back to normal
 */
function parseChanged(body) {
    return readField(body, RE_CHANGED).map(x => ({ name: x.name, text: RE_UNCHANGED.test(x.text) ? '' : x.text }));
}

/**
 * The "Happened" field: the bot's answer to whether a turning point of canon took place in this story,
 * "Happened: Gran Torino (yes)" or "Happened: Gran Torino (no, he came away unhurt)".
 * @param {string} body What follows the era in the comment
 * @returns {{name: string, yes: boolean, text: string}[]}
 */
function parseHappened(body) {
    const out = [];
    for (const x of readField(body, RE_HAPPENED)) {
        const m = /^(yes|no|not?\b|it did(?: not|n[’']t)?|did(?: not|n[’']t) happen)\b[\s,.;:–—-]*(.*)$/i.exec(x.text);
        if (m) out.push({ name: x.name, yes: /^(?:yes|it did)$/i.test(m[1]), text: m[2].trim() });
    }
    return out;
}

/**
 * The "Player" field: whom the player plays, as the bot reads it from the persona, the chat and the player's facts,
 * "Player: Canon Name (what is different)", "Player: Izuku Midoriya (as in canon)" or
 * "Player: own character".
 * @param {string} body What follows the era in the comment
 * @returns {{name: string, text: string}|null} `text` is empty when nothing stands behind the name
 */
function parsePlayer(body) {
    const source = String(body ?? '');
    const start = RE_PLAYER.exec(source);
    if (!start) return null;
    // Up to the next field of the comment. The answer itself may hold semicolons, inside brackets or without any.
    let end = start.index + start[0].length, depth = 0;
    for (; end < source.length; end++) {
        if (source[end] === '(') depth++;
        else if (source[end] === ')') depth = Math.max(0, depth - 1);
        else if (source[end] === ';' && (!depth || !source.slice(end).includes(')')) && /^;\s*(?:(?:Cast|Changed|Happened|Scene)\s*[:=]|[^;,|=()]{2,80}=\s*[A-Z]{1,4}\d{2})/i.test(source.slice(end))) break;
    }
    const said = source.slice(start.index + start[0].length, end).replace(/\s*-{2,}\s*$/, '').replace(/\s+/g, ' ').replace(/[\s;,.]+$/, '').trim();
    // "Name (what is different)", or with a comma, a dash or a colon in place of the bracket.
    const m = /^([^(,;:–—]{2,}?)\s*(?:\((.*?)\)?|(?:[,;:–—]|\s-\s)\s*(.+))?$/.exec(said);
    return m ? { name: m[1].trim(), text: (m[2] ?? m[3] ?? '').trim().slice(0, CHANGES_LIMIT.player) } : null;
}

function readField(body, field) {
    const out = [];
    const source = String(body ?? '');
    for (const start of source.matchAll(field)) {
        let i = start.index + start[0].length;
        while (i < source.length) {
            const rest = source.slice(i);
            // The next field of the comment: Cast, another Changed, or somebody's state code.
            if (/^[\s;,|]*(?:Cast|Changed|Happened|Player|Scene)\s*[:=]/i.test(rest) || /^[\s;,|]*[^;,|=()]{2,80}=\s*[A-Z]{1,4}\d{2}/.test(rest)) break;
            const head = /^[\s;,|]*(?:and\s+)?([^;,|()]{2,60}?)\s*(?=\()/.exec(rest);
            if (!head) {
                // Written with a dash or a colon instead of brackets.
                const plain = /^[\s;,|]*([^;,|():–—]{2,60}?)\s*(?:\s[-–—]\s|[:=–—])\s*([^;|]{2,300})/.exec(rest);
                // Or as a sentence: "Gran Torino has a Decay wound over his chest".
                const sentence = plain ? null : /^[\s;,|]*((?:\p{Lu}[\p{L}\p{M}\p{N}_.'’☆★-]*|\/)(?:\s+(?:\p{Lu}[\p{L}\p{M}\p{N}_.'’☆★-]*|\/))*)\s+([a-z][^;|]{2,300})/u.exec(rest);
                const found = plain ?? sentence;
                if (found) out.push({ name: found[1].trim(), text: found[2].trim() });
                break;
            }
            let at = i + head[0].length;
            const groups = [];
            while (source[at] === '(') {
                let depth = 0, end = at;
                for (; end < source.length; end++) {
                    if (source[end] === '(') depth++;
                    else if (source[end] === ')' && --depth === 0) break;
                }
                groups.push(source.slice(at + 1, end).trim());
                at = end + 1;
                while (source[at] === ' ' && source.slice(at).trimStart()[0] === '(') at++;
            }
            const text = groups.pop() ?? '';
            out.push({ name: [head[1].trim(), ...groups.map(g => `(${g})`)].join(' '), text });
            i = at;
        }
    }
    return out.map(x => ({ name: x.name, text: x.text.replace(/\s+/g, ' ').trim().slice(0, CHANGES_LIMIT.chars) })).filter(x => /[a-z\u3040-\u9fff]/i.test(x.name));
}

/**
 * What this story has changed about people, as the bot has noted it over the whole chat, and every state code it has
 * ever given anyone. A later note about the same person replaces the earlier one (characters.js knows which names
 * are the same person). Both come from the messages themselves, so a deleted or swiped reply takes its note along.
 * @param {{mes: string, is_user?: boolean}[]} messages The whole chat, hidden messages included, oldest first
 * @returns {{notes: {name: string, text: string, era: string|null, at: number, given: {names: string[], code: string}[]}[], codes: {names: string[], code: string, era: string|null, first: number, last: number}[],
 *   answers: {name: string, yes: boolean, text: string, era: string|null, at: number}[], replies: {era: string|null, names: string[]}[]}}
 *   `replies` is every reply with its period and the people in it; `first` and `last` are the oldest and the newest message
 *   that give the code. `players` is whom the player plays (see parsePlayer), with the name the player wrote under then
 */
function readChanges(messages) {
    const notes = [], codes = [], seen = new Map(), answers = [], replies = [], players = [], declared = [];
    let speaker = null;
    (messages ?? []).forEach((m, i) => {
        if (m?.is_user) speaker = m.name ?? null;
        if (!m || m.is_user) return;
        const mes = String(m.mes ?? '');
        const current = mes.includes('MHA_CURRENT') ? lastMatch(RE_CURRENT, mes) : null;
        if (!current) return;
        const era = normalizeEra(current[1]), body = current[2] ?? '';
        const given = [];
        for (const part of body.split(/Cast:/i)[0].split(/[;,|]/)) {
            const c = /^\s*([^=]{2,80}?)\s*=\s*([A-Z]{1,4}\d{2}[A-Z]{0,5})\b/.exec(part);
            if (!c) continue;
            given.push({ names: c[1].split('/').map(x => x.trim()).filter(Boolean), code: c[2] });
            const before = seen.get(`${c[1]}|${c[2]}`);
            if (before) {
                before.last = i;
                continue;
            }
            const entry = { ...given.at(-1), era, first: i, last: i };
            seen.set(`${c[1]}|${c[2]}`, entry);
            codes.push(entry);
        }
        // The codes given in the same reply stay with the note: one that only spells out a power that came early
        // takes nobody off course.
        for (const note of parseChanged(body)) notes.push({ ...note, era, at: i, given });
        for (const answer of parseHappened(body)) answers.push({ ...answer, era, at: i });
        const player = parsePlayer(body);
        if (player) players.push({ ...player, era, at: i, speaker });
        const cast = (/Cast:\s*([^;>]*)/i.exec(body)?.[1] ?? '').split(/,(?![^(]*\))/).map(x => x.trim()).filter(Boolean);
        // `there` is who stands in the scene in person: someone canon has dead by now, reply after reply, is alive here.
        replies.push({ era, names: [...cast.flatMap(x => [x, x.replace(/\s*\([^)]*\)/g, '')]), ...given.flatMap(g => g.names)], there: cast.filter(isThere).map(x => x.replace(/\s*\([^)]*\)/g, '')) });
        const branches = mes.includes('MHA_BRANCHES') ? lastMatch(RE_BRANCHES, mes) : null;
        if (branches) declared.push({ at: replies.length, codes: branches[1].split(/\s+/).filter(Boolean) });
    });
    return { notes, codes, answers, replies, players, declared: [...new Set(declared.filter(x => x.at > replies.length - DECLARED_FOR).flatMap(x => x.codes))] };
}

/** A branch the bot has declared holds for this many of its replies, so that one reply without the comment changes nothing. */
const DECLARED_FOR = 10;

/**
 * Every reply of the bot, oldest first, with the period and the scene its routing comment names: the clock of the
 * other fronts of a battle (see fronts.js). A reply with no routing comment has `era` null; one that names no scene
 * of the book has `code` null.
 * @param {{mes: string, is_user?: boolean}[]} messages The whole chat, hidden messages included, oldest first
 * @returns {{era: string|null, code: string|null}[]}
 */
function sceneTrail(messages) {
    const trail = [];
    for (const m of messages ?? []) {
        if (!m || m.is_user) continue;
        const mes = String(m.mes ?? '');
        const current = mes.includes('MHA_CURRENT') ? lastMatch(RE_CURRENT, mes) : null;
        const choice = current ? parseSceneChoice(current[2]) : null;
        trail.push({ era: current ? normalizeEra(current[1]) : null, code: choice?.code ?? null });
    }
    return trail;
}

function splitSceneLine(value) {
    let v = String(value ?? '').replace(/\*+/g, '').trim();
    const eraMatch = new RegExp(`^(${ERA_TOKEN})`, 'i').exec(v);
    const era = eraMatch ? normalizeEra(eraMatch[1]) : null;
    if (eraMatch) v = v.slice(eraMatch[0].length).replace(/^[\s—–:-]+/, '');
    const bar = v.indexOf('|');
    const title = (bar >= 0 ? v.slice(0, bar) : v).trim();
    const beat = bar >= 0 ? v.slice(bar + 1).trim() : '';
    return { era, title, beat };
}

const RECENCY = [1.0, 0.9, 0.5, 0.4, 0.3, 0.25, 0.2, 0.2, 0.15, 0.15];

/** How many messages back the latest reply with a HUD or a routing comment is looked for. */
const HUD_BACK = 40;

/**
 * Works out where the story currently is from the visible chat.
 * @param {{mes: string, is_user?: boolean}[]} messages Visible messages, oldest first
 * @param {{readDepth?: number}} [options]
 */
function readState(messages, { readDepth = DEFAULT_SETTINGS.readDepth } = {}) {
    const state = {
        era: null, eraSource: 'none',
        sceneTitle: '', beat: '', location: '',
        /** The HUD's Affiliation line: the player's own organisation and rank. */
        affiliation: '',
        /** The HUD's Time line, and that of the bot's reply before it with the era it carried: for time skips. */
        time: '', prevTime: '', prevEra: null,
        cast: [], branches: [],
        /** Those of the cast the bot marked as talking from elsewhere: "Ochaco Uraraka (on the phone)". */
        castRemote: [],
        castFull: [],
        assignments: [],
        castCarried: false,
        /** @type {{raw: string, code: string|null, none: boolean, era: string|null, age: number}|null} The bot's scene choice */
        scene: null,
        userText: '', botText: '', recentText: '',
        /** The bot's reply before its latest one, for a text thread that goes on without naming anyone. */
        prevBotText: '',
        segments: [],
    };
    if (!Array.isArray(messages) || !messages.length) return state;
    // Nothing below looks further back than this.
    const readFrom = messages.length - Math.max(HUD_BACK, readDepth);
    messages = messages.map((m, i) => (m && i >= readFrom ? { ...m, mes: plainLetters(m.mes) } : m));

    const newest = messages[messages.length - 1];
    let lastBot = null;
    for (let i = messages.length - 1; i >= 0 && i >= messages.length - HUD_BACK; i--) {
        if (!messages[i].is_user && (RE_HUD_HEAD.test(messages[i].mes ?? '') || /MHA_CURRENT/.test(messages[i].mes ?? ''))) {
            lastBot = messages[i];
            break;
        }
    }

    // Era: an explicit command in the message being answered wins, then the last HUD the bot wrote.
    if (newest?.is_user) {
        const text = String(newest.mes ?? '');
        const cmd = RE_USER_STAGE.exec(text);
        if (cmd) {
            state.era = normalizeEra(cmd[1] ?? cmd[2]);
            state.eraSource = 'your stage command';
        } else if (RE_RETURN_CMD.test(text) && lastBot) {
            const ret = RE_FILM_RETURN.exec(lastBot.mes ?? '');
            if (ret) {
                state.era = normalizeEra(ret[1]);
                state.eraSource = 'return from film';
            }
        }
    }

    if (lastBot) {
        const mes = String(lastBot.mes ?? '');
        let current = lastMatch(RE_CURRENT, mes);
        let currentAt = messages.indexOf(lastBot);
        // A reply that was cut short has no routing comment. The cast and state codes then carry over from the
        // last reply that had one, as long as it is recent.
        if (!current) {
            for (let i = messages.length - 1; i >= 0 && i >= messages.length - 8; i--) {
                if (messages[i].is_user) continue;
                const earlier = lastMatch(RE_CURRENT, String(messages[i].mes ?? ''));
                if (earlier) {
                    current = earlier;
                    currentAt = i;
                    state.castCarried = true;
                    break;
                }
            }
        }
        const hud = parseHud(mes);
        const sceneLine = hud ? splitSceneLine(hud.fields.scene ?? hud.fields.stage) : null;

        if (!state.era) {
            // The newest HUD outranks a routing comment carried over from an earlier reply.
            if (current && !state.castCarried) {
                state.era = normalizeEra(current[1]);
                state.eraSource = 'routing comment';
            } else if (sceneLine?.era) {
                state.era = sceneLine.era;
                state.eraSource = 'HUD scene line';
            } else if (current) {
                state.era = normalizeEra(current[1]);
                state.eraSource = 'earlier routing comment';
            }
        }
        if (current) {
            const cast = /Cast:\s*([^;>]*)/i.exec(current[2] ?? '');
            // A note in brackets after a name says how the person is there ("Inko Midoriya (hallucination)", the
            // scene menu allows it for visions and echoes). The name is what counts, and a comma inside the note
            // must not split it into two names.
            if (cast) for (const m of cast[1].matchAll(/([^,()[\]]+?)\s*[([]([^)\]]*)/g)) if (RE_REMOTE_NOTE.test(m[2])) state.castRemote.push(m[1].trim());
            // Some people are only told apart by their bracket ("Victor (U.S.J.)", "Red (PLF adviser)"). The whole label is
            // kept beside the short one; the characters book knows which of the two is a name.
            if (cast) for (const m of cast[1].matchAll(/([^,()[\]]+?)\s*(\([^)]*\))/g)) state.castFull.push({ name: m[1].trim(), full: `${m[1].trim()} ${m[2]}` });
            if (cast) state.cast = cast[1].replace(/\([^)]*\)?|\[[^\]]*\]?/g, '').split(',').map(x => x.trim()).filter(Boolean);
            // Progression states the bot has assigned, e.g. "Izuku Midoriya=S03" or "Chizome Akaguro / Stain=SN07".
            // The card asks for semicolons between them; in practice the bot also uses commas.
            const assigned = String(current[2] ?? '').split(/Cast:/i)[0];
            for (const part of assigned.split(/[;,|]/)) {
                if (/^\s*Scene\s*[=:]/i.test(part)) continue;
                const m = /^\s*([^=]{2,80}?)\s*=\s*([A-Z]{1,4}\d{2}[A-Z]{0,5})\b/.exec(part);
                if (m) state.assignments.push({ names: m[1].split('/').map(x => x.trim()).filter(Boolean), code: m[2] });
            }
            // The scene the bot picked from the menu, and how many of its replies ago that was.
            const choice = parseSceneChoice(current[2]);
            if (choice) {
                const age = messages.slice(currentAt + 1).filter(m => !m.is_user).length;
                state.scene = { ...choice, era: normalizeEra(current[1]), age };
            }
        }
        if (sceneLine) {
            state.sceneTitle = sceneLine.title;
            state.beat = sceneLine.beat;
        }
        if (hud?.fields.location) state.location = hud.fields.location.replace(/\*+/g, '').trim();
        if (hud?.fields.affiliation) state.affiliation = hud.fields.affiliation.replace(/\*+/g, '').trim();
        if (hud?.fields.time) {
            state.time = hud.fields.time.replace(/\*+/g, '').trim();
            // The bot's reply before this one, to see whether the clock jumped between them.
            for (let i = messages.indexOf(lastBot) - 1; i >= 0 && i >= messages.length - 8; i--) {
                if (messages[i].is_user) continue;
                const earlier = parseHud(String(messages[i].mes ?? ''));
                if (!earlier?.fields.time) continue;
                state.prevTime = earlier.fields.time.replace(/\*+/g, '').trim();
                const comment = lastMatch(RE_CURRENT, String(messages[i].mes ?? ''));
                state.prevEra = comment ? normalizeEra(comment[1]) : (splitSceneLine(earlier.fields.scene ?? earlier.fields.stage).era ?? null);
                break;
            }
        }

        const branches = lastMatch(RE_BRANCHES, mes);
        if (branches) state.branches = branches[1].split(/\s+/).filter(Boolean);
    }

    if (state.beat) state.segments.push({ label: 'HUD beat', weight: 3.0, text: state.beat });
    if (state.sceneTitle && !/^free play$/i.test(state.sceneTitle)) state.segments.push({ label: 'HUD scene', weight: 2.0, text: state.sceneTitle });
    if (state.location) state.segments.push({ label: 'HUD location', weight: 2.5, text: state.location });
    if (state.cast.length) state.segments.push({ label: 'cast', weight: 1.5, text: state.cast.join(', ') });

    const recent = messages.slice(-Math.max(1, readDepth)).reverse();
    const texts = [];
    recent.forEach((m, i) => {
        let mes = String(m.mes ?? '');
        if (!m.is_user) {
            const hud = parseHud(mes);
            if (hud) mes = mes.slice(hud.end);
        }
        const text = stripMarkup(mes).slice(0, 8000);
        if (text.trim()) state.segments.push({ label: m.is_user ? 'your message' : 'bot message', weight: RECENCY[i] ?? 0.15, text });
        texts.push(text);
        if (i === 0 && m.is_user) state.userText = text;
        if (!m.is_user && !state.botText) state.botText = text;
    });

    state.recentText = texts.join('\n');
    const replies = messages.slice(-8).filter(m => !m.is_user);
    if (replies.length > 1) {
        const mes = String(replies[replies.length - 2].mes ?? '');
        const hud = parseHud(mes);
        state.prevBotText = stripMarkup(hud ? mes.slice(hud.end) : mes).slice(0, 8000);
    }

    return state;
}

/**
 * Turns the weighted text segments into one weighted bag of terms.
 * @param {{weight: number, text: string}[]} segments
 * @returns {Map<string, number>}
 */
function buildQuery(segments) {
    const query = new Map();
    for (const seg of segments) {
        const counts = new Map();
        for (const t of tokenize(seg.text)) counts.set(t, (counts.get(t) ?? 0) + 1);
        for (const [t, c] of counts) query.set(t, (query.get(t) ?? 0) + seg.weight * (1 + Math.log(c)));
    }
    for (const [t, w] of query) query.set(t, Math.min(4, w));
    return query;
}

// ---------------------------------------------------------------------------------------------------------------
// Facts of this story
// ---------------------------------------------------------------------------------------------------------------

/** How many facts a chat may carry, and how long one may be. */
const FACTS_LIMIT = Object.freeze({ lines: 40, chars: 300 });

/**
 * Tidies the player's list of facts: one per line, list marks and blank lines dropped, no line twice.
 * @param {string|string[]} input Text with one fact per line, or a list
 * @returns {string[]}
 */
function cleanFacts(input) {
    const lines = Array.isArray(input) ? input : String(input ?? '').split(/\r?\n/);
    const out = [];
    for (const raw of lines) {
        const line = String(raw ?? '').replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s+/, '').replace(/\s+/g, ' ').trim().slice(0, FACTS_LIMIT.chars);
        if (line && !out.some(x => x.toLowerCase() === line.toLowerCase())) out.push(line);
        if (out.length >= FACTS_LIMIT.lines) break;
    }
    return out;
}

/**
 * The note that carries the player's facts to the bot. The lorebooks tell canon, and canon text loads every turn;
 * where a story has gone its own way nothing else in the prompt says so with any authority. The card ranks "the
 * user's explicit current continuity decision" above everything, so the facts are presented as exactly that.
 * @param {string[]} facts
 * @returns {string} Empty when there are none
 */
function formatFacts(facts) {
    const lines = cleanFacts(facts);
    if (!lines.length) return '';
    return [
        '[Facts of this story, set by the player. Each is a continuity decision: it is what happened or what is true in this story, and it outranks any lorebook entry or canon event that says otherwise. Keep to them. Never show or mention this note.',
        ...lines.map(line => `- ${line}`),
    ].join('\n') + ']';
}

// ---------------------------------------------------------------------------------------------------------------
// The scene tracker some setups add to each reply
// ---------------------------------------------------------------------------------------------------------------

const RE_TRACKER_BLOCK = /<World_(State|Update)>([\s\S]*?)(?:<\/World_\1>|$)/gi;
const RE_TRACKER_FIELD = /^(.{1,60}?)\.(?:Outfit|Position|Mood|Agenda|Secret|Condition|Carrying)\s*:/i;
/** A tracked person counts as present while the tracker has touched them within this many of the bot's replies. */
const TRACKER_STALE = 8;

/**
 * Who a scene tracker places in the scene. Some setups (the Megumin Suite's World State, for one) have the bot end
 * each reply with a hidden block: a full `<World_State>` at first, then a `<World_Update>` listing what changed:
 * "+ Name" when someone enters, "- Name: where they went" when someone leaves, "Name.Position: …" for someone who
 * is there. The Cast line of the routing comment is kept to about six names, so in a full room the tracker knows
 * more. The blocks are replayed in order. Someone counts as present when they entered or had a field written since
 * the last change of place, within the last few replies, and have not left since.
 * @param {{mes: string, is_user?: boolean}[]} messages The whole chat, oldest first
 * @returns {{present: string[], used: boolean}} Names as the tracker writes them, first seen first. `used` is
 *   false when the chat has no such block
 */
function readTracker(messages) {
    const clean = name => String(name).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim();
    const touched = new Map();
    let reply = 0, moved = 0, used = false;
    for (const m of messages ?? []) {
        if (!m || m.is_user) continue;
        const mes = String(m.mes ?? '');
        if (!mes.trim()) continue;
        reply++;
        if (!mes.includes('<World_')) continue;
        RE_TRACKER_BLOCK.lastIndex = 0;
        let block;
        while ((block = RE_TRACKER_BLOCK.exec(mes)) !== null) {
            used = true;
            // A full state replaces whatever was known before it.
            if (block[1].toLowerCase() === 'state') {
                touched.clear();
                moved = reply;
            }
            for (const raw of block[2].split(/\r?\n/)) {
                const line = raw.trim();
                let x;
                if (/^Loc\s*:/i.test(line)) moved = reply;
                else if ((x = /^\+\s*(.{1,60})$/.exec(line))) touched.set(clean(x[1]), reply);
                else if ((x = /^-\s*([^:]{1,60})(?::|$)/.exec(line))) touched.delete(clean(x[1]));
                else if ((x = /^Offscreen\s*:\s*([^=]{1,60})=/i.exec(line))) touched.delete(clean(x[1]));
                else if ((x = RE_TRACKER_FIELD.exec(line))) touched.set(clean(x[1]), reply);
            }
        }
    }
    const present = [...touched].filter(([name, at]) => name && at >= moved && at > reply - TRACKER_STALE).map(([name]) => name);
    return { present, used };
}

// ---------------------------------------------------------------------------------------------------------------
// Time skips
// ---------------------------------------------------------------------------------------------------------------

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const RE_DATE = new RegExp(String.raw`\b(?:(early|mid|late)[\s-]+)?(${MONTH_NAMES.join('|')})\b(?:\s+(\d{1,2})\b)?`, 'i');

/**
 * A HUD date as a day of the year, near enough to tell a jump of weeks from a change of hour.
 * @param {string} text "April 4 · 09:05 (Morning)", "Late May — Night", "December 3, Thursday, late afternoon"
 * @returns {number|null} null when no month is named
 */
function dayOfYear(text) {
    const m = RE_DATE.exec(String(text ?? ''));
    if (!m) return null;
    const day = m[3] ? Math.min(31, Number(m[3])) : ({ early: 5, mid: 15, late: 25 }[String(m[1] ?? '').toLowerCase()] ?? 15);
    return Math.round(MONTH_NAMES.indexOf(m[2].toLowerCase()) * 30.4 + day);
}

const SKIP_NUMBER = String.raw`half\s+an?|\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:a\s+)?few|several|(?:a\s+)?couple(?:\s+of)?`;
const SKIP_COUNT = Object.freeze({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, few: 3, several: 4, couple: 2 });
const SKIP_UNIT = Object.freeze({ day: 1, week: 7, month: 30, year: 365 });
const RE_SKIP_SPAN = new RegExp(String.raw`(?:\b(${SKIP_NUMBER})\s+)?\b(day|week|month|year)(s?)\s+(?:later|pass(?:es|ed)?|go(?:es)?\s+by|went\s+by|ha(?:ve|s)\s+passed)\b`, 'i');
const RE_SKIP_COMMAND = new RegExp(String.raw`\b(?:time[\s-]?skip|skip\s+(?:ahead|forward)|fast[\s-]?forward)\b(?:[^.\n]{0,40}?\b(${SKIP_NUMBER})\s+(day|week|month|year)s?\b)?`, 'i');
/**
 * Time passing with no length given: "MUCH LATER", "Some time passes.", "A lot more time passed". On the real chats
 * the bot's clock moved a week or more after 7 of the 9 such messages that had a dated HUD on both sides. "A bit
 * later", "a while later" and a bare "later" are left out: they are usually hours.
 */
const RE_SKIP_VAGUE = new RegExp(String.raw`\b(?:much|long|(?:a\s+)?(?:long|good)\s+(?:while|time)|some\s+time|quite\s+(?:a\s+while|some\s+time))\s+later\b|\btime\s+(?:passes|passed|goes\s+by|went\s+by|flies|flew)\b|\b(?:a\s+lot\s+(?:of\s+|more\s+)?|lots\s+(?:of\s+|more\s+)?|much\s+(?:more\s+)?)time\s+(?:passes|passed|goes\s+by|went\s+by|has\s+passed|had\s+passed)\b`, 'i');
/** A skip shorter than this stays inside its period and needs no hint. */
const SKIP_MIN_DAYS = 7;
/** The clock has to move this far between two replies to count as a skip the bot made. */
const CLOCK_JUMP_DAYS = 28;

function skipDays(number, unit, plural) {
    const word = String(number ?? '').toLowerCase().replace(/^a\s+/, '').replace(/\s+of$/, '').trim();
    // "Months later" with no number means a few of them.
    const count = /^half\b/.test(word) ? 0.5 : /^\d+$/.test(word) ? Number(word) : (SKIP_COUNT[word] ?? (plural ? 3 : 1));
    return Math.round(count * SKIP_UNIT[String(unit).toLowerCase()]);
}

/**
 * A time skip that can carry the story out of its period: asked for in the player's newest message ("2 MONTHS
 * LATER", "Timeskip three weeks.", or with no length, "MUCH LATER"), or made by the bot's last reply, whose HUD date jumped while the era stayed.
 * @param {ReturnType<typeof readState>} state
 * @param {string|null} era The era in use
 * @returns {{source: 'message'|'clock', days: number|null, from?: string, to?: string}|null}
 */
function readSkip(state, era) {
    // A stage command in the same message has already settled the period.
    if (!state || state.eraSource === 'your stage command') return null;
    const text = String(state.userText ?? '');
    const span = RE_SKIP_SPAN.exec(text);
    const command = RE_SKIP_COMMAND.exec(text);
    if (span || command) {
        const days = span ? skipDays(span[1], span[2], !!span[3]) : (command[2] ? skipDays(command[1], command[2], false) : null);
        return days === null || days >= SKIP_MIN_DAYS ? { source: 'message', days } : null;
    }
    // Its length unknown, the skip is offered as one: the bot is told to keep the period if the story is still in it.
    if (RE_SKIP_VAGUE.test(text)) return { source: 'message', days: null };
    const before = dayOfYear(state.prevTime), now = dayOfYear(state.time);
    if (before !== null && now !== null && state.prevEra && state.prevEra === era) {
        const days = (now - before + 365) % 365;
        const date = text => RE_DATE.exec(text)[0].trim();
        if (days >= CLOCK_JUMP_DAYS && days <= 300) return { source: 'clock', days, from: date(state.prevTime), to: date(state.time) };
    }
    return null;
}

function spanText(days) {
    if (days === null || days === undefined) return '';
    if (days >= 330) return Math.round(days / 365) <= 1 ? 'about a year' : `about ${Math.round(days / 365)} years`;
    if (days >= 25) return Math.round(days / 30) <= 1 ? 'about a month' : `about ${Math.round(days / 30)} months`;
    return Math.round(days / 7) <= 1 ? 'about a week' : `about ${Math.round(days / 7)} weeks`;
}

/**
 * Roughly when each main-story period falls, in a school year that starts in April. The story book names a month
 * for a handful of periods only (the late-November ranking, the late-March raids, April on the streets); the rest
 * follows the usual calendar of the series. It is a guide for a time skip and nothing more: a campaign keeps its
 * own clock, and the bot is told to go by where its story stands.
 */
const ERA_CALENDAR = Object.freeze({
    'MHA-00': 'the months up to late February', 'MHA-01': 'late February', 'MHA-02': 'early April', 'MHA-03': 'April',
    'MHA-04': 'April', 'MHA-05': 'early May', 'MHA-06': 'May to early June', 'MHA-07': 'late June to July',
    'MHA-08': 'late July to August', 'MHA-09': 'August', 'MHA-10': 'late August to September',
    'MHA-11': 'September to October', 'MHA-12': 'October to November', 'MHA-13': 'November', 'MHA-14': 'late November',
    'MHA-15': 'late November to December', 'MHA-16': 'December', 'MHA-17': 'late December to late March',
    'MHA-18': 'late March to early April', 'MHA-19': 'April', 'MHA-24': 'eight years on',
});

// ---------------------------------------------------------------------------------------------------------------
// Who knows what
// ---------------------------------------------------------------------------------------------------------------

/** The story book's page "MHA Story — major disclosures and their audiences". */
const DISCLOSURE_ID = 'disclosure-reference';
/** The page's opening section, which says how information travels. It goes out with any other section. */
const DISCLOSURE_LEAD = 'WITNESSES AND DISCLOSURES';
/**
 * The page's sections, and the words that show one of its secrets is being talked about. A person's name alone
 * is not enough for the first section, because its people are in most scenes.
 */
const DISCLOSURE_SECTIONS = Object.freeze([
    { heading: 'ALL MIGHT, OFA AND AFO', terms: ['One For All', 'OFA', 'All For One', 'AFO', 'vestige', 'vestiges', 'Blackwhip', 'successor', 'true form', 'inherited', 'inheritance'] },
    { heading: 'THE LEAGUE AND TODOROKIS', terms: ['Dabi', 'Toya', 'Hawks', 'Jeanist', 'Best Jeanist', 'Tenko', 'Nana', 'Rei', 'Todoroki family'] },
    { heading: 'KUROGIRI, ERI AND AOYAMA', terms: ['Kurogiri', 'Oboro', 'Shirakumo', 'Eri', 'Rewind', 'Aoyama', 'Yuga'] },
    { heading: 'COMMISSION LEADERSHIP', terms: ['Nagant', 'Commission', 'president', 'chairman', 'Mera'] },
]);
/** Signs that who knows what is at stake in the scene: something hidden, found out, told or passed on. */
const SECRECY_CUES = Object.freeze(['secret*', 'find out', 'finds out', 'found out', 'figure out', 'figured out', 'figures out',
    'who knows', 'who else knows', 'nobody knows', 'no one knows', 'anyone know', 'anyone else know', 'anyone knows',
    'anyone else knows', 'knows about', 'know about', 'knew about', 'reveal*', 'expos*', 'confess*', 'hiding',
    'hides', 'hid', 'hidden', 'conceal*', 'cover story', 'his cover', 'her cover', 'my cover', 'your cover', 'their cover',
    'undercover', 'double agent', 'spy', 'spies', 'spying', 'mole', 'traitor*', 'infiltrat*', 'true identity', 'real identity',
    'real name', 'truth about', 'the truth', 'lying', 'lied', 'rumor*', 'rumour*', 'leak*', 'overhear*', 'overheard', 'eavesdrop*',
    'suspect*', 'suspicio*', 'broadcast*', 'recording*', 'footage', 'keep it quiet', 'kept quiet', 'tell no one', 'tell anyone',
    'told anyone', 'told no one', 'behind his back', 'behind her back', 'behind their backs', 'pretend*', 'fake', 'faking', 'faked']);
/**
 * The period from which each sentence of the page may be shown, by how the sentence begins. The page tells the
 * whole story's revelations in undated sentences, so it cannot be sent as it stands: in MHA-10 it would give away
 * who Dabi is, the traitor, and who dies at Gunga. A standing secret that the other two books also keep until its
 * reveal (Dabi's name, the Aoyamas, Jeanist's staged death) is dated to the reveal. A sentence that is not listed
 * shows only once the story is over.
 */
const DISCLOSURE_FROM = Object.freeze([
    ['A witness, confession, interview', 0], ['Knowing a hero\'s name', 0],
    ['Izuku learns All Might\'s injury', 0], ['A small established circle', 0], ['Kamino publicly exposes', 9],
    ['Izuku receives OFA', 0], ['Katsuki reaches the decisive', 10], ['Blackwhip\'s Joint Training', 15],
    ['During the first war, OFA\'s name', 18], ['The subsequent hospital discussions', 19],
    ['Hawks and Jeanist receive a private', 18], ['Shelter residents know', 19], ['AFO\'s public appearance and capture', 9],
    ['His physical prison escape', 18],
    ['AFO reveals Tomura\'s relationship', 9], ['Izuku\'s later vestige contact', 22], ['AFO\'s final revelations', 22],
    ['Dabi conceals his Toya identity', 18], ['His war broadcast exposes', 18], ['Jeanist\'s arrival at Jaku', 18],
    ['A civilian who has only watched', 18], ['Shoto and Endeavor hear Toya', 18], ['Rei encounters the broadcast', 18],
    ['The family\'s conversation at Endeavor\'s', 18], ['A later account of Toya\'s recovery', 22],
    ['Dabi attacks Hawks\'s standing', 18], ['When Hawks kills Jin', 18], ['If Jin survives', 18], ['Dabi can still lie', 18],
    ['Hawks subsequently addresses', 19], ['Records of his instructions', 19], ['Endeavor receives the coded book', 17],
    ['Hawks and Jeanist\'s staged death', 18], ['Dabi\'s doubts and recordings', 18],
    ['Kurogiri\'s capture after Kamino', 11], ['Identification of Oboro\'s remains', 17], ['Their emotional contact produces', 17],
    ['Spinner\'s later intervention', 22], ['Eri\'s exploitation is uncovered', 11], ['The rescue team learns more', 11],
    ['Rewind training, Mirio\'s restoration', 18], ['The Aoyama family and AFO know', 21], ['Hagakure\'s discovery', 21],
    ['The classmates\' willingness', 21],
    ['Lady Nagant killed', 19], ['Izuku learns that history', 19], ['The female president killed', 18],
    ['Dabi\'s broadcast and Hawks\'s public reply', 19], ['The account of killings ordered', 19],
    ['The public remembers her', 19], ['A disclosure to a colleague', 19], ['During the Final War Principal Nezu', 22],
    ['Hawks enters the presidency', 23], ['The date of an attack', 18],
]);
const DISCLOSURE_UNLISTED = 23;
/** A section goes out only when it has at least this many sentences to show for the period. */
const DISCLOSURE_MIN_SENTENCES = 2;
/** Where a film sits in the main story, as in the world book. */
const FILM_PERIOD = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 16, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });

/** The main-story period an era stands at, as a number, or null for Vigilantes. */
function storyPeriod(era) {
    const main = /^MHA-(\d\d)$/.exec(String(era ?? ''));
    return main ? Number(main[1]) : (FILM_PERIOD[era] ?? null);
}

const straight = text => String(text ?? '').replace(/[’‘`]/g, '\'');

/**
 * The disclosures page cut down to the sections asked for and to what has been revealed by the given period.
 * @param {string} content The page as the book has it
 * @param {string[]} headings Section headings to keep, besides the opening one
 * @param {number} period The main-story period the story is in
 * @returns {{text: string, sentences: number, hidden: number, sections: string[]}} `sections` lists the kept
 *   sections that still have something to say
 */
function disclosureText(content, headings, period) {
    const want = new Set([DISCLOSURE_LEAD, ...headings]);
    const out = [];
    const kept = [];
    let sentences = 0, hidden = 0;
    const parts = String(content ?? '').split(/^\[([^\]\n]+)\]\s*$/m);
    // parts: text before the first heading, then heading and body in turn.
    const title = parts[0].trim();
    for (let i = 1; i + 1 < parts.length; i += 2) {
        const heading = parts[i].trim();
        if (!want.has(heading)) continue;
        const lines = [];
        let own = 0;
        for (const paragraph of parts[i + 1].split(/\r?\n/)) {
            const shown = [];
            for (const sentence of paragraph.split(/(?<=[.!?])\s+(?=[A-Z"“])/)) {
                if (!sentence.trim()) continue;
                const start = straight(sentence.trim());
                const from = DISCLOSURE_FROM.find(([prefix]) => start.startsWith(prefix))?.[1] ?? DISCLOSURE_UNLISTED;
                if (from <= period) shown.push(sentence.trim()); else hidden++;
            }
            if (shown.length) lines.push(shown.join(' '));
            own += shown.length;
        }
        // A section that has one thing to say so far, or nothing, is not worth sending yet.
        if (!lines.length || (heading !== DISCLOSURE_LEAD && own < DISCLOSURE_MIN_SENTENCES)) {
            hidden += own;
            continue;
        }
        sentences += own;
        if (heading !== DISCLOSURE_LEAD) kept.push(heading);
        out.push(`[${heading}]\n${lines.join('\n')}`);
    }
    if (!kept.length) return { text: '', sentences: 0, hidden, sections: [] };
    return { text: [title, ...out].filter(Boolean).join('\n\n'), sentences, hidden, sections: kept };
}

function cueRegex(list, flags) {
    const body = list.map(raw => {
        const open = raw.endsWith('*');
        return escapeRegexText(open ? raw.slice(0, -1) : raw).replace(/ /g, '\\s+') + (open ? '[a-z]*' : '');
    }).join('|');
    return new RegExp(`(?<![A-Za-z0-9])(?:${body})(?![A-Za-z0-9])`, flags);
}
const escapeRegexText = s => s.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
const RE_SECRECY = cueRegex(SECRECY_CUES, 'gi');
const DISCLOSURE_TERMS = DISCLOSURE_SECTIONS.map(s => ({ heading: s.heading, re: cueRegex(s.terms, 'g') }));

/**
 * Which sections of the disclosures page the scene calls for: one of the section's secrets or people is named in
 * the player's newest message or the bot's latest reply, and the same text shows that who knows what is at stake.
 * @param {ReturnType<typeof readState>} state
 * @returns {{headings: string[], signs: string[]}|null}
 */
function disclosureCall(state) {
    const now = straight([state?.userText, state?.botText].join(' \n '));
    RE_SECRECY.lastIndex = 0;
    const cues = [...new Set([...now.matchAll(RE_SECRECY)].map(m => m[0].toLowerCase()))];
    if (!cues.length) return null;
    const found = [];
    for (const section of DISCLOSURE_TERMS) {
        section.re.lastIndex = 0;
        const names = [...new Set([...now.matchAll(section.re)].map(m => m[0]))];
        if (names.length) found.push({ heading: section.heading, names, hits: [...now.matchAll(section.re)].length });
    }
    if (!found.length) return null;
    found.sort((a, b) => b.hits - a.hits);
    const top = found.slice(0, 2);
    return { headings: top.map(x => x.heading), signs: [...top.flatMap(x => x.names.slice(0, 2)), ...cues.slice(0, 2)] };
}

// ---------------------------------------------------------------------------------------------------------------
// Scenes that take place elsewhere
// ---------------------------------------------------------------------------------------------------------------

/** The line put in front of a loaded scene that takes place away from the current one. */
/** Goes in front of a scene from the years long before the story that somebody remembers. */
const MEMORY_NOTE = '[A memory: this happened years before the current scene and is not happening now. Use what comes back to the person who remembers it; where the player tells it differently, the player is right. Nobody else present sees it or learns of it.]';
const ELSEWHERE_NOTE = '[Elsewhere: none of the people in this entry are in the current scene. It is background for the narrator. Nobody in the current scene sees it or knows of it unless word actually reaches them.]';

/**
 * Whether a loaded scene takes place away from the current one. About a third of the scenes that load by wording
 * are about other people somewhere else (the heroes' side of a raid while the player sits with the villains), and
 * as plain text nothing tells the bot that the people in the room do not know it. The test is cautious, because
 * a wrong "nobody here sees this" is worse than a missing one: the scene has to name known characters, none of
 * them may be in the current scene under any of their names, and neither it nor the chapter it belongs to may
 * share a place name with the HUD's Location line. That last rule leaves out the room upstairs in the same
 * building, and it also leaves out the heroes breaking into the hall the player is standing in, who are in no
 * list of who is present.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {object} doc The scene, from the index
 * @param {string[]} people Normalised names of the known characters the scene's text mentions
 * @param {Set<string>} present Every normalised name of everyone in the current scene
 * @param {string} location The HUD's Location line
 */
function sceneIsElsewhere(index, doc, people, present, location) {
    if (!doc || !people?.length || !present?.size || !location) return false;
    if (people.some(name => present.has(name))) return false;
    const chapter = index.eras.get(doc.era)?.chapterNames?.get(doc.chapter);
    for (const t of new Set(tokenize(location))) if (index.proper.has(t) && (doc.tf.has(t) || chapter?.has(t))) return false;
    return true;
}

/**
 * Which of the chosen scenes take place away from the current one (see sceneIsElsewhere). Only scenes found by
 * wording and "next beats" are looked at: a scene the bot named is the one being played. A scene from the chapter
 * the story is in is never marked either, because that chapter is the front the player is on even when its scenes
 * do not name the place (two brothers fighting at Kamino while the player stands in Kamino with someone else).
 * Nothing is marked on a turn without a HUD location and a Cast line: there is nothing to judge by.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {ReturnType<typeof select>} result
 * @param {{location: string, cast: string[]}} state
 * @param {Set<string>} present Every normalised name of everyone in the current scene
 * @param {(uid: number) => string[]|undefined} peopleOf Normalised names of the known characters a scene mentions
 * @returns {Set<number>} Entry numbers of the scenes to mark
 */
function scenesElsewhere(index, result, state, present, peopleOf) {
    const marked = new Set();
    if (!state?.location || !(state.cast?.length > 0) || !present?.size) return marked;
    const chapters = new Set();
    if (result.choice?.code) chapters.add(Number(result.choice.code.split('.')[0]));
    if (result.progress?.named) chapters.add(result.progress.chapter);
    for (const p of result.picks ?? []) {
        if (!p.era || !(p.reason === 'next beat' || p.reason.startsWith('matches the scene'))) continue;
        if (p.era === result.era && chapters.has(p.chapter)) continue;
        const people = peopleOf(p.uid);
        if (people && sceneIsElsewhere(index, index.docs.get(p.uid), people, present, state.location)) marked.add(p.uid);
    }
    return marked;
}

// ---------------------------------------------------------------------------------------------------------------
// Index
// ---------------------------------------------------------------------------------------------------------------

const TITLE_BOOST = 3;
const SIGNATURE_SIZE = 12;
const BM25_K1 = 1.2;
const BM25_B = 0.6;
const COMMON_WORD_FACTOR = 0.3;

function eraSortKey(era) {
    const m = /^MHA-(?:(FILM|VIG-FB|VIG)-)?(\d+)$/.exec(era ?? '');
    if (!m) return [9, 0];
    const family = { undefined: 0, FILM: 1, VIG: 2, 'VIG-FB': 3 }[m[1]];
    return [family, Number(m[2])];
}

/**
 * The years long before the story, each a period of its own: the first brothers, the Shimura house and so on. The
 * book files them behind the two Vigilantes flashbacks, because that is a form of code the card and its HUD know.
 * They are generations apart, so they have no neighbouring periods, and Naruhata's continuity is not theirs.
 */
/** How many scenes such a period counts as having when its words are weighed (see buildIndex). */
const PAST_PERIOD_SIZE = 90;
const RE_PAST_PERIOD = /^MHA-VIG-FB-(?!0[0-2]$)\d+$/;
const isPastPeriod = era => RE_PAST_PERIOD.test(era ?? '');

function compareEras(a, b) {
    const [fa, na] = eraSortKey(a);
    const [fb, nb] = eraSortKey(b);
    return fa - fb || na - nb;
}

function titleOf(comment) {
    const parts = String(comment ?? '').split(/\s+[·—]\s+/);
    return parts[parts.length - 1].trim();
}

/**
 * A recap tells an arc as finished: "Looking back on the completed spring raids" gives the whole war, who died and
 * who escaped. The book files some of them in an early chapter of their era, so they are treated as belonging to
 * the era's end wherever they are filed. A short entry whose title merely mentions something completed ("The class
 * puts away its completed hero-name boards") is an ordinary scene.
 */
const RECAP_MIN_CHARS = 2400;
/** A name found in at least this share of a chapter's scenes counts as one the chapter is about. */
const CHAPTER_NAME_SHARE = 0.25;
const isRecap = (title, chars) => /^looking back on\b/i.test(title)
    || (/\b(?:completed|concluded)\b/i.test(title) && chars >= RECAP_MIN_CHARS);

/**
 * Builds the search index for one story lorebook.
 * @param {{uid: number, comment: string, content: string, meta: object}[]} entries Entries carrying `mha_story` metadata
 */
function buildIndex(entries) {
    const docs = new Map();
    const eras = new Map();
    const special = { continuity: [], routing: [], reference: [] };
    const branches = new Map();
    const globalDf = new Map();
    // The periods long before the story keep tables of their own: their scenes must not shift what counts as rare,
    // or as a name, in the rest of the book.
    const pastDf = new Map();
    const pastWritten = new Map();
    let pastSize = 0;
    /** @type {Map<string, {cap: number, low: number}>} How often each term was written as a name vs. an ordinary word */
    const written = new Map();
    /** @type {Map<string, string>} A readable spelling for each term, preferring the capitalised form of a name */
    const labels = new Map();
    const nameSpellings = new Map();
    const plainSpellings = new Map();

    for (const e of entries) {
        const meta = e.meta ?? {};
        const dossier = meta.dossier ?? {};
        const title = titleOf(e.comment);
        // Neither the years long before the story nor the side stories have a say in how rare a word is.
        const past = isPastPeriod(meta.era) || Number(dossier.chapter ?? 0) >= SIDE_FROM;
        const seenIn = past ? pastWritten : written;
        const doc = {
            uid: e.uid,
            id: meta.id ?? String(e.uid),
            era: meta.era ?? null,
            kind: meta.kind ?? 'scene',
            branch: meta.branch ?? null,
            // On the overview of a period long before the story: whom it is about and when it is (see earlierYears),
            // and the period that comes after it.
            past: meta.past ?? null,
            then: meta.then ?? null,
            // Other words for what happens in such a scene, for finding the one somebody remembers (see memoryScene).
            cues: Array.isArray(meta.cues) ? new Set(tokenize(meta.cues.join(' '))) : null,
            // Its own words. The title of the chapter is the same for every scene in it and tells none of them apart.
            own: isPastPeriod(meta.era) ? new Set(tokenize(`${title}\n${e.content ?? ''}`)) : null,
            applicableEras: Array.isArray(dossier.applicable_eras) ? dossier.applicable_eras : null,
            chapter: Number(dossier.chapter ?? 0),
            position: Number(dossier.position ?? 0),
            /** Chapter and position as the titles show them, e.g. "05.02": how the bot names a scene. */
            code: `${pad2(dossier.chapter ?? 0)}.${pad2(dossier.position ?? 0)}`,
            opens: dossier.opens ?? null,
            // The scene of the period a side story comes after, where nothing else says how far the story has got.
            after: dossier.after ?? null,
            // Where it tells some of the next scenes in full, the last of them: the story goes on after that one.
            until: dossier.until ?? null,
            // What a player says who wants that side story by name ("Isami Academy"), and what may point to it ("zombie").
            asks: Array.isArray(dossier.asks) ? dossier.asks : [],
            hints: Array.isArray(dossier.hints) ? dossier.hints : [],
            // What asks for any side story of its kind ("Team-Up Mission"), and the other periods it can be played in.
            kin: Array.isArray(dossier.kin) ? dossier.kin : [],
            also: Array.isArray(dossier.also) ? dossier.also : [],
            title,
            chapterTitle: dossier.title ?? '',
            chars: String(e.content ?? '').length,
            recap: isRecap(title, String(e.content ?? '').length),
            // A reference page is cut to fit the moment when it is chosen, so its text stays at hand.
            text: meta.kind === 'reference' ? String(e.content ?? '') : null,
            // What-ifs that keep it out or give it another title, and what they change in a text kept here (see whatif.js).
            whatIf: whatIfsOf(meta),
            edits: meta.kind === 'reference' && Array.isArray(meta.edits) ? meta.edits : null,
            tf: new Map(),
            len: 0,
            titleTerms: new Set(),
            sig: [],
            sigSum: 0,
            anchors: [],
            anchorSum: 0,
        };
        const add = (text, weight, intoTitle = false) => {
            for (const { t, cap, low, word } of analyse(text)) {
                // Remember the shortest spelling of each term, separately for name-style and ordinary use.
                const spellings = cap || TOKEN_LABEL_VALUES.has(word) ? nameSpellings : plainSpellings;
                const shown = spellings === plainSpellings ? word.toLowerCase() : word;
                if (!spellings.has(t) || shown.length < spellings.get(t).length) spellings.set(t, shown);
                doc.tf.set(t, (doc.tf.get(t) ?? 0) + weight);
                doc.len += weight;
                if (intoTitle) doc.titleTerms.add(t);
                if (cap || low) {
                    const seen = seenIn.get(t) ?? { cap: 0, low: 0 };
                    if (cap) seen.cap++; else seen.low++;
                    seenIn.set(t, seen);
                }
            }
        };
        add(title, TITLE_BOOST, true);
        add(doc.chapterTitle, 1);
        add(e.content, 1);
        docs.set(doc.uid, doc);
        const df = past ? pastDf : globalDf;
        for (const t of doc.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
        if (past) pastSize++;

        if (doc.branch) {
            if (!branches.has(doc.branch)) branches.set(doc.branch, []);
            branches.get(doc.branch).push(doc);
        } else if (!doc.era) {
            (special[doc.kind] ?? special.reference).push(doc);
        } else {
            if (!eras.has(doc.era)) eras.set(doc.era, { era: doc.era, overview: null, docs: [], df: new Map(), avgLen: 1 });
            const eraIndex = eras.get(doc.era);
            if (doc.kind === 'overview' && !eraIndex.overview) eraIndex.overview = doc;
            else eraIndex.docs.push(doc);
        }
    }
    // A side story without a fixed period stands in each of its periods. Away from home it has no place of its own.
    for (const doc of docs.values()) {
        if (doc.chapter < SHARED_FROM) continue;
        for (const era of doc.also) if (era !== doc.era) eras.get(era)?.docs.push({ ...doc, era, after: null, until: null, visiting: true });
    }

    // Names of people, places, Quirks and organisations: written with a capital in mid-sentence nearly every time.
    const proper = new Set(ALWAYS_PROPER);
    for (const [t, seen] of written) {
        if (seen.cap >= 2 && seen.cap / (seen.cap + seen.low) >= 0.7) proper.add(t);
    }
    for (const [t, seen] of pastWritten) {
        if (!written.has(t) && seen.cap >= 2 && seen.cap / (seen.cap + seen.low) >= 0.7) proper.add(t);
    }

    for (const t of new Set([...nameSpellings.keys(), ...plainSpellings.keys()])) {
        const asName = nameSpellings.get(t);
        const asWord = plainSpellings.get(t);
        labels.set(t, proper.has(t) ? (asName ?? asWord) : (asWord ?? asName.toLowerCase()));
    }

    const globalN = docs.size - pastSize;
    const idf = (n, df) => Math.log(1 + (n - df + 0.5) / (df + 0.5));
    for (const eraIndex of eras.values()) {
        let total = 0;
        const weighed = eraIndex.docs.filter(doc => !isSide(doc));
        for (const doc of weighed) {
            total += doc.len;
            for (const t of doc.tf.keys()) eraIndex.df.set(t, (eraIndex.df.get(t) ?? 0) + 1);
        }
        const n = weighed.length;
        eraIndex.avgLen = n ? total / n : 1;
        // The era's beats in book order, and by the code the bot uses for them. Recaps are not beats to play: they
        // stay out of the order, and count as the last chapter when it comes to how far the story has got.
        const inOrder = [...eraIndex.docs].sort((a, b) => a.chapter - b.chapter || a.position - b.position);
        // Side stories stay out of it as well, each in an order of its own.
        eraIndex.ordered = inOrder.filter(doc => !doc.recap && !isSide(doc));
        eraIndex.sides = inOrder.filter(doc => !doc.recap && isSide(doc));
        eraIndex.lastChapter = eraIndex.ordered.length ? eraIndex.ordered[eraIndex.ordered.length - 1].chapter : 0;
        eraIndex.byCode = new Map();
        for (const doc of inOrder) if (!eraIndex.byCode.has(doc.code)) eraIndex.byCode.set(doc.code, doc);
        // The names a chapter keeps coming back to. Its scenes are set where the chapter is set, even when one of
        // them does not say so ("Great Glacial Aegir catches up to Toya" never names Kamino).
        eraIndex.chapterNames = new Map();
        const byChapter = new Map();
        for (const doc of eraIndex.docs) {
            if (!byChapter.has(doc.chapter)) byChapter.set(doc.chapter, []);
            byChapter.get(doc.chapter).push(doc);
        }
        for (const [chapter, list] of byChapter) {
            const counts = new Map();
            for (const doc of list) for (const t of doc.tf.keys()) if (proper.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
            eraIndex.chapterNames.set(chapter, new Set([...counts].filter(([, n]) => n >= 2 && n >= list.length * CHAPTER_NAME_SHARE).map(([t]) => t)));
        }
        // A term has to be rare both inside the era and across the whole book to count as distinctive,
        // and ordinary vocabulary counts for much less than a name does.
        const [allN, dfOf] = isPastPeriod(eraIndex.era)
            ? [docs.size, t => (globalDf.get(t) ?? 0) + (pastDf.get(t) ?? 0)]
            : [globalN, t => globalDf.get(t) ?? 0];
        // Inside a period of twenty scenes no word looks rare, and the thresholds are made for a hundred. The years long
        // before the story are all that small, so they are weighed as if they were bigger.
        const size = isPastPeriod(eraIndex.era) ? Math.max(n, PAST_PERIOD_SIZE) : n;
        eraIndex.idf = t => Math.min(idf(size, eraIndex.df.get(t) ?? 0), idf(allN, dfOf(t)));
        // How rare a word is in the whole book, whatever the size of the period.
        eraIndex.rarity = t => idf(allN, dfOf(t));
        eraIndex.weight = t => eraIndex.idf(t) * (proper.has(t) ? 1 : COMMON_WORD_FACTOR);
        for (const doc of eraIndex.docs) {
            const ranked = [...doc.tf].map(([t, tf]) => [t, tf * eraIndex.weight(t)]).sort((a, b) => b[1] - a[1]);
            doc.sig = ranked.slice(0, SIGNATURE_SIZE).map(x => x[0]);
            doc.sigSum = doc.sig.reduce((sum, t) => sum + eraIndex.weight(t), 0) || 1;
            doc.sigNames = doc.sig.filter(t => proper.has(t)).length;
            // Anchors: who or what the scene is about. Named in the title when possible, otherwise its top names.
            const titleNames = [...doc.titleTerms].filter(t => proper.has(t));
            doc.anchors = titleNames.length ? titleNames : ranked.filter(x => proper.has(x[0])).slice(0, 3).map(x => x[0]);
            doc.anchorSum = doc.anchors.reduce((sum, t) => sum + eraIndex.idf(t), 0);
        }
    }

    const eraOrder = [...eras.keys()].sort(compareEras);
    const whatIfs = new Set([...docs.values()].flatMap(d => [...(d.whatIf ? [...d.whatIf.when, ...d.whatIf.unless, ...d.whatIf.titles.flatMap(x => x[0])] : []), ...(d.edits ?? []).flatMap(x => [...Object.keys(x.p ?? {}), ...Object.keys(x.n ?? {})].flatMap(k => k.split('+')))]));
    return { docs, eras, eraOrder, special, branches, proper, labels, size: docs.size, whatIfs };
}

/** How many combinations of what-ifs are kept ready. */
const VIEWS_KEPT = 8;

/**
 * The index with these what-ifs on (see whatif.js): scenes of canon that they rule out are not offered any more, and
 * titles say what is true then. The wording that scenes are found by stays the one they were indexed with.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {Set<string>} on
 */
function storyView(index, on) {
    const active = new Set([...(on ?? [])].filter(id => index?.whatIfs?.has(id)));
    if (!active.size) return index;
    const key = [...active].sort().join('+');
    index.views ??= new Map();
    if (index.views.has(key)) return index.views.get(key);
    const now = new Map();
    const touched = d => !!d && (!!d.whatIf || !!d.edits);
    const stand = d => {
        if (!touched(d)) return d;
        if (!now.has(d)) {
            const title = titleThen(d.whatIf, active);
            now.set(d, allowed(d.whatIf, active) ? { ...d, ...(title ? { title } : {}), text: d.text && applyEdits(d.text, d.edits, active) } : null);
        }
        return now.get(d);
    };
    const list = docs => (docs.some(touched) ? docs.map(stand).filter(Boolean) : docs);
    const eras = new Map([...index.eras].map(([era, x]) => [era, !touched(x.overview) && !x.docs.some(touched) ? x : {
        ...x, overview: stand(x.overview), docs: list(x.docs), ordered: list(x.ordered), sides: list(x.sides),
        byCode: new Map([...x.byCode].map(([code, d]) => [code, stand(d)]).filter(([, d]) => d)),
    }]));
    const view = {
        ...index, eras, views: null,
        docs: new Map([...index.docs].map(([uid, d]) => [uid, stand(d) ?? d])),
        special: Object.fromEntries(Object.entries(index.special).map(([kind, docs]) => [kind, list(docs)])),
    };
    if (index.views.size >= VIEWS_KEPT) index.views.clear();
    index.views.set(key, view);
    return view;
}

/** How much of the HUD's scene line an entry contains, weighted by how distinctive each word is. */
function lineMatch(doc, eraIndex, lineTerms, proper) {
    let found = 0;
    let total = 0;
    let names = 0;
    for (const t of lineTerms) {
        const w = eraIndex.weight(t);
        total += w;
        if (!doc.tf.has(t)) continue;
        found += w;
        if (proper.has(t)) names++;
    }
    return { coverage: total ? found / total : 0, names };
}

function neighbours(index, era) {
    const i = index.eraOrder.indexOf(era);
    if (i < 0 || isPastPeriod(era)) return [];
    const family = eraSortKey(era)[0];
    return [index.eraOrder[i - 1], index.eraOrder[i + 1]].filter(x => x && eraSortKey(x)[0] === family && !isPastPeriod(x));
}

function scoreDoc(doc, eraIndex, query, proper) {
    let score = 0;
    const norm = BM25_K1 * (1 - BM25_B + BM25_B * doc.len / eraIndex.avgLen);
    for (const [t, tf] of doc.tf) {
        const qw = query.get(t);
        if (!qw) continue;
        score += qw * eraIndex.weight(t) * (tf * (BM25_K1 + 1)) / (tf + norm);
    }
    // Coverage: how much of what makes this scene distinctive is present in the conversation.
    let covered = 0;
    let names = 0;
    const hits = [];
    for (const t of doc.sig) {
        const qw = query.get(t);
        if (!qw) continue;
        covered += eraIndex.weight(t) * Math.min(1, qw);
        if (proper.has(t)) names++;
        hits.push(t);
    }
    const coverage = covered / doc.sigSum;
    // Anchors: are the people or places the scene is about actually in play?
    let anchored = 0;
    for (const t of doc.anchors) if (query.has(t)) anchored += eraIndex.idf(t);
    const anchors = doc.anchorSum ? anchored / doc.anchorSum : null;
    return { score, coverage, names, anchors, hits, combined: score * (0.25 + coverage) };
}

// ---------------------------------------------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------------------------------------------

/**
 * Scores every scene of the era (and optionally its neighbours) against the current state, best first.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {string|null} era
 * @param {ReturnType<typeof readState>} state
 * @param {typeof DEFAULT_SETTINGS} cfg
 */
function rankScenes(index, era, state, cfg = DEFAULT_SETTINGS) {
    const limits = SENSITIVITY[cfg.sensitivity] ?? SENSITIVITY[DEFAULT_SETTINGS.sensitivity];
    const query = buildQuery(state.segments);
    // The HUD's "what is happening now" is the bot's own one-line description of the scene.
    const lineTerms = [...new Set(tokenize(state.beat || state.sceneTitle || ''))];
    const scored = [];
    scored.considered = 0;
    const rate = (targetIndex, isNeighbour) => {
        for (const doc of targetIndex.docs) {
            // A side story takes part only while the story is in it, and its first scene while it is on offer: the
            // second rescue training reads like the first, and half of the winter reads like the baseball match.
            if (isSide(doc) && (isNeighbour || (cfg.sceneMenu !== false && doc.chapter !== cfg.side && !cfg.sidesOpen?.includes(doc)))) continue;
            const s = scoreDoc(doc, targetIndex, query, index.proper);
            if (s.score <= 0) continue;
            // A scene from a neighbouring era, or one with no named subject, has to match more convincingly.
            const needCoverage = limits.minCoverage + (isNeighbour ? 0.15 : 0) + (s.anchors === null ? 0.12 : 0);
            const needNames = Math.min(doc.sigNames, limits.minNames + (isNeighbour ? 1 : 0));
            const line = lineMatch(doc, targetIndex, lineTerms, index.proper);
            const combined = s.combined * (isNeighbour ? 0.8 : 1) * (1 + LINE_BOOST * line.coverage);
            const anchored = s.anchors === null || s.anchors >= limits.minAnchors;
            const passes = combined >= limits.minScore && s.coverage >= needCoverage && s.names >= needNames && anchored;
            // Second way in: the scene contains most of the HUD's own description, including the people it names.
            const lineOk = !isNeighbour && lineTerms.length >= 3 && line.coverage >= limits.lineCoverage
                && line.names >= limits.lineNames && anchored;
            scored.push({ doc, ...s, combined, passes, lineOk, line: line.coverage, isNeighbour });
        }
        scored.considered += targetIndex.docs.length;
    };
    const eraIndex = era ? index.eras.get(era) : null;
    if (eraIndex) {
        rate(eraIndex, false);
        if (cfg.neighbourEras) for (const n of neighbours(index, era)) rate(index.eras.get(n), true);
    }
    scored.sort((a, b) => b.combined - a.combined);
    // Only the single best candidate may enter on the strength of the HUD line alone.
    const lead = scored.find(x => !x.isNeighbour);
    if (lead && lead.lineOk && !lead.passes) {
        lead.passes = true;
        lead.viaLine = true;
    }
    return scored;
}

/**
 * Looks up the scene the bot named in its routing comment.
 * @returns {{status: 'chosen'|'none'|'unknown'|'absent', doc?: object, raw?: string, age?: number}}
 *   chosen: a scene of this era · none: the bot called the scene original · unknown: a code this era does not have
 *   · absent: no Scene field, or one written for another era
 */
function resolveChoice(eraIndex, scene, era) {
    if (!scene || !eraIndex || (scene.era && scene.era !== era)) return { status: 'absent' };
    if (scene.none) return { status: 'none', raw: scene.raw, age: scene.age };
    const doc = scene.code ? eraIndex.byCode.get(scene.code) : null;
    return doc ? { status: 'chosen', doc, raw: scene.raw, age: scene.age } : { status: 'unknown', raw: scene.raw, age: scene.age };
}

/** Fewer scenes than this left in the era after the furthest one the bot has named: the era is ending. */
const ERA_END_ZONE = 3;
/**
 * How many replies in a row have to name no scene of the book before the story counts as one of its own: the
 * chapter guard then takes its place from the best match, and the menu may lead into the next era by a match.
 */
const GUARD_OWN_AFTER = 2;
/**
 * A story can have left a chapter when the last scene it named there has no more than this many after it, and at
 * least one: after a chapter's last scene the menu already offers where the next chapter begins.
 */
const STALL_END_ZONE = 4;
/**
 * Of the best matches, how many are compared and how many of them have to lie in the same chapter. Three of five
 * rather than two of three: a word or two in the latest reply can put a scene from far ahead at the very top
 * ("One For All" brought up "17.34 Hawks asks Endeavor what One For All means" at Jaku).
 */
const STALL_TOP = 5;
const STALL_AGREE = 3;
/**
 * How many replies in a row have to answer Scene=none after the scene named near a chapter's end. One: the reply
 * that leaves the chapter is often already playing a scene of the next one (at Jaku, Shigaraki calling Machia,
 * 07.02), and the menu it was shown had only the old chapter's last beats on offer.
 */
const STALL_AFTER = 1;
/** How many of a scene's distinctive words the player's newest message has to hit, a name among them, to point at it. */
const SAID_WORDS = 3;
/** How many scenes the menu's "already played" line names; earlier ones are counted. */
const PLAYED_SHOWN = 8;
/** How many scenes of the following era the menu lists while an era is ending. */
const NEXT_ERA_SCENES = 4;
/** How far into the following era a scene may lie and still be offered by wording while this era runs out. */
const NEXT_ERA_EARLY = 10;

/**
 * The era the story moves on to. The main story and Vigilantes each run in order; a film or a flashback returns
 * to wherever it was entered from, so nothing follows it. A period from long before the story can be lived through
 * from start to end, so its overview may name the one that comes after it.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {string|null} era
 * @returns {string|null}
 */
function followingEra(index, era) {
    if (isPastPeriod(era)) {
        const then = index.eras.get(era)?.overview?.then;
        return then && index.eras.has(then) ? then : null;
    }
    const family = eraSortKey(era)[0];
    if (family !== 0 && family !== 2) return null;
    const i = index.eraOrder.indexOf(era);
    const next = i >= 0 ? index.eraOrder[i + 1] : null;
    return next && eraSortKey(next)[0] === family ? next : null;
}

/**
 * The scene of the following era that the player's newest message points to, if it points to one. A player in a
 * story of their own often says what comes next ("…until today, when Giran was bringing in new recruits"), while
 * everything before that message still describes the old scene and keeps this era's entries on top. The message
 * alone has to hit several of the scene's distinctive words, a name among them, and rate that scene above every
 * scene of the current era; on the whole conversation the scene has to pass as any neighbouring scene must.
 * @returns {object|null} the entry of `scored` for that scene
 */
function saidScene(index, era, nextEra, state, scored, cfg) {
    const text = String(state.userText ?? '').trim();
    if (!text) return null;
    const said = rankScenes(index, era, { ...state, beat: '', sceneTitle: '', segments: [{ label: 'your message', weight: 1, text }] }, cfg);
    const own = said.find(x => !x.isNeighbour)?.combined ?? 0;
    const byUid = new Map(said.map(x => [x.doc.uid, x]));
    let found = null;
    for (const x of scored) {
        if (!x.isNeighbour || x.doc.era !== nextEra || !x.passes || x.doc.recap) continue;
        const s = byUid.get(x.doc.uid);
        if (!s || s.combined <= own || s.hits.length < SAID_WORDS || !s.hits.some(t => index.proper.has(t))) continue;
        if (!found || s.combined > found.said) found = { entry: x, said: s.combined };
    }
    return found?.entry ?? null;
}

/**
 * Works out whether the era is ending, and if so where the story goes next. The bot is shown a menu of the
 * current era only, so without this nothing tells it that the next scene belongs to another era: it stays on the
 * old code, and none of the new era's entries can load.
 * @returns {{era: string, title: string, last: object, atLast: boolean, scenes: {doc: object, opening: boolean}[]}|null}
 */
function eraEnding(index, era, eraIndex, choice, progress, state, cfg, skip = null, drift = false, first = null, stand = null) {
    const nextEra = followingEra(index, era);
    const nextIndex = nextEra ? index.eras.get(nextEra) : null;
    if (!nextIndex?.ordered.length || !eraIndex.ordered.length) return null;
    // Where the story has got to: the scene the bot names now, or the furthest one it has named in this era.
    const named = [choice.status === 'chosen' ? choice.doc : null, progress?.furthest ? eraIndex.byCode.get(progress.furthest) : null];
    const at = stand ? stand.at : Math.max(-1, ...named.filter(Boolean).map(doc => eraIndex.ordered.indexOf(doc)));
    const left = eraIndex.ordered.length - 1 - at;
    // A side story is played to its end before the period closes.
    const closing = at >= 0 && left < ERA_END_ZONE && !(stand?.rest.length > 1);
    // A time skip can leave the era from anywhere in it. So can the story itself, by playing a scene the book
    // files in the following era: a story of its own does not pass through this era's last scenes first.
    if (!skip && !closing && !drift) return null;
    const byMatch = drift && !skip && !closing;
    // The next era's scenes that fit what is going on now, then the scene it opens with. A scene the player's
    // message points to comes first.
    const scenes = first && byMatch ? [{ doc: first, opening: false }] : [];
    // An era that is running out leads into where the next one opens: that scene comes first, so the example in
    // the menu names it, and the matches by wording follow it.
    if (!skip && !byMatch) scenes.push({ doc: nextIndex.ordered[0], opening: true });
    for (const s of rankScenes(index, nextEra, state, { ...cfg, neighbourEras: false })) {
        if (scenes.length >= NEXT_ERA_SCENES - 1) break;
        if (s.doc.recap || isSide(s.doc) || (s.names < 1 && s.line < 0.5) || scenes.some(x => x.doc === s.doc)) continue;
        // Near the end of an era only the first scenes of the next one are on the way; a match deep inside it is not.
        if (!skip && !byMatch && nextIndex.ordered.indexOf(s.doc) >= NEXT_ERA_EARLY) continue;
        scenes.push({ doc: s.doc, opening: false });
    }
    for (const doc of nextIndex.ordered) {
        // A story that walks into the next era through a scene from its middle has no use for where it opens.
        if (byMatch) break;
        if (scenes.length >= Math.max(scenes.filter(x => !x.opening).length + 1, 3)) break;
        if (!scenes.some(x => x.doc === doc)) scenes.push({ doc, opening: true });
    }
    if (!scenes.length) return null;
    // For a skip: this era and the two after it, with roughly when each falls.
    const chain = [];
    if (skip) {
        for (let e = era; e && chain.length < 3; e = followingEra(index, e)) chain.push({ era: e, title: index.eras.get(e)?.overview?.title ?? '', when: ERA_CALENDAR[e] ?? '' });
    }
    return { era: nextEra, title: nextIndex.overview?.title ?? '', last: eraIndex.ordered[eraIndex.ordered.length - 1], atLast: at >= 0 && left === 0, scenes, skip, chain, byMatch };
}

/**
 * Where a story stands that is in a side story: what is left of it, and the place in the period's order to which it
 * goes back afterwards. That is the furthest scene named of the period; when none has been named, the scene the side
 * story comes after. Scenes of the period that the side story has told itself are not played again.
 * @returns {{chapter: number, rest: object[], at: number}|null} null when the scene named last is no side story's
 */
function sideStand(eraIndex, doc, progress) {
    if (!doc || !isSide(doc)) return null;
    const chapter = eraIndex.sides.filter(d => d.chapter === doc.chapter);
    const back = eraIndex.byCode.get(progress?.furthest) ?? eraIndex.byCode.get(chapter[0]?.after);
    const told = chapter[0]?.until ? eraIndex.ordered.indexOf(eraIndex.byCode.get(chapter[0].until)) : -1;
    return { chapter: doc.chapter, rest: chapter.filter(d => d.position > doc.position), at: Math.max(back ? eraIndex.ordered.indexOf(back) : -1, told) };
}

/** How many scenes past the place a side story belongs to it is still offered without being asked for. */
const SIDE_NEAR = 2;
/** How many are offered to a player who asks for a kind of them ("Is there a Team-Up Mission for us?"). */
const SIDE_KIN = 3;
/** In what share of a side story's scenes somebody has to be named to be one of those who go on it. */
const SIDE_PART = 0.5;
/**
 * How well a side story fits those who are to be in it: "a Team-Up Mission with Bakugo" is one he goes on.
 * @param {object[]} scenes All scenes of the side story
 * @param {{names: string[], weight: number}[]} company Everyone asked for, and the character the player plays
 */
function companyIn(scenes, company) {
    const isIn = (doc, name) => { const words = tokenize(name); return words.length > 0 && words.every(w => doc.tf.has(w)); };
    return company.reduce((sum, who) => sum + (scenes.filter(doc => who.names.some(n => isIn(doc, n))).length >= scenes.length * SIDE_PART ? who.weight : 0), 0);
}
/**
 * The side stories to offer: those the player's message asks for, and those whose place in the period the story has
 * just reached. One that has been begun in this chat is not offered again. While one is being played no other is
 * offered; after its last scene one can be asked for.
 * @param {object|null} from The scene the story stands at, none in a story that has named none
 * @param {(kin: string[]) => {names: string[], weight: number}[]} [companyFor] Who is to go along (see companyIn)
 * @returns {{doc: object, asked: boolean, byName: boolean}[]}
 */
function sidesOnOffer(eraIndex, from, progress, text, companyFor = () => []) {
    if (from && isSide(from) && eraIndex.sides.some(d => d.chapter === from.chapter && d.position > from.position)) return [];
    const begun = new Set([...(progress?.played ?? []).map(code => Number(code.split('.')[0])), ...(progress?.shared ?? [])]);
    const at = from ? eraIndex.ordered.indexOf(from) : -1;
    const stand = sideStand(eraIndex, from, progress)?.at ?? at;
    const offer = [], kin = [];
    let company = null;
    for (const doc of eraIndex.sides) {
        if (doc.position !== 1 || begun.has(doc.chapter)) continue;
        const byName = saysAny(text, doc.asks).length > 0;
        const asked = byName || (!doc.visiting && saysAny(text, doc.hints).length > 0);
        const place = doc.visiting ? -1 : doc.after ? eraIndex.ordered.indexOf(eraIndex.byCode.get(doc.after)) : 0;
        const near = at >= 0 && place >= 0 && at >= place && at - place < (doc.until ? 1 : SIDE_NEAR);
        const anyOfThem = saysAny(text, doc.kin).length > 0;
        if (asked || (near && !anyOfThem)) offer.push({ doc, asked, meant: asked, byName });
        else if (anyOfThem) kin.push({ doc, asked: true, meant: false, byName, near, far: Math.abs(place - stand), fits: companyIn(eraIndex.sides.filter(d => d.chapter === doc.chapter), company ??= companyFor(doc.kin)) });
    }
    // Those with the people asked for first, then the one whose place the story has reached, those at home in this period,
    // and of these the nearest to where the story stands: one winter holds a dozen stories, from Christmas to March. Who
    // names one mission means that one, whatever else is on offer.
    const meant = offer.some(x => x.meant);
    offer.push(...kin.filter(x => !meant || x.near).sort((a, b) => b.fits - a.fits || b.near - a.near || !!a.doc.visiting - !!b.doc.visiting || a.far - b.far).slice(0, SIDE_KIN));
    return offer.sort((a, b) => b.asked - a.asked);
}

/**
 * The chapter a story has moved on to after leaving the one it was following, or 0. The bot named scenes of this
 * era, the last of them near the end of its chapter, then answered the menu with Scene=none: the story has gone
 * somewhere the menu did not offer. In the real chats, when a story that had named no scene two replies or more
 * named one of the same era again, it was in another chapter 59 times in 66. Without this the menu kept offering
 * the old chapter's last beats, which no longer fit, strict matching after Scene=none loaded nothing, and the
 * chapter guard held back the chapter the story had reached. (When the last scene named closes its chapter, the
 * menu already moves on to the next one. On the real chats, moving such a story by its matches sent a camp raid
 * that was just beginning to the chapter where it ends.) Three of the five best matches that have not been played
 * (in this era, at the usual sensitivity) have to lie in the same chapter, and it has to be later than any chapter
 * named.
 * @param {object[]} scored rankScenes at the usual sensitivity
 * @param {ReturnType<typeof readProgress>} progress
 * @returns {number}
 */
function stalledAt(eraIndex, era, scored, progress) {
    if (!progress?.named || (progress.streak ?? 0) < STALL_AFTER) return 0;
    const last = eraIndex.byCode.get(progress.latest);
    if (!last) return 0;
    // (A recap has no place in the order.)
    const chapter = eraIndex.ordered.filter(d => d.chapter === last.chapter);
    const at = chapter.indexOf(last);
    const left = chapter.length - 1 - at;
    if (at < 0 || left < 1 || left > STALL_END_ZONE) return 0;
    const played = new Set(progress.played ?? []);
    const top = scored.filter(x => x.passes && !x.isNeighbour && !x.doc.recap && !isSide(x.doc) && x.doc.era === era && !played.has(x.doc.code)).slice(0, STALL_TOP);
    const count = new Map();
    for (const x of top) count.set(x.doc.chapter, (count.get(x.doc.chapter) ?? 0) + 1);
    const agreed = [...count].find(([, n]) => n >= STALL_AGREE)?.[0] ?? 0;
    return agreed > (Number(progress.chapter) || 0) ? agreed : 0;
}

/**
 * Writes the scene menu the bot is shown.
 * @param {{era: string, current: object|null, next: object[], opening: object[], others: object[], ending?: object|null}} menu
 *   Entries with `code`, `title`, `chapterTitle`; `ending` as eraEnding returns it, with brief entries
 * @returns {string} Empty when there is nothing to offer
 */
function formatMenu(menu) {
    if (!(menu.current ?? menu.next[0] ?? menu.opening[0] ?? menu.others[0])) return '';
    // (A menu with nothing on offer is not written, whatever has been played.)
    // A chapter's title is given once, on the first of its scenes.
    let named = new Set();
    const menuLine = doc => {
        const chapter = doc.code.split('.')[0];
        const withChapter = doc.chapterTitle && doc.chapterTitle !== doc.title && !named.has(chapter);
        named.add(chapter);
        return `${doc.code} ${doc.title}${withChapter ? ` (${Number(chapter) >= SIDE_FROM ? 'side story' : `chapter ${chapter}`}: ${doc.chapterTitle})` : ''}`;
    };
    const lines = [
        `[Canon scene menu for ${menu.era}. This is routing data for you, not story text: never show or mention it.`,
        // The example has a real code only when it is that of the current scene. A small model copies what it is shown: with
        // the best match in it, a chat that stood an hour before the raid went on at "The students find Midnight".
        `In the MHA_CURRENT comment that ends your reply, write Scene={code} as the first item after the bar, for example: <!-- MHA_CURRENT ${menu.era} | Scene=${menu.current?.code ?? '{code}'}; {assignments}; Cast: {names} -->`,
        'The code belongs in that comment only: keep it out of the HUD\'s Scene line and out of the story.',
        // Someone at the other end of a phone, or who appears only as a vision, hallucination or echo, is left out of
        // Cast, and then counts as merely talked about: a few lines of basic information instead of the portrait
        // that says how they speak.
        'Cast also names anyone who takes part unseen (inside a wall, behind a door, in the dark), by phone, text, chat or radio, and anyone who appears in the scene only as a vision, hallucination, dream or echo; a short note in brackets after the name may say so, for example Cast: {names}, {name} (on the phone), {name} (hallucination).',
        'Use the code of the scene below that your reply plays out. When the reply moves on to another listed scene, use that one. When it is an original scene that none of them describes, write Scene=none.',
    ];
    if (menu.current) lines.push(`Current: ${menuLine(menu.current)}`);
    else if (menu.lastNamed) lines.push(`Last scene named in this story: ${menuLine(menu.lastNamed)}`);
    for (const doc of menu.next) lines.push(`Next: ${menuLine(doc)}`);
    if (menu.apart) lines.push('The chapters of this period are separate lives in different years. Stay with the one this story is about.');
    for (const doc of menu.opening) lines.push(`${menu.apart ? 'A life begins with' : 'The era opens with'}: ${menuLine(doc)}`);
    for (const doc of menu.others) lines.push(`${menu.current ? 'Also possible' : 'Possible'}: ${menuLine(doc)}`);
    if (menu.played?.length) {
        const earlier = menu.playedEarlier ? `${menu.playedEarlier} earlier ${menu.playedEarlier === 1 ? 'scene' : 'scenes'}, then ` : '';
        lines.push(`Already played in this story, oldest first: ${earlier}${menu.played.map(doc => `${doc.code} ${doc.title}`).join(' · ')}. They have happened and are not on offer again. Where this story went differently from canon in them, the story stands.`);
    }
    const ending = menu.ending;
    if (ending?.scenes.length) {
        // The next era numbers its chapters from 01 again, so its chapter titles are given afresh.
        named = new Set();
        const where = ending.atLast ? `${ending.last.code} is the last scene of ${menu.era}` : `${menu.era} is almost over: its last scene is ${ending.last.code}`;
        if (ending.skip) {
            const span = spanText(ending.skip.days);
            const order = ending.chain.map(c => `${c.era}${c.title ? ` ${c.title}` : ''}${c.when ? ` (usually ${c.when})` : ''}`).join(', then ');
            lines.push(
                ending.skip.source === 'clock'
                    ? `The last reply moved the clock on${span ? ` ${span}` : ''} (${ending.skip.from} to ${ending.skip.to}) and kept ${menu.era}.`
                    : `The player's message asks for a time skip${span ? ` of ${span}` : ''}.`,
                `A skip can carry the story out of ${menu.era}. In story order: ${order}. The months are a rough guide; this story keeps its own calendar.`,
                `Decide which period the story stands in after the skip, from what has happened in it and how much time has passed. If that is a later period, write its code in place of ${menu.era} in the HUD's Scene line and in the comment in that same reply, for example: <!-- MHA_CURRENT ${ending.era} | Scene=${ending.scenes[0].doc.code}; {assignments}; Cast: {names} -->. Otherwise keep ${menu.era}.`,
            );
        } else if (ending.byMatch) lines.push(
            `What is happening now matches scenes of ${ending.era}${ending.title ? ` (${ending.title})` : ''}, the period that follows ${menu.era}. Its scenes have their own codes.`,
            `If your reply plays one of the ${ending.era} scenes below, the story has moved on to that period: write ${ending.era} in place of ${menu.era} in the HUD's Scene line and in the comment in that same reply, with the scene's code, for example: <!-- MHA_CURRENT ${ending.era} | Scene=${ending.scenes[0].doc.code}; {assignments}; Cast: {names} -->`,
            `If the story is still in ${menu.era}, keep ${menu.era}.`,
        );
        else lines.push(
            `${where}. After it the story continues in ${ending.era}${ending.title ? ` (${ending.title})` : ''}, whose scenes have their own codes.`,
            `When your reply plays one of the ${ending.era} scenes below, or the story has otherwise left ${menu.era} behind, change the period in that same reply: write ${ending.era} in place of ${menu.era} in the HUD's Scene line and in the comment, with the new scene's code, for example: <!-- MHA_CURRENT ${ending.era} | Scene=${ending.scenes[0].doc.code}; {assignments}; Cast: {names} -->`,
            isPastPeriod(menu.era) ? `Until then keep ${menu.era}. If these years were a flashback, the story goes back to the period it came from instead.` : `Until then keep ${menu.era}.`,
        );
        for (const { doc, opening } of ending.scenes) lines.push(`${opening ? `${ending.era} opens with` : `In ${ending.era}`}: ${menuLine(doc)}`);
    }
    return `${lines.join('\n')}]`;
}

/**
 * Chooses what the menu offers: the scene the bot last named, the beats that follow it in the book, and the
 * scenes of the era that best match the conversation.
 */
function buildMenu(eraIndex, era, choice, scored, cfg, ending = null, progress = null, moved = 0, sides = []) {
    const brief = doc => ({ uid: doc.uid, code: doc.code, title: doc.title, chapterTitle: doc.chapterTitle });
    const current = choice.status === 'chosen' ? choice.doc : null;
    // Scenes the bot has named earlier in this chat have been played. They are not offered again, the beats listed
    // as next skip them, and when the latest reply named no scene the menu carries on from the last one named.
    const remember = cfg.playedScenes && progress;
    const playedDocs = remember ? (progress.played ?? []).map(code => eraIndex.byCode.get(code)).filter(doc => doc && doc !== current) : [];
    const played = new Set(playedDocs.map(doc => doc.uid));
    const lastNamed = remember && !current && progress.latest ? (eraIndex.byCode.get(progress.latest) ?? null) : null;
    const listed = new Set();
    const next = [];
    const from = current ?? lastNamed;
    // A period whose chapters are separate lives has no order to follow from one chapter into the next.
    const apart = !!eraIndex.overview?.past?.apart;
    if (from) {
        listed.add(from.uid);
        // A recap the bot named has no place in the order, so nothing follows it. A story that has left the
        // chapter of the last scene named (see stalledAt) carries on where the chapter it has moved to begins.
        // A side story goes on to its own end, and then back to where the period stood.
        const side = sideStand(eraIndex, from, progress);
        const at = side ? side.at : eraIndex.ordered.indexOf(from);
        const after = moved && from === lastNamed ? eraIndex.ordered.filter(d => d.chapter === moved)
            : side ? [...side.rest, ...eraIndex.ordered.slice(at + 1)]
            : at < 0 ? [] : eraIndex.ordered.slice(at + 1);
        for (const doc of after) {
            if (next.length >= Math.max(0, cfg.menuNext)) break;
            if (played.has(doc.uid) || (apart && doc.chapter !== from.chapter)) continue;
            next.push(doc);
            listed.add(doc.uid);
        }
    }
    // Without a scene to carry on from there is room for more candidates.
    const room = Math.max(0, cfg.menuOthers) + (from ? 0 : Math.max(0, cfg.menuNext));
    const others = [];
    // A side story the player asks for comes first. One that is only near its place comes on top of the matches.
    for (const { doc, asked } of sides) {
        if (listed.has(doc.uid)) continue;
        if (asked) others.push(doc);
        listed.add(doc.uid);
    }
    for (const s of scored) {
        if (others.length >= room) break;
        // A recap is reference for after the event, not a scene to play.
        if (s.isNeighbour || s.doc.recap || listed.has(s.doc.uid) || played.has(s.doc.uid)) continue;
        // A candidate has to share at least a name with the conversation, or most of the HUD's own line.
        if (s.names < 1 && s.line < 0.5) continue;
        others.push(s.doc);
        listed.add(s.doc.uid);
    }
    for (const { doc, asked } of sides) if (!asked && !others.includes(doc)) others.push(doc);
    // A fresh era with nothing to go on: offer where it begins.
    // The years long before the story are mostly chosen in the player's first message, whose names fit half of their
    // scenes: there the beginning is offered as well, that of the life in question where the chapters are lives.
    const fresh = isPastPeriod(era) && !from;
    const inLine = eraIndex.ordered.filter(doc => !played.has(doc.uid));
    const opening = from || (others.length && !fresh) ? []
        : apart ? inLine.filter((doc, i) => doc.chapter !== inLine[i - 1]?.chapter && (!others.length || doc.chapter === others[0].chapter))
            : inLine.slice(0, others.length ? 1 : 3);
    for (const doc of opening) if (others.includes(doc)) others.splice(others.indexOf(doc), 1);
    // The line of what has been played names the most recent ones and counts the rest.
    const shown = playedDocs.slice(-PLAYED_SHOWN);
    const menu = {
        era, apart, current: current && brief(current), next: next.map(brief), opening: opening.map(brief), others: others.map(brief),
        lastNamed: lastNamed && brief(lastNamed), played: shown.map(brief), playedEarlier: playedDocs.length - shown.length,
        ending: ending && { era: ending.era, title: ending.title, atLast: ending.atLast, last: brief(ending.last), scenes: ending.scenes.map(x => ({ doc: brief(x.doc), opening: x.opening })), skip: ending.skip ?? null, chain: ending.chain ?? [], byMatch: !!ending.byMatch },
    };
    return { ...menu, text: formatMenu(menu) };
}

// ---------------------------------------------------------------------------------------------------------------
// The years long before the story
// ---------------------------------------------------------------------------------------------------------------

/** What a player writes who wants to play years long gone, or a scene from them. */
const RE_EARLY_YEARS = new RegExp([
    String.raw`\b(?:childhood|boyhood|girlhood|infancy|flash-?backs?|back ?stor(?:y|ies)|origin(?:s| story)?|birth|born|orphans?|prequel|pre-?u\.?\s?a\b)`,
    String.raw`\b(?:years?|decades?|generations?|centur(?:y|ies)|long) (?:ago|before|earlier|prior)\b`,
    String.raw`\b(?:as|was|were|is|am|when|still|just) (?:\w+ ){0,3}(?:child(?:ren)?|kids?|boys?|girls?|infants?|bab(?:y|ies)|toddler|teen(?:ager)?|little|young)\b`,
    String.raw`\b(?:child|kid|young|younger|little|baby|toddler|teen(?:age)?)\s+(?=[A-Z])`,
    String.raw`\b(?:early|first|younger|earliest) (?:years|days|life|lives)\b|\bdawn of quirks\b|\b(?:\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen)[- ]years?[- ]old\b`,
].join('|'), 'i');
/** The ones that ask for a scene from the past out loud. In the main story nothing less brings the list up. */
const RE_FLASHBACK = /\b(?:flash-?backs?|childhood|back ?stor(?:y|ies)|pre-?u\.?\s?a\b)|\b(?:years?|decades?|generations?|centuries) (?:ago|before|earlier)\b/i;

/** What a player writes when the past breaks into the present, said outright: a flashback, being small again. */
const RE_RELIVED = new RegExp([
    String.raw`\bflash-?backs?\b|\bptsd\b|\breliv(?:e|es|ed|ing)\b|\bflash(?:es)? of (?:the |a |my |his |her |their )?(?:past|memor|childhood)`,
    String.raw`\bi(?:'m| am) (?:not|no longer) (?:really |even )?(?:here|in the present)\b(?! (?:to|for|because))|\b(?:small|little|young|a (?:child|kid|boy|girl)|(?:\d|five|six|seven|eight|nine|ten|eleven|twelve|thirteen)(?: years old)?) again\b`,
    String.raw`\b(?:back|dragged|thrown|pulled|transported) (?:back )?(?:in|into|to) (?:that|the) (?:night|day|room|house|past|memory)\b`,
].join('|'), 'i');
/** The weaker signs, which come up in talk about yesterday just as well. */
const RE_REMEMBERED = new RegExp([
    String.raw`\bmemor(?:y|ies)\b|\bremember(?:s|ed|ing)?\b|\brecall(?:s|ed|ing)?\b|\bnightmares?\b|\bdream(?:s|ed|t|ing)?\b|\bback then\b|\bhaunt(?:s|ed|ing)?\b|\btrauma`,
    String.raw`\b(?:years?|decades?) ago\b|\bchildhood\b|\bwhen (?:i|he|she|they|we) (?:was|were) (?:still |just |only )?(?:a |little|small|young|\d)|\bthe past\b|\bcan still (?:hear|see|feel|smell|taste)\b`,
].join('|'), 'i');
/** The end of a flashback, in the card's own words or in the story's. One that "stops me cold" or "breaks over me" is only starting. */
const RE_FLASHBACK_OVER = /\b(?:return(?:s|ing)? from|back from|out of|exit|end(?: of)?|leave|stop)(?: the| this| my)? flash-?back\b|\bflash-?back (?:is over|is done|ends|ended|fades|faded|(?:stops|stopped|breaks off|broke off)(?=\s*(?:[.,;:!?*)\n]|$|and\b)))|\bback (?:to|in|into) the present\b/i;
/** Someone small, or their family: with one of these the memory is most likely one of those years. */
const RE_FAMILY = /\b(?:small|little|family|child(?:hood|ren)?|kids?|bab(?:y|ies)|boy|girl|young(?:er)?|years ago|mothers?|mom(?:my)?|mum|mama|fathers?|dad(?:dy)?|papa|parents?|brothers?|sisters?|master|grand(?:pa|ma|father|mother))\b/i;
/**
 * What it takes for a scene to be the one that is remembered: words of its own that the message uses too, names of
 * those who are there anyway left out. Only telling words count ("sparrow" weighs 7, "kettle" 8; "look" and "hand"
 * weigh 2 and say nothing), and the weights have to add up: to less when the player says outright that the past comes
 * back or speaks of family and childhood. The usual match by wording is no measure here: a nice smile at Toga in a
 * nice dream scores higher than most real memories. Measured on 4,337 real messages and on written ones.
 */
const MEMORY_TELLING = 2.5;
const MEMORY_WORDS = 3;
const MEMORY_WEIGHT = 12;
const MEMORY_WEIGHT_WEAK = 18;
/** The same for a flashback that is asked for by that name, which is often done in a few words. */
const FLASHBACK_WORDS = 2;
const FLASHBACK_WEIGHT = 7.5;
const RE_BY_NAME = /\bflash-?backs?\b|\bptsd\b|\breliv(?:e|es|ed|ing)\b/i;
/** Words that count as one when a memory is looked up: what the player calls "mom" is "mother" in the book. */
const SAME_WORD = new Map(['mother mom mommy mum mama', 'father dad daddy papa', 'brother bro', 'sister sis', 'baby infant newborn', 'find found', 'shoot shot shooting', 'take took taken taking',
    'die died dies dying death dead', 'kill killed killing murder murdered', 'freeze froze frozen', 'fall fell fallen', 'wake woke woken', 'leave left', 'steal stole stolen', 'give gave given', 'drown drowned drowning', 'hit struck slapped slap']
    .flatMap(line => { const all = [...new Set(tokenize(line))]; return all.map(w => [w, all]); }));
/** What a word counts at most that only the list of other words has: it may be missing from the rest of the book by chance. */
const CUE_WEIGHT = 5;
/** What a word counts more when that list has it: those words say what the scene is about. */
const CUE_BONUS = 1;
/** How much of a long message is read before and after the sign that something is remembered: more of it for a flashback. */
const MEMORY_WINDOW = [300, 700];
const MEMORY_WINDOW_WEAK = [150, 350];

/**
 * The scene from the years long before the story that the player's message goes back to, for a moment that stays in
 * the present: a burst of fire at the Sports Festival, and Dabi is in his mother's room again. The period of the
 * story does not change and nobody turns into a child; the one scene comes along as a memory.
 *
 * It takes a sign that something is remembered, someone those years are about (in the scene or named), and a scene
 * the message really describes. A memory goes on in the next message without the sign being repeated.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {string|null} era
 * @param {ReturnType<typeof readState>} state
 * @param {string} [before] The player's message before this one
 * @returns {{doc: object, score: number, words: string[]}|null} The scene, and the telling words it shares with the message
 */
function memoryScene(index, era, state, before = '') {
    const said = straight(state.userText);
    if (!said.trim() || !era || !index.eras.has(era) || isPastPeriod(era) || RE_FLASHBACK_OVER.test(said)) return null;
    const sign = RE_RELIVED.exec(said) ?? RE_REMEMBERED.exec(said);
    const earlier = straight(before);
    if (!sign && !(RE_RELIVED.test(earlier) && !RE_FLASHBACK_OVER.test(earlier))) return null;
    const around = `${state.cast.join(', ')}\n${said}`;
    const at = sign?.index ?? 0;
    const [back, on] = RE_RELIVED.test(said) || !sign ? MEMORY_WINDOW : MEMORY_WINDOW_WEAK;
    const read = said.slice(Math.max(0, at - back), at + on);
    const words = new Set(tokenize(read));
    for (const name of tokenize(state.cast.join(', '))) words.delete(name);
    let best = null;
    for (const past of index.eraOrder.filter(isPastPeriod)) {
        const eraIndex = index.eras.get(past);
        const about = eraIndex?.overview?.past;
        if (!about || !saysAny(around, [...(about.who ?? []), ...(about.then ?? [])]).length) continue;
        // Where every chapter is the life of someone else, it has to be a life of someone who is there or named, and
        // the name alone is no sign of a memory.
        const theirs = about.lives ? new Set(Object.keys(about.lives).filter(c => saysAny(around, about.lives[c]).length).map(Number)) : null;
        const names = new Set(about.lives ? tokenize(Object.values(about.lives).flat().join(', ')) : []);
        for (const doc of eraIndex.docs) {
            if (doc.kind === 'overview' || (theirs && !theirs.has(doc.chapter))) continue;
            // The form of each word that the scene has, its own text first; two words for one thing count once.
            const own = doc.own ?? doc.tf;
            const formOf = w => { const forms = SAME_WORD.get(w) ?? [w]; return forms.find(f => own.has(f)) ?? forms.find(f => doc.cues?.has(f)); };
            const shared = [...new Set([...words].filter(w => !names.has(w)).map(formOf).filter(Boolean))];
            const rarity = w => (own.has(w) ? eraIndex.rarity(w) : Math.min(CUE_WEIGHT, eraIndex.rarity(w)));
            const weigh = list => list.reduce((sum, w) => sum + rarity(w) + (doc.cues?.has(w) ? CUE_BONUS : 0), 0);
            // Every shared word helps to choose between the scenes; whether it is a memory at all is up to the telling ones.
            const all = weigh(shared);
            const telling = shared.filter(w => rarity(w) >= MEMORY_TELLING || doc.cues?.has(w));
            if (!best || all > best.all) best = { doc, all, score: weigh(telling), words: telling };
        }
    }
    const sure = RE_RELIVED.test(said) || !sign || RE_FAMILY.test(read);
    const byName = RE_BY_NAME.test(said);
    return best && best.words.length >= (byName ? FLASHBACK_WORDS : MEMORY_WORDS) && best.score >= (byName ? FLASHBACK_WEIGHT : sure ? MEMORY_WEIGHT : MEMORY_WEIGHT_WEAK) ? best : null;
}

/**
 * The messages as they stood before a flashback, for the reply that ends it. The bot's last reply still carries the
 * code, the cast and the states of the past, and the reply to come is set in the present again.
 * @param {{mes: string, is_user: boolean}[]} messages
 * @returns {{mes: string, is_user: boolean}[]|null} null when no flashback is being left
 */
function afterFlashback(messages) {
    const last = messages?.[messages.length - 1];
    if (!last?.is_user || !RE_FLASHBACK_OVER.test(straight(last.mes))) return null;
    const eraOf = m => (m.is_user ? null : readState([m]).era);
    let left = false;
    for (let i = messages.length - 2; i >= 0; i--) {
        const era = eraOf(messages[i]);
        if (!era) continue;
        if (!era.startsWith('MHA-VIG-FB-')) return left ? [...messages.slice(0, i + 1), last] : null;
        left = true;
    }
    return null;
}

/** The greeting and one reply that only talks about the setup: up to here a chat counts as just beginning. */
const GUESS_REPLIES = 2;

const saysAny = (text, terms, flags = 'iu') => (terms ?? []).filter(t => new RegExp(`(?<![\\p{L}\\p{N}])${plainLetters(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, flags).test(text));
/**
 * Names of those years that are also a word or an everyday name: "I have died twice", "Mina is my sister". One of them
 * alone does not make a chat with no other sign of this world a story of it.
 */
const EVERYDAY_NAMES = new Set(['Twice', 'Stain', 'Overhaul', 'Hawks', 'Toga', 'Bruce', 'Mina', 'Jin', 'Rei', 'Hana', 'Nana', 'Nao', 'Banjo', 'Lariat', 'Kotaro', 'Manami', 'Tensei', 'Natsuo', 'Fuyumi', 'Tamaki']);

/**
 * The periods from long before the story that the moment may belong to. Nothing else tells the bot that All For One's
 * childhood, for one, has a code of its own: it stays on MHA-00, and none of those years can load.
 *
 * Before the main story starts it is enough that the player speaks of early years and of someone they are about, that
 * the bot has put a person in a state from those years, or that someone is there who lived only then. Later on the
 * player has to ask for the past: people talk about their childhood all the time.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {string|null} era
 * @param {ReturnType<typeof readState>} state
 * @param {number} [replies] How many replies of the bot the whole chat has, the greeting included
 * @param {ReturnType<typeof memoryScene>} [memory] The scene of those years that goes out with this reply as a memory
 * @returns {{periods: {era: string, title: string, when: string}[], guess: string|null, sure: boolean, text: string}|null}
 *   `sure`: the message names someone who can only be of this world, or two people of those years.
 *   `guess`: the one period the player's message describes, for a story that is only beginning and has none yet. A
 *   story under way whose replies carry no HUD may well speak of a childhood; it is not moved there.
 */
function earlierYears(index, era, state, replies = 0, memory = null) {
    const all = index.eraOrder.filter(e => isPastPeriod(e) && index.eras.get(e)?.overview?.past).map(e => index.eras.get(e).overview);
    if (!all.length) return null;
    const said = straight(state.userText);
    if (RE_FLASHBACK_OVER.test(said)) return null;
    const early = !era || !index.eras.has(era) || era === 'MHA-00' || era.startsWith('MHA-VIG');
    const inPast = isPastPeriod(era);
    const asked = (early ? RE_EARLY_YEARS : RE_FLASHBACK).test(said);
    const cast = state.cast.join(', ');
    const codes = new Set(state.assignments.map(a => a.code));
    const rated = [];
    for (const doc of all) {
        if (doc.era === era) continue;
        const { who = [], then = [], words = [], codes: own = [] } = doc.past;
        const named = saysAny(said, [...who, ...then]);
        const signs = saysAny(said, words);
        const lived = early && (saysAny(cast, then).length > 0 || own.some(c => codes.has(c)));
        // Someone who lives through several of these periods is told of the others while in one of them.
        const same = inPast && saysAny(cast, who).length > 0;
        if (!(asked && named.length) && !lived && !same && doc.era !== memory?.doc.era) continue;
        rated.push({ doc, score: named.length + signs.length * 2 + (saysAny(said, then).length ? 2 : 0) });
    }
    if (!rated.length) return null;
    const best = [...rated].sort((a, b) => b.score - a.score);
    const guess = !era && replies <= GUESS_REPLIES && asked && best[0].score > (best[1]?.score ?? 0) && saysAny(said, [...(best[0].doc.past.who ?? []), ...(best[0].doc.past.then ?? [])]).length ? best[0].doc.era : null;
    const written = guess ? saysAny(said, [...(best[0].doc.past.who ?? []), ...(best[0].doc.past.then ?? [])], 'u').filter(n => n !== 'Demon Lord') : [];
    const sure = written.some(n => !EVERYDAY_NAMES.has(n)) || new Set(written).size > 1;
    const periods = rated.map(({ doc }) => ({ era: doc.era, title: doc.title, when: doc.past.when ?? '' }));
    const now = era && index.eras.has(era) ? era : null;
    const text = [
        '[Years long before the story have periods of their own in the lorebook. This is routing data for you, not story text: never show or mention it.',
        ...periods.map(p => `${p.era} ${p.title}${p.when ? `: ${p.when}` : ''}`),
        ...(memory && now ? [`The player's message goes back to ${memory.doc.era} ${memory.doc.code} "${memory.doc.title}". That scene is in the lorebook for this reply, marked as a memory. If it only comes back to someone for a moment, write it as a memory inside the present scene: keep ${now} and everyone's present states, and leave people who are only in the memory out of Cast. If the reply is set there instead, its scene is ${memory.doc.code}.`] : []),
        `When the scene is set in one of these times, whether the story is played there or goes back there for a flashback, write that code${now ? ` in place of ${now}` : ''} in the HUD's Scene line and in the MHA_CURRENT comment in that same reply.${now ? ` Otherwise keep ${now}.` : ''}]`,
    ].join('\n');
    return { periods, guess, sure, text };
}

/**
 * Chooses which story entries should be active for this turn.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {ReturnType<typeof readState>} state
 * @param {Partial<typeof DEFAULT_SETTINGS>} [settings]
 * @param {{eraOverride?: string|null, pins?: number[], branches?: string[], progress?: ReturnType<typeof readProgress>}} [prefs]
 *   Per-chat choices, and how far the bot has taken the story in this era (see readProgress)
 */
function select(index, state, settings = {}, prefs = {}) {
    const cfg = { ...DEFAULT_SETTINGS, ...settings };
    const limits = SENSITIVITY[cfg.sensitivity] ?? SENSITIVITY[DEFAULT_SETTINGS.sensitivity];
    const era = normalizeEra(prefs.eraOverride) ?? state.era;
    const result = {
        era,
        eraSource: prefs.eraOverride && normalizeEra(prefs.eraOverride) ? 'your override' : state.eraSource,
        eraKnown: !!(era && index.eras.has(era)),
        picks: [],
        nearMisses: [],
        considered: 0,
    };
    const chosen = new Map();
    const label = t => index.labels?.get(t) ?? t;
    const pick = (doc, reason, extra = {}) => {
        if (!doc || chosen.has(doc.uid)) return;
        chosen.set(doc.uid, { uid: doc.uid, id: doc.id, era: doc.era, kind: doc.kind, title: doc.title, chapterTitle: doc.chapterTitle, chapter: doc.chapter, position: doc.position, chars: doc.chars, reason, ...extra });
    };

    for (const doc of index.special.continuity) pick(doc, 'always on');
    const eraIndex = era ? index.eras.get(era) : null;
    if (eraIndex?.overview) pick(eraIndex.overview, 'era overview');
    if (era?.startsWith('MHA-VIG') && !isPastPeriod(era)) for (const doc of index.special.routing) pick(doc, 'Vigilantes continuity');

    // Scenes
    // The scene the bot named in its routing comment. It is loaded as it stands; wording decides the rest.
    const choice = cfg.sceneMenu ? resolveChoice(eraIndex, state.scene, era) : { status: 'off' };
    // When the bot has just called the scene original, only a very clear wording match still gets in. Not when the
    // story has left the chapter it was following (see stalledAt): the scenes of the chapter it is in now are what
    // it needs, and the matches at the usual sensitivity are what tell which chapter that is.
    // The side story the scene named last belongs to, if it does: its other scenes are found by wording as well then.
    const lastDoc = choice.status === 'chosen' ? choice.doc : eraIndex?.byCode.get(prefs.progress?.latest) ?? null;
    const side = cfg.sceneMenu && eraIndex ? sideStand(eraIndex, lastDoc, prefs.progress) : null;
    cfg.side = side?.chapter ?? 0;
    const sides = cfg.sceneMenu && eraIndex ? sidesOnOffer(eraIndex, lastDoc, prefs.progress, String(state.userText ?? ''), prefs.companyFor) : [];
    cfg.sidesOpen = sides.map(x => x.doc);
    const calledOriginal = choice.status === 'none' && choice.age === 0;
    const mayStall = cfg.sceneMenu && cfg.moveOnStall && !!eraIndex && !!prefs.progress?.named && (prefs.progress.streak ?? 0) >= STALL_AFTER;
    const usual = mayStall || !calledOriginal ? rankScenes(index, era, state, cfg) : null;
    const moved = mayStall ? stalledAt(eraIndex, era, usual, prefs.progress) : 0;
    const strict = calledOriginal && !moved;
    const matchCfg = strict ? { ...cfg, sensitivity: 'strict' } : cfg;
    const matchLimits = strict ? SENSITIVITY.strict : limits;
    const scored = strict ? rankScenes(index, era, state, matchCfg) : usual;
    result.considered = scored.considered;

    const anchor = choice.status === 'chosen' && choice.age <= CHOICE_MAX_AGE && cfg.maxScenes > 0 ? choice.doc : null;
    const anchorScore = anchor ? (scored.find(x => x.doc === anchor)?.combined ?? 0) : 0;
    result.choice = { status: choice.status, raw: choice.raw ?? '', age: choice.age ?? 0, code: choice.doc?.code ?? null, title: choice.doc?.title ?? '', loaded: !!anchor, heldBack: 0, moved };

    // The bot's era label can lag or run ahead by one, so a neighbouring era's scene is allowed in,
    // but only when it clearly beats everything the labelled era has to offer.
    const bestInEra = scored.find(x => x.passes && !x.isNeighbour)?.combined ?? 0;
    // A recap of the era that follows tells what has not happened yet, however well its wording matches.
    const recapAhead = x => x.isNeighbour && x.doc.recap && compareEras(x.doc.era, era) > 0;
    // In a story of its own the player's newest message can point at a scene of the following era. That scene is
    // let in without having to beat this era's best, which the earlier conversation keeps high.
    const nextEra = eraIndex ? followingEra(index, era) : null;
    const ownStory = (prefs.progress?.streak ?? 0) >= GUARD_OWN_AFTER;
    const pointed = cfg.leadOnMatch && cfg.sceneMenu && cfg.neighbourEras && cfg.maxScenes > 0 && nextEra && ownStory
        ? saidScene(index, era, nextEra, state, scored, cfg) : null;
    let passing = scored.filter(x => x.passes && !recapAhead(x) && (!x.isNeighbour || x === pointed || x.combined > bestInEra * NEIGHBOUR_MARGIN));
    if (anchor) {
        const ahead = x => x.doc.era === anchor.era && x.doc.chapter === anchor.chapter && x.doc.position > anchor.position + 1
            && x.combined <= anchorScore * AHEAD_MARGIN;
        result.choice.heldBack = passing.filter(ahead).length;
        passing = passing.filter(x => x.doc !== anchor && !ahead(x));
    }

    // Chapter guard. Wording cannot tell how far the story has got inside an era: a scene from the end of an arc
    // names the same people and places as one from its start. Once the bot uses the scene menu, the furthest
    // chapter it has named is where the story is, and scenes found by wording from well past that stay out.
    // A scene the HUD's own scene line describes is let through, and the bot can always name a later scene
    // from the menu, which moves the story on.
    // Chapters that are separate lives have no far end to hold back.
    const progress = cfg.sceneMenu && cfg.holdAhead && eraIndex && !eraIndex.overview?.past?.apart ? (prefs.progress ?? null) : null;
    if (progress) {
        const chapters = [...new Set(eraIndex.ordered.map(d => d.chapter))].sort((a, b) => a - b);
        // (A side story counts as the place in the period it comes after.)
        const named = Math.max(Number(progress.chapter) || 0, side ? eraIndex.ordered[side.at]?.chapter ?? 0 : anchor ? anchor.chapter : 0);
        // A story of its own names no scenes: the bot answers the menu with Scene=none reply after reply. It has
        // no place in the book's order to hold on to, and "only just begun" is wrong for it: it may have walked
        // into the period half-way through. After a few such replies in a row, in this period or the one before,
        // its place is taken from the scene of this period that matches the moment best.
        // The years long before the story are often entered in the middle, so there this holds from the first reply.
        const own = cfg.guardFromMatch && named === 0 && ((progress.streak ?? 0) >= GUARD_OWN_AFTER || isPastPeriod(era))
            ? (passing.find(x => !x.isNeighbour && !x.doc.recap && !isSide(x.doc) && x.doc.era === era)?.doc.chapter ?? 0) : 0;
        // A chapter number the era does not have counts as the nearest one below it. Nothing named yet in this
        // era, and no place of its own, means the era has only just begun.
        // A story that has left the chapter it was following stands in the chapter it has moved to.
        const reached = chapters.filter(c => c <= Math.max(named, own, moved)).pop() ?? chapters[0] ?? 0;
        const limit = reached + Math.max(0, Math.round(Number(cfg.aheadChapters)) || 0);
        // A recap counts as the era's last chapter wherever the book files it, and the HUD line does not let it
        // through early.
        const chapterOf = doc => (doc.recap ? Math.max(doc.chapter, eraIndex.lastChapter) : doc.chapter);
        const tooFar = x => !x.isNeighbour && !isSide(x.doc) && (x.doc.recap || !x.viaLine) && x.doc.era === era && chapterOf(x.doc) > limit;
        result.progress = { chapter: reached, limit, named: named > 0, own: own > 0, heldBack: passing.filter(tooFar).length, ...(moved && reached === moved ? { moved: true } : {}) };
        passing = passing.filter(x => !tooFar(x));
    }
    const top = passing[0];
    const best = top?.combined ?? 0;
    if (top) {
        const rank = x => x.combined * (x.doc.era === top.doc.era && x.doc.chapter === top.doc.chapter ? SAME_CHAPTER_BONUS : 1);
        passing.sort((a, b) => rank(b) - rank(a));
    }
    let usedChars = 0;
    let sceneCount = 0;
    if (anchor) {
        pick(anchor, choice.age === 0 ? 'chosen by the bot' : 'chosen by the bot earlier');
        usedChars += anchor.chars;
        sceneCount++;
        // The beat that follows it in the chapter, so the story can move on without waiting a turn for its entry.
        const following = (isSide(anchor) ? eraIndex.sides : eraIndex.ordered).filter(d => d.chapter === anchor.chapter && d.position > anchor.position).slice(0, Math.max(0, cfg.chosenLookahead));
        for (const doc of following) {
            if (sceneCount >= cfg.maxScenes) break;
            // Only when the conversation has something to do with it (see NEXT_MIN_COVERAGE).
            const support = scored.find(x => x.doc === doc);
            if (!support || (support.coverage < NEXT_MIN_COVERAGE && !support.names)) {
                result.choice.nextHeld = (result.choice.nextHeld ?? 0) + 1;
                continue;
            }
            pick(doc, 'next beat');
            usedChars += doc.chars;
            sceneCount++;
        }
    }
    // The scene the player's message points to goes in before the matches by wording, which could crowd it out.
    if (pointed && sceneCount < cfg.maxScenes && !chosen.has(pointed.doc.uid)) {
        usedChars += pointed.doc.chars;
        sceneCount++;
        pick(pointed.doc, 'matches your message (neighbouring era)', { score: pointed.combined, coverage: pointed.coverage, hits: pointed.hits.map(label) });
    }
    // So does a side story the player asks for by name: the reply that opens it needs its first scene.
    for (const { doc, byName } of sides) {
        if (!byName || sceneCount >= cfg.maxScenes || chosen.has(doc.uid)) continue;
        usedChars += doc.chars;
        sceneCount++;
        pick(doc, 'the side story you ask for');
    }
    for (const s of passing) {
        if (sceneCount >= cfg.maxScenes) break;
        if (chosen.has(s.doc.uid)) continue;
        if (s.combined < best * matchLimits.relative) continue;
        if (sceneCount > 0 && usedChars + s.doc.chars > cfg.maxSceneChars) continue;
        usedChars += s.doc.chars;
        sceneCount++;
        const reason = s.isNeighbour ? 'matches the scene (neighbouring era)' : s.viaLine ? 'matches the HUD line' : 'matches the scene';
        pick(s.doc, reason, { score: s.combined, coverage: s.coverage, hits: s.hits.map(label) });
    }

    // Optional: the beat that follows the best match in the same chapter.
    if (cfg.lookahead > 0 && passing[0] && !passing[0].isNeighbour) {
        const top = passing[0].doc;
        const following = eraIndex.docs
            .filter(d => d.chapter === top.chapter && d.position > top.position && !d.recap)
            .sort((a, b) => a.position - b.position)
            .slice(0, cfg.lookahead);
        for (const doc of following) pick(doc, 'next beat');
    }

    // While the era is ending, the menu also shows where the following one begins.
    // A time skip does the same from anywhere in the era, and adds the periods that follow with their months.
    const skip = cfg.sceneMenu && cfg.skipHint && eraIndex ? readSkip(state, era) : null;
    // So does a scene of the following era that matched the moment well enough to be loaded just above, in a
    // story of its own: one whose last replies named no scene of the book. A story that follows the book reaches
    // the era's last scenes and gets the ordinary lead there; on the real chats a match alone was followed by a
    // move to that era only four times in ten.
    const drift = !!cfg.leadOnMatch && !!nextEra && ownStory
        && [...chosen.values()].some(p => p.era === nextEra && /\(neighbouring era\)$/.test(p.reason));
    const first = pointed && chosen.has(pointed.doc.uid) ? pointed.doc : null;
    const ending = cfg.sceneMenu && eraIndex ? eraEnding(index, era, eraIndex, choice, prefs.progress ?? null, state, cfg, skip, drift, first, side) : null;
    result.menu = cfg.sceneMenu && eraIndex ? buildMenu(eraIndex, era, choice, scored, cfg, ending, prefs.progress ?? null, moved, sides) : null;

    result.nearMisses = scored.filter(x => !chosen.has(x.doc.uid)).slice(0, 4)
        .map(x => ({ uid: x.doc.uid, title: x.doc.title, era: x.doc.era, score: x.combined, coverage: x.coverage, hits: x.hits.map(label) }));

    // Divergence branches the player has switched on (or the bot has declared).
    // Where the what-ifs that hold have been worked out already (see whatif.js), those are the ones, and one of them
    // says nothing yet of the periods before its turning point.
    const activeBranches = new Set(prefs.active ?? [...(prefs.branches ?? []), ...(state.branches ?? [])]);
    const at = storyPeriod(era);
    for (const code of activeBranches) {
        if (prefs.active && at !== null && at < (BY_ID.get(code)?.from ?? 0)) continue;
        for (const doc of index.branches.get(code) ?? []) {
            if (doc.kind === 'outcome' || !doc.applicableEras || (era && doc.applicableEras.includes(era))) pick(doc, `branch ${code}`);
        }
    }

    for (const uid of prefs.pins ?? []) pick(index.docs.get(Number(uid)), 'pinned');

    // Who knows what: the page on disclosures, cut to the secrets in play and to what this period has revealed.
    result.disclosure = null;
    const period = storyPeriod(era);
    const page = cfg.disclosures && period !== null && result.eraKnown ? index.special.reference.find(d => d.id === DISCLOSURE_ID && d.text) : null;
    const call = page ? disclosureCall(state) : null;
    if (call) {
        const cut = disclosureText(page.text, call.headings, period);
        if (cut.text) {
            pick(page, `who knows what (${call.signs.slice(0, 3).join(', ')})`, { chars: cut.text.length, text: cut.text, sections: cut.sections });
            result.disclosure = { sections: cut.sections, sentences: cut.sentences, hidden: cut.hidden };
        }
    }

    result.picks = [...chosen.values()].sort((a, b) =>
        (a.era ? 1 : 0) - (b.era ? 1 : 0)
        || compareEras(a.era, b.era)
        || (a.kind === 'overview' ? -1 : 0) - (b.kind === 'overview' ? -1 : 0)
        || a.chapter - b.chapter
        || a.position - b.position);
    return result;
}

/**
 * Finds entries by title for the pin command.
 * @param {ReturnType<typeof buildIndex>} index
 * @param {string} text
 * @param {number} [limit]
 */
function searchTitles(index, text, limit = 8) {
    const wanted = new Set(tokenize(text));
    const era = normalizeEra(text);
    if (!wanted.size && !era) return [];
    const out = [];
    for (const doc of index.docs.values()) {
        if (!doc.era && !doc.branch) continue;
        const titleTerms = new Set(tokenize(`${doc.title} ${doc.chapterTitle}`));
        let overlap = 0;
        for (const t of wanted) if (titleTerms.has(t)) overlap++;
        if (!overlap) continue;
        out.push({ uid: doc.uid, era: doc.era, title: doc.title, chapterTitle: doc.chapterTitle, rank: overlap / Math.max(1, wanted.size) + (era && doc.era === era ? 0.5 : 0) });
    }
    return out.sort((a, b) => b.rank - a.rank).slice(0, limit);
}

return { DEFAULT_SETTINGS, SENSITIVITY, tokenize, plainLetters, analyse, showsThisWorld, isNotEnglish, isFewWords, isTooLittle, NOT_SURE_NOTE, stripMarkup, isThere, normalizeEra, parseHud, parseSceneChoice, SIDE_FROM, SHARED_FROM, readProgress, CHANGES_LIMIT, parseChanged, parseHappened, parsePlayer, readChanges, sceneTrail, readState, buildQuery, FACTS_LIMIT, cleanFacts, formatFacts, readTracker, dayOfYear, readSkip, ERA_CALENDAR, disclosureText, disclosureCall, MEMORY_NOTE, ELSEWHERE_NOTE, sceneIsElsewhere, scenesElsewhere, isPastPeriod, compareEras, buildIndex, storyView, rankScenes, followingEra, formatMenu, memoryScene, afterFlashback, earlierYears, select, searchTitles };
})();

// ---- lib/embedded.js ----
const __mha_embedded = (() => {
const { whatIfsOf } = __mha_whatif;
/**
 * MHA - Helper Bot Extension — rules stored on the entries themselves.
 *
 * A "slim" lorebook has no regex keys. Each entry the router manages carries its rule as plain data under
 * `extensions.mha_router`, for example:
 *
 *   characters:  { "book": "characters", "kind": "state", "names": ["Himiko Toga", "Toga"], "code": "TG07",
 *                  "eras": "MHA-18, MHA-FILM-02..MHA-FILM-03", "code_eras": "MHA-16..MHA-18", "group": "…" }
 *   world:       { "book": "world", "kind": "topic", "terms": ["Gunga Mountain Villa"], "eras": "MHA-16..MHA-18" }
 *
 * This module reads and writes that form and turns it into the same table shape the shipped rule tables use, so
 * characters.js and world.js work on either source.
 *
 * Pure logic, no SillyTavern or DOM dependencies.
 */



/** Every era code, in story order. An era set is written against this list. */
const ERAS = Object.freeze([
    ...Array.from({ length: 25 }, (_, i) => `MHA-${String(i).padStart(2, '0')}`),
    'MHA-FILM-01', 'MHA-FILM-02', 'MHA-FILM-03', 'MHA-FILM-04',
    ...Array.from({ length: 10 }, (_, i) => `MHA-VIG-${String(i).padStart(2, '0')}`),
    'MHA-VIG-FB-01', 'MHA-VIG-FB-02',
    // Years before all of that, a period each: the first brothers, the long reign, the Shimura house, the
    // Todoroki house, other early lives. See isPastPeriod in core.js.
    'MHA-VIG-FB-03', 'MHA-VIG-FB-04', 'MHA-VIG-FB-05', 'MHA-VIG-FB-06', 'MHA-VIG-FB-07',
]);
const ERA_INDEX = new Map(ERAS.map((era, i) => [era, i]));
const ALL = (1n << BigInt(ERAS.length)) - 1n;
const familyOf = era => era.replace(/\d+$/, '');

/**
 * Writes a set of eras as text: single codes and ranges, e.g. "MHA-01..MHA-11, MHA-16, MHA-FILM-01".
 * @param {bigint} mask Bit i set means ERAS[i] is in the set
 * @returns {string} "all" for every era, "" for none
 */
function formatEras(mask) {
    if (mask === ALL) return 'all';
    const parts = [];
    let i = 0;
    while (i < ERAS.length) {
        if (((mask >> BigInt(i)) & 1n) === 0n) {
            i++;
            continue;
        }
        let j = i;
        while (j + 1 < ERAS.length && ((mask >> BigInt(j + 1)) & 1n) === 1n && familyOf(ERAS[j + 1]) === familyOf(ERAS[i])) j++;
        parts.push(j > i ? `${ERAS[i]}..${ERAS[j]}` : ERAS[i]);
        i = j + 1;
    }
    return parts.join(', ');
}

/**
 * Reads an era set written by {@link formatEras} or by hand.
 * @param {string|string[]|undefined} text
 * @returns {bigint}
 */
function parseEras(text) {
    if (Array.isArray(text)) text = text.join(',');
    const clean = String(text ?? '').trim();
    if (!clean) return 0n;
    if (/^all$/i.test(clean)) return ALL;
    let mask = 0n;
    for (const part of clean.split(',')) {
        const [from, to] = part.split('..').map(x => x.trim().toUpperCase());
        const a = ERA_INDEX.get(from);
        const b = to === undefined ? a : ERA_INDEX.get(to);
        if (a === undefined || b === undefined) continue;
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) mask |= 1n << BigInt(i);
    }
    return mask;
}

const rule = entry => entry?.extensions?.mha_router;
/** Which book an entry belongs to. Pages for a what-if say `book: "whatif"`, which versions without what-ifs pass over. */
const bookOf = r => (r?.book === 'whatif' ? r.of : r?.book);

/** Every what-if a book's pages have something to say on (see whatif.js). */
function whatIfsIn(entries) {
    const ids = new Set();
    for (const e of entries) {
        const r = rule(e);
        if (!r) continue;
        const w = whatIfsOf(r);
        for (const id of [...(w?.when ?? []), ...(w?.unless ?? []), ...(w?.more ?? []).flatMap(x => x[0]), ...(Array.isArray(r.edits) ? r.edits.flatMap(x => [...Object.keys(x?.p ?? {}), ...Object.keys(x?.n ?? {})].flatMap(k => k.split('+'))) : [])]) ids.add(id.trim());
    }
    return [...ids].filter(Boolean);
}

/** True when a lorebook's entries carry router rules for the given book. */
function hasEmbeddedRules(entries, book) {
    let found = 0;
    for (const e of entries) {
        if (rule(e)?.book === book && ++found >= 20) return true;
    }
    return false;
}

const CHARACTER_KINDS = { portrait: 'p', state: 's', mention: 'm', reference: 'r' };
const hex = text => parseEras(text).toString(16);
/** What a page's rule says about what-ifs, its periods as masks. */
const whatIfFact = r => {
    const w = whatIfsOf(r);
    return w?.more ? { ...w, more: w.more.map(([codes, eras]) => [codes, hex(eras)]) } : w;
};
const list = value => (Array.isArray(value) ? value.map(x => String(x).trim()).filter(Boolean) : []);

/**
 * Builds the characters rule table from a slim characters lorebook.
 * @param {object[]} entries Lorebook entries
 * @returns {object} Same shape as characters.facts.json
 */
function charactersFactsFromEntries(entries) {
    const out = [];
    for (const e of entries) {
        const r = rule(e);
        if (bookOf(r) !== 'characters') continue;
        const fact = {
            u: e.uid,
            c: e.comment,
            k: CHARACTER_KINDS[r.kind] ?? 'p',
            n: list(r.names),
            o: Number(e.order ?? 0),
            s: String(e.content ?? '').length,
            e: hex(r.eras),
            p: hex(r.fallback_eras),
            x: hex(r.code_eras),
        };
        if (r.code) fact.d = String(r.code);
        if (r.group) fact.g = String(r.group);
        // How much of a portrait is facts added to it afterwards (see "Portraits written for several periods").
        if (Number(r.added) > 0) fact.a = Number(r.added);
        // Names of a kind ("High-End", "Nomu") that mean this one creature in the periods given (Hood in Fukuoka).
        const standsFor = (Array.isArray(r.stands_for) ? r.stands_for : []).map(x => ({ n: list(x?.names), e: hex(x?.eras) })).filter(x => x.n.length && x.e !== '0');
        if (standsFor.length) fact.f = standsFor;
        // A short name that is this person only in the periods given ("Anna", "Slice" in one film).
        const knownAs = (Array.isArray(r.known_as) ? r.known_as : []).map(x => ({ n: list(x?.names), e: hex(x?.eras), ...(x?.instead === true ? { i: 1 } : {}) })).filter(x => x.n.length && x.e !== '0');
        if (knownAs.length) fact.k2 = knownAs;
        // Names that count in the periods given only: Kurogiri's portrait answers to "Oboro Shirakumo" once that is known.
        const nameEras = (Array.isArray(r.name_eras) ? r.name_eras : []).map(x => ({ n: list(x?.names), e: hex(x?.eras) })).filter(x => x.n.length && x.e !== '0');
        if (nameEras.length) fact.n2 = nameEras;
        // A state this story may bring about before its time in canon: from which periods on, by what, and after
        // which other state (Kirishima's Unbreakable, whenever he is driven past the limit of his Hardening).
        if (r.early && typeof r.early === 'object' && r.early.when) fact.y = { e: hex(r.early.eras), w: String(r.early.when), a: String(r.early.after ?? '') };
        // What canon does to this person for good, and in which period: everything written for them later takes it
        // for granted (see "turning points" in characters.js).
        const turns = (Array.isArray(r.turns) ? r.turns : []).map(x => ({ e: String(x?.era ?? ''), w: String(x?.what ?? '').trim(), c: list(x?.codes), ...(/^MHA-\d\d$/.test(String(x?.as ?? '')) ? { a: x.as } : {}), ...(x?.id ? { i: String(x.id) } : {}), ...(x?.dead === true ? { x: 1 } : {}) })).filter(x => /^MHA-\d\d$/.test(x.e) && x.w);
        if (turns.length) fact.t = turns;
        // What-ifs: a page that stays out or exists only while one is on, and its title and further periods then (see whatif.js).
        const wi = whatIfFact(r);
        if (wi) fact.wi = wi;
        // "m" or "f": which words mean this person, for a story in which they are a girl or a boy (see recast.js).
        if (r.sex === 'm' || r.sex === 'f') fact.q = r.sex;
        out.push(fact);
    }
    return { version: 1, source: 'rules stored on the entries', eras: [...ERAS], groups: {}, whatIfs: whatIfsIn(entries), entries: out };
}

/**
 * Builds the world rule table from a slim world lorebook.
 * @param {object[]} entries Lorebook entries
 * @returns {object} Same shape as world.facts.json
 */
function worldFactsFromEntries(entries) {
    const out = [];
    for (const e of entries) {
        const r = rule(e);
        if (bookOf(r) !== 'world') continue;
        const fact = {
            u: e.uid,
            c: e.comment,
            s: String(r.section ?? e.extensions?.mha_atlas?.section ?? ''),
            o: Number(e.order ?? 0),
            z: String(e.content ?? '').length,
            k: r.kind === 'situation' ? 's' : r.kind === 'rule' ? 'r' : 't',
            e: hex(r.eras),
            p: '0',
        };
        if (fact.k === 't') fact.n = list(r.terms);
        // Moment notes: the story chapter the note belongs to, per era, so the chapter guard can hold it back.
        if (fact.k === 's' && r.chapters && typeof r.chapters === 'object') fact.ch = r.chapters;
        // Rule cards: the signs of the situation they are about, and how many of them have to be present.
        if (fact.k === 'r') {
            fact.q = list(r.cues);
            fact.m = Number(r.min ?? 3);
            // Signs that settle it alone, and the pool the card is counted in ("theory" for background cards).
            if (r.strong) fact.qs = list(r.strong);
            if (r.pool) fact.g = String(r.pool);
        }
        if (r.owner) fact.w = list(Array.isArray(r.owner) ? r.owner : [r.owner]);
        // Tiered places: zoom level, the place this one lies inside, and whether its name needs that parent.
        if (r.tier) fact.t = Number(r.tier);
        if (r.parent) fact.a = String(r.parent);
        if (r.scoped) fact.sc = true;
        if (r.scoped_terms) fact.st = list(r.scoped_terms);
        const wi = whatIfFact(r);
        if (wi) fact.wi = wi;
        out.push(fact);
    }
    return { version: 1, source: 'rules stored on the entries', eras: [...ERAS], entries: out };
}

return { ERAS, formatEras, parseEras, hasEmbeddedRules, charactersFactsFromEntries, worldFactsFromEntries };
})();

// ---- lib/world.js ----
const __mha_world = (() => {
const { isPastPeriod, plainLetters, tokenize } = __mha_core;
const { allowed, alsoIn } = __mha_whatif;
/**
 * MHA - Helper Bot Extension — world lorebook.
 *
 * The world book has two kinds of entries, and `world.facts.json` (probed from the entries' own keys) says which
 * is which:
 *
 *   - topic entries: a place, Quirk, organisation, item or institution. Their keys boil down to "this term was
 *     mentioned, and the era is one of these". Those rules are in the table and are applied here.
 *   - situation entries: what someone knows or how something works at one particular moment. Their keys wait for
 *     a canned sentence and never fire in play. They are matched to the conversation by wording instead, with the
 *     same scorer the story book uses (see index.js).
 *
 * Pure logic, no SillyTavern or DOM dependencies.
 */




const WORLD_DEFAULTS = Object.freeze({
    routeWorld: true,
    // Upper limit on entries that are loaded because something was named.
    maxWorld: 10,
    // Upper limit on Quirk entries brought by the people in the scene. 0 means no limit: one for each of them.
    maxQuirks: 0,
    // Upper limit on rule cards (how fights, injuries, arrests and the like work), loaded by what is happening.
    maxRules: 2,
    // Upper limit on background cards (how Quirks work in general), which are rule cards filed in the "theory"
    // pool. They are counted apart so that a fight never pushes them out, nor they a fight.
    maxTheory: 2,
    maxSituations: 2,
    // A place the scene is in brings the places it lies inside with it: this many levels up.
    maxAncestors: 3,
    // The organisation named in the HUD's Affiliation line brings its page for the current period, every turn.
    ownOrganisation: true,
    // An entry written for several periods marks later developments with a period code. With this on, what is
    // dated later than the current period is left out of the text that is sent (see hideLaterLines).
    hideLater: true,
});

/** Sections of the world book whose entries describe somewhere a scene can be. */
const PLACE_SECTIONS = /^(?:Places?|Facility|Agency|Hero agencies|U\.A\.|Custody|School|Attraction)$/i;
/** How much of the HUD's location line an entry has to account for before it is taken as that place. */
const LOCATION_MIN_COVERAGE = 0.5;
/** Main story, films and the two Vigilantes strands each run on their own clock. */
const eraFamily = era => /^MHA-(FILM|VIG-FB|VIG)?/.exec(era ?? '')?.[1] ?? 'MAIN';

const norm = term => plainLetters(term).toLowerCase().replace(/[’`]/g, '\'').replace(/\s+/g, ' ').trim();
const escapeRegex = s => s.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
const has = (mask, i) => ((mask >> BigInt(i)) & 1n) === 1n;

/** Where a term turned up, strongest first. */
const SOURCES = [
    { key: 'location', weight: 4, label: 'in the HUD location' },
    { key: 'user', weight: 3, label: 'named in your message' },
    { key: 'reply', weight: 2, label: 'named in the bot\'s latest reply' },
    { key: 'recent', weight: 1, label: 'named in recent messages' },
];

/**
 * The text a moment note is found by. A note whose text was rewritten can keep its earlier wording in
 * `extensions.mha_router.match`, so that changing what the model reads does not change when the note loads.
 * @param {{content?: string, extensions?: object}} entry A lorebook entry
 * @returns {string}
 */
function matchTextOf(entry) {
    const match = entry?.extensions?.mha_router?.match;
    return typeof match === 'string' && match.trim() ? match : String(entry?.content ?? '');
}

/** Where a period of the years before the main story sits in time, below its first number: the years long before,
 *  the two older flashbacks of Vigilantes, then Vigilantes itself. */
const beforeStory = (flashback, n) => (flashback ? (n > 2 ? -4 + n / 100 : -3 + n / 10) : -1 + n / 10);
/** Period codes in a piece of text ("MHA-22", "MHA-VIG-06"), as places in time. Film codes do not count. The books
 *  write "MHA-00" for anything before U.A., a parent's youth included, so that one hides nothing in any period. */
const PERIOD_CODE = /MHA-(VIG-FB-|VIG-)?(\d\d)(?!\d)/g;
const HAS_PERIOD = /MHA-(?:VIG-(?:FB-)?)?\d\d/;
const periodsIn = text => [...String(text).matchAll(PERIOD_CODE)].map(m => (m[1] ? beforeStory(m[1] === 'VIG-FB-', Number(m[2])) : Number(m[2]) || -9));
/** Whether a text dates anything with a period code. */
const hasPeriod = text => HAS_PERIOD.test(String(text ?? ''));
/** Where a film sits in the main story: before the forest camp, in the December after Deika, in the winter work
 *  studies, before the final war. */
const FILM_AT = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 16, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });

/**
 * The main-story period an era stands at, as a number ("MHA-16" → 16), for comparing with the period codes written
 * in an entry. A film counts as the point of the main story it is set at; the years before the story lie below zero.
 * @param {string|null} era
 * @returns {number|null} null when the era is unknown
 */
function periodNumber(era) {
    const m = /^MHA-(\d\d)$/.exec(era ?? '');
    if (m) return Number(m[1]);
    if (FILM_AT[era] !== undefined) return FILM_AT[era];
    const before = /^MHA-VIG-(FB-)?(\d\d)$/.exec(era ?? '');
    return before ? beforeStory(!!before[1], Number(before[2])) : null;
}

/** Splits a line into sentences without breaking after an initial or a title ("Mt. Lady", "U.A.", "No. 2"). */
function sentencesOf(line) {
    const out = [];
    let start = 0;
    const re = /[.!?]["”')\]]*\s+(?=["“(\[*]*[A-Z0-9])/g;
    let m;
    while ((m = re.exec(line)) !== null) {
        if (/(?:\b(?:Mt|Mr|Mrs|Ms|Dr|No|St|vs|Jr|Sr|Prof)|\b[A-Z])\.$/.test(line.slice(start, m.index + 1))) continue;
        out.push(line.slice(start, m.index + m[0].length));
        start = m.index + m[0].length;
    }
    out.push(line.slice(start));
    return out.filter(s => s.length);
}

/** A heading that dates its whole section: "**Armored All Might** (MHA-22)", "**After the war (MHA-19 to MHA-22)**". */
const ONE_PERIOD = 'MHA-(?:VIG-(?:FB-)?)?\\d\\d';
const SECTION_DATE = `\\((?:from |since |developed |baseline, )?${ONE_PERIOD}(?:(?: to |\\.\\.)${ONE_PERIOD}| onward)?\\)`;
const DATED_SECTION = new RegExp(`^\\*\\*[^*]+\\*\\*\\s*${SECTION_DATE}\\s*$|^\\*\\*[^*(]+${SECTION_DATE}\\*\\*\\s*$`);
const HEADING = /^\*\*[^*]+\*\*(?:\s*\([^)]*\))?\s*$/;
const TITLE = /^#{1,6}\s/;

/**
 * Leaves out of an entry's text what is dated later than the period the story is in.
 *
 * An entry that is valid across several periods marks later developments with a period code: "(MHA-22)". Such a
 * line is true from that period on, and before it the line only tells the model what has not happened yet. So:
 *   - a bullet whose codes are all later than the current period is left out whole, with any lines indented
 *     under it. To keep a general statement and hide only its later example, the example goes on an indented
 *     line under the bullet;
 *   - in any other line (a paragraph, an opening line, a bullet that also cites the present or the past) the
 *     text is cut at the first sentence dated later; what stands before it stays;
 *   - a heading that dates its section ("**Armored All Might** (MHA-22)") takes the whole section with it; any
 *     other later-dated remark on a heading is removed and the section stays;
 *   - a heading left with nothing under it is removed.
 * Text without period codes is never touched, and the lorebook itself is not changed: this works on the copy of
 * the entry that SillyTavern scans.
 * @param {string} text The entry's text
 * @param {number|null} now The current period, from {@link periodNumber}
 * @returns {{text: string, hidden: number}} `hidden`: how many lines and sentences were left out
 */
function hideLaterLines(text, now) {
    const source = String(text ?? '');
    if (now === null || now === undefined || !hasPeriod(source)) return { text: source, hidden: 0 };
    const later = (s, at = now) => { const p = periodsIn(s); return p.length > 0 && Math.min(...p) > at; };
    const out = [];
    let hidden = 0;
    let skipSection = false; // inside a section whose heading is dated later
    let skipIndent = -1;     // inside the lines indented under a bullet that was left out
    for (const raw of source.split('\n')) {
        const line = raw.replace(/\s+$/, '');
        const indent = line.length - line.trimStart().length;
        if (TITLE.test(line) || HEADING.test(line)) {
            skipIndent = -1;
            skipSection = false;
            if (HEADING.test(line) && later(line)) {
                hidden++;
                if (DATED_SECTION.test(line)) { skipSection = true; continue; }
                out.push(line.replace(/\s*\([^)]*\)\s*$/, ''));
                continue;
            }
            out.push(line);
            continue;
        }
        if (skipSection) { if (line.trim()) hidden++; continue; }
        if (!line.trim()) { skipIndent = -1; out.push(''); continue; }
        if (skipIndent >= 0 && indent > skipIndent) { hidden++; continue; }
        skipIndent = -1;
        const codes = periodsIn(line);
        // The line at the top of an entry that says which of the years before the story it is for is no event.
        const at = now < 0 && /^\s*◇ WHEN:/.test(line) ? 0 : now;
        if (!codes.length || Math.max(...codes) <= at) { out.push(line); continue; }
        const lead = /^(\s*-\s+)/.exec(line)?.[1] ?? '';
        // A bullet dated wholly later goes whole, with what is indented under it.
        if (lead && Math.min(...codes) > at) { hidden++; skipIndent = indent; continue; }
        // Anything else is cut at its first sentence dated later. A sentence that cites an earlier and a later
        // period together stays.
        const parts = sentencesOf(line.slice(lead.length));
        const cutAt = parts.findIndex(s => later(s, at));
        if (cutAt < 0) { out.push(line); continue; }
        hidden += parts.length - cutAt;
        const rest = parts.slice(0, cutAt).join('').trim();
        if (rest) out.push(lead + rest); else if (lead) skipIndent = indent;
    }
    // A heading with nothing left under it goes too.
    const cleaned = [];
    for (let i = 0; i < out.length; i++) {
        if (HEADING.test(out[i])) {
            let j = i + 1;
            while (j < out.length && !out[j].trim()) j++;
            if (j >= out.length || HEADING.test(out[j]) || TITLE.test(out[j])) continue;
        }
        cleaned.push(out[i]);
    }
    if (!hidden) return { text: source, hidden: 0 };
    return { text: cleaned.join('\n').replace(/\n{3,}/g, '\n\n').trim(), hidden };
}

/**
 * @param {object} facts Parsed world.facts.json
 * @param {Set<string>} [on] The what-ifs that hold (see worldView)
 */
function buildWorldIndex(facts, on = new Set()) {
    const eraIndex = new Map(facts.eras.map((era, i) => [era, i]));
    const all = facts.entries.map(f => ({
        uid: f.u,
        comment: f.c,
        section: f.s,
        order: f.o,
        chars: f.z,
        kind: f.k,
        def: BigInt('0x' + f.e),
        prim: BigInt('0x' + f.p),
        terms: f.n ?? [],
        owners: f.w ?? [],
        // Tiered places: how zoomed in the place is, the place it lies inside, and whether its name is too
        // general to count unless that parent is in play ("Shopping District", "Central Tower").
        tier: Number(f.t ?? 0),
        parent: f.a ?? '',
        scoped: !!f.sc,
        // Single names of the place that are general, where its other names are not ("capsule room" beside
        // "Garaki's laboratory").
        scopedTerms: new Set((f.st ?? []).map(norm)),
        // Rule cards: signs of the situation, and how many separate ones have to show before the card loads.
        cues: compileCues(f.q),
        minCues: Number(f.m ?? 3),
        // Signs that settle it alone ("Quirk factor" for the page about the Quirk factor), and the pool the card
        // is counted in: none for a situation card, "theory" for background on how Quirks work.
        strong: compileCues(f.qs),
        pool: String(f.g ?? ''),
        // Moment notes: the story chapter the note belongs to, by era ({ "MHA-16": 8 }), where one was found.
        chapters: f.ch ?? null,
        // What-ifs that keep this page out, or that it is for (see whatif.js).
        whatIf: f.wi ?? null,
    }));
    const byUid = new Map(all.map(e => [e.uid, e]));
    for (const e of all) e.def |= alsoIn(e.whatIf, on);
    const entries = all.filter(e => allowed(e.whatIf, on));
    const byTerm = new Map();
    for (const e of entries) {
        if (e.kind !== 't') continue;
        for (const t of e.terms) {
            const key = norm(t);
            if (!byTerm.has(key)) byTerm.set(key, []);
            byTerm.get(key).push(e);
        }
    }
    // A single capitalised word ("Double", "Rifle") has to be written that way to count; phrases and lower-case
    // terms match in any case.
    const strict = [];
    const loose = [];
    for (const [key, list] of byTerm) {
        const sample = plainLetters(list[0].terms.find(t => norm(t) === key) ?? key);
        if (!/^[\x20-\x7e]+$/.test(sample)) continue;
        if (!/[ '-]/.test(sample) && /^[A-Z]/.test(sample)) strict.push(sample.replace(/’/g, '\''));
        else loose.push(key);
    }
    const byLength = (a, b) => b.length - a.length;
    const wrap = (list, flags) => (list.length ? new RegExp(`(?<![A-Za-z0-9])(?:${list.sort(byLength).map(escapeRegex).join('|')})(?![A-Za-z0-9])`, flags) : null);
    const byOwner = new Map();
    for (const e of entries) {
        for (const owner of e.owners) {
            if (!byOwner.has(owner)) byOwner.set(owner, []);
            byOwner.get(owner).push(e);
        }
    }
    // A period note about someone's Quirk is often filed without an owner ("Explosion — extended reference",
    // "Hero System — Fierce Wings during a public patrol"), which would leave that person without a Quirk entry
    // in that period. Such a note carries the Quirk's names, so it can stand in for that person when none of
    // their own entries covers the period. It has to sit in the Quirk section or have the Quirk's name in its
    // title: sharing a name alone is not enough ("Search Quirk" also finds a page about the Pussycats).
    const byAdoption = new Map();
    const quirkName = e => norm(e.comment.split(' — ')[1] ?? '').split(' / ')[0];
    const ownersOfTerm = new Map();
    for (const e of entries) {
        if (!e.owners.length) continue;
        const name = quirkName(e);
        for (const t of e.terms) {
            const key = norm(t);
            if (!ownersOfTerm.has(key)) ownersOfTerm.set(key, new Map());
            for (const owner of e.owners) ownersOfTerm.get(key).set(owner, name);
        }
    }
    for (const e of entries) {
        if (e.owners.length || e.kind !== 't' || e.tier > 0) continue;
        const title = norm(e.comment);
        const inQuirkSection = /^Quirk$/i.test(e.comment.split(' — ')[0]);
        const adopted = new Set();
        for (const t of e.terms) {
            for (const [owner, name] of ownersOfTerm.get(norm(t)) ?? []) {
                if (inQuirkSection || (name.length > 2 && title.includes(name))) adopted.add(owner);
            }
        }
        for (const owner of adopted) {
            if (!byAdoption.has(owner)) byAdoption.set(owner, []);
            byAdoption.get(owner).push(e);
        }
    }
    // Names that belong to at least one tiered place.
    const tieredTerms = new Set([...byTerm].filter(([, list]) => list.some(e => e.tier > 0)).map(([key]) => key));
    return { eras: facts.eras, eraIndex, entries, byUid, byTerm, byOwner, byAdoption, tieredTerms, rules: entries.filter(e => e.kind === 'r'), strictTerms: wrap(strict, 'g'), looseTerms: wrap(loose, 'gi'), size: all.length, facts, whatIfs: new Set(all.flatMap(e => (e.whatIf ? [...e.whatIf.when, ...e.whatIf.unless, ...(e.whatIf.more ?? []).flatMap(x => x[0])] : []))) };
}

/** How many combinations of what-ifs are kept ready. */
const VIEWS_KEPT = 4;

/**
 * The index with these what-ifs on: the pages of canon they rule out are not found any more, their own are.
 * @param {ReturnType<typeof buildWorldIndex>} index
 * @param {Set<string>} on
 */
function worldView(index, on) {
    const active = [...(on ?? [])].filter(id => index?.whatIfs?.has(id)).sort();
    if (!active.length) return index;
    const key = active.join('+');
    index.views ??= new Map();
    if (!index.views.has(key)) {
        if (index.views.size >= VIEWS_KEPT) index.views.clear();
        index.views.set(key, buildWorldIndex(index.facts, new Set(active)));
    }
    return index.views.get(key);
}

/**
 * A cue is a word or phrase. A trailing * also accepts longer forms: "punch*" finds punched and punches.
 * @param {string[]} [list]
 */
function compileCues(list) {
    return (list ?? []).map(raw => {
        const cue = norm(raw);
        const open = cue.endsWith('*');
        const word = open ? cue.slice(0, -1) : cue;
        const body = escapeRegex(word).replace(/ /g, '\\s+');
        return { cue: word, re: new RegExp(`(?<![a-z0-9])${body}${open ? '[a-z]*' : ''}(?![a-z0-9])`, 'i') };
    });
}

function countTerms(index, text, into, source) {
    if (!text) return;
    const clean = String(text).replace(/[’`]/g, '\'');
    for (const re of [index.strictTerms, index.looseTerms]) {
        if (!re) continue;
        re.lastIndex = 0;
        let m;
        const add = key => {
            if (!index.byTerm.has(key)) return;
            if (!into.has(key)) into.set(key, {});
            const seen = into.get(key);
            seen[source] = (seen[source] ?? 0) + 1;
        };
        while ((m = re.exec(clean)) !== null) {
            add(norm(m[0]));
            // The longest name wins the match, and it can contain the name of a tiered place: "the Shimura
            // family home" holds "Shimura family home". Those inner names are counted as well.
            const words = m[0].split(/\s+/);
            if (words.length < 2 || !index.tieredTerms?.size) continue;
            for (let a = 0; a < words.length; a++) {
                for (let b = words.length; b > a; b--) {
                    if (a === 0 && b === words.length) continue;
                    const inner = norm(words.slice(a, b).join(' '));
                    if (index.tieredTerms.has(inner)) add(inner);
                }
            }
        }
    }
}

/** Does this text name this power? In a long text a single capitalised word ("Float", "Frog") has to be written that way. */
function namesTerm(text, term) {
    const plain = String(term).replace(/’/g, '\'');
    if (plain.length < 3) return false;
    return new RegExp(`(?<![A-Za-z0-9])${escapeRegex(plain)}(?![A-Za-z0-9])`, text.length > 1500 && !/[ '-]/.test(plain) && /^[A-Z]/.test(plain) ? '' : 'i').test(text);
}

/** The first period of the main story an entry is written for, or null. */
function firstMain(index, mask) {
    for (let i = 0; i < index.eras.length; i++) if (has(mask, i) && /^MHA-\d\d$/.test(index.eras[i])) return Number(index.eras[i].slice(4));
    return null;
}

/**
 * The page on a person's Quirk where the story has left canon with their powers.
 *   - What the story says names a power, or a stage of it, that a page of a later period explains and this period's does
 *     not: that page, whichever is nearest. How Blackwhip works is the same in October as in spring.
 *   - The player's own version has another Quirk altogether: none.
 * Pages from after the war tell of what is left, and never come early.
 */
function pageForPowers(index, owned, best, person, eraIdx) {
    const text = String(person.powers).replace(/[’`]/g, '\'');
    const now = /^MHA-\d\d$/.test(index.eras[eraIdx]) ? Number(index.eras[eraIdx].slice(4)) : null;
    if (now !== null) {
        const has1 = new Set((best?.terms ?? []).map(norm));
        const later = owned.map(e => ({ e, from: firstMain(index, e.def) })).filter(x => x.from !== null && x.from > now && x.from <= 22 && !has(x.e.def, eraIdx)).map(x => {
            const title = x.e.comment.split(' — ').slice(2).join(' ');
            const stage = (/\bawaken/i.test(title) && !/\bawaken/i.test(best?.comment ?? '') && /\b(?:prematurely|early|fully|already|half-)?\s*awaken(?:ed|ing)\b/i.test(text))
                || (/\bQuirks\b/.test(title) && /\b(?:all|every|six|seven|eight|both)\b[^.;\n]{0,40}\bquirks\b/i.test(text));
            return { ...x, gain: x.e.terms.filter(t => !has1.has(norm(t)) && namesTerm(text, t)).length + (stage ? 1 : 0) };
        }).filter(x => x.gain).sort((a, b) => b.gain - a.gain || a.from - b.from)[0];
        if (later) return { page: later.e, ahead: true };
    }
    if (person.own && best && /\bquirk/i.test(person.own) && !owned.concat(best).some(e => [e.comment.split(' — ')[1] ?? '', ...e.terms].some(t => namesTerm(person.own.replace(/[’`]/g, '\''), t)))) return { page: null, ahead: false };
    return { page: best, ahead: false };
}

const RE_PERIOD_CODE = /\bMHA-(?:\d\d|FILM|VIG)/;
const RE_LATER_EVENT = /\b(?:war|Jaku|Deika|Gunga|Tartarus|Kamino)\b/;
/**
 * A Quirk page sent ahead of its period: how the powers work, without the dates, the events they came in and who knew.
 * @param {string} text
 * @returns {string}
 */
function undatedQuirkPage(text) {
    const out = [];
    let skip = false;
    for (const line of String(text ?? '').split('\n')) {
        const head = /^\*\*([^*]+)\*\*\s*$/.exec(line.trim());
        if (head || /^#/.test(line)) skip = /^who knows/i.test(head?.[1] ?? '');
        if (skip || /^◇\s*WHEN\b/.test(line)) continue;
        // A line that names a power or a move keeps what it says of it and loses the date. Elsewhere a dated sentence is
        // about what happened then, and a percentage about how far canon's person had come.
        const named = /^\s*-\s+\*\*[^*]+\*\*/.test(line);
        const bare = !named ? line : line.replace(/\s*\([^()]*MHA-[^()]*\)/g, m => { const rest = m.replace(/^\s*\(|\)$/g, '').split(';').filter(x => !RE_PERIOD_CODE.test(x)).join(';').trim(); return rest ? ` (${rest})` : ''; });
        const lead = /^\s*(?:-\s+)?/.exec(bare)[0];
        const said = bare.slice(lead.length).split(/(?<=[.!?])\s+(?=[A-Z*"“])/).filter((s, i) => !RE_PERIOD_CODE.test(s) && !RE_LATER_EVENT.test(s) && !(/\d ?%/.test(s) && !(named && i === 0))).join(' ');
        if (said.trim() || !line.trim()) out.push(lead + said);
    }
    return `[How these powers work. How far this person has them, and at what cost, is what this story says.]\n${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}`;
}

/**
 * Chooses the topic entries for this turn.
 * @param {ReturnType<typeof buildWorldIndex>} index
 * @param {{era: string|null, location: string, affiliation?: string, userText: string, botText: string, recentText: string}} state
 * @param {Partial<typeof WORLD_DEFAULTS>} [settings]
 * @param {{presentPeople?: {label: string, aliases: string[]}[], places?: ReturnType<typeof buildPlaceIndex>}} [extra]
 *   The people in the scene with every normalised spelling of their names, so their Quirks come along, and the
 *   wording index of the place entries, so the HUD location can find a place it does not name
 */
function selectWorld(index, state, settings = {}, extra = {}) {
    const cfg = { ...WORLD_DEFAULTS, ...settings };
    const eraIdx = state.era ? index.eraIndex.get(state.era) : undefined;
    const result = { active: eraIdx !== undefined, era: state.era, picks: [] };
    if (eraIdx === undefined) return result;
    // The years long before the story come last in the list of periods and first in time: what stands before them in
    // the list is written for later, so nothing stands in there.
    const longAgo = isPastPeriod(state.era);

    const seen = new Map();
    countTerms(index, state.location, seen, 'location');
    countTerms(index, state.userText, seen, 'user');
    countTerms(index, state.botText, seen, 'reply');
    countTerms(index, state.recentText, seen, 'recent');

    const scored = new Map();
    // Someone in the scene brings their Quirk with them: one entry per person, the one written most narrowly
    // for this era.
    // These come on top of the limit on named entries, so a full room never pushes out the place or loses
    // anyone's Quirk. A limit above zero keeps the first people of the Cast line, which lists the most relevant
    // first.
    const brought = new Map();
    /** The period's own page of someone whose powers are further along in this story: not sent, even when it is named. */
    const replaced = new Set();
    for (const person of extra.presentPeople ?? []) {
        if (cfg.maxQuirks > 0 && brought.size >= cfg.maxQuirks) break;
        const gather = map => [...new Set(person.aliases.flatMap(alias => map?.get(alias) ?? []))].filter(e => !brought.has(e.uid));
        const narrowest = list => {
            let found = null;
            for (const e of list) {
                if (!has(e.def, eraIdx)) continue;
                if (!found || width(e.def) < width(found.def) || (width(e.def) === width(found.def) && e.order > found.order)) found = e;
            }
            return found;
        };
        const owned = gather(index.byOwner);
        // Period notes filed without an owner fill in where the person's own entries have a gap. Among those,
        // one from the Quirk section describes the Quirk itself and is preferred to a side note.
        const adopted = gather(index.byAdoption);
        let best = narrowest(owned)
            ?? narrowest(adopted.filter(e => /^Quirk$/i.test(e.comment.split(' — ')[0])))
            ?? narrowest(adopted);
        let note = '';
        // Nothing written for this era: the last earlier period stands in, as it does for places. A later one
        // never does.
        if (!best && !longAgo) {
            best = owned.map(e => ({ e, gap: gapBefore(e.def, eraIdx, index.eras) }))
                .filter(x => x.gap !== null)
                .sort((a, b) => a.gap - b.gap || b.e.order - a.e.order)[0]?.e ?? null;
            note = ' (last earlier period)';
        }
        let ahead = false;
        const usual = best;
        if (person.powers) ({ page: best, ahead } = pageForPowers(index, owned, best, person, eraIdx));
        if (ahead && usual) replaced.add(usual.uid);
        if (!best) continue;
        if (ahead) note = ', of a later period: this story has it already';
        brought.set(best.uid, { ahead, entry: best, score: 2.2, term: person.label, reason: 'Quirk of someone in the scene' + note });
    }
    // The player's own organisation. The HUD's Affiliation line names it in full on every reply, while the prose
    // mostly says "the Front" or "the League", so a member could play for hours without their own side's page.
    // Its page for this period comes on top of the limit on named entries. Only organisation pages count: a
    // student's school or an intern's agency is a place, and loads when the scene is there.
    const own = new Map();
    if (cfg.ownOrganisation && state.affiliation) {
        const named = new Map();
        countTerms(index, state.affiliation, named, 'affiliation');
        for (const term of named.keys()) {
            if (own.size >= 2) break;
            const page = index.byTerm.get(term)
                .filter(e => /^Organi[sz]ation$/i.test(e.comment.split(' — ')[0]) && has(e.def, eraIdx) && !own.has(e.uid))
                .sort((a, b) => b.order - a.order || a.uid - b.uid)[0];
            if (page) own.set(page.uid, { entry: page, score: 3.6, term, reason: 'your organisation in the HUD' });
        }
    }
    // A place with a general name ("Shopping District") only counts while one of the places it lies inside
    // is named somewhere this turn.
    // The whole text is searched for the ancestor's names, because a longer name can swallow a shorter one
    // ("Gunga Mountain Foothills" contains "Gunga Mountain").
    const everything = norm([state.location, state.userText, state.botText, state.recentText].join(' \n '));
    const inPlay = (e, term) => !(e.scoped || (term ? e.scopedTerms.has(term) : e.scopedTerms.size > 0))
        || ancestorsOf(index, e, eraIdx, 8).some(a => a.terms.some(t => everything.includes(norm(t))));
    for (const [term, where] of seen) {
        const source = SOURCES.find(s => where[s.key]);
        const total = Object.values(where).reduce((a, b) => a + b, 0);
        const score = source.weight + Math.min(1, (total - 1) * 0.25);
        const candidates = index.byTerm.get(term).filter(e => inPlay(e, term));
        let valid = candidates.filter(e => has(e.def, eraIdx));
        let note = '';
        // A place the HUD says the scene is in gets an entry even when none is written for this era: the last
        // earlier period stands in. A later period never does, because it describes what has not happened yet.
        if (!valid.length && where.location && !longAgo) {
            const earlier = candidates.map(e => ({ e, gap: gapBefore(e.def, eraIdx, index.eras) }))
                .filter(x => x.gap !== null)
                .sort((a, b) => a.gap - b.gap || b.e.order - a.e.order)[0];
            if (earlier) {
                valid = [earlier.e];
                note = ' (last earlier period)';
            }
        }
        // Several entries can share a term; two are enough, in the book's own order. Where a tiered place
        // answers to the name, older entries with the same name step aside: the tiered one replaces them.
        const tiered = valid.filter(e => e.tier > 0);
        for (const e of (tiered.length ? tiered : valid).sort((a, b) => b.order - a.order || a.uid - b.uid).slice(0, 2)) {
            const previous = scored.get(e.uid);
            if (!previous || previous.score < score) scored.set(e.uid, { entry: e, score, term, reason: source.label + note });
        }
    }

    // The HUD's location line can describe a place without using any of its listed names.
    if (extra.places && state.location) {
        const covered = new Set();
        for (const [term, where] of seen) if (where.location) for (const t of tokenize(term)) covered.add(t);
        const found = matchLocation(extra.places, state.location, eraIdx, new Set(scored.keys()), covered).find(x => allowed(index.byUid.get(x.uid).whatIf, state.whatIfs ?? new Map()) && inPlay(index.byUid.get(x.uid)));
        if (found) scored.set(found.uid, { entry: index.byUid.get(found.uid), score: 3.5, term: found.words.join(' '), reason: 'described by the HUD location' });
    }

    // Inheritance: a place the scene is in obeys the places it lies inside, so those are loaded with it. They
    // come on top of the per-turn limit, so that they never push out what the scene itself called for.
    const chain = new Map();
    if (cfg.maxAncestors > 0) {
        for (const found of [...scored.values()].filter(x => /HUD location/.test(x.reason))) {
            ancestorsOf(index, found.entry, eraIdx, cfg.maxAncestors).forEach((ancestor, k) => {
                if (scored.has(ancestor.uid) || chain.has(ancestor.uid)) return;
                chain.set(ancestor.uid, { entry: ancestor, score: found.score - 0.05 * (k + 1), term: found.entry.comment.split(' — ').slice(1).join(' — '), reason: 'contains the place in the HUD location' });
            });
        }
    }

    // Rule cards say how something works in this world: a fight, an injury, an arrest, a rescue. Nobody names
    // such things in a scene, so a card is loaded by what is happening, read from your newest message and the
    // bot's latest reply. It needs several separate signs, and only the best-matched few are taken.
    //
    // Background cards (the "theory" pool: how Quirks work in general) are found the same way and counted apart.
    // A card may also name signs that settle it alone, where one phrase says it all ("Quirk factor").
    let called = [];
    if ((cfg.maxRules > 0 || cfg.maxTheory > 0) && index.rules?.length) {
        const now = [state.userText, state.botText].join(' \n ').replace(/[’`]/g, '\'');
        const situation = [];
        const theory = [];
        for (const e of index.rules) {
            const background = e.pool === 'theory';
            if (!((background ? cfg.maxTheory : cfg.maxRules) > 0) || !has(e.def, eraIdx)) continue;
            const strong = e.strong.filter(c => c.re.test(now)).map(c => c.cue);
            const hits = e.cues.filter(c => c.re.test(now)).map(c => c.cue);
            if (!strong.length && hits.length < e.minCues) continue;
            const signs = [...new Set([...strong, ...hits])];
            (background ? theory : situation).push({
                entry: e,
                score: background ? 1.4 : 1.5,
                term: signs.slice(0, 5).join(', '),
                reason: background ? 'background the scene touches on' : 'the scene calls for it',
                hits: hits.length,
                // How far past its own bar the card is: a sign that settles it alone counts as the whole bar.
                margin: (hits.length + strong.length * Math.max(1, e.minCues)) / Math.max(1, e.minCues),
            });
        }
        const tail = (a, b) => b.entry.order - a.entry.order || a.entry.uid - b.entry.uid;
        called = [
            ...situation.sort((a, b) => b.hits - a.hits || tail(a, b)).slice(0, Math.max(0, cfg.maxRules)),
            // Background cards have bars of different heights, so they are ranked by how far past the bar they are.
            ...theory.sort((a, b) => b.margin - a.margin || b.hits - a.hits || tail(a, b)).slice(0, Math.max(0, cfg.maxTheory)),
        ];
    }

    // An entry that is someone's Quirk and was also named is listed once, as the Quirk.
    // What a page sent ahead explains is not told a second time by the page that says nobody has it yet.
    const told = new Set([...brought.values()].filter(x => x.ahead).flatMap(x => x.entry.terms.map(norm)));
    if (told.size) for (const [uid, x] of scored) if (/^Quirk$/i.test(x.entry.comment.split(' — ')[0]) && !x.entry.owners.length && told.has(norm(x.term))) scored.delete(uid);
    for (const uid of replaced) if (!brought.has(uid)) scored.delete(uid);
    for (const uid of brought.keys()) { scored.delete(uid); chain.delete(uid); own.delete(uid); }
    // The player's organisation is listed once, as theirs, and does not use up a place among the named entries.
    for (const uid of own.keys()) { scored.delete(uid); chain.delete(uid); }
    result.picks = [...[...scored.values()]
        .sort((a, b) => b.score - a.score || b.entry.order - a.entry.order || a.entry.uid - b.entry.uid)
        .slice(0, Math.max(0, cfg.maxWorld)), ...own.values(), ...brought.values(), ...chain.values(), ...called]
        .sort((a, b) => b.score - a.score || b.entry.order - a.entry.order || a.entry.uid - b.entry.uid)
        .map(x => ({ uid: x.entry.uid, title: x.entry.comment, chars: x.entry.chars, section: x.entry.section, term: x.term, reason: x.reason, score: x.score, ...(x.ahead ? { ahead: true } : {}) }));
    return result;
}

function width(mask) {
    let n = 0;
    for (let m = mask; m > 0n; m >>= 1n) if (m & 1n) n++;
    return n;
}

/**
 * The places an entry lies inside, nearest first: its parent, the parent's parent, and so on. Each is the
 * version written for the current era, or failing that the last earlier one.
 * @param {ReturnType<typeof buildWorldIndex>} index
 * @param {object} entry
 * @param {number} eraIdx
 * @param {number} limit How many levels to climb
 */
function ancestorsOf(index, entry, eraIdx, limit) {
    const out = [];
    const visited = new Set([entry.uid]);
    let current = entry;
    while (current.parent && out.length < limit) {
        const candidates = (index.byTerm.get(norm(current.parent)) ?? []).filter(e => !visited.has(e.uid));
        const live = candidates.filter(e => has(e.def, eraIdx)).sort((a, b) => b.order - a.order || a.uid - b.uid)[0];
        const parent = live ?? candidates.map(e => ({ e, gap: gapBefore(e.def, eraIdx, index.eras) })).filter(x => x.gap !== null).sort((a, b) => a.gap - b.gap)[0]?.e;
        if (!parent) break;
        out.push(parent);
        visited.add(parent.uid);
        current = parent;
    }
    return out;
}

/**
 * How many eras back the entry's latest period before the current era lies, within the same strand of the story.
 * @returns {number|null} null when the entry has no earlier period
 */
function gapBefore(mask, eraIdx, eras) {
    const family = eraFamily(eras[eraIdx]);
    for (let i = eraIdx - 1; i >= 0; i--) {
        if (eraFamily(eras[i]) !== family) break;
        if (has(mask, i)) return eraIdx - i;
    }
    return null;
}

/**
 * Indexes the wording of the entries that describe a location, so the HUD's location line can find a place
 * whose listed names it does not contain ("underground capsule room" for the concealed laboratory).
 * @param {ReturnType<typeof buildWorldIndex>} index
 * @param {{uid: number, comment: string, content: string}[]} entries The world book's entries
 */
function buildPlaceIndex(index, entries) {
    const docs = [];
    const df = new Map();
    for (const e of entries) {
        const fact = index.byUid.get(e.uid);
        if (!fact || fact.kind !== 't' || fact.comment !== e.comment) continue;
        const [section, ...title] = String(e.comment).split(' — ');
        if (!PLACE_SECTIONS.test(section.trim())) continue;
        const name = new Set(tokenize(`${title.join(' ')} ${fact.terms.join(' ')}`));
        const body = new Set(tokenize(e.content));
        for (const t of new Set([...name, ...body])) df.set(t, (df.get(t) ?? 0) + 1);
        docs.push({ uid: e.uid, fact, name, body });
    }
    const n = docs.length || 1;
    const idf = t => Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
    return { docs, idf, size: docs.length };
}

/**
 * Finds the place entries of the current era that the HUD's location line describes.
 * @param {ReturnType<typeof buildPlaceIndex>} places
 * @param {string} location The HUD's location line
 * @param {number} eraIdx
 * @param {Set<number>} [exclude] Entries already chosen
 * @param {Set<string>} [covered] Words of the line that a place found by name already accounts for
 * @returns {{uid: number, title: string, chars: number, coverage: number, words: string[]}[]} Best first
 */
function matchLocation(places, location, eraIdx, exclude = new Set(), covered = new Set()) {
    const words = [...new Set(tokenize(location))];
    if (words.length < 2 || eraIdx === undefined) return [];
    const total = words.reduce((sum, t) => sum + places.idf(t), 0) || 1;
    const out = [];
    for (const doc of places.docs) {
        if (exclude.has(doc.uid) || !has(doc.fact.def, eraIdx)) continue;
        let score = 0;
        const hits = [];
        let inName = 0;
        let fresh = 0;
        for (const t of words) {
            if (doc.name.has(t)) {
                score += places.idf(t);
                inName++;
                if (!covered.has(t)) fresh++;
                hits.push(t);
            } else if (doc.body.has(t)) {
                // A word only in the description counts for less than one in the entry's own names.
                score += places.idf(t) * 0.6;
                hits.push(t);
            }
        }
        // The line has to share two words with the entry's own names, and one of them has to be a word that no
        // place found by name already explains. Otherwise a neighbour of the right place would get in.
        if (inName < 2 || !fresh) continue;
        const coverage = score / total;
        if (coverage >= LOCATION_MIN_COVERAGE) out.push({ uid: doc.uid, title: doc.fact.comment, chars: doc.fact.chars, coverage, words: hits });
    }
    return out.sort((a, b) => b.coverage - a.coverage);
}

/**
 * Tells whether a lorebook is the world book this rule table was built from.
 * @param {ReturnType<typeof buildWorldIndex>} index
 * @param {{uid: number, comment: string}[]} entries
 */
function isWorldBook(index, entries) {
    if (entries.length < 200) return false;
    let same = 0;
    for (const e of entries) if (index.byUid.get(e.uid)?.comment === e.comment) same++;
    return same >= entries.length * 0.6;
}

return { WORLD_DEFAULTS, matchTextOf, hasPeriod, periodNumber, hideLaterLines, buildWorldIndex, worldView, undatedQuirkPage, selectWorld, buildPlaceIndex, matchLocation, isWorldBook };
})();

// ---- lib/characters.js ----
const __mha_characters = (() => {
const { isPastPeriod, isThere, plainLetters } = __mha_core;
const { hasPeriod, hideLaterLines, periodNumber } = __mha_world;
const { BY_ID, activeWhatIfs, allowed, alsoIn, coveredBy, noteSays, titleThen } = __mha_whatif;
/**
 * MHA - Helper Bot Extension — characters lorebook.
 *
 * The characters book decides everything with regex keys: which era a portrait belongs to, which progression
 * state applies, whether the person is named. `characters.facts.json` holds those same rules as plain data,
 * extracted once by running each entry's own keys against synthetic scenes. This module applies them:
 *
 *   - someone in the scene (in the bot's Cast line, named in the player's newest message, or tracked with a
 *     state code and named in the bot's latest reply; a creature named in that reply) gets the portraits meant for
 *     the current era and exactly one progression state;
 *   - someone only talked about gets their short "when mentioned" entry, if they have one;
 *   - everyone else gets nothing.
 *
 * Pure logic, no SillyTavern or DOM dependencies.
 */





const CHARACTER_DEFAULTS = Object.freeze({
    routeCharacters: true,
    // Upper limits on people per turn. 0 means no limit: everyone in the scene gets their entries, and everyone
    // only talked about gets their short one. A class of twenty in one room is twenty people.
    maxPeople: 0,
    namedCountsAsPresent: true,
    mentionEntries: true,
    // Someone talked about who has no short entry for the period gets a card instead: the "basic info" lines of
    // their portrait for the period, about 50 tokens.
    mentionCards: true,
    // A scene tracker in the bot's replies (see readTracker in core.js) places people the Cast line leaves out.
    // With this on they count as present and get their entries.
    trackerPresence: true,
    // Creatures (Nomu, High-Ends, the Monster Cat) never go in the Cast line, which the bot keeps for people. With
    // this on, one named in the bot's latest reply or in the HUD's Scene line is in the scene and gets its page.
    creaturesPresent: true,
    // Someone on the other end of a call, a text thread or a group chat speaks in the scene without being there, and
    // the bot lists them in Cast only some of the time. With this on they count as present (see findContacts).
    contactsPresent: true,
    maxMentions: 0,
    // State menu: the bot is shown the states each person in the scene can move to, so it can advance them.
    stateMenu: true,
    stateMenuPeople: 4,
    stateMenuOptions: 5,
    // People who have no code from the bot yet come first in the state menu, ahead of those who have one.
    menuNeedFirst: true,
    // The book's own table of the state each person starts a period in ("ERA STARTING DEFAULTS" on a person's
    // progression page) decides the state of someone the bot has given no code, ahead of the entries' own periods.
    bookStarts: true,
    // Someone in the scene for whom the bot assigned no code and the book has no default for the era gets a
    // stand-in: the state they were in when the period opened (see standInFor in selectCharacters).
    standInStates: true,
    // What the story has changed. Canon is only the default: the bot notes a lasting injury, a power come early, a
    // death or a rescue canon does not have, once, in its routing comment (see readChanges in core.js). The note goes
    // back to it with every reply, no state of canon's course loads by itself for that person any more, and a state
    // the book marks "early" is on offer before its time.
    storyChanges: true,
    // Whom the player plays. The player's version of a canon person outranks canon's: the bot says once who it is and
    // what is different (see whoIsPlayed), and no canon state is laid over them.
    playerCharacter: true,
    // Dossiers: a person's page plus their whole history, later events included. 'request' sends one when the
    // player asks for it (or with /mha-dossier) and for people in the scene once the story is over (MHA-23 and
    // MHA-24), unless the person has a full portrait written for that very period; 'always' sends it for everyone in the
    // scene who has one; 'off' never sends any.
    dossiers: 'request',
    // Where a dossier goes out in place of its person's standalone page, the lines of the page that the dossier
    // does not repeat go out beside it (see dossierPageExtras).
    pageBesideDossier: true,
    // Sections of a person's long record (see "Sections of the long records" below). The backstory, up to the
    // current period, when the scene turns to that person's past; and how the person speaks and carries
    // themself when little else is loaded for them.
    backstory: true,
    mannerWhenThin: true,
});

const norm = name => plainLetters(name).toLowerCase().replace(/[.’'`]/g, '').replace(/\s+/g, ' ').trim();
const escapeRegex = s => s.replace(/[/\-\\^$*+?.()|[\]{}]/g, '\\$&');
/** Lower-cased, punctuation-free form of a name, used wherever two spellings have to be compared. */
const normalizeName = norm;

/**
 * The first main-story period of the 87 states (81 codes) that carry no period and have no dated state with the
 * same code number to go by. Read from each entry's own text. Where a state could begin in more than one period
 * the earlier one is given, because a state offered a little early can be passed over while one held back cannot
 * be reached from the menu. Many codes carry their period in the number (DB23AP, GM16A); the others are numbered
 * in sequence and were placed by what they describe.
 */
const STATE_FROM = Object.freeze({
    // Before the licence exam and around Kamino
    IM02: 9, BJ02R: 10, KR01: 10,
    // The meeting with the Hassaikai and the raid
    MG01: 10, CP01: 10, OH04: 10, ER03: 11, MR04: 11, NG01: 11, NG02: 11, NG03: 11, NG04: 11, SN01: 11, TS04L: 11,
    // Remedial course, school festival, Joint Training
    RT02W: 12, CP02: 13, GN06: 13, GN07: 13, GN08: 13, LB01: 13, LB02I: 13,
    FT02: 15, HS01: 15, HS02: 15, HS02C: 15, HS03: 15, HS04: 15, IK02: 15, MY02: 15, NM02: 15, NM03: 15, SK01: 15,
    TI02: 15, TT01: 15,
    // Deika
    CK16F: 16, DU16C: 16, GI16B: 16, GM16A: 16, GM16R: 16, GT16H: 16, RD16L: 16, RD16S: 16, TG06: 16, TG06B: 16,
    TG06I: 16, TG06Z: 16, TW16F: 16,
    // The winter: Ending, the prison interview
    AZ07: 17, AZ07H: 17, ED01: 17, FY02H: 17, FY02S: 17, NT02: 17, PM17H: 17, PM17M: 17,
    // The raids
    HK07: 18,
    // The final war
    BR22FA: 22, GN12: 22, GN13: 22, HS22CH: 22, KD22HD: 22, KD22YW: 22, NA22KO: 22, NA22RE: 22, NG11: 22, SP07: 22,
    SP08: 22, YO22CM: 22, YO22FR: 22, YO22GV: 22,
    // Afterwards
    AM23EB: 23, DB23AP: 23, DB23MD: 23, EN23RT: 23, HB23VI: 23, NG23ST: 23, OC23GR: 23, OH23AP: 23, SP10: 23,
    ST23KN: 23, S23: 24,
});

/** Names no story uses as a word: found shouted ("BAKUGO!") and in small letters ("hey deku") as well. */
const NEVER_A_WORD = /(?<![A-Za-z@#_-])(?:deku|kacchan|izuku|midoriya|bakugou?|katsuki|todoroki|shou?to|ocha[ck]o|uraraka|iida|tenya|aizawa|eraserhead|toshinori|kirishima|eijirou?|kaminari|denki|jirou?|kyou?ka|yaoyorozu|tsuyu|asui|tokoyami|fumikage|mineta|ashido|hagakure|ojiro|aoyama|shinsou?|monoma|tetsutetsu|mirio|togata|amajiki|nejire|himiko|shigaraki|tomura|dabi|kurogiri|gigantomachia|chisaki|nighteye|hatsume|mirko|natsuo|fuyumi)(?![A-Za-z_])/gi;

/** Names whose long vowel is often written out. */
const WRITTEN_OUT = Object.freeze({ Shoto: 'Shouto', Kyoka: 'Kyouka', Kota: 'Kouta', Koji: 'Kouji', Koda: 'Kouda', Rikido: 'Rikidou', Sato: 'Satou', Koichi: 'Kouichi', Hado: 'Hadou', Shoda: 'Shouda', Juzo: 'Juuzou', Yosetsu: 'Yousetsu' });
const LONG_VOWELS = new RegExp(`\\b(?:${Object.keys(WRITTEN_OUT).join('|')})\\b`, 'g');

/** Ordinary words that also appear as a name or alias; never treated as a mention on their own. */
const NOT_A_MENTION = new Set(['all', 'one', 'the', 'man', 'kid', 'boy', 'girl', 'big', 'sis', 'second', 'third', 'first',
    'doctor', 'native', 'manual', 'gentle', 'father', 'mother', 'chief', 'principal', 'leader', 'boss', 'master', 'king', 'child',
    // Yo Shindo's hero name; in the chats nearly always "the Grand Commander" or "the Subterranean Grand Assembly".
    'grand']);
/**
 * Names that are also an ordinary word at the start of a sentence: Chitose Kizuki's codename Curious against
 * "Curious, she leans in" or "Mood: Curious and casual". Such a name is not a mention where it opens a sentence and
 * is followed by a punctuation mark, a hyphen or "and" ("Curious-curious~"); "Curious requests an interview",
 * "Curious’s voice" and "with Curious in the alley" still are.
 */
const ALSO_A_WORD = new Set(['curious']);
/**
 * Names that are also ordinary words, and so count only when written with a capital: the High-Ends against "high-end
 * prosthetic legs", the villain The Gifted against "the gifted students", the hero Blackbelt against "a blackbelt in
 * judo". A longer name holding one is read as usual ("high-end Nomu" is High-End Nomu).
 */
const CAPITALS_ONLY = new Set(['high-end', 'high-ends', 'high end', 'high ends', 'the gifted', 'the realist', 'blackbelt', 'omochi', 'robbery gang', 'looter villain', 'trash villain', 'lunch rush', 'water hose', 'the fly', 'earphone jack', 'loud cloud']);
/**
 * "We all might die" and "all might be lost" against a player who writes "i ask all might" in small letters. A plain verb
 * follows the word; what follows a man is anything else: "is that all might?", "i heard that all might teaches here".
 */
const NOT_ALL_MIGHT = (text, at, end) => /^[Aa]ll might$/.test(text.slice(at, end)) && !AFTER_A_MAN.test(text.slice(end, end + 32))
    && (/\b(?:we|you|they|it|us|them|that|this|these|those)\s+$/i.test(text.slice(Math.max(0, at - 8), at)) || /^\s+(?:be|have|not|never|still|just|yet|seem|as well|come|go|end|die)\b/.test(text.slice(end, end + 12)));
const AFTER_A_MAN = /^(?!\s+[a-z])|^\s+(?:(?:not|never|still|just|yet|also|only|really|already)\s+)?(?:as(?!\s+well\b)|is|isnt|was|wasnt|has|had|does|did|can|cant|will|would|could|should|must|and|or|but|when|while|who|here|there|in|on|at|to|with|for|from|by|about|said|told|came|went|sent|took|gave|made|got|left|saw|knew|taught|chose|(?!(?:need|feed|bleed|speed|succeed|proceed|exceed|breed|heed|shed|shred|embed|bring|sing|cling|swing|sting|fling|ring|spring|sling|wring|focus|perhaps|sometimes|always)\b)[a-z]+(?:[^\Ws]s|ed|ing))\b/;
const opensSentence = (text, at) => /(?:^|[.!?:;"“”`*(\n—–]|\.\.\.)\s*$/.test(text.slice(Math.max(0, at - 6), at));
const goesOnAsAWord = (text, end) => /^(?:[,.!?;:~-]|\s+and\b)/.test(text.slice(end, end + 5));
/** What makes a verb of a name at the start of a sentence: "Snatch it", "Compress those files". */
const AS_A_VERB = /^\s+(?:the|an?|your|my|our|his|her|their|its|those|these|that|this|it|them)\b/;
/**
 * What makes a number of "Nine lieutenants" and "Thirteen years". Nothing that is also something a person does: Thirteen
 * "paces", "calls", "steps", "points" and "guards", and in a story told in the past "hurried students to the exit".
 */
const COUNTED = /^\s+(?:of(?!\s+(?:all\s+people|course)\b)|dead(?!\?)|missing|(?:wounded|injured)(?!\s+(?:(?:his|her|the|my|your|our|me|him|them|himself|herself)\b|[A-Z]))|more|times|percent|hundred|thousand|million|o['’]clock|(?:(?:[a-z]+(?:y|ive)|armed|masked|hooded|injured|wounded|exhausted|frightened|terrified|uniformed|missing|more|other)\s+)?(?:seconds|minutes|hours|days|nights|weeks|months|years|decades|floors|stories|feet|meters|metres|miles|yards|kilometers|kilometres|people|men|women|students|children|kids|heroes|villains|lieutenants|robberies|bodies|chairs(?!\s+(?:the|a|an|this)\b)|teams(?!\s+up\b)|others))\b/;
/** What stands before a number: "Number Nine", "Room Thirteen". In small letters it is a place: "in that room Thirteen waits". */
const A_LABEL = /\b(?:[Nn]umber|Room|Floor|Level|Chapter|Episode|Grade|Gate|Table|Unit|Page|Case|Ward|Sector|Act|Part)\s+$/;
/** What a clock, a list or a sum makes of "Nine" even where he may well be in the scene: "Nine on the dot", "Nine, ten". */
const A_NUMBER = /^(?:-(?:thirty|fifteen|forty|fifty|ten|to|out)\b|[,.]*\s*(?:ten|eleven|eight|seven)\b|\s+(?:on the dot|out of|to (?:one|ten|five)|or (?:ten|so)|and a half|in the (?:morning|evening)|at night|[ap]\.?m\b|thirty|fifteen|forty|fifty|twenty|far|empty|full|long|whole|straight|separate|different)\b)/i;
/**
 * What goes on as only a person does: "Nine's voice", "Nine raises his hand", "**Nine** (Nabu Island)", "Nine: ", "Nine,
 * stop!", "Nine orders Slice to follow". A number is followed by things, so a verb counts when it has an object that no
 * counted thing would have ("Nine steps to the door" does not), or when it is one that is not also a thing.
 */
const NOT_A_VERB = String.raw`(?:steps|blocks|rows|rings|rounds|shots|hits|paces|places|points|turns|floors|stories|miles|metres|meters|feet|yards|inches|hours|minutes|seconds|days|weeks|months|years|times|others|men|kids|students|heroes|villains|people|frames|seats|stitches)\b`;
const NEXT_NUMBER = '(?:One|Two|Three|Four|Five|Six|Seven|Eight|Ten|Eleven|Twelve)';
const AS_A_PERSON = new RegExp(String.raw`^(?:['’](?:s|ll|d)\b|\*\*|!|:|\.[A-Z][a-z]+:|-(?:san|sama|sensei|kun|chan|dono)\b|,\s+(?:(?:stop|wait|no|don['’]?t|please|you|let|his|the|are|what|why|where|how|who|we|can|do|did|is|have|come|run|look|listen|thank|behind|get|give|put|leave|help|hold|wake|it['’]s\s+(?:over|me|you|us|him|time))\b|I(?:['’]m|['’]ll|['’]ve)?\s+(?!(?:think|guess|believe|count|counted|suppose|said|say|reckon|mean|bet|make|see|saw|had|have)\b)[a-z]|(?!${NEXT_NUMBER}\b)[A-Z][a-z])|\s+(?:and\s+(?:his\b|(?!${NEXT_NUMBER}\b)[A-Z][a-z])|(?:is|was|has|had|will|would|can|could|does|did|must|should|may|might|never|himself|says|said|asks|asked|took|told|killed|went|came|stood|spoke|saw|knew|made|gave|held|threw|caught|struck)\b|(?:do(?:es)?|did|is|was|has|had|wo|ca|could|would|must)n['’]t\b|(?:still|already|also|then|just|only|slowly|finally|simply)\s+(?:is|was|has|had|(?!${NOT_A_VERB})[a-z]+s)\b|turns\s+(?:to\s+(?:me|you|us|him|her|them|face)|towards?|around|away)\b|(?:steps|points)\s+(?:towards?|forward|aside|at)\b|(?:grins|smirks|smiles|laughs|nods|stares|glares|looks|walks|wants|knows|sees|hears|feels|takes|tilts|raises|lowers|lifts|holds|grabs|speaks|answers|replies|whispers|growls|snarls|frowns|sighs|pauses|appears|vanishes|disappears|throws|hovers|coughs|staggers|stumbles|kneels|watches|ignores|refuses|remembers|notices|reaches|crushes|summons|catches|opens|closes|clenches|narrows|studies|considers|continues|begins|tries|keeps|lets|gets|goes|comes|brings|gives|tells|makes|approaches|advances|retreats|lunges|roars|exhales|inhales|blinks|shrugs|chuckles|scoffs|leans|sneers|rises|bleeds|collapses|dies|sleeps|breathes|smiled|smirked|grinned|laughed|nodded|stared|glared|looked|turned|walked|stepped|leaned|sighed|coughed|screamed|shouted|roared|whispered|replied|answered|paused|frowned|growled|snarled|staggered|stumbled|knelt|appeared|vanished|disappeared|collapsed|waited|sat|rose|ran|flew|froze|began|wanted|thought|felt|heard|grabbed|kept|got|sent|brought|led|attacked)\b|(?:stands|sits|waits|lies|lands|moves|falls|flies)\s+(?:in\s+(?:the|his|a|my|front)|at|on|by|to|from|silent|before|behind|beside|between|above|over|under|near|there|here|still|alone|motionless|unconscious|dead|for|toward|towards)\b|(?:screams|shouts|yells)\s+(?:at\s+(?:me|you|us|him|her|them|the|[A-Z][a-z])|for|his|her|my|in\s+(?:pain|rage|agony|fury))\b|steps\s+(?:closer|out|in(?!\s+(?:all|total)\b)|inside|onto|off|over|up|through|between)\b(?!,)|(?:left|found|read|hit|cut|put|let|lost|met|fought|beat|broke|tore|drew|shook|set)\s+(?:the|his|her|him|himself|me|you|us|them|it|its|my|your|our|their|[A-Z][a-z])\b|(?!${NOT_A_VERB})[a-z]+(?:s|ed)\s+(?:(?:the|his|her|him|himself|me|you|us|them|it|its|my|your|our|their|forward|towards?|down|up|back|away|into)\b|an?\s+(?!(?:day|week|month|year|night|piece|side|head|time|minute|second|hour|person|row)\b)|to\s+(?:me|you|us|him|her|them|face)\b|(?!${NEXT_NUMBER}\b)[A-Z][a-z])))`);
/**
 * More names that are ordinary words, each with what gives the word away: "start" where the name opens a sentence and
 * so would have its capital anyway, "any" everywhere, "before" what stands in front of it. For "Nine" the word is the
 * usual reading there, and a person has to show; "here" is the rule while he is in the story, where it is the other way
 * round. What the scene has in its Cast line is not read this way: there a name is a name.
 */
const WORD_CLUES = new Map([
    ['nine', { start: text => !AS_A_PERSON.test(text), here: text => COUNTED.test(text) || A_NUMBER.test(text), counted: true, before: A_LABEL }],
    ['thirteen', { start: COUNTED, before: A_LABEL }],
    ['twice', { start: /^\s+(?:the|an?|as|this|that|more|before|daily|per|each|every|in a row|my|your|his|her|its|our|their|I|he|she|we|they|you)\b/ }],
    ['wash', { start: /^\s+(?:the|an?|your|my|our|his|her|their|its|those|these|that|this|it|them|up|down|off|out|away)\b/ }],
    ['snatch', { start: AS_A_VERB }],
    ['compress', { start: AS_A_VERB }],
    ['overhaul', { start: AS_A_VERB }],
    // Raised, lowered and pulled are what is done to a hood, and in the past tense what the Nomu does: "Hood raised one arm".
    ['hood', { start: /^\s+(?:(?:up|down|off)(?!\s+(?:ahead|there|here|above|on)\b)|over(?=\s+(?:his|her|my|your|their|its)\b)|low(?!\s+(?:over|above)\s+the)|shadowing|hiding|(?:drawn|pulled|raised|lowered)(?=\s*(?:[^\w\s]|$)|\s+(?:up|low|tight|over|close|forward|against|around|and|so|as)\b|\s+(?:down|back)(?=\s*(?:[^\w\s]|$)|\s+(?:over|to|from|and|so|low)\b)|\s+half(?:way)?\b|\s+to\s+(?:hide|cover|shield|show|reveal)\b|\s+from\s+(?:his|her|my|their|the)\s+(?:head|face|eyes|hair)\b))\b/ }],
    ['ending', { start: /^(?:\s*\/|\s+(?:(?:with|in|on)(?!\s+(?:the|his|front|top)\b|\s+[A-Z])|of|the|an?|my|your|his|her|our|their|its|it|this|that|these|those)\b)/ }],
    ['crust', { start: /^\s+of\b/ }],
    ['slice', { any: /^\s+of\b/, start: AS_A_VERB }],
    ['creature', { any: /^\s+Rejection\b/i }],
    // One of a kind only: Midnight "trains the class" and "snacks", Pinky "swears" and "promises".
    ['pinky', { any: /^\s+fingers?\b/i, thing: /^\s+(?:swear|promise|toe)\b/i }],
    ['midnight', { any: /^\s+(?:blue|oil|sun)\b/, thing: /^\s+(?:black|snack|train)\b/ }],
    ['mustard', { any: /^\s+(?:yellow|seeds?|sauce)\b/ }],
    ['star', { any: /^\s+Wars\b/i }],
    ['bomber', { any: /^\s+jackets?\b/i }],
]);
/**
 * "Bomber-Jacket", "Thirteen-year-old" and "Midnight-blue" are words. Everything else behind a hyphen leaves the name a
 * name: "Midnight-sensei", "Overhaul-dono", "the Twice-Compress team", "Twice-look out!".
 */
const IN_A_COMPOUND = /^-(?:year|month|week|day|hour|minute|second|foot|inch|meter|metre|mile|story|storey|floor|page|man|person|point|time|tailed|sided|fold|hundred|thirty|fifteen|to|old|jacket|blue|black|dark|yellow|colou?red|shaped|sized|made|like|less|level|form|style|weekly|daily|told|baked|over|up|down|out|swear|promise|spangled|crossed|lit|studded|struck)s?\b/i;
function isOnlyAWord(key, text, at, end, here) {
    const clue = WORD_CLUES.get(key);
    if (!clue) return false;
    const after = text.slice(end, end + 48);
    const before = text.slice(Math.max(0, at - 12), at);
    const says = test => (typeof test === 'function' ? test(after) : !!test?.test(after));
    if (IN_A_COMPOUND.test(after) || says(clue.any) || clue.before?.test(before)) return true;
    // "The Midnight train" and "Pinky promise?", but "I watch Midnight train the girls" and "I made Pinky promise".
    if (says(clue.thing) && (!/[a-z]\s+$/.test(before) || /(?:^|\s)(?:an?|the|my|your|our|his|her|this|that|we|to)\s+$/i.test(before))) return true;
    // Behind a word in small letters the capital already says that it is the name: "I hate Nine more than anyone".
    if (clue.counted && COUNTED.test(after) && !/[a-z,]\s+$/.test(before)) return true;
    // Set off in the middle of a sentence it is a name: 'the man they call "Nine"', "the villain (Nine)".
    const setOff = /[a-z]\s+(?:["“”*(]|[—–]\s*)$/.test(before) && /^(?:["“”*)]|\s*[—–])/.test(after);
    return opensSentence(text, at) && says((here || setOff) && clue.here ? clue.here : clue.start);
}
/**
 * A name someone stumbles over: "Sho... to..." is Shoto, not Sho. "Sho—to the left!" and "Dai... go!" are not, so "to"
 * counts only where the voice breaks off again or the line ends, and "go" never.
 */
const STUMBLE = /^(?:\.{2,4}|…|—|-)\s*(?!(?:go|servant|i|u)\b)([a-z]{1,8})(?=\s*(?:\.{2,}|…|-(?![a-z])|—|["”*!?]|$))/;

/** The film Nine is the villain of, and those who are only ever in a story together with him. */
const NINES_FILM = 'MHA-FILM-02';
const NINES_PEOPLE = /\b(?:Nabu Island|Chimera|Mahoro|Katsuma)\b/;

/** Where a film sits in the main story, as in the world book. */
const FILM_PERIOD = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 16, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });
/** The letters and number of a state code: "EN06" for EN06, EN06A and EN06H. */
const codeFamily = code => /^([A-Z]{1,4}\d{2})/.exec(String(code ?? ''))?.[1] ?? null;

/**
 * @param {object} facts Parsed characters.facts.json
 * @param {{joinNames?: boolean, placeStates?: boolean, namesInsideNames?: boolean}} [options] The first two
 *   default to on; switched off they give the index as it was built before 1.18.0, for comparing versions. With
 *   `namesInsideNames` a name is also found inside another person's longer name, as it was before 1.20.0.
 */
function buildCharacterIndex(facts, options = {}) {
    const eraIndex = new Map(facts.eras.map((era, i) => [era, i]));
    const entries = facts.entries.map(f => ({
        uid: f.u,
        comment: f.c,
        kind: f.k,
        code: f.d ?? null,
        group: f.g ?? '',
        order: f.o,
        chars: f.s,
        // Of those characters, how many are facts added to the portrait afterwards (the rule's "added").
        added: f.a ?? 0,
        // The rule's "stands_for": names of a kind that mean this one creature in the periods given.
        standsFor: (f.f ?? []).map(x => ({ names: (x.n ?? []).map(norm), mask: BigInt('0x' + (x.e || '0')) })),
        // The rule's "known_as": short names that are this person in the periods given and nobody, or an ordinary word, in the others.
        knownAs: (f.k2 ?? []).map(x => ({ names: x.n ?? [], mask: BigInt('0x' + (x.e || '0')), instead: !!x.i })),
        // The rule's "name_eras": names of this portrait that count in the periods given only (see `namesNow`).
        nameEras: (f.n2 ?? []).map(x => ({ names: (x.n ?? []).map(norm), mask: BigInt('0x' + (x.e || '0')) })),
        // The rule's "early": this story may bring the state about before canon does.
        early: f.y ? { mask: BigInt('0x' + (f.y.e || '0')), when: f.y.w, after: f.y.a || null } : null,
        // The rule's "turns": what canon does to the person for good, by period.
        turns: (f.t ?? []).map(x => ({ era: x.e, period: Number(x.e.slice(4)), what: x.w, codes: x.c ?? [], as: Number((x.a ?? x.e).slice(4)), id: x.i ?? null, dead: !!x.x })),
        // What-ifs that keep this page out, or that it is for (see whatif.js).
        whatIf: f.wi ?? null,
        sex: f.q ?? '',
        def: BigInt('0x' + f.e),
        prim: BigInt('0x' + f.p),
        expl: BigInt('0x' + f.x),
        names: [...f.n],
    }));

    // Everyone in a progression group is the same person: share the names, and borrow the aliases of any
    // portrait that carries the same full name ("Izuku Midoriya" → also "Deku").
    const fullNameOwners = new Map();
    for (const e of entries) {
        for (const n of e.names) {
            if (!n.includes(' ')) continue;
            const key = norm(n);
            if (!fullNameOwners.has(key)) fullNameOwners.set(key, new Set());
            fullNameOwners.get(key).add(e);
        }
    }
    for (const [group, names] of Object.entries(facts.groups ?? {})) {
        const all = new Map(names.map(n => [norm(n), n]));
        for (const n of names) {
            if (!n.includes(' ')) continue;
            for (const other of fullNameOwners.get(norm(n)) ?? []) {
                if (other.kind === 'r') continue;
                for (const alias of other.names) if (!all.has(norm(alias))) all.set(norm(alias), alias);
            }
        }
        const merged = [...all.values()];
        for (const e of entries) if (e.group === group && e.kind !== 'r') e.names = merged;
    }

    // One person, two names. A state, or a member of a progression group, is often filed under one name only
    // ("Endeavor": all 44 of his states), while the bot writes the other in the Cast line ("Enji Todoroki") and
    // the person's portraits answer to both. Such an entry answers to every name used by the entries that share
    // its title label, the part of the title in front of the dash. Only states and group members are widened:
    // joining whole people through any shared name pulls in portraits meant for other moments of a life.
    if (options.joinNames !== false) {
        const SLASH = /\s*\/\s*/;
        const labelParts = comment => String(comment).split(/\s+[—–]\s+/)[0].split(SLASH).map(norm).filter(Boolean);
        const namesOfLabel = new Map();
        for (const e of entries) {
            if (e.kind === 'r') continue;
            for (const part of labelParts(e.comment)) {
                if (!namesOfLabel.has(part)) namesOfLabel.set(part, new Map());
                for (const n of e.names) for (const piece of String(n).split(SLASH)) if (piece.trim()) namesOfLabel.get(part).set(norm(piece), piece.trim());
            }
        }
        for (const e of entries) {
            if (e.kind !== 's' && !e.group) continue;
            const have = new Set(e.names.map(norm));
            const extra = [];
            for (const part of labelParts(e.comment)) {
                for (const [key, name] of namesOfLabel.get(part) ?? []) {
                    if (have.has(key)) continue;
                    have.add(key);
                    extra.push(name);
                }
            }
            if (extra.length) e.names = [...e.names, ...extra];
        }
    }

    // States without a period. About a fifth of the book's states say nothing about when they apply; a third of
    // those are marked usable in every era, so the state menu offered "Adjusting to the loss of his left arm"
    // before the arm was lost. Such a state is placed by the dated states of the same person that share its code
    // number (EN06A beside EN06), and failing that by the table of first periods below. `placed` is null for a
    // state with a period of its own, and an era mask (possibly empty) for one that had to be placed.
    const everyEra = (1n << BigInt(facts.eras.length)) - 1n;
    const undated = e => e.kind === 's' && e.def === 0n && e.expl === 0n && (e.prim === 0n || e.prim === everyEra);
    const fromPeriod = period => {
        let mask = 0n;
        facts.eras.forEach((era, i) => {
            const main = /^MHA-(\d\d)$/.exec(era);
            const at = main ? Number(main[1]) : FILM_PERIOD[era];
            if (at !== undefined && at >= period) mask |= 1n << BigInt(i);
        });
        return mask;
    };
    // Such a state is a moment. Once a later period has a state of that person's own, the moment is over: at MHA-20 the
    // dead Twice was still offered "Finding Himiko breathing in the shed" from Deika, whose code has the higher number.
    // (That someone is dead stays so: "Remembered after his death" has no end.)
    const dated = new Map();
    for (const e of entries) {
        if (e.kind !== 's' || undated(e)) continue;
        for (const n of e.names) dated.set(norm(n), (dated.get(norm(n)) ?? 0n) | e.def | (e.expl === everyEra ? 0n : e.expl));
    }
    const laterThan = (names, period) => {
        let own = 0n;
        for (const n of names) own |= dated.get(n) ?? 0n;
        const at = era => (/^MHA-(\d\d)$/.test(era) ? Number(era.slice(4)) : FILM_PERIOD[era]);
        const first = Math.min(...facts.eras.map((era, i) => (at(era) > period && (own >> BigInt(i)) & 1n ? at(era) : Infinity)));
        return first === Infinity ? 0n : fromPeriod(first);
    };
    const datedFamilies = new Map();
    for (const e of entries) {
        e.placed = null;
        const family = codeFamily(e.code);
        if (e.kind !== 's' || !family || undated(e)) continue;
        if (!datedFamilies.has(family)) datedFamilies.set(family, []);
        datedFamilies.get(family).push(e);
    }
    if (options.placeStates !== false) {
        for (const e of entries) {
            if (!e.code || !undated(e)) continue;
            const names = new Set(e.names.map(norm));
            let mask = 0n;
            for (const other of datedFamilies.get(codeFamily(e.code)) ?? []) {
                if (other.names.some(n => names.has(norm(n)))) mask |= other.def | other.expl | (other.prim === everyEra ? 0n : other.prim);
            }
            if (mask === 0n && STATE_FROM[e.code] !== undefined) mask = fromPeriod(STATE_FROM[e.code]) & (GONE_STATE.test(stateTitle(e)) ? -1n : ~laterThan(names, STATE_FROM[e.code] + 1));
            e.placed = mask;
        }
    }
    // Where a state can be offered to the bot. One with a period of its own: there, and in its fallback range
    // unless that range is "every era", which is the book saying nothing rather than saying everywhere. One that
    // had to be placed: where it was placed.
    for (const e of entries) {
        if (e.kind !== 's') continue;
        if (options.placeStates === false) e.usable = e.def | e.expl | e.prim;
        else if (e.placed !== null) e.usable = e.placed;
        else e.usable = e.def | e.expl | (e.prim === everyEra && (e.def | e.expl) !== 0n ? 0n : e.prim);
    }

    // The book has "Kyouka Jirou", "Bakugou" and "Eijirou", but not "Shouto" or "Kyouka" alone. Never where it is somebody else's name.
    const taken = new Set(entries.flatMap(e => e.names.map(norm)));
    for (const e of entries) {
        const more = e.names.map(n => plainLetters(n).replace(LONG_VOWELS, w => WRITTEN_OUT[w])).filter((n, i) => n !== plainLetters(e.names[i]) && !taken.has(norm(n)));
        if (more.length) e.names = [...e.names, ...more];
    }

    const byName = new Map();
    const byUid = new Map();
    const routable = new Set();
    for (const e of entries) {
        byUid.set(e.uid, e);
        if (e.kind === 'r') continue;
        // A page for a what-if is found only while that what-if is on (see characterView).
        if (e.whatIf?.when.length) continue;
        // Entries with no usable rule at all stay on their own keys.
        if (e.kind !== 's' && e.def === 0n && e.prim === 0n) continue;
        routable.add(e.uid);
        for (const n of e.names) {
            const key = norm(n);
            if (!key) continue;
            if (!byName.has(key)) byName.set(key, []);
            // Two spellings of one name ("Kotaro", "Kōtarō") are one name.
            if (byName.get(key).at(-1) !== e) byName.get(key).push(e);
        }
    }

    // One regex that finds any known name in running text. Single words must be capitalised as written, so that
    // "twice" the adverb is not Twice the villain.
    const single = [];
    const multi = [];
    for (const key of byName.keys()) {
        // "O'Clock II" may stand in the book with either apostrophe; the text is read with the plain one. Not where it
        // makes a possessive: "Rock Lock’s son" in the text goes on finding Rock Lock.
        const written = byName.get(key)[0].names.find(n => norm(n) === key) ?? key;
        const sample = plainLetters(/[’‘]s /.test(written) ? written : written.replace(/[’‘]/g, "'"));
        if (!/^[\x20-\x7e]+$/.test(sample)) continue;
        // "Mt Lady", "Burnin" and "Ms Joke" too: norm drops the dot and the apostrophe. As spellings of their own, since an
        // optional sign in the pattern makes the search ten times slower.
        for (const s of new Set([sample, sample.replace(/[.'](?!s )/g, '')])) {
            if (s.includes(' ') || s.includes('-')) multi.push(s);
            else if (s.length >= 3 && !NOT_A_MENTION.has(key) && /^[A-Z]/.test(s)) single.push(s);
        }
    }
    const byLength = (a, b) => b.length - a.length;
    const mentionMulti = multi.length ? new RegExp(`(?<![A-Za-z])(?:${multi.sort(byLength).map(escapeRegex).join('|')})(?![A-Za-z])`, 'gi') : null;
    const mentionSingle = single.length ? new RegExp(`(?<![A-Za-z])(?:${single.sort(byLength).map(escapeRegex).join('|')})(?![A-Za-z])`, 'g') : null;

    // Dossiers ("… — complete historical dossier" and the like) are never chosen by era: they tell a person's whole
    // story. Each answers to every name its person goes by, and knows the page it repeats word for word.
    const dossiers = new Map();
    const byComment = new Map(entries.map(e => [e.comment, e]));
    // For a few people the standalone page is a different, shorter text: it stays beside the dossier
    // (listed by tools/dossier-pages.mjs).
    const keepsPage = new Set(facts.dossierKeepsPage ?? []);
    for (const e of entries) {
        if (e.kind !== 'r' || !/\bdossier$/i.test(e.comment)) continue;
        const person = e.comment.split(' — ')[0].trim();
        e.person = person;
        e.replaces = keepsPage.has(e.uid) ? null : byComment.get(`${person} — standalone character`)?.uid ?? null;
        const names = new Set([person, ...e.names]);
        for (const n of [...names]) for (const other of byName.get(norm(n)) ?? []) for (const alias of other.names) names.add(alias);
        for (const n of names) {
            const key = norm(n);
            if (key && !dossiers.has(key)) dossiers.set(key, e);
        }
    }

    // Where each main-story period sits among the eras, for following a person's states through the periods.
    const periodEra = new Map();
    facts.eras.forEach((era, i) => { const main = /^MHA-(\d\d)$/.exec(era); if (main) periodEra.set(Number(main[1]), i); });

    // Creatures: the names of the book's "Creature — …" pages (Nomu, High-End Nomu, the Monster Cat), and of the
    // other pages that answer to one of those names ("High-End Nomu — recognition before the laboratory
    // outcomes"). The word "Creature" itself, which those pages also answer to, is not one.
    const creatureNames = new Set();
    for (const e of entries) {
        if (!routable.has(e.uid) || !/^Creature\s+[—–]/.test(e.comment)) continue;
        for (const n of e.names) if (norm(n) !== 'creature') creatureNames.add(norm(n));
    }
    for (const key of [...creatureNames]) for (const e of byName.get(key) ?? []) for (const n of e.names) if (norm(n) !== 'creature') creatureNames.add(norm(n));

    // Each entry's title label, the part of the title in front of the dash ("Spinner" in "Spinner — spring field
    // portrait"): the book files one person's entries under it. A few labels cover several beings ("Creature",
    // "Water Hose"): there two portraits for the same periods share no name besides the label itself.
    for (const e of entries) e.titleLabel = norm(String(e.comment ?? '').split(/\s+[—–]\s+/)[0]);
    // Who somebody is can be a secret for years. Kurogiri's later portrait answers to "Oboro Shirakumo" as well, and
    // so would every state filed under the title "Kurogiri": a friend's memory of Oboro would bring Kurogiri's state
    // along. A name with periods of its own ("name_eras") counts in those only, for everything under the same title.
    const limits = new Map();
    for (const e of entries) {
        if (!e.nameEras?.length || !e.titleLabel) continue;
        if (!limits.has(e.titleLabel)) limits.set(e.titleLabel, new Map());
        for (const x of e.nameEras) for (const n of x.names) limits.get(e.titleLabel).set(n, x.mask);
    }
    if (limits.size) for (const e of entries) if (limits.has(e.titleLabel)) e.limits = limits.get(e.titleLabel);

    const sharedLabels = new Set();
    const ownPortraits = new Map();
    for (const e of entries) {
        if (e.kind !== 'p' || e.group || e.def === 0n || !routable.has(e.uid) || !e.titleLabel) continue;
        if (!ownPortraits.has(e.titleLabel)) ownPortraits.set(e.titleLabel, []);
        ownPortraits.get(e.titleLabel).push(e);
    }
    for (const [label, list] of ownPortraits) {
        const others = e => new Set(e.names.map(norm).filter(n => n !== label));
        for (let i = 0; i < list.length && !sharedLabels.has(label); i++) {
            for (let j = i + 1; j < list.length; j++) {
                if ((list[i].def & list[j].def) === 0n) continue;
                const a = others(list[i]);
                if (![...others(list[j])].some(n => a.has(n))) { sharedLabels.add(label); break; }
            }
        }
    }

    // Portraits that one name of a kind stands for in some periods ("the High-End" in Fukuoka is Hood).
    const standsFor = entries.filter(e => e.kind === 'p' && routable.has(e.uid) && e.standsFor?.length);

    // Short names that count in some periods only, each with the full name it stands for there. A name that somebody
    // else answers to in the rest of the book is taken over only where the entry says so: "Jiro" is Kyoka Jiro, and
    // in Vigilantes, where she is a small child nobody meets, Jiro Hotta.
    const local = entries.filter(e => e.knownAs?.length && routable.has(e.uid));
    const plain = n => plainLetters(n).replace(/[’‘]/g, "'");
    const everyName = local.length ? [...new Set([...entries.flatMap(e => e.names), ...local.flatMap(e => e.knownAs.flatMap(k => k.names))].map(plain))] : [];
    const localNames = local.flatMap(e => e.knownAs.flatMap(k => [...new Set(k.names.map(plain))].filter(n => k.instead || !byName.has(norm(n))).map(n => {
        // "Anna Scervino" is not "Anna Scervino Scervino", and "Haimawari" in "Mrs. Haimawari" is not Koichi: where a
        // longer name of the book stands already, whoever it belongs to, it is left alone.
        const rest = everyName.filter(x => x.length > n.length && x.startsWith(n) && !/^[A-Za-z]/.test(x.slice(n.length))).map(x => escapeRegex(x.slice(n.length)));
        const front = everyName.filter(x => x.length > n.length && x.endsWith(n) && !/[A-Za-z]$/.test(x.slice(0, -n.length))).map(x => escapeRegex(x.slice(0, -n.length)));
        return { mask: k.mask, key: norm(n), to: e.names[0], re: new RegExp(`(?<![A-Za-z]${front.map(x => '|' + x).join('')})${escapeRegex(n).replace(/'/g, "['’‘]")}(?![A-Za-z]${rest.map(x => '|' + x).join('')})`, 'g') };
    })));

    // What each standalone page tells that its dossier does not (read from the text by dossierPageExtras).
    const pageExtras = facts.dossierPageExtras instanceof Map ? facts.dossierPageExtras : new Map();

    return { eras: facts.eras, eraIndex, entries, byName, byUid, routable, dossiers, pageExtras, mentionMulti, mentionSingle, size: entries.length, placing: options.placeStates !== false, insideToo: !!options.namesInsideNames, periodEra, creatureNames, localNames, sharedLabels, standsFor, whatIfs: new Set(facts.whatIfs ?? []) };
}

/** How many combinations of what-ifs are kept ready. */
const VIEWS_KEPT = 8;

/**
 * The index with these what-ifs on: the pages of canon they rule out are not found any more, their own are.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {Set<string>} on
 */
function characterView(index, on) {
    const active = new Set([...(on ?? [])].filter(id => index.whatIfs?.has(id)));
    if (!active.size) return index;
    const key = [...active].sort().join('+');
    index.views ??= new Map();
    if (index.views.has(key)) return index.views.get(key);
    const byName = new Map(index.byName);
    const titles = new Map();
    const out = new Set();
    // Pages that go on counting: Kurogiri's own portrait in the periods in which canon has him in a cell.
    const longer = new Map();
    for (const e of index.entries) {
        if (!e.whatIf) continue;
        const own = e.whatIf.when.length > 0;
        if (!allowed(e.whatIf, active)) {
            if (!own) out.add(e);
            continue;
        }
        const title = titleThen(e.whatIf, active);
        if (title) titles.set(e.uid, title);
        const more = alsoIn(e.whatIf, active);
        if (more) longer.set(e, { ...e, def: e.def | more });
        if (own) for (const n of new Set(e.names.map(norm))) if (n) byName.set(n, [...(byName.get(n) ?? []), e]);
    }
    for (const e of out) for (const n of new Set(e.names.map(norm))) if (byName.has(n)) byName.set(n, byName.get(n).filter(x => x !== e));
    if (longer.size) for (const [n, list] of byName) if (list.some(e => longer.has(e))) byName.set(n, list.map(e => longer.get(e) ?? e));
    const view = Object.assign(Object.create(index), { byName, titles, standsFor: (index.standsFor ?? []).filter(e => !out.has(e)) });
    if (longer.size) view.byUid = new Map([...index.byUid].map(([uid, e]) => [uid, longer.get(e) ?? e]));
    if (index.views.size >= VIEWS_KEPT) index.views.clear();
    index.views.set(key, view);
    return view;
}

/**
 * A dossier takes the place of its person's standalone page because it repeats that page word for word. For a few
 * people the page is a different, shorter text; those dossiers are listed here so that the page stays beside them.
 * @param {{uid: number, comment: string, content: string}[]} entries The characters lorebook's entries
 * @returns {number[]} uids of the dossiers that do not repeat their page (fewer than four fifths of its sentences)
 */
function dossierPagesToKeep(entries) {
    const byTitle = new Map(entries.map(e => [e.comment, e]));
    const sentences = text => String(text ?? '').split(/\n+/).flatMap(l => l.split(/(?<=[.!?])\s+/)).map(s => s.trim()).filter(s => s.length > 30);
    const keep = [];
    for (const dossier of entries) {
        const m = /^(.*?) — .*\bdossier$/i.exec(String(dossier.comment ?? ''));
        const page = m ? byTitle.get(`${m[1].trim()} — standalone character`) : null;
        if (!page) continue;
        const inDossier = new Set(sentences(dossier.content));
        const own = sentences(page.content);
        if (!own.length || own.filter(s => inDossier.has(s)).length / own.length < 0.8) keep.push(dossier.uid);
    }
    return keep.sort((a, b) => a - b);
}

/** How the lines of a page that its dossier lacks are headed when they go out beside it. */
const PAGE_EXTRA_NOTE = 'further detail, not told in the dossier';
/** Fewer characters than this (spaces aside) of a page missing from its dossier are not worth sending. */
const PAGE_EXTRA_MIN = 40;

/**
 * What a standalone page tells that its person's dossier does not. A dossier was written as the page plus the whole
 * history, so it took the page's place; since then lines have been added to many pages (looks, spoken lines, later
 * facts) that no dossier repeats. Where a dossier goes out in place of its page, these lines go out beside it, under
 * the page's own headings.
 * @param {{uid: number, comment: string, content: string}[]} entries The characters lorebook's entries
 * @returns {Map<number, string>} uid of a page → the text to send: its lines that the dossier lacks. Pages that the
 *   dossier repeats in full are not in it.
 */
function dossierPageExtras(entries) {
    const byTitle = new Map(entries.map(e => [e.comment, e]));
    const clean = line => String(line).replace(/\s+/g, ' ').trim();
    const extras = new Map();
    for (const dossier of entries) {
        const m = /^(.*?) — .*\bdossier$/i.exec(String(dossier.comment ?? ''));
        const page = m ? byTitle.get(`${m[1].trim()} — standalone character`) : null;
        if (!page) continue;
        const told = String(dossier.content ?? '').replace(/\r\n/g, '\n');
        const toldLines = new Set(told.split('\n').map(clean));
        const toldText = clean(told);
        const isNew = line => {
            const c = clean(line);
            return c.length > 0 && !/^-{3,}$/.test(c) && !toldLines.has(c) && !toldText.includes(c);
        };
        // A section's new lines, with a blank line kept where the page has one in front of a line.
        const newLines = text => {
            const lines = String(text).split('\n');
            const out = [];
            lines.forEach((line, i) => {
                if (!isNew(line)) return;
                if (out.length && i > 0 && !lines[i - 1].trim()) out.push('');
                out.push(line.replace(/\s+$/, ''));
            });
            return out.join('\n');
        };
        const { head, sections } = splitRecord(String(page.content ?? '').replace(/\r\n/g, '\n'));
        const headLines = head.split('\n');
        const parts = [];
        const headNew = newLines(headLines.slice(1).join('\n'));
        if (headNew) parts.push(headNew);
        for (const s of sections) {
            const body = newLines(s.body);
            if (body) parts.push(`---\n[${s.heading}]\n---\n${body}`);
        }
        if (parts.join('').replace(/\s+/g, '').length < PAGE_EXTRA_MIN) continue;
        const title = headLines[0].trim() || page.comment;
        extras.set(page.uid, `${title} (${PAGE_EXTRA_NOTE})\n\n${parts.join('\n\n')}`);
    }
    return extras;
}

/** From this length on (in characters) a portrait written for one period stands without the person's dossier. */
const WHOLE_PORTRAIT = 6400;

/** The dossier of the person one of these names belongs to, or null. */
function findDossier(index, names) {
    for (const n of [names].flat()) {
        const d = index.dossiers?.get(norm(n));
        if (d) return d;
    }
    return null;
}

// How a player asks for a dossier. As in the original book, the request has to open the message, so that a line of
// story which happens to say "her full history" does not pull one in:
//   "Show me the full dossier on Backdraft."      "(OOC: Mirko's complete history, please)"
const ASK_LEAD = String.raw`^[\s*"“(]*(?:OOC[:\s-]*)?(?:(?:please|can you|could you|i(?:'|’| woul)?d like(?: to)?)[\s,]+)*(?:(?:open|show|give|read|display|consult|request|pull up|look up|tell me|get)\s+)?(?:me\s+)?(?:(?:the|a)\s+)?`;
const ASK_ADJ = String.raw`(?:full|complete|unabridged|retrospective|spoiler[- ]inclusive)`;
const ASK_NOUN = String.raw`(?:character\s+)?(?:biograph(?:y|ies)|dossier|career record|profile|history)`;
const ASK_AFTER = new RegExp(`${ASK_LEAD}${ASK_ADJ}\\s+${ASK_NOUN}\\s+(?:on|for|of|about)\\s+([^\\n.!?;]{2,80})`, 'i');
const ASK_BEFORE = new RegExp(`${ASK_LEAD}([^\\n.!?;]{2,60}?)(?:['’]s|s['’])\\s+${ASK_ADJ}\\s+${ASK_NOUN}`, 'i');

/**
 * Names of the people whose dossier a message asks for. A name is returned even when that person has no dossier,
 * so that the caller can say so.
 */
function findDossierRequests(index, text) {
    const t = String(text ?? '');
    const known = s => index.dossiers?.has(norm(s)) || index.byName.has(norm(s));
    const tidy = s => String(s).replace(/^(?:the\s+)?(?:(?:pro\s+)?hero\s+)?/i, '').replace(/[\s)"”*,]+$/, '').replace(/['’]s$/i, '').trim();
    // The name has to stand right where the request names its subject, as the original keys required:
    // "… dossier on Mirko …" and "Mirko's full dossier", not "I read Mirko's full profile in a magazine".
    const after = ASK_AFTER.exec(t)?.[1];
    if (after) {
        const words = after.trim().split(/\s+/);
        for (let n = Math.min(6, words.length); n >= 1; n--) {
            const candidate = tidy(words.slice(0, n).join(' '));
            if (candidate && known(candidate)) return [candidate];
        }
        // Nobody the book knows: say so, unless the rest of the sentence was clearly not a name.
        const whole = tidy(after.replace(/[\s,]+please\b.*$/i, ''));
        return whole && whole.split(/\s+/).length <= 4 ? [whole] : [];
    }
    const before = ASK_BEFORE.exec(t)?.[1];
    if (before) {
        const candidate = tidy(before);
        if (candidate && known(candidate)) return [candidate];
    }
    return [];
}

/**
 * Names of known characters that appear in a piece of text, in order of first appearance.
 *
 * A short name that stands inside another person's longer name is not that short name's owner: "Re-Destro" is
 * not also Destro, "Enji Todoroki" is not also Shoto ("Todoroki"), "Tensei Iida" is not also Tenya. Inside a
 * longer name of the same person it still counts ("Toya" in "Toya Todoroki", "Eri" in "Eri-chan").
 * @param {object} index
 * @param {string} text
 * @param {Set<string>|true} [here] Who is known to be about, as normalised names; `true` for a text of the books. Only
 *   for names that are otherwise read as a word at the start of a sentence (see WORD_CLUES).
 */
function findMentions(index, text, here = null) {
    text = plainLetters(text);
    const found = [];
    const seen = new Set();
    const spans = [];
    // The same person: the two names share an entry, or the entries under the short name also answer to
    // another word of the long one. The book files one person's entries under different names ("Shigaraki" for
    // the portraits, which also answer to "Tomura"; "Tomura Shigaraki" for the states), so sharing an entry is
    // too strict by itself. Sharing any name at all is too loose: both Iida brothers answer to "Ingenium".
    const samePerson = (short, long) => {
        const under = index.byName.get(short);
        const theirs = new Set(index.byName.get(long));
        if (under.some(e => theirs.has(e))) return true;
        const others = long.split(/[\s-]+/).filter(w => w && w !== short);
        return under.some(e => e.names.some(n => others.includes(norm(n))));
    };
    const collect = (re, long) => {
        if (!re || !text) return;
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text)) !== null) {
            let key = norm(m[0]);
            if (!index.byName.has(key)) continue;
            if (CAPITALS_ONLY.has(key) && !/^[A-Z]/.test(m[0].replace(/^the\s+/i, ''))) continue; // "The gifted students"
            if (key === 'all might' && NOT_ALL_MIGHT(text, m.index, m.index + m[0].length)) continue;
            const end = m.index + m[0].length;
            if (long) spans.push({ from: m.index, to: end, key });
            else if (!index.insideToo && spans.some(s => m.index >= s.from && end <= s.to && !samePerson(key, s.key))) continue;
            if (!long && ALSO_A_WORD.has(key) && opensSentence(text, m.index) && goesOnAsAWord(text, end)) continue;
            if (!long && isOnlyAWord(key, text, m.index, end, here === true || !!here?.has(key))) continue;
            let name = m[0];
            const rest = long ? null : STUMBLE.exec(text.slice(end, end + 16));
            if (rest && index.byName.has(norm(name + rest[1]))) key = norm(name += rest[1]);
            if (!seen.has(key)) {
                seen.add(key);
                found.push({ name, at: m.index });
            }
        }
    };
    collect(index.mentionMulti, true);
    collect(index.mentionSingle, false);
    if (here !== true) collect(NEVER_A_WORD, false);
    return found.sort((a, b) => a.at - b.at).map(x => x.name);
}

/** Full names and codenames no other story is likely to have, which the book knows in one order only. "Hero Killer", "Mr. Smith" and "The Fly" stay out on purpose. */
const ONE_ORDER = ['Rody Soul', 'Roro Soul', 'Lala Soul', 'Eddie Soul', 'Flect Turn', 'Captain Celebrity', 'Christopher Skyline', 'Pamela Skyline', 'Samuel Abraham', 'Anna Scervino', 'Giulio Gandini', 'Valdo Gollini', 'Deborah Gollini', 'Bruno Gollini', 'Ugo Gollini', 'Hugo Gollini', 'Gil Gollini', 'Simon Gollini', 'Paulo Gollini', 'Kamile Gollini', 'Kamil Gollini', 'Camille Gollini', 'Dark Might', 'Ginji Kurau', 'Shinjiro Hohoemi', 'Rokuro Nomura', 'Willy Wanda', 'Hokuto Hario', 'Fukakai Hatena', 'Aorio Kuraishisu', 'Daikaku Miyagi', 'Meryl Hope', 'Futo Nagashira', 'Timothy Agpar', 'Emperor Yotsuura', 'Soga Kugizaki', 'Kotaba Honyakuji', 'Ichi Anrakuki', 'Takeshi Kuroiwa', 'Kamui Woods', 'Shinrin Kamui', 'Death Arms', 'Crimson Riot', 'Red Riot', 'Gentle Criminal', 'La Brava', 'Mr. Compress', 'Mister Compress', 'Miss Joke', 'Ms. Joke', 'Earphone Jack', 'Pop Step', 'Kesagiri Man'].map(norm);
/**
 * Whether a text has the full name of someone in the book, as a sign that a story is set in this world. The book knows
 * people's names in both orders ("Itsuka Kendo", "Kendo Itsuka"); that leaves out what other stories have too, such as
 * "Hero Killer", "Mr. Smith" and "The Fly".
 */
function namesSomeone(index, text) {
    if (!index?.byName) return false;
    index.fullNames ??= new Set([...index.byName.keys()].filter(name => {
        const words = name.split(' ');
        return ONE_ORDER.includes(name) || (words.length === 2 && index.byName.has(`${words[1]} ${words[0]}`));
    }));
    return findMentions(index, text, true).some(name => index.fullNames.has(norm(name)) && (!ONE_ORDER.includes(norm(name)) || /^[A-Z]\S* [A-Z]/.test(name)));
}

/**
 * Names of known characters in the HUD's Scene line (the part after the period and the chapter), in order.
 *
 * The bot often names someone there and nowhere else: "Chargebolt absorbs the Amplivolt discharge" while the
 * prose only says "the electric commander". Each part between bars is read on its own. A part written in title
 * case ("Midnight Spoils and Cold Scavengers", "Blueflame Wash in the East Wing") capitalises ordinary words, so
 * there only names of more than one word count.
 */
function findSceneLineMentions(index, line, here = null) {
    const found = [];
    for (const part of String(line ?? '').split('|')) {
        const words = part.match(/[A-Za-z][A-Za-z'’-]{3,}/g) ?? [];
        const titleCase = words.length >= 3 && words.every(w => /^[A-Z]/.test(w));
        for (const name of findMentions(index, part, here)) if (!titleCase || /[\s-]/.test(name)) found.push(name);
    }
    return found;
}

// ---------------------------------------------------------------------------------------------------------------
// People who take part without being in the Cast line
// ---------------------------------------------------------------------------------------------------------------

/** At most this many from one reply. */
const HIDDEN_PEOPLE = 3;
const RE_SECOND_PERSON = /\b(?:you|your|yours|yourself|you(?:'|’)(?:re|ve|ll|d)|ya|y(?:'|’)all)\b/i;
/** "… bait Mimic inside the shifting concrete walls". */
const RE_INSIDE = /^\s*(?:in\s+(?:the\s+)?(?:[\w-]+\s+){0,2}?(?:walls|ceiling|masonry|vents|ducts)\b|(?:from\s+)?(?:inside|within|hidden (?:in|inside|behind)|merged (?:in|into|with))\s+(?:the\s+|a\s+)?(?:[\w-]+\s+){0,4}?(?:walls?|ceiling|floor|masonry|concrete|stone(?:work)?|rock|building|corridor|passages?|labyrinth|shadows?|dark(?:ness)?|smoke|fog|mist|rubble|vents?|ducts?)\b)/i;
/** Whoever is on television or called over a loudspeaker is somewhere else. */
const RE_ON_AIR = /\b(?:broadcasts?|television|TV|news|footage|livestream)\b/i;

/**
 * People the Scene line names and somebody in the reply speaks to by name.
 *
 * The bot keeps Cast for those who can be seen: Mimic, roaring out of the walls of the Hassaikai's basement at the two who
 * taunt him, was left out of it. The Scene line alone does not say that somebody is there ("reports that the League is
 * after Bakugo"), and neither does a name in what people say. Both together nearly always do, and so does a Scene line that
 * has the person inside the walls.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {string} text The reply, without its HUD
 * @param {string} line The HUD's Scene line
 * @returns {string[]}
 */
function findHidden(index, text, line) {
    const named = findSceneLineMentions(index, line);
    if (!named.length || RE_ON_AIR.test(line)) return [];
    const quotes = String(text ?? '').replace(/<\/?font[^>]*>/gi, '').match(/["“][^"”\n]+["”]/g) ?? [];
    const spokenTo = new Set();
    // "Who's calling?! Maybe it's Giran! Hey, Giran!": a guess at who it is.
    const guessed = name => quotes.some(q => new RegExp(`\\b(?:maybe|probably)\\s+(?:it(?:'|’)s\\s+)?${escapeRegex(name)}\\b|\\bit(?:'|’)s\\s+${escapeRegex(name)}\\b`, 'i').test(q));
    for (const quote of quotes) {
        const you = RE_SECOND_PERSON.test(quote);
        for (const name of findMentions(index, quote, true)) {
            const n = escapeRegex(name) + '(?:-?(?:kun|chan|san|sama|sensei|senpai))?';
            // "Hey, Irinaka! Are you …", "Stop right there, Dabi." Not "Kurogiri?! In jail?!" or "the woman, Nana Shimura."
            const called = new RegExp(`(?:^["“]\\W*|[.!?…]["*\\s]+|\\b(?:hey|oi|yo|come on|listen|sorry|thanks|right)\\W{1,3})${n}\\s*(?:!(?!\\?)|,|\\.{3}|…|—)`, 'i').test(quote);
            const atEnd = new RegExp(`,\\s+${n}\\s*(?:[!.…]|\\?|["”]|—)`, 'i').test(quote);
            if ((called || atEnd) && you && !guessed(name)) spokenTo.add(name);
        }
    }
    const found = [];
    for (const name of named) {
        const inside = RE_INSIDE.test(String(line).slice(String(line).indexOf(name) + name.length));
        if (!inside && ![...spokenTo].some(other => samePeople(index, other, name))) continue;
        if (!found.some(other => samePeople(index, other, name))) found.push(name);
    }
    return found.slice(0, HIDDEN_PEOPLE);
}

// ---------------------------------------------------------------------------------------------------------------
// People on the phone and in messages
// ---------------------------------------------------------------------------------------------------------------

/** At most this many people from one reply: a class chat has twenty members, and the last to write matter most. */
const CONTACT_PEOPLE = 4;
/** People known only from "a message from …" fill up to this many: an inbox lists a week of them. */
const CONTACT_SENDERS = 2;
const DEVICE = String.raw`(?:(?:smart|cell|flip|pay|burner |mobile )?phone|telephone|handset|speaker(?:phone)?|receiver|ear-?piece|ear-?bud|headset|walkie-talkie|transceiver|radio|comms?|communicator|line|call|connection)`;
/** The reply is about a phone, a chat or a radio at all. Without this, "Name:" at the start of a line is a list. */
const RE_CONTACT_CUE = /\b(?:phones?|telephone|texts?|texted|texting|messag\w+|chats?|DMs?|inbox|notifications?|unread|voicemail|calls?|caller|dial\w*|receiver|ear-?piece|comms?|radio|video ?call|typing|screen)\b/i;
const RE_VOICE = /\b(?:voice|laugh\w*|chuckl\w*|breath\w*|sigh\w*|tone|words|cackle|says|asks|replies|answers|murmurs|rasps|mutters|snaps|shouts|barks|drawls|adds|whispers|continues|calls)\b/i;
/** The loudspeakers of a stadium or a television carry to everyone; that is a broadcast, not a conversation. */
const RE_BROADCAST = /\b(?:television|TV|broadcast|announcer|commentary|commentator|stadium|arena|PA|overhead|news|loudspeaker)\b/i;
/** Sound that comes out of the device. "Says into the phone" is the other way round: that person is here. */
const RE_OUT_OF_DEVICE = new RegExp(String.raw`\b(?:through|over|from|across|out of|down|on|via)\s+(?:(?:the|his|her|their|its|a|an|[A-Z][\w-]+(?:'|’)s)\s+)?(?:[\w-]+\s+){0,3}?${DEVICE}\b`, 'i');
const RE_INTO_DEVICE = new RegExp(String.raw`\binto\s+(?:(?:the|his|her|their|its|a|an)\s+)?(?:[\w-]+\s+){0,3}?${DEVICE}\b`, 'i');
const RE_OTHER_END = /\b(?:on|at|from) the other end\b(?! of the (?:table|room|hall|corridor|bar|street|couch|sofa|field|line of))/i;
/** "A message from Midoriya", "Uraraka's reply comes in", "Kendo texts back". */
const RE_FROM = /\b(?:messages?|texts?|repl(?:y|ies)|DMs?|voicemails?|voice notes?|(?:incoming |video |phone )calls?)\b[^.!?\n]{0,30}?\bfrom\s+$/i;
const RE_THEIRS = /^(?:'|’)s?\s+(?:[\w-]+\s+){0,2}?(?:repl(?:y|ies)|texts?|messages?|voicemail)\s+(?:arrives?|comes?|appears?|pops?|lands?|lights?|reads?|follows?|drops?|slides?|blinks?)\b/i;
const RE_TEXTS = /^\s+(?:texts|is typing|begins typing|types back|messages back|writes back|starts typing|picks up the (?:call|phone)|answers the (?:call|phone))\b/i;
/** The open conversation: "slides up Izuku Midoriya's thread", "at the bottom of Aizawa's window". */
const RE_THREAD = /^(?:'|’)s?\s+(?:[\w-]+\s+){0,2}?(?:thread|chat|window|conversation|contact|bubble)\b/i;
const RE_THREAD_WITH = /\b(?:thread|chat|conversation)\s+(?:with|from)\s+$/i;
/** "Ochaco's voice comes through slightly tinny". */
const RE_COMES_THROUGH = /^(?:'|’)s?\s+(?:[\w-]+,?\s+){0,4}?voice\s+(?:comes|crackles|cuts|rings|filters|bursts|pours|spills)\s+(?:back\s+)?through\b(?!\s+the\s+(?:[\w-]+\s+){0,2}(?:door|wall|trees|air|crowd|smoke|dust|mask|window|glass|hall|room|fog|rain)\b)/i;
/** The player writes or speaks into a phone: a line of theirs set as a message, or "I type", "I reply", "Send." */
const RE_PLAYER_WRITES = /(?:^|\n)\W*>\W*["“]|\bI\W+(?:\w+\W+){0,2}?(?:type|text|message|reply|respond|dial)\b|\band\W+send\b|(?:^|[.*\n])\s*Send\b/i;
/** What may stand beside the name in a message label: a time, a date, a counter, brackets and marks. */
const LABEL_EXTRA = /\b(?:\d{1,2}:\d{2}(?::\d{2})?|[AP]M|\d{1,4}|(?:first|second|third|fourth|fifth|sixth|last|then|today|yesterday|just now|unread|new|read|sent|voice|text|dm|you|to|from)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)\b|[^\p{L}\p{N}]+/giu;

/** Two names of one person: they share an entry in the book. */
const samePeople = (index, a, b) => {
    if (norm(a) === norm(b) || norm(b).split(' ').includes(norm(a))) return true;
    const theirs = new Set(index.byName.get(norm(b)));
    return (index.byName.get(norm(a)) ?? []).some(e => theirs.has(e));
};

/** Narration only: what people say aloud is about others as often as not. */
const withoutQuotes = text => text.replace(/["“][^"”\n]*["”]?/g, quote => ' '.repeat(quote.length));

/**
 * People the bot's latest reply has on the other end of a call, a text thread or a chat, the surest first.
 *
 * Read are: message labels ("**Uraraka — 07:41:** …", "[03:04] Tenya Iida: …"), a voice coming out of a device,
 * "on the other end of the line", and a message, reply or call from someone. A name inside a message ("Bakugo is
 * safe") is only talked about, and so is the sender of a missed call.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {string} text The reply, without its HUD
 * @returns {string[]}
 */
function findContacts(index, text) {
    if (!text || !RE_CONTACT_CUE.test(text)) return [];
    const voices = [];
    const writers = [];
    const senders = [];
    const add = (list, name) => { if (name) list.push(name); };
    for (const line of String(text).split(/\n+/)) {
        // ---- a message with its writer in front
        const label = /^([^:\n]{2,70}?(?:\d{1,2}:\d{2}[^:\n]{0,14})?):(?!\d)/.exec(line.replace(/^([^\p{L}\p{N}]*)\d{1,2}:\d{2}(?::\d{2})?/u, '$1'));
        if (label) {
            const head = label[1].replace(/^\W*(?:first|second|third|fourth|fifth|sixth|then|last)\s*$/i, '');
            // "Third: **Shota Aizawa:** Keep that phone charged."
            const inner = head ? head : (/^[^:\n]{2,20}:\s*([^:\n]{2,50}):/.exec(line)?.[1] ?? '');
            // "Ochaco Uraraka" is found as the whole name and as each half of it: one person, not three.
            const names = findMentions(index, inner).sort((a, b) => b.length - a.length);
            if (names.length && names.every(n => samePeople(index, n, names[0]))) {
                const rest = names.reduce((left, n) => left.replace(n, ' '), inner).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(LABEL_EXTRA, ' ').trim();
                // One more word may stand there: the other half of a name the book files under one half only.
                if (!/\s/.test(rest) && (!rest || /^\p{Lu}/u.test(rest))) add(writers, names[0]);
            }
        }
        // ---- narration, one sentence at a time
        for (const sentence of withoutQuotes(line).split(/(?<=[.!?…])["”*\s]+(?=[\p{Lu}*])/u)) {
            const otherEnd = RE_OTHER_END.exec(sentence);
            const out = RE_VOICE.test(sentence) ? RE_OUT_OF_DEVICE.exec(sentence) : null;
            if (!otherEnd && !out && !/\b(?:messag|text|repl|DM|voice|call|typ|writes|picks|thread|chat|window|conversation|contact|bubble)/i.test(sentence)) continue;
            const names = findMentions(index, sentence);
            if (!names.length) continue;
            if (otherEnd) {
                // "…, with Giran on the other end": the name before it. "On the other end, Uraraka …": the one after.
                const after = findMentions(index, sentence.slice(otherEnd.index));
                const before = findMentions(index, sentence.slice(Math.max(0, otherEnd.index - 40), otherEnd.index));
                add(voices, /\b(?:with|to|and)\b[^.]{0,40}$/i.test(sentence.slice(0, otherEnd.index)) && before.length ? before[before.length - 1] : after[0]);
            } else if (out && !RE_INTO_DEVICE.test(sentence) && !RE_BROADCAST.test(sentence)) {
                // "Garaki's voice crackles through the earpiece": a name, then the voice, then the device. Or the
                // device first: "Through the speakerphone, the voice of the broker, Giran, …".
                const lead = sentence.slice(0, out.index);
                const before = findMentions(index, lead);
                const speaks = before.find(name => RE_VOICE.test(lead.slice(lead.indexOf(name) + name.length)));
                add(voices, speaks ?? (before.length ? null : findMentions(index, sentence.slice(out.index))[0]));
            }
            for (const name of names) {
                for (let at = sentence.indexOf(name); at >= 0; at = sentence.indexOf(name, at + name.length)) {
                    const lead = sentence.slice(0, at).replace(/\*+/g, '');
                    const tail = sentence.slice(at + name.length).replace(/\*+/g, '');
                    if (RE_COMES_THROUGH.test(tail)) { add(voices, name); break; }
                    if (RE_THREAD.test(tail) || RE_THREAD_WITH.test(lead) || RE_TEXTS.test(tail)) { add(writers, name); break; }
                    if ((RE_FROM.test(lead) && !/\bmissed\b/i.test(lead)) || RE_THEIRS.test(tail)) { add(senders, name); break; }
                }
            }
        }
    }
    // The last to write first: in a long thread the older messages are being scrolled past.
    const found = [];
    const seen = new Set();
    const order = [...voices, ...writers.reverse()].map(name => ({ name })).concat(senders.reverse().map(name => ({ name, sender: true })));
    for (const { name, sender } of order) {
        if (sender && found.length >= CONTACT_SENDERS) break;
        const names = [norm(name)];
        for (const e of index.byName.get(names[0]) ?? []) for (const n of e.names) names.push(norm(n));
        if (names.some(n => seen.has(n))) continue;
        for (const n of names) seen.add(n);
        found.push(name);
    }
    return found.slice(0, CONTACT_PEOPLE);
}

// ---------------------------------------------------------------------------------------------------------------
// Sections of the long records
// ---------------------------------------------------------------------------------------------------------------
//
// Most people have a long record in the book ("… — persistent core — subsequent periods", "… — extended record",
// "… — complete historical dossier"): 5,000 to 15,000 tokens telling the whole life, laid out in the same labelled
// sections as the era portraits. Whole, they are too large and too full of later events to send. Two parts are
// sent on their own:
//
//   - the BACKSTORY section, up to the current period, when the scene turns to that person's past;
//   - SPEECH STYLE, MANNERISMS and PERSONALITY when little else is loaded for the person.
//
// A section is cut by paragraph. A paragraph is left out when it names an event later than the current period
// (LATER_MARKS), or when it would give away who the person really is or a tie to All For One (IDENTITY_SECRETS,
// HIDDEN_HANDS) before the story has. A backstory is told in order, so it stops at the first such paragraph; the
// other sections only lose the paragraph.

const BACKSTORY = 'BACKSTORY';
const MANNER_SECTIONS = Object.freeze(['SPEECH STYLE', 'MANNERISMS', 'PERSONALITY']);
/** How a record separates its sections: a rule, the heading in square brackets, a rule. */
const SECTION_BREAK = /\n*^---[ \t]*\r?\n\[([^\]\n]{2,70})\][ \t]*\r?\n---[ \t]*$\n?/m;

/** A backstory is added when it holds at least this much, and clearly more than the person's entries already do. */
const BACKSTORY_MIN = 300;
const BACKSTORY_GAIN = 400;
const BACKSTORY_PEOPLE = 3;
/** Under this many characters loaded, a person counts as having little; about 600 tokens. */
const THIN_CHARS = 2400;
const MANNER_MIN = 500;
/** A person with little loaded is topped up to about this much, 1,500 tokens, one section at a time. */
const MANNER_TARGET = 6000;
const MANNER_PEOPLE = 4;

/**
 * Who someone really is: the other name of a person whose two names the story keeps apart, and the period from
 * which it is out. Counted only in that person's own record: "Toya" in Endeavor's backstory is his lost son,
 * in Dabi's it is the secret. Before that period the name goes out when the person's entries chosen for the turn
 * use it, when the player's facts do, or when a message of the chat has named it together with the person.
 */
const IDENTITY_SECRETS = Object.freeze([
    [['toya', 'touya', 'toya todoroki', 'touya todoroki', 'todoroki toya'], 18],
    [['keigo', 'keigo takami', 'takami'], 18],
    [['tenko', 'tenko shimura', 'shimura tenko'], 18],
    [['oboro', 'oboro shirakumo', 'shirakumo'], 17],
]);
/**
 * People whose part in someone's past is a secret in itself (who gave Aoyama his Quirk, who kept Toya alive), and
 * the period from which it no longer is. Counted in anyone's record, under every name the book gives them. Before
 * that period a paragraph naming them goes out only when the person's entries chosen for the turn name them too,
 * or the player's facts do; the chat is not enough, because after Kamino everybody talks about All For One.
 */
const HIDDEN_HANDS = Object.freeze([['All For One', 22], ['Kyudai Garaki', 18]]);
/** From this period on the story is over and nothing in a record is ahead of it. */
const STORY_OVER = 23;
/** The section a card for someone only talked about is made of, how much of it, and how many cards a turn. */
const CARD_SECTION = 'BASIC INFO';
const CARD_CHARS = 800;
const CARD_PEOPLE = 10;
const CARD_NOTE = 'talked about, not in the scene';

/**
 * Words that show a scene has turned to someone's past: remembering, growing up, a time long ago, someone who
 * was gone and is back.
 */
const PAST_CUES = new RegExp(String.raw`\b(?:` + [
    'remember(?:s|ed|ing)?', 'recall(?:s|ed|ing)?', 'recogni[sz](?:e[sd]?|ing)', 'reminisc\\w+', 'memor(?:y|ies)', 'flashbacks?',
    'childhood', 'grew up', 'growing up', 'raised (?:by|you|him|her|me|us)', 'as a (?:child|kid|boy|girl|teen(?:ager)?|student)',
    'when (?:you|he|she|i|we|they) (?:was|were) (?:a |an |young|little|small|still|five|six|seven|eight|nine|ten|thirteen|\\d)',
    'years ago', 'long ago', 'back then', 'back when', 'in those days', 'all th(?:is|ese|ose) (?:time|years)', 'after all these',
    'since that day', 'the day (?:you|he|she|i|we|they) (?:died|left|disappeared|vanished|burned|ran)', 'used to (?:be|call|say|train|live|play|look|do)',
    '(?:your|his|her|my|their|our) past', 'the past', 'disappearance', 'presumed dead', 'supposed to be dead',
    'thought (?:you|he|she|they) (?:was|were|had) (?:dead|died|gone)', 'c(?:a|o)me (?:back|home) (?:from|after|to)', 'back from the dead',
    'what happened to (?:you|him|her|them)', 'where (?:have|had) you been', 'how (?:did|have) (?:you|he|she) surviv\\w+',
    'backstory', 'our history', 'history (?:with|between)',
].join('|') + String.raw`)\b`, 'i');

/**
 * Events of the main story and the period each first happens in, for telling where a life story passes the
 * current moment. Written for the wording of this book's records. A word that is one of the person's own names
 * is not counted (Stain in Stain's record, Overhaul in Overhaul's).
 */
const LATER_MARKS = Object.freeze([
    [1, /\b(?:[Ee]ntrance [Ee]xam\w*|enrol\w* (?:at|in) U\.A\.|admi(?:ssion|tted) to U\.A\.)/g],
    [2, /\b(?:Quirk Apprehension|[Aa]pprehension [Tt]est)\b/g],
    [3, /\bBattle Trial\b/g],
    [4, /\b(?:U\.?S\.?J\b\.?|Unforeseen Simulation|League of Villains|the League\b)/g],
    [5, /\bSports Festival\b/g],
    [6, /\b(?:Hosu|Stain|Hero Killer|[Ii]nternships?|(?:Tensei(?: Iida)?|Ingenium)'s (?:injur(?:y|ies)|defeat|fall))\b/g],
    [7, /\b(?:[Ff]inal [Ee]xams?|[Ff]irst-[Tt]erm [Ff]inals?|I-Expo|Wolfram)\b/g],
    [8, /\b(?:[Tt]raining [Cc]amp|[Ff]orest [Cc]amp|[Ss]ummer [Cc]amp|[Tt]he camp|camp (?:attack|fight|raid|assault|incident)|Vanguard Action Squad|abduct\w+|kidnap\w+|Quirk loss|loss of (?:his|her|their) Quirk|stolen (?:Quirk|ability))\b/g],
    [9, /\b(?:Kamino|[Hh]ideout [Rr]aid|All Might'?s (?:retirement|fall|final (?:battle|fight)|last (?:battle|fight))|retirement of All Might|All Might retires?|after All Might|Symbol of Peace(?:'s)? (?:retire\w*|falls?|is gone)|loss of the Symbol|(?:AFO|All For One)'?s (?:capture|imprisonment|arrest|defeat)|[Tt]he raids?)\b/g],
    [10, /\b(?:[Pp]rovisional[- ](?:[Hh]ero )?[Ll]icen[sc]e\w*|[Ll]icen[sc]e [Ee]xam\w*|Heights Alliance|[Dd]ormitor(?:y|ies)|dorms?)\b/g],
    [11, /\b(?:[Ww]ork[- ][Ss]tud(?:y|ies)|Hassaikai|Overhaul|Chisaki|Eri|Nighteye'?s death|death of (?:Sir )?Nighteye|Rewind)\b/g],
    [12, /\b[Rr]emedial (?:[Cc]ourse|[Cc]lass(?:es)?|[Ll]essons?|[Tt]raining|[Ee]xercises?)\b/g],
    [13, /\b(?:School Festival|[Cc]ultur(?:e|al) [Ff]estival|[Ff]estival preparations|(?:[Bb]eauty )?[Pp]ageant|Gentle Criminal|La Brava)\b/g],
    [14, /\b(?:Billboard|High-End|Hood|Kyushu|Fukuoka|(?:becomes?|became|as|new|now|the role of|position of|title of|inherits?) (?:the )?No\. ?1|No\. ?1 (?:[Hh]ero )?(?:position|rank(?:ing)?|title|role|seat))\b/g],
    [15, /\b(?:Joint Training|Blackwhip)\b/g],
    [16, /\b(?:Deika|Meta Liberation|MLA|Re-Destro|Gigantomachia|Machia|Paranormal Liberation|PLF|Liberation Front|Nabu Island)\b/g],
    [17, /\b(?:Ending incident|Ending's|family dinner|[Tt]he dinner|[Ww]inter (?:break|work stud\w+)|Humarise|Flect Turn|Rody)\b/g],
    [18, /\b(?:Jaku|Gunga|[Hh]ospital raid|[Vv]illa raid|kills the familiar leader|attack on her own organization|(?:[Pp]re|[Pp]ost)?-?[Ww]ar(?:time|s)?|broadcast\w*|Dabi'?s (?:revelation|confession|dance|video)|[Dd]ecay wave|(?:Tartarus|prison) (?:break\w*|escape\w*|assault|attack|breach)|(?:assault|attack) on Tartarus|jailbreak|escap\w+ (?:from )?Tartarus|(?:death|loss) of (?:Twice|Midnight|Crust)|(?:Twice|Midnight|Crust)'?s death)\b/g],
    // Heroes step down after the war. All Might's own retirement is the phrase at MHA-09 above.
    [19, /\b(?:Lady Nagant|Nagant|Dark Deku|leaves? U\.A\.|(?<!All Might['’]s )retirement|(?<!All Might )retires)/g],
    [20, /\b(?:Star and Stripe|Cathleen|New Order)\b/g],
    [21, /\b(?:traitor|U\.A\. traitor|Aoyama'?s (?:betrayal|confession|secret))\b/g],
    [22, /\b(?:[Ff]inal [Ww]ar|[Ff]inal [Bb]attle|[Dd]ecisive [Bb]attle|[Ff]inal crisis|Troy|Okuto|Takoba|[Ff]loating U\.A\.)\b/g],
    [23, /\b(?:[Tt]erminal (?:medical )?care|after the (?:final )?(?:war|battle))\b/g],
    [24, /\b(?:[Ee]pilogue|[Ee]ight years|adult (?:years|epilogue|period))\b/g],
]);

/** The main-story period a moment belongs to: its own number, a film's place in the story, 0 for anything else. */
const periodOf = era => {
    const main = /^MHA-(\d\d)$/.exec(String(era ?? ''));
    return main ? Number(main[1]) : FILM_PERIOD[era] ?? 0;
};

/**
 * Splits a record into its title line and its labelled sections.
 * @param {string} text
 * @returns {{head: string, sections: {heading: string, body: string}[]}}
 */
function splitRecord(text) {
    const parts = String(text ?? '').split(SECTION_BREAK);
    const sections = [];
    for (let i = 1; i + 1 < parts.length; i += 2) sections.push({ heading: parts[i].trim(), body: parts[i + 1].trim() });
    return { head: parts[0].trim(), sections };
}

const paragraphsOf = body => String(body ?? '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

/** What a paragraph tells about: the latest dated event it names, and every known person it names. */
function paragraphInfo(index, own, paragraph) {
    let period = 0;
    for (const [at, re] of LATER_MARKS) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(paragraph)) !== null) {
            const word = norm(m[0]);
            // "Stain" in Stain's record, "Hero Killer" where he goes by "Hero Killer: Stain".
            if (own.has(word) || [...own].some(n => ` ${n} `.includes(` ${word} `))) continue;
            period = at;
            break;
        }
    }
    return { len: paragraph.length, period, names: [...new Set(findMentions(index, paragraph, true).map(norm))] };
}

/**
 * A sentence that looks ahead ("her later marriage", "eventually passing it on") says what has not happened yet
 * without naming an event the table knows. In a backstory such sentences are left out one by one.
 */
const LOOKS_AHEAD = /\b(?:later|eventual(?:ly)?|afterwards?|subsequent(?:ly)?|(?:his|her|their) (?:own )?death|final chapter)\b/i;
const withoutLooksAhead = paragraph => String(paragraph).split(/(?<=[.!?]["”’)]?)\s+(?=["“(]?[A-Z0-9])/).filter(s => !LOOKS_AHEAD.test(s)).join(' ');

/** Every name a record's own person goes by: the entry's names and the label in front of the dash in its title. */
const ownNames = rule => new Set([...rule.names, rule.person ?? '', ...String(rule.comment).split(/\s+[—–]\s+/)[0].split(/\s*\/\s*/)].map(norm).filter(Boolean));

/**
 * Which paragraphs of a section go out. A backstory stops at the first one held back; other sections skip it.
 * A backstory also stops short of the current period: a paragraph on the arc being played tells how it ends.
 * Once the story is over (MHA-23 and MHA-24, as for dossiers) nothing is later than now.
 * @param {string} heading
 * @param {{period: number, names: string[]}[]} paragraphs As read by paragraphInfo
 * @param {number} period The current period
 * @param {Set<string>} sealed Names that may not come up yet
 * @returns {number[]} Positions of the paragraphs that go out
 */
function keptParagraphs(heading, paragraphs, period, sealed) {
    const kept = [];
    const over = period >= STORY_OVER;
    const isSealed = p => p.names.some(n => sealed.has(n));
    if (heading !== BACKSTORY) {
        paragraphs.forEach((p, i) => { if (!(!over && p.period > period) && !isSealed(p)) kept.push(i); });
        return kept;
    }
    // Told in order: the opening, which names no dated event, then one event after another. Text with no dated
    // event in it that follows one could belong to any later time, so it goes out only when a dated event that
    // is also behind the story follows it.
    let last = -1;
    let dated = false;
    for (let i = 0; i < paragraphs.length; i++) {
        const p = paragraphs[i];
        if (isSealed(p)) break;
        if (over) { last = i; continue; }
        if (p.period > 0) {
            if (p.period >= period) break;
            dated = true;
            last = i;
        } else if (!dated) {
            last = i;
        }
    }
    for (let i = 0; i <= last; i++) kept.push(i);
    return kept;
}

/**
 * Reads the text of the characters book once, for the sections above: the long records paragraph by paragraph,
 * the names each portrait and state uses, and how much backstory each entry already carries. Stored on the index
 * as `records`; without it no sections are sent.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{uid: number, comment: string, content: string}[]} entries The characters lorebook's entries
 */
function addRecordInfo(index, entries) {
    const long = new Map();
    const named = new Map();
    const backstory = new Map();
    // The backstory text of portraits written for several periods ("dated"), to be measured as it is sent.
    const datedBack = new Map();
    // Their whole text too: the names such a portrait uses are read from what is sent of it in the current period.
    const datedText = new Map();
    const basic = new Map();
    const identities = new Set(IDENTITY_SECRETS.flatMap(([names]) => names));
    // Nearly no line names one of them: a quick look first, and the full reading of names only where it does.
    const maybeIdentity = new RegExp([...identities].map(escapeRegex).join('|'), 'i');
    const wanted = new Set([BACKSTORY, ...MANNER_SECTIONS]);
    for (const e of entries) {
        const rule = index.byUid.get(e.uid);
        if (!rule || rule.comment !== e.comment) continue;
        const text = String(e.content ?? '');
        if (rule.kind !== 'r') named.set(e.uid, new Set(findMentions(index, text, true).map(norm)));
        const dated = e.extensions?.mha_router?.dated === true && hasPeriod(text);
        if (dated && rule.kind !== 'r') datedText.set(e.uid, text);
        // Portraits that open with the person's basic lines: what a card for someone only talked about is made of.
        // Line by line, with the second names each line uses, so that a card can be measured before it is cut.
        if (rule.kind === 'p' && text.includes(`[${CARD_SECTION}]`)) {
            const { head, sections } = splitRecord(text);
            const info = sections.find(s => s.heading === CARD_SECTION);
            if (info?.body) {
                basic.set(e.uid, {
                    head: head.split('\n')[0].length,
                    lines: info.body.split('\n').map(line => ({ len: line.trim().length, names: maybeIdentity.test(line) ? findMentions(index, line, true).map(norm).filter(n => identities.has(n)) : [] })),
                });
            }
        }
        if (!text.includes(`[${BACKSTORY}]`) && !text.includes(`[${MANNER_SECTIONS[0]}]`)) continue;
        const { head, sections } = splitRecord(text);
        const back = sections.find(s => s.heading === BACKSTORY);
        if (back) backstory.set(e.uid, back.body.length);
        if (back && dated && hasPeriod(back.body)) datedBack.set(e.uid, back.body);
        // A long record: a dossier, or a portrait that belongs to no era of its own.
        const isLong = rule.kind === 'r' ? !!rule.person : rule.kind === 'p' && rule.def === 0n;
        if (!isLong) continue;
        const own = ownNames(rule);
        const info = { head: head.length, sections: new Map() };
        for (const s of sections) {
            if (!wanted.has(s.heading) || info.sections.has(s.heading)) continue;
            // A backstory is judged, and measured, by what would be sent: without its looks ahead.
            info.sections.set(s.heading, paragraphsOf(s.body).map(p => paragraphInfo(index, own, s.heading === BACKSTORY ? withoutLooksAhead(p) : p)));
        }
        if (info.sections.size) long.set(e.uid, info);
    }
    const secrets = new Map();
    for (const [name, from] of HIDDEN_HANDS) {
        for (const e of index.byName.get(norm(name)) ?? []) for (const n of e.names) secrets.set(norm(n), { from, own: false });
    }
    for (const [names, from] of IDENTITY_SECRETS) for (const n of names) secrets.set(n, { from, own: true });
    index.records = { long, named, backstory, datedBack, datedText, namedAt: new Map(), secrets, basic };
    return index.records;
}

/** The heading, on a person's progression page, of the table of the state they start each period in. */
const STARTS_HEADING = 'ERA STARTING DEFAULTS';

/**
 * Reads the book's own tables of starting states. A person's "progression reference" page lists, period by
 * period, the state code they begin it in:
 *
 *     ERA STARTING DEFAULTS
 *     MHA-07, MHA-08, MHA-09, MHA-10, MHA-FILM-01 -> OC02
 *     MHA-11 -> OC03
 *
 * The periods on the entries themselves say when an entry's keys fire, which is not the same thing: a note
 * written for the licence exam fires through MHA-11 and made a licensed Ochaco start that period unlicensed.
 * The result is kept on the index as `starts` (a name → period → code); without it nothing changes.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{uid: number, comment: string, content: string}[]} entries The characters lorebook's entries
 */
function addStartingStates(index, entries) {
    const starts = new Map();
    let people = 0;
    for (const e of entries) {
        const text = String(e.content ?? '');
        const at = text.indexOf(STARTS_HEADING);
        if (at < 0) continue;
        const rule = index.byUid.get(e.uid);
        if (!rule || rule.comment !== e.comment) continue;
        const table = new Map();
        let started = false;
        for (const line of text.slice(at + STARTS_HEADING.length).split(/\r?\n/)) {
            if (!line.includes('->')) {
                // Blank lines may precede the table; anything else, or a blank line after its first row, ends it.
                if (started || line.trim()) break;
                continue;
            }
            started = true;
            // A row can say in words that its periods have no automatic state; those are left to the other rules.
            const row = /^\s*([A-Z0-9,\s-]+?)\s*->\s*([A-Z]+\d+[A-Z]*)\s*$/.exec(line);
            if (!row) continue;
            for (const era of row[1].split(',')) {
                const i = index.eraIndex.get(era.trim());
                if (i !== undefined) table.set(i, row[2]);
            }
        }
        if (!table.size) continue;
        people++;
        const label = /Continuity-comment label:\s*([^\r\n]+)/.exec(text)?.[1] ?? '';
        for (const name of [...label.split(/\s*\/\s*/), ...rule.names]) {
            const key = norm(name);
            if (key && !starts.has(key)) starts.set(key, table);
        }
    }
    index.starts = starts;
    return { people, names: starts.size };
}

/** OC03G is a moment of OC03: the same stretch of a person's life. */
const sameState = (a, b) => (/^[A-Z]+\d+/.exec(String(a))?.[0] ?? a) === (/^[A-Z]+\d+/.exec(String(b))?.[0] ?? b);

/**
 * Cuts a long record down to the sections chosen for this turn.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {string} text The record's full text
 * @param {{uid: number, sections: string[], period: number, sealed: string[], whole?: boolean, limit?: number, note?: string}} cut
 *   As chosen by selectCharacters. `whole` sends the sections as written (a portrait's own text for its own
 *   period needs no cut), `limit` ends each at that many characters, `note` goes behind the title.
 * @returns {string} Empty when nothing of those sections may go out
 */
function cutRecord(index, text, cut) {
    // A standalone page beside its dossier: only the lines the dossier does not tell (see dossierPageExtras).
    if (cut.besideDossier) return index.pageExtras?.get(cut.uid) ?? '';
    const { head, sections } = splitRecord(text);
    const rule = index.byUid.get(cut.uid);
    const own = rule ? ownNames(rule) : new Set();
    const sealed = new Set(cut.sealed ?? []);
    const out = [];
    const done = new Set();
    for (const s of sections) {
        if (!cut.sections.includes(s.heading) || done.has(s.heading)) continue;
        done.add(s.heading);
        if (cut.whole) {
            // As written, line by line: without the lines that name something still secret, and whole lines up
            // to the limit (at least the first).
            const lines = s.body.split('\n').filter(line => !sealed.size || !findMentions(index, line, true).some(n => sealed.has(norm(n))));
            let body = '';
            for (const line of lines) {
                if (cut.limit && body.trim() && body.length + line.length + 1 > cut.limit) break;
                body += (body ? '\n' : '') + line;
            }
            body = body.replace(/\n{3,}/g, '\n\n').trim();
            if (cut.limit) body = body.slice(0, cut.limit * 2);
            if (body) out.push(`---\n[${s.heading}]\n---\n${body}`);
            continue;
        }
        const paragraphs = paragraphsOf(s.body);
        const read = s.heading === BACKSTORY ? paragraphs.map(withoutLooksAhead) : paragraphs;
        const kept = keptParagraphs(s.heading, read.map(p => paragraphInfo(index, own, p)), cut.period, sealed);
        // Once the story is over nothing looks ahead any more, and the paragraphs go out as written.
        const body = kept.map(i => (cut.period < STORY_OVER ? read[i] : paragraphs[i])).filter(Boolean);
        if (body.length) out.push(`---\n[${s.heading}]\n---\n${body.join('\n\n')}`);
    }
    if (!out.length) return '';
    const title = head.split('\n')[0].trim();
    return `${title ? `${title} (${cut.note ?? 'further detail'})\n\n` : ''}${out.join('\n\n')}`;
}

const has = (mask, i) => ((mask >> BigInt(i)) & 1n) === 1n;
const byPriority = (a, b) => b.order - a.order || a.uid - b.uid;

/** A stand-in state is not taken from further back than this many periods; one that is a moment, than two. */
const STAND_IN_AGE = 7;
const STAND_IN_AGE_MOMENT = 2;
/**
 * Titles of the states that say their person is gone: "Death, memory and legacy", "Dead, with Bloodcurdle stolen…",
 * "Death confirmed by the search", "confirmed loss", "The League remembers Big Sis", "Remembered after his death",
 * "The person who can now only be remembered", "Remembering Cathleen after her loss", "His death reported by his
 * brother", "Death of the serving chairwoman". Written for this book's titles: 17 states.
 */
const GONE_STATE = /^(?:Death\b|Dead\b)|\bDeath confirmed\b|\bconfirmed loss\b|\bRemembered after (?:his|her|their) death\b|\bcan now only be remembered\b|\bRemembering \w+ after (?:his|her|their) loss\b|\b(?:His|Her|Their) death reported\b|\bThe League remembers\b/;

/** The number in a state code ("ER04" → 4), which is the order the states come in. */
const codeNumber = code => Number(/\d+/.exec(String(code))?.[0] ?? 0);

/** A state entry's title without the person and the code: "Eri — ER04 — Learning that…" → "Learning that…". */
function stateTitle(entry, index) {
    const other = index?.titles?.get(entry.uid);
    if (other) return other;
    const m = /[—-]\s*[A-Z]{1,4}\d{2}[A-Z]{0,5}\s*[—-]\s*(.+)$/.exec(entry.comment);
    return (m ? m[1] : String(entry.comment).split(/\s+[—-]\s+/).pop()).trim();
}

/**
 * Writes the state menu the bot is shown.
 * @param {{label: string, options: {code: string, title: string, current: boolean}[]}[]} menu
 * @param {string|null} era
 * @returns {string} Empty when nobody in the scene has a state to move to
 */
function formatStateMenu(menu, era) {
    if (!menu?.length) return '';
    const lines = [
        `[Character states for ${era}. This is routing data for you, not story text: never show or mention it.`,
        'In the MHA_CURRENT comment, write Name=CODE for each person below. Keep the code marked (now) until what happens in the story moves that person on, then use the later code that fits. Where none is marked, choose the one that fits the story so far. The codes are in order: never skip ahead of the story.',
    ];
    if (menu.some(person => person.behind)) lines.push('A code marked as from an earlier period is behind the story: move that person on to the first later code that fits what has happened.');
    if (menu.some(person => person.standIn)) lines.push('A code marked (now, by default) was taken from the period because none was assigned: keep it if it fits this story, otherwise write the code that does.');
    if (menu.some(person => person.offCourse)) lines.push('For someone changed by this story no state loads by itself. Write one of their codes only if everything canon has them do and be there can still be true of them; otherwise leave their code out.');
    for (const person of menu) lines.push(`${person.label}${person.offCourse ? ' (changed by this story)' : ''}: ${person.options.map(o => `${o.code} ${o.title}${o.current ? (person.behind ? ' (now, from an earlier period)' : person.standIn ? ' (now, by default)' : ' (now)') : ''}`).join(' · ')}`);
    return `${lines.join('\n')}]`;
}

/** A fact as names are looked for in it: "Gran Torino's chest" names Gran Torino. */
const factText = text => norm(String(text ?? '').replace(/[’']s\b/g, ''));

/** Words with which a player's fact takes someone off canon's course, as against "Toga is my girlfriend". */
const RE_FACT_CHANGES = /\b(?:alive|dead|dies|died|killed|surviv\w*|sav(?:ed|es)|rescued|wound\w*|injur\w*|hurt|decayed|crippled|paraly[sz]ed|bedridden|coma|blind|lost|loses|lacks|without|still has|kept|keeps|never|no longer|not|already|early|awaken\w*|captur\w*|arrested|jailed|prison\w*|custody|free|escaped|retired|expelled|left|joined|joins|betray\w*|defected|switched|quirkless|master\w*|unlock\w*|percent)\b/i;

/**
 * One line per person: a later note replaces an earlier one, whichever of their names it was made under, and "back to
 * normal" takes it away. That something of canon's did not happen (`turn`) stands beside what was noted before: Gran
 * Torino, maimed at Kamino, is still maimed when Jaku did nothing to him.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{name: string, text: string, era: string|null, at?: number, turn?: number}[]} notes Oldest first
 */
function mergeChanges(index, notes) {
    const out = [];
    for (const note of notes ?? []) {
        const names = [note.name, ...note.name.split(/\s*\/\s*/)].map(norm).filter(Boolean);
        const keys = new Set(names);
        for (const n of names) for (const e of index?.byName.get(n) ?? []) for (const x of e.names) keys.add(norm(x));
        let turn = note.turn;
        if (turn === undefined) {
            for (let i = out.length - 1; i >= 0; i--) {
                const c = out[i];
                if (!names.some(n => c.keys.includes(n)) && !c.names.some(n => keys.has(n))) continue;
                // Someone held before a turning point stays there when more is noted about them.
                turn ??= c.turn;
                out.splice(i, 1);
            }
        }
        if (note.text) out.push({ turn, ...(note.fits ? { fits: true } : {}), name: note.name, text: note.text, era: note.era, at: note.at ?? -1, given: note.given ?? [], names, keys: [...keys] });
    }
    return out;
}

/** The player's persona name as a name of the book: "Ochaco!", "“Ochaco”" and "Izuku - " are names people give personas. */
const personaName = name => norm(plainLetters(name).replace(/\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}' .-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s.'-]+|[\s.'-]+$/g, ''));
const RE_OWN_CHARACTER = /^(?:an? |the player's |their |my )?(?:own|original|non-?canon|not (?:a |from )?canon|oc)\b/i;
const RE_AS_CANON = /^(?:exactly |just |same )?(?:as (?:he |she |they )?(?:is |are |was )?(?:in )?canon|canon(?: version)?|no differences?|nothing(?: is)? different|unchanged|the same)\b[^a-z]*$/i;
/**
 * "I play Izuku", "I'll be Deku but overpowered", "Name: Tsuyu Asui": a hint for the replies before the bot has answered.
 * A wrong guess costs one person canon's state for a reply, and the answer sets it right.
 */
const RE_PLAYS = /(?:\b(?:i(?:['’]m| am)|im|i(?:['’]ll| will)? (?:play|be)|(?:i want to|let me|let['’]s) (?:play|be)|(?:role)?play(?:ing)? as|playing|rp(?:ing)? as|you are|my character is|\{\{user\}\} (?:is|plays))\s+|(?<!(?:family|last|sur|clan|former|maiden)[\s-]?)\bname\b[\s*|:]{1,10})(?:as )?((?:[\p{L}][\p{L}'’.-]*\s*){1,3})/giu;
/** A persona with less than this behind the name says too little to hold canon's state back for. */
const PERSONA_MIN = 40;

/**
 * Whom the player plays. Personas come in every form (a table, three sentences, nothing at all with the premise told
 * in the first message), so they are not taken apart here: the bot, which reads all of it anyway, says it once in its
 * routing comment. Until then the persona's name is the only clue.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{name: string, text: string, at: number, speaker?: string|null}[]} answers See parsePlayer in core.js, oldest first
 * @param {{name: string, text: string}|null} persona
 * @param {string} [setup] The player's first messages, where the premise is told when there is no persona
 * @returns {{kind: 'open'|'canon'|'custom'|'own', name: string|null, text: string, hold: boolean, names: string[], keys: Set<string>}}
 */
function whoIsPlayed(index, answers, persona, setup = '') {
    const portraitOf = name => (index.byName.get(name) ?? []).some(e => e.kind === 'p');
    const known = name => { const n = personaName(name); return n && !NOT_A_MENTION.has(n) && portraitOf(n) ? n : null; };
    const person = (name, shown) => {
        const names = [name], keys = new Set(names);
        for (const e of index.byName.get(name) ?? []) for (const n of e.names) keys.add(norm(n));
        return { name: shown, names, keys };
    };
    const nobody = { name: null, names: [], keys: new Set() };
    const byPersona = known(persona?.name);
    const label = n => { const e = (index.byName.get(n) ?? []).find(x => x.kind === 'p'); return e?.names.find(x => norm(x) === n) ?? n; };
    // An answer belongs to the persona it was given for: switching personas in the middle of a chat asks again.
    const mine = (answers ?? []).filter(a => !a.speaker || !persona?.name || a.speaker === persona.name).at(-1);
    if (mine) return { ...answered(mine), said: `${mine.name}|${mine.text}` };
    if (byPersona) return { kind: 'open', text: '', hold: String(persona?.text ?? '').trim().length >= PERSONA_MIN || setup.trim().length >= PERSONA_MIN * 2, ...person(byPersona, label(byPersona)) };
    for (const source of [persona?.text, setup]) for (const m of plainLetters(source).matchAll(RE_PLAYS)) {
        const words = m[1].trim().split(/\s+/);
        for (let n = words.length; n > 0; n--) {
            const found = known(words.slice(0, n).join(' '));
            if (found) return { kind: 'open', text: '', hold: true, ...person(found, label(found)) };
        }
    }
    return { kind: 'open', text: '', hold: false, ...nobody };

    function answered(answer) {
        // "Izuku Midoriya at 95 percent of One For All": the name is as much of it as the book knows.
        let mine = answer;
        const words = mine.name.split(/\s+/);
        if (!known(mine.name)) for (let n = words.length - 1; n > 0; n--) {
            const lead = words.slice(0, n).join(' ');
            if (!known(lead) || /^[A-Z]/.test(words[n])) continue;
            mine = { name: lead, text: [words.slice(n).join(' '), mine.text].filter(Boolean).join(', ') };
            break;
        }
        if (RE_OWN_CHARACTER.test(mine.name) || RE_OWN_CHARACTER.test(mine.text)) return { kind: 'own', text: '', hold: false, ...nobody };
        const named = known(mine.name) ?? mine.name.split(/\s*\/\s*/).map(known).find(Boolean) ?? byPersona;
        if (!named) return { kind: 'own', text: '', hold: false, ...nobody };
        const who = person(named, known(mine.name) ? mine.name.trim() : label(named));
        if (RE_AS_CANON.test(mine.text)) return { kind: 'canon', text: '', hold: false, ...who };
        if (mine.text) return { kind: 'custom', text: mine.text, hold: true, ...who };
        return { kind: 'open', text: '', hold: true, ...who };
    }
}

/** The note on whom the player plays: the question, or the answer given back. */
function formatPlayer(who) {
    if (!who || who.kind === 'own' || who.kind === 'canon') return '';
    const head = 'This is routing data for you, not story text: never show or mention it.';
    if (who.kind === 'custom') return [
        `[The player's own character. ${head}`,
        `The player plays ${who.name}, and not as canon has them. In this story: ${who.text}`,
        `This, the player's persona and what has been played win over every canon entry about ${who.name}, for their past and their future too. Those entries only fill in what is left open. Let what they can do work as said here, at the cost said here. Other people know of it only what this story has let them find out. Write no state code for ${who.name}.]`,
    ].join('\n');
    return [
        `[Whom the player plays. ${head}`,
        'Say it once, in this reply, as a Player field in the MHA_CURRENT comment, just before Cast. Go by everything the player has told you: their persona, their messages, the facts of this story.',
        '- A person of canon, just as canon has them at this point: Player: Canon Name (as in canon)',
        '- A person of canon who is different in any way: Player: Canon Name (what is different). In the brackets, in up to 80 words, only what the player has said and only where it is not as in canon: whose side they are on, their Quirk by name, what they can do with it and what it costs, body, past, who knows. The canon name goes in front even if they go by another. This is their starting point and needs no Changed field.',
        '- Someone the player made up: Player: own character',
        `Leave the field out only if the player has not said yet.${who.name ? ` It should be ${who.name}.` : ''} Play this reply by it already: where the player's own words about their character and an entry of canon differ, the player is right, above all on what they can do, what it costs them and who knows.]`,
    ].join('\n');
}

/** The note that asks for changes, and gives back those there are. */
function formatChanges(changes, reached = [], early = [], asks = []) {
    const lines = [
        '[What this story has changed. This is routing data for you, not story text: never show or mention it.',
        'Canon is only where people start. What has been played wins over every portrait, state, scene and event of canon, and nothing has to bring anyone back to it.',
        'When your reply, or what the player has set up, takes someone off the course canon has for them now, add a Changed field to the MHA_CURRENT comment, just before Cast, for example: Changed: Hawks (both wings gone, cannot fly). That covers a lasting injury or loss, a death, a capture, a change of side, a power come early that has no code of its own below, and also one of canon\'s that did not happen. Say in under 40 words what is true of them now, not how it feels. Once is enough, it is kept for you. Write it again only when it changes, with everything that still holds, or as (back to normal) when nothing does. No field for what canon has happen to them anyway, for moods or for wounds that heal within days.',
    ];
    const known = [...changes.slice(-CHANGES_SHOWN).map(c => `- ${c.name}: ${c.text}${c.era ? ` (since ${c.era})` : ''}`), ...reached.map(x => `- ${x.label}: ${x.title}, earlier than in canon`)];
    if (known.length) lines.push('Changed so far. Whatever these rule out did not happen, in the past or later, even where an entry tells it:', ...known);
    if (early.length) lines.push('Not yet reached, and only if what is played brings it about, never because canon has it later. If it does, write the code for that person once, in that reply; it is kept, and after that their other code goes there again:', ...early.map(x => `- ${x.label}=${x.code} ${x.title}: ${x.when}`));
    if (asks.length) lines.push('To be answered in this reply. Canon has the following behind it by now, and the person was in your scenes when it was due. What the chat and the player\'s set-up show decides whether it happened in this story; if they show nothing about it, it happened. Play the reply by that answer, and write it once in the MHA_CURRENT comment, before Cast: Happened: Name (yes), or Happened: Name (no, what is true instead).', ...asks.map(x => `- ${x.label}: ${x.what}. Did it happen?`));
    return `${lines.join('\n')}]`;
}
const CHANGES_SHOWN = 30;
/** After this many replies with the person in them the question is dropped. */
const TURN_ASKED = 3;

/** Where a period stands in time: the years long before the story come before everything. */
const timeOf = era => (era ? (isPastPeriod(era) ? -1 : periodOf(era)) : null);

/** Which of a person's turning points each of the bot's answers is about: the first one still open before that reply. */
function settleTurns(turns, answers, known) {
    for (const a of answers) {
        const open = turns.filter(x => !x.said && x.period < (timeOf(a.era) ?? 99));
        const turn = (a.yes ? null : open.find(x => BY_ID.has(x.id) && noteSays(BY_ID.get(x.id), a.text))) ?? open.find(x => !known?.has(x.id)) ?? open[0];
        if (turn) turn.said = a;
    }
}
/** An answer given again in the next replies is the same answer. */
const sayOnce = list => list.filter((a, i) => !(i && a.yes === list[i - 1].yes && a.text === list[i - 1].text && a.at - list[i - 1].at < 4));

/**
 * Which what-ifs hold in this chat (see whatif.js), from the player's choices, their words and the bot's notes.
 * @param {ReturnType<typeof buildCharacterIndex>|null} index
 * @param {{changes?: any, facts?: string[], persona?: {name: string, text: string}|null, setup?: string}} state
 * @param {{branches?: string[], off?: string[]}} [prefs]
 * @returns {Map<string, string>} The ids that are on, each with where that comes from
 */
function whatIfsNow(index, state, prefs = {}) {
    const said = { on: prefs.branches, off: prefs.off, declared: state.changes?.declared, facts: state.facts, persona: state.persona?.text, setup: state.setup };
    if (!index?.byName) return activeWhatIfs(said);
    const bare = name => String(name).replace(/\s*\([^)]*\)/g, '').trim();
    const entriesOf = name => new Set([name, bare(name), ...bare(name).split(/\s*\/\s*/)].flatMap(n => index.byName.get(norm(n)) ?? []));
    const namesOf = new Map();
    const names = w => {
        if (!namesOf.has(w.id)) namesOf.set(w.id, new Set([...entriesOf(w.name)].flatMap(e => e.names.map(norm))));
        return namesOf.get(w.id);
    };
    const isAbout = (name, w) => new RegExp(`^(?:${w.who})$`, 'u').test(bare(name)) || names(w).has(norm(bare(name)));
    const struck = new Set(state.changes?.struck ?? []);
    said.isAbout = isAbout;
    said.notes = (state.changes?.notes ?? []).filter(n => n.text && !struck.has(`${n.name}|${n.text}`)).map(n => ({ name: n.name, text: n.text, at: n.at ?? 0, place: timeOf(n.era) }));
    said.stood = w => (state.changes?.replies ?? []).filter(r => (timeOf(r.era) ?? -1) > w.from && (r.there ?? []).some(n => names(w).has(norm(n)))).length;
    const all = sayOnce((state.changes?.answers ?? []).filter(a => a.yes || !struck.has(`${a.name}|${a.text}`)));
    if (!all.length) return activeWhatIfs(said);
    // What the rest of the chat says comes first: an answer is about a turning point that was still open.
    const known = activeWhatIfs(said);
    const answers = [];
    const people = [];
    for (const a of all) {
        const mine = entriesOf(a.name);
        const person = people.find(p => [...mine].some(e => p.entries.has(e))) ?? { entries: mine, answers: [] };
        if (!person.answers.length) people.push(person);
        person.answers.push(a);
    }
    for (const p of people) {
        const turns = [...new Map([...p.entries].flatMap(e => e.turns ?? []).map(x => [x.period, { ...x }])).values()].sort((a, b) => a.period - b.period);
        settleTurns(turns, p.answers, known);
        for (const x of turns) if (x.said && x.id) answers.push({ id: x.id, yes: x.said.yes, at: x.said.at ?? 0, name: bare(x.said.name) });
    }
    said.answers = answers.sort((a, b) => a.at - b.at);
    return activeWhatIfs(said);
}

/** How long after the years before the story a set of periods begins: the two older flashbacks, Vigilantes, the main story. */
function fromStart(index, mask) {
    const order = era => { const n = Number(/(\d+)$/.exec(era)?.[1] ?? 0); return era.startsWith('MHA-VIG-FB') ? n : era.startsWith('MHA-VIG') ? 100 + n : era.startsWith('MHA-FILM') ? 300 + n : 200 + n; };
    let best = Infinity;
    index.eras.forEach((era, i) => { if (has(mask, i) && !isPastPeriod(era)) best = Math.min(best, order(era)); });
    return best;
}

/**
 * The turn with its short names written out. In the fourth film "Anna" is Anna Scervino and "Dark Might" is Valdo
 * Gollini; in any other period the same words are somebody else or nobody. Only used to find people.
 */
function withLocalNames(index, state, eraIdx) {
    const here = (index.localNames ?? []).filter(x => has(x.mask, eraIdx));
    if (!here.length && ![state.userText, state.botText, state.prevBotText, state.recentText, state.beat].some(t => /[’‘]/.test(t ?? ''))) return state;
    // One name can stand for two people ("the Serpenters").
    const meant = new Map();
    for (const x of here) {
        if (!meant.has(x.key)) meant.set(x.key, { res: [], to: [] });
        const m = meant.get(x.key);
        m.res.push(x.re);
        if (!m.to.includes(x.to)) m.to.push(x.to);
    }
    // The longest first, so that "Koichi's mother" is read before "Koichi".
    const inOrder = [...meant].sort((a, b) => b[0].length - a[0].length).map(([, m]) => m);
    const text = t => (t ? inOrder.reduce((s, x) => x.res.reduce((r, re) => r.replace(re, () => x.to.join(' and ')), s), t.replace(/[’‘](?!s\b)/g, "'")) : t);
    const all = n => meant.get(norm(n))?.to ?? [n];
    const list = L => (Array.isArray(L) ? L.flatMap(all) : L);
    return {
        ...state,
        cast: list(state.cast),
        castFull: Array.isArray(state.castFull) ? state.castFull.flatMap(x => all(x.name).map(name => ({ ...x, name }))) : state.castFull,
        trackerPresent: list(state.trackerPresent),
        dossierRequests: list(state.dossierRequests),
        assignments: Array.isArray(state.assignments) ? state.assignments.map(a => ({ ...a, names: list(a.names) })) : state.assignments,
        userText: text(state.userText),
        botText: text(state.botText),
        prevBotText: text(state.prevBotText),
        recentText: text(state.recentText),
        beat: text(state.beat),
    };
}

function nearestEra(mask, eraIdx, total) {
    let best = Infinity;
    for (let i = 0; i < total; i++) if (has(mask, i)) best = Math.min(best, Math.abs(i - eraIdx));
    return best;
}

/**
 * Chooses the character entries for this turn.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{era: string|null, cast: string[], assignments: {names: string[], code: string}[], userText: string, botText: string, recentText: string}} state
 * @param {Partial<typeof CHARACTER_DEFAULTS>} [settings]
 */
function selectCharacters(index, state, settings = {}) {
    const cfg = { ...CHARACTER_DEFAULTS, ...settings };
    const eraIdx = state.era ? index.eraIndex.get(state.era) : undefined;
    const result = { active: eraIdx !== undefined, era: state.era, people: [], picks: [], unknown: [], stateMenu: [], stateMenuText: '' };
    // Asked for from the first reply on, when what the player has set up is all there is.
    const played = cfg.playerCharacter ? whoIsPlayed(index, (state.changes?.players ?? []).filter(a => !(state.changes?.struck ?? []).includes(`${a.name}|${a.text}`)), state.persona, state.setup) : null;
    result.player = played ? { kind: played.kind, name: played.name, text: played.text, said: played.said ?? null } : null;
    result.playerText = formatPlayer(played);
    // Without a known era the book keeps its own keys, so setup pages and start commands behave as before.
    if (eraIdx === undefined) return result;
    state = withLocalNames(index, state, eraIdx);
    const longAgo = isPastPeriod(state.era);
    // What-ifs that hold in this story and that the book has pages for (see whatif.js).
    const whatIfs = state.whatIfs instanceof Map ? state.whatIfs : new Map();
    index = characterView(index, new Set(whatIfs.keys()));
    const fits = id => !!id && whatIfs.has(id) && !!index.whatIfs?.has(id);

    const picked = new Map();
    const pick = (entry, person, reason) => {
        if (!picked.has(entry.uid)) picked.set(entry.uid, { uid: entry.uid, title: entry.comment, chars: entry.chars, person, reason, kind: entry.kind });
    };
    /** Whether an entry answers to a name in this period (see "name_eras"). */
    const goesBy = (e, key) => { const m = e.limits?.get(key); return m === undefined || has(m, eraIdx); };
    const namesNow = e => (e.limits ? e.names.filter(n => goesBy(e, norm(n))) : e.names);
    const entriesFor = names => {
        const set = new Set();
        for (const n of names) for (const e of index.byName.get(norm(n)) ?? []) if (goesBy(e, norm(n))) set.add(e);
        return [...set];
    };

    // ---- who is in the scene -----------------------------------------------------------------------------------
    /** @type {{label: string, names: string[], source: string, code: string|null}[]} */
    const present = [];
    const claimed = new Set();
    // A bracket behind a name is a note ("on the phone") unless the book knows the person by it ("Victor (U.S.J.)").
    const namesIn = label => {
        const whole = [String(label), ...(state.castFull ?? []).filter(x => x.name === label).map(x => x.full)];
        const known = whole.find(x => x.includes('(') && index.byName.has(norm(x)));
        if (known) return [known.trim()];
        return String(label).replace(/\([^)]*\)/g, ' ').split(/\s*\/\s*/).map(x => x.trim()).filter(Boolean);
    };
    const addPerson = (label, source) => {
        const names = namesIn(label);
        if (!names.length || names.some(n => claimed.has(norm(n)))) return;
        // Claim every spelling this person goes by, so "Tomura" later is not taken for someone new.
        const aliases = new Set(names.map(norm));
        for (const e of entriesFor(names)) for (const n of namesNow(e)) aliases.add(norm(n));
        for (const a of aliases) claimed.add(a);
        const code = (state.assignments ?? []).find(a => a.names.some(x => aliases.has(norm(x))))?.code ?? null;
        present.push({ label: names.join(' / '), names, source, code, aliases });
    };
    // ---- dossiers asked for ---------------------------------------------------------------------------------------
    // A dossier is a person's page plus their whole history. It is sent when the player asks for it, and for
    // people in the scene once the story is over (or always, if set so). Whoever is asked about comes first, so
    // that a limit on people per turn does not drop them.
    const dossierMode = ['off', 'request', 'always'].includes(cfg.dossiers) ? cfg.dossiers : CHARACTER_DEFAULTS.dossiers;
    const storyOver = /^MHA-2[34]$/.test(String(state.era));
    const askedUids = new Set();
    result.dossiers = [];
    result.dossierMisses = [];
    if (dossierMode !== 'off') {
        const asked = [...(state.dossierRequests ?? []), ...findDossierRequests(index, state.userText ?? '')];
        for (const name of asked) {
            const dossier = findDossier(index, name);
            if (!dossier) {
                if (!result.dossierMisses.includes(name)) result.dossierMisses.push(name);
                continue;
            }
            askedUids.add(dossier.uid);
            addPerson([dossier.person, ...dossier.names].find(n => index.byName.has(norm(n))) ?? dossier.person, 'dossier asked for');
        }
    }

    // Who is about already: in the Cast line, tracked by a code, or the villain of the film being played.
    const about = new Set([...(state.cast ?? []), ...(state.assignments ?? []).flatMap(a => a.names)].map(norm));
    if (state.era === NINES_FILM || NINES_PEOPLE.test(`${state.userText ?? ''}\n${state.botText ?? ''}`)) about.add('nine');
    for (const name of state.cast ?? []) addPerson(name, 'in the Cast line');
    if (cfg.namedCountsAsPresent) for (const name of findMentions(index, state.userText ?? '', about)) addPerson(name, 'named in your message');
    // The bot keeps state codes for people it is tracking. A tracked person who also appears in its latest
    // reply is in the scene even when the Cast line (kept short by the card) leaves them out.
    const inLatestReply = new Set(findMentions(index, state.botText ?? '', about).map(norm));
    for (const a of state.assignments ?? []) {
        const aliases = new Set(a.names.map(norm));
        for (const e of entriesFor(a.names)) for (const n of namesNow(e)) aliases.add(norm(n));
        if ([...aliases].some(n => inLatestReply.has(n))) addPerson(a.names.join(' / '), 'tracked by the bot and in its latest reply');
    }
    // Someone on the phone or in a chat is talking in the scene. The bot lists them in Cast in one reply and leaves
    // them out of the next, and the player answering a text rarely writes the name.
    result.contacts = cfg.contactsPresent ? findContacts(index, state.botText ?? '') : [];
    // The reply that only shows "Delivered" under the player's text does not say whose thread is open. While the
    // player goes on writing, it is still the one from the reply before.
    if (cfg.contactsPresent && !result.contacts.length && RE_CONTACT_CUE.test(state.botText ?? '') && RE_PLAYER_WRITES.test(state.userText ?? '')) {
        result.contacts = findContacts(index, state.prevBotText ?? '').slice(0, 1);
    }
    for (const name of result.contacts) addPerson(name, 'on the phone or in messages');
    // A scene tracker lists everyone physically there, where the Cast line stops at about six. They come after the
    // people above, so a limit on people per turn keeps the Cast first.
    if (cfg.trackerPresence) for (const name of state.trackerPresent ?? []) addPerson(name, 'placed in the scene by the tracker');
    // Somebody inside the walls, in the dark or behind a door is seldom in either, though the reply is a quarrel with them.
    if (cfg.contactsPresent) for (const name of findHidden(index, state.botText ?? '', state.beat)) addPerson(name, 'spoken to in the latest reply');
    // Creatures never go in the Cast line or the tracker, which the bot keeps for people: the High-Ends fought
    // through twenty replies in the Jaku laboratory without once being listed. One named in the latest reply, or
    // in the HUD's Scene line, is in the scene.
    if (cfg.creaturesPresent && index.creatureNames?.size) {
        for (const name of findMentions(index, state.botText ?? '', about)) if (index.creatureNames.has(norm(name))) addPerson(name, 'a creature named in the latest reply');
        for (const name of findSceneLineMentions(index, state.beat)) if (index.creatureNames.has(norm(name))) addPerson(name, 'a creature named in the Scene line');
    }

    // ---- a stand-in state -----------------------------------------------------------------------------------------
    // A state loads when the bot writes a code for the person or the book has a default for the era. For the
    // second row of a scene neither tends to happen, and they are left with a portrait and no state. Such a
    // person gets the state they were in when the period opened: of the states that began in an earlier period
    // and still apply, the most recent, and of those the first in the book's order.
    //   - Never one that begins in the current period: the first of those is often its outcome (Re-Destro
    //     "after the loss of both legs" at the start of MHA-16).
    //   - Never one older than STAND_IN_AGE periods, or STAND_IN_AGE_MOMENT for a state that is a moment.
    //   - None for someone canon has gone by now (their latest state is one of GONE_STATE): if they are in the
    //     scene, the story has left canon for them. None for someone the player's facts name, for the same reason.
    // The state menu marks it "(now, by default)", so the bot keeps or replaces it, and from then on it is the
    // bot's own code.
    const nowPeriod = /^MHA-\d\d$/.test(String(state.era)) ? periodOf(state.era) : null;
    const factsText = cfg.standInStates || cfg.bookStarts ? factText((state.facts ?? []).join('\n')) : '';
    /** The player's facts for the story name this person: the story has left canon for them. */
    const inFacts = (person, text = factsText) => !!text && [...person.aliases].some(a => a.length >= 3 && new RegExp(`(?<![a-z0-9])${escapeRegex(a)}(?![a-z0-9])`).test(text));
    // ---- what this story has changed ------------------------------------------------------------------------------
    // A flashback shows people as they were: a note made in a later period says nothing about an earlier one.
    const placeInTime = timeOf;
    const nowPlace = placeInTime(state.era);
    const begunBy = era => { const at = placeInTime(era); return at === null || nowPlace === null || at <= nowPlace; };
    // Turning points. What canon does to somebody for good (a leg lost, a death, a Quirk gone) is taken for granted by
    // everything the book has on them for later. When the player was there and it went otherwise, those pages would
    // tell the bot that it happened all the same, and a small model believes the page over the chat. So where the
    // person was in the player's scenes in that period, the bot is asked once whether it happened. Until it has
    // answered, and for good when the answer is no, the person stays as the book has them before the turn.
    const replies = cfg.storyChanges ? (state.changes?.replies ?? []).filter(x => begunBy(x.era)).map(x => ({ place: placeInTime(x.era), names: new Set(x.names.map(norm)) })) : [];
    const answers = cfg.storyChanges ? (state.changes?.answers ?? []).filter(x => begunBy(x.era)) : [];
    const aliasesOf = names => { const out = new Set(names.map(norm)); for (const e of entriesFor(names)) for (const n of namesNow(e)) out.add(norm(n)); return out; };
    const nameHits = (aliases, name) => aliases.has(norm(name)) || aliases.has(norm(String(name).replace(/\s*\([^)]*\)/g, '')));
    const turnsOf = (names, aliases) => {
        const all = entriesFor(names);
        const turns = [...new Map(all.flatMap(e => e.turns ?? []).map(x => [x.period, { ...x }])).values()].filter(x => nowPlace !== null && x.period < nowPlace).sort((a, b) => a.period - b.period);
        if (!turns.length) return [];
        const mine = sayOnce(answers.filter(a => nameHits(aliases, a.name)));
        const states = all.filter(e => e.kind === 's' && e.code);
        const firstOf = e => { for (let p = 0; p <= 24; p++) { const i = index.periodEra?.get(p); if (i !== undefined && has(e.usable ?? 0n, i)) return p; } return null; };
        const given = (state.changes?.codes ?? []).filter(c => c.names.some(n => nameHits(aliases, n)));
        settleTurns(turns, mine, whatIfs);
        return turns.map(x => {
            const since = replies.filter(y => y.place !== null && y.place > x.period && [...y.names].some(n => aliases.has(n))).length;
            // A state from after the turn, or the moment itself, that the bot has already given them settles it.
            const coded = given.some(c => x.codes.includes(c.code) || states.some(e => e.code === c.code && (firstOf(e) ?? -1) > x.period));
            return { ...x, said: undefined, answer: x.said ?? null, met: replies.some(y => y.place === x.period && [...y.names].some(n => aliases.has(n))), since, coded };
        });
    };
    const denied = [];
    for (const name of new Set(answers.filter(a => !a.yes).map(a => a.name))) {
        const names = namesIn(name);
        for (const x of turnsOf(names, aliasesOf(names))) if (x.answer && !x.answer.yes) denied.push({ name: x.answer.name, text: x.answer.text || `it did not happen that ${x.what}`, era: x.answer.era, at: x.answer.at, turn: x.period, given: [], ...(fits(x.id) ? { fits: true } : {}) });
    }
    const changes = cfg.storyChanges ? mergeChanges(index, [...denied, ...(state.changes?.notes ?? []).filter(n => begunBy(n.era))].filter(n => !(state.changes?.struck ?? []).includes(`${n.name}|${n.text}`)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) : [];
    const asks = [];
    // A family name is shared, so one of the two has to be the very name the other was called by.
    // The what-ifs that are about this person: the pages say already what those change, so a note that says no more than
    // that takes nobody off course.
    const ownWhatIfs = person => (whatIfs.size ? new Set([...entriesFor(person.names).flatMap(e => e.turns ?? []).map(x => x.id), ...[...whatIfs.keys()].filter(id => BY_ID.has(id) && person.aliases.has(norm(BY_ID.get(id).name)))].filter(fits)) : new Set());
    const changeOf = (person, ids) => {
        const all = changes.filter(c => c.names.some(n => person.aliases.has(n)) || person.names.some(n => c.keys.includes(norm(n)))).filter(c => !(ids.size && coveredBy(ids, c.text, c.fits)));
        return all.length ? { at: Math.max(...all.map(c => c.at ?? -1)), given: all.flatMap(c => c.given), turn: all.find(c => c.turn !== undefined)?.turn } : undefined;
    };
    /** The first message in which the bot gave this person this code. */
    const firstGiven = (person, code) => Math.min(Infinity, ...(state.changes?.codes ?? []).filter(c => c.code === code && c.names.some(n => person.aliases.has(norm(n)))).map(c => c.first ?? Infinity));
    /** One of the player's facts says something about this person that canon's course may not survive. */
    const factChanges = (person, ids) => cfg.storyChanges && (state.facts ?? []).some(line => RE_FACT_CHANGES.test(line) && inFacts(person, factText(line)) && !(ids.size && coveredBy(ids, line)));
    /** They stand in the scene in person, by the Cast line. */
    const isBodily = person => (state.cast ?? []).some(n => person.aliases.has(norm(n)) && isThere((state.castFull ?? []).find(x => x.name === n)?.full ?? n));
    const reachedEarly = (person, e) => (state.changes?.codes ?? []).some(c => c.code === e.code && begunBy(c.era) && c.names.some(n => person.aliases.has(norm(n))));
    const earlyMenu = [];
    const earlyReached = [];
    const standInFor = (states, person) => {
        if (!cfg.standInStates || nowPeriod === null) return null;
        const begun = e => {
            for (let p = 0; p <= nowPeriod; p++) {
                const i = index.periodEra?.get(p);
                if (i !== undefined && has(e.usable ?? 0n, i)) return p;
            }
            return null;
        };
        const known = states.filter(e => e.code).map(e => ({ e, from: begun(e) })).filter(x => x.from !== null);
        if (known.some(x => GONE_STATE.test(stateTitle(x.e, index)))) return null;
        if (inFacts(person)) return null;
        const earlier = known.filter(x => x.from < nowPeriod && has(x.e.usable ?? 0n, eraIdx));
        if (!earlier.length) return null;
        const latest = Math.max(...earlier.map(x => x.from));
        const found = earlier.filter(x => x.from === latest).sort((a, b) => codeNumber(a.e.code) - codeNumber(b.e.code) || a.e.code.localeCompare(b.e.code))[0].e;
        // A code with a letter behind its number is a moment (TS04L, back with the maritime crew; GT16H, during
        // the fight at Deika) and goes stale quickly; a plain one is a stretch of the person's life.
        const moment = /\d[A-Z]+$/.test(found.code);
        return nowPeriod - latest > (moment ? STAND_IN_AGE_MOMENT : STAND_IN_AGE) ? null : found;
    };
    const menuAll = [];
    // The player's version of a canon person takes the place of canon's state. A flashback to the years long before the
    // story keeps what the book has on that time.
    const flashback = longAgo && (state.changes?.replies ?? []).some(x => x.era && !isPastPeriod(x.era));
    const isPlayer = person => !!played?.hold && !flashback && (played.names.some(n => person.aliases.has(n)) || person.names.some(n => played.keys.has(norm(n))));
    /** What the story says of a person's powers, for choosing the page on their Quirk (see selectWorld in world.js). */
    const powersOf = (person, mine) => [
        // Before the bot has answered, the player's own words are searched for the powers they name.
        ...(mine ? [played.kind === 'open' ? `${state.persona?.text ?? ''}\n${state.setup ?? ''}` : played.text] : []),
        ...changes.filter(c => c.names.some(n => person.aliases.has(n)) || person.names.some(n => c.keys.includes(norm(n)))).map(c => c.text),
        ...(cfg.storyChanges ? (state.facts ?? []).filter(line => inFacts(person, factText(line))) : []),
    ].filter(Boolean).join('\n');

    let counted = 0;
    const presentUids = new Set();
    /** Everyone who got entries, for the sections of the long records further down. */
    const served = [];
    for (const person of present) {
        const all = entriesFor(person.names);
        if (!all.length) {
            result.unknown.push(person.label);
            continue;
        }
        if (cfg.maxPeople > 0 && counted >= cfg.maxPeople) {
            result.people.push({ label: person.label, source: person.source, skipped: 'over the people-per-turn limit', entries: [] });
            continue;
        }
        counted++;
        const before = picked.size;

        // Portraits: the ones written for this era. If the keys never fire for this era, fall back to the
        // portrait whose own era list includes it, then to the nearest period.
        // The turning point this person is held before, if any (see above).
        const ids = ownWhatIfs(person);
        const change = changeOf(person, ids);
        const powerOnly = !!change && change.turn === undefined && change.given.some(g => g.names.some(n => person.aliases.has(norm(n))) && all.some(e => e.early && e.code === g.code));
        const changed = (!!change && !powerOnly) || factChanges(person, ids);
        let held = null, heldAs = null, asked = false;
        if (cfg.storyChanges && !longAgo) for (const x of turnsOf(person.names, person.aliases)) {
            // Their pages say what is true without it.
            if (fits(x.id)) continue;
            // Whom canon has dead by now, and who stands in the scene all the same.
            const stands = x.dead && !x.answer && isBodily(person);
            if (x.answer ? x.answer.yes || change?.turn === undefined : x.coded && !changed && !stands) continue;
            if (!x.answer) {
                if (!x.met && !changed && !stands) continue;
                const ask = { label: person.label, what: x.what, key: `${x.period}|${norm(person.names[0])}` };
                // A bot that never answers: canon, unless the story had already changed this person. A chat that was
                // under way before there was such a question is asked it now, with canon's pages in the meantime.
                if (x.since >= TURN_ASKED && !changed && !stands) {
                    if (state.askedBefore && (state.askedBefore[ask.key] ?? 0) < TURN_ASKED) { asked = true; asks.push({ ...ask, late: true }); }
                    continue;
                }
                if (x.since < TURN_ASKED || stands) { asked = true; asks.push(ask); }
            }
            held = x.period;
            // Their portrait goes out as of then; where it tells of the turn within its own period, as of the one before.
            heldAs = x.as;
            break;
        }
        // Eight years on people look different, so whoever has a page of their own for that time gets it all the same.
        // The dead have none: theirs is still the one that tells of the death.
        const grown = nowPeriod === 24 && all.some(e => e.kind === 'p' && !e.group && has(e.def, eraIdx) && !has(e.def, index.periodEra?.get(23) ?? eraIdx));
        const heldIdx = held === null || grown ? undefined : index.periodEra?.get(held);
        const asIdx = heldIdx ?? eraIdx;

        const portraits = all.filter(e => e.kind === 'p');
        // The name the bot wrote may reach only part of a person: "Shuichi Iguchi" finds Spinner's first portrait,
        // his states and the period's short notes, but not "Spinner — spring field portrait", which answers to
        // "Spinner", "Iguchi" and "Shuichi" only. When the name finds no portrait of its own for this era (short
        // notes aside, which a state replaces), the portraits filed under the same title label as the entries it
        // does find, and answering to one of their names, are this person's too.
        if (!portraits.some(e => !e.group && has(e.def, asIdx))) {
            const labels = new Set(all.map(e => e.titleLabel).filter(l => l && !index.sharedLabels?.has(l)));
            const have = new Set(portraits);
            for (const a of person.aliases) {
                for (const e of index.byName.get(a) ?? []) {
                    if (e.kind === 'p' && !have.has(e) && labels.has(e.titleLabel)) { have.add(e); portraits.push(e); }
                }
            }
        }
        const live = portraits.filter(e => has(e.def, asIdx));
        if (live.length) {
            for (const e of live.sort(byPriority)) pick(e, person.label, 'portrait for this era');
        } else {
            const byOwnEra = portraits.filter(e => has(e.prim, asIdx)).sort((a, b) => byPriority(a, b) || b.chars - a.chars);
            // Long before the story every other period lies ahead: the first one the person is written for is nearest.
            const first = longAgo ? portraits.filter(e => e.def).sort((a, b) => fromStart(index, a.def) - fromStart(index, b.def) || byPriority(a, b))[0] : null;
            if (first) {
                pick(first, person.label, 'their earliest period (none for the years long before the story)');
            } else if (byOwnEra.length) {
                pick(byOwnEra[0], person.label, 'portrait for this era (its own keys never fire)');
            } else if (portraits.length) {
                // An earlier period is preferred: a later one describes the person as they have not become yet.
                const earlier = e => { for (let i = asIdx - 1; i >= 0; i--) if (has(e.def | e.prim, i)) return asIdx - i; return null; };
                const before = portraits.filter(e => earlier(e) !== null).sort((a, b) => earlier(a) - earlier(b) || byPriority(a, b))[0];
                if (before) {
                    pick(before, person.label, 'last earlier period (no portrait for this era)');
                } else {
                    const nearest = [...portraits].sort((a, b) =>
                        nearestEra(a.def | a.prim, asIdx, index.eras.length) - nearestEra(b.def | b.prim, asIdx, index.eras.length) || byPriority(a, b))[0];
                    pick(nearest, person.label, 'nearest later period (nothing earlier exists)');
                }
            }
        }
        if (heldIdx !== undefined) for (const [uid, p] of picked) if (p.person === person.label && p.kind === 'p') p.asOf = heldAs;
        // Named only by its kind ("the High-End", "the Nomu"), a creature can be one particular creature in a period:
        // in Fukuoka it is Hood. The book says so on that creature's portrait ("stands_for"), and the portrait comes
        // along with the kind's own page.
        for (const e of index.standsFor ?? []) {
            if (e.standsFor.some(s => has(s.mask, eraIdx) && s.names.some(n => person.aliases.has(n)))) pick(e, person.label, `${e.comment.split(/\s+[—–]\s+/)[0]}, whom that name means in this period`);
        }

        // Progression state: the code the bot assigned wins; otherwise the default for this era. One per person.
        const states = all.filter(e => e.kind === 's');
        let chosen = null;
        let why = '';
        let keepNotes = false;
        // Off canon's course: the story has changed this person, and what canon has them do next may never happen.
        // A note made together with the code of a power that came early is about that power (powerOnly); the rest of
        // canon's course is still ahead of them.
        const mine = isPlayer(person);
        const offCourse = changed || held !== null || mine;
        // A power that came early is one more thing about the person, beside the state they are in: the bot writes its
        // code once, and from then on it goes along until canon has caught up with it.
        const early = cfg.storyChanges && !mine ? states.filter(e => e.early && e.code && has(e.early.mask, eraIdx)) : [];
        for (const e of early) {
            if (reachedEarly(person, e)) {
                pick(e, person.label, `${e.code}, reached early in this story`);
                if (!change) earlyReached.push({ label: person.label, code: e.code, title: stateTitle(e, index) });
            } else if (!e.early.after || states.some(x => x.code === e.early.after && reachedEarly(person, x))) {
                earlyMenu.push({ label: person.label, code: e.code, title: stateTitle(e, index), when: e.early.when });
            }
        }
        let code = mine || early.some(e => e.code === person.code) ? null : person.code;
        // A code they had before the change, or beside it, is what the change did away with, however often the bot goes on
        // writing it; and one of an earlier period belongs to the course the person has left.
        if (code && offCourse && ((change && firstGiven(person, code) <= change.at) || !states.some(e => e.code === code && has(e.usable ?? (e.expl | e.def | e.prim), eraIdx)))) code = null;
        if (code) {
            const coded = states.filter(e => e.code === code);
            chosen = coded.filter(e => has(e.expl, eraIdx)).sort(byPriority)[0]
                ?? coded.filter(e => has(e.prim | e.def, eraIdx)).sort(byPriority)[0]
                ?? coded.sort(byPriority)[0] ?? null;
            if (chosen) why = `state ${code} (assigned by the bot)`;
        }
        if (!chosen && !offCourse) {
            const defaults = states.filter(e => has(e.def, eraIdx)).sort(byPriority);
            // The book's own table says which state this person starts the period in. An entry whose keys fire in
            // this period is kept when it is that state or a moment of it; otherwise the table's state is used.
            // Not for someone the player's facts name: canon's course is not this story's for them.
            const table = cfg.bookStarts && index.starts && !inFacts(person)
                ? [...person.names.map(norm), ...person.aliases].map(n => index.starts.get(n)).find(Boolean) : null;
            const start = table?.get(eraIdx) ?? null;
            if (start) {
                const same = defaults.find(e => sameState(e.code, start));
                if (same) {
                    chosen = same;
                    why = `state ${same.code} (default for this era)`;
                } else {
                    // The code has to be one of this person's own, so a table reached through a shared name does nothing.
                    const coded = states.filter(e => e.code === start);
                    chosen = coded.filter(e => has(e.expl, eraIdx)).sort(byPriority)[0]
                        ?? coded.filter(e => has(e.prim | e.def, eraIdx)).sort(byPriority)[0]
                        ?? coded.sort(byPriority)[0] ?? null;
                    if (chosen) {
                        why = `state ${start} (the book's starting state for this era)`;
                        // Where no entry of this period was the default, the state fills a gap: it is added to
                        // the period's notes as a stand-in would be, and takes none of them away.
                        keepNotes = !defaults.length;
                    }
                }
            }
            if (!chosen && defaults.length) {
                chosen = defaults[0];
                why = `state ${chosen.code} (default for this era)`;
            }
        }
        let standIn = false;
        if (!chosen && !offCourse) {
            const stand = standInFor(states, person);
            if (stand) {
                chosen = stand;
                standIn = true;
                why = `state ${stand.code} (stand-in: none assigned)`;
            }
        }
        if (chosen) {
            // A progression group yields one entry: the state replaces that group's short period notes. A stand-in
            // does not: the note is written for this period and the stand-in comes from an earlier one, so the
            // note stays and the stand-in is added to it.
            if (chosen.group && !standIn && !keepNotes) {
                for (const [uid, p] of picked) {
                    if (p.person === person.label && p.kind === 'p' && index.byUid.get(uid).group === chosen.group) picked.delete(uid);
                }
            }
            pick(chosen, person.label, why);
        }

        // What the bot could move this person on to: the states usable in this era, in the book's order, from
        // the current one. Shown to the bot so that it can advance people other than the one it is watching.
        if (cfg.stateMenu && !asked && !mine) {
            const byCode = new Map();
            // Usable here: by its own period, or by where it was placed (see buildCharacterIndex).
            // A state filed under every period at once was never meant for the years long before the story.
            const everywhere = (1n << BigInt(index.eras.length)) - 1n;
            const usable = states.filter(e => e.code && has(e.usable ?? (e.expl | e.def | e.prim), eraIdx) && !(longAgo && e.expl === everywhere))
                .sort((a, b) => Number(has(b.expl, eraIdx)) - Number(has(a.expl, eraIdx)) || byPriority(a, b));
            for (const e of usable) if (!byCode.has(e.code)) byCode.set(e.code, e);
            if (chosen?.code && !byCode.has(chosen.code)) byCode.set(chosen.code, chosen);
            const ordered = [...byCode.values()].sort((a, b) => codeNumber(a.code) - codeNumber(b.code) || a.code.localeCompare(b.code));
            const from = chosen ? Math.max(0, ordered.findIndex(e => e.code === chosen.code)) : 0;
            const options = ordered.slice(from, from + Math.max(2, cfg.stateMenuOptions));
            if (options.length > (offCourse ? 0 : 1)) {
                // The bot carries a code from an earlier period while later states are on offer: it has not moved
                // this person on. The code still loads, because an explicit state outranks the era, and the menu
                // says that it is behind.
                const behind = index.placing && !offCourse && !!chosen && code === chosen.code && !has(chosen.usable ?? 0n, eraIdx)
                    && options.some(e => e !== chosen && codeNumber(e.code) > codeNumber(chosen.code));
                menuAll.push({
                    label: person.label,
                    current: chosen?.code ?? null,
                    behind,
                    standIn,
                    offCourse,
                    // The bot wrote a code for this person and that is the state in use.
                    assigned: !!code && chosen?.code === code,
                    options: options.map(e => ({ code: e.code, title: stateTitle(e, index), current: e.code === chosen?.code })),
                });
            }
        }

        // The short notes on where a person stands in a period are canon's course as well.
        if (mine) {
            const theirs = [...picked].filter(([, p]) => p.person === person.label && p.kind === 'p');
            const notes = theirs.filter(([uid]) => index.byUid.get(uid).group);
            if (notes.length < theirs.length) for (const [uid] of notes) picked.delete(uid);
        }

        // Someone present with nothing else still gets their short entry rather than nothing.
        if (picked.size === before) {
            const brief = all.filter(e => e.kind === 'm').sort(byPriority)[0];
            if (brief) pick(brief, person.label, 'short entry (no full portrait exists)');
        }
        // The dossier, where one is due. It repeats most of the standalone page word for word, so it takes that page's
        // place; what the page tells besides goes out with it, cut down to those lines.
        if (dossierMode !== 'off') {
            const dossier = findDossier(index, [...person.names, ...all.flatMap(namesNow)]);
            // A full portrait written for this one period tells who the person is by now; a dossier beside it would
            // bring back forty thousand characters of earlier years.
            const ownPortrait = [...picked].some(([uid, p]) => p.person === person.label && p.kind === 'p'
                && index.byUid.get(uid).def === 1n << BigInt(eraIdx) && index.byUid.get(uid).chars > WHOLE_PORTRAIT);
            const why = !dossier ? '' : askedUids.has(dossier.uid) ? 'dossier (asked for)'
                : dossierMode === 'always' ? 'dossier (always on)'
                : storyOver && !offCourse && !ownPortrait && !ids.size ? 'dossier (the story is over)' : '';
            if (why && !picked.has(dossier.uid)) {
                const page = dossier.replaces !== null ? picked.get(dossier.replaces) : null;
                const extra = page && !page.cut && cfg.pageBesideDossier !== false ? index.pageExtras?.get(page.uid) : undefined;
                if (extra) {
                    page.cut = { uid: page.uid, sections: [], besideDossier: true };
                    page.chars = extra.length;
                    page.reason = `${page.reason}, only what the dossier does not tell`;
                } else if (dossier.replaces !== null) picked.delete(dossier.replaces);
                pick(dossier, person.label, why);
                result.dossiers.push({ uid: dossier.uid, label: person.label, chars: dossier.chars, asked: askedUids.has(dossier.uid) });
            }
        }
        for (const e of all) presentUids.add(e.uid);
        const row = { label: person.label, source: person.source, ...(mine ? { mine } : {}), powers: powersOf(person, mine), code: person.code, entries: [...picked.values()].slice(before).map(p => p.uid) };
        result.people.push(row);
        served.push({ person, all, row });
    }
    // The state menu has room for a few people. Those the bot has given no code yet need it most, so they come
    // first; within each group the order of the scene is kept.
    const menuOrder = cfg.menuNeedFirst ? [...menuAll.filter(x => !x.assigned), ...menuAll.filter(x => x.assigned)] : menuAll;
    result.stateMenu = menuOrder.slice(0, Math.max(0, cfg.stateMenuPeople)).map(({ assigned, ...rest }) => rest);
    result.changes = changes.map(({ keys, names, at, given, turn, fits: _, ...rest }) => rest);
    result.asked = asks;
    // A what-if that nothing else the bot is sent has told it of: switched on by the player, or read from the scenes.
    const told = longAgo || nowPlace === null ? [] : [...whatIfs.keys()].map(id => BY_ID.get(id)).filter(w => w && w.from <= nowPlace && !changes.some(c => coveredBy([w.id], c.text, c.fits) && (c.keys.includes(norm(w.name)) || c.names.includes(norm(w.name)))));
    result.changesText = cfg.storyChanges ? formatChanges([...told.map(w => ({ name: w.name, text: w.tell, era: null })), ...changes], earlyReached, earlyMenu, asks) : '';

    // ---- sections of the long records -----------------------------------------------------------------------------
    // See "Sections of the long records" above. The backstory goes to people the messages being read name: those
    // in the player's newest message first, then those in the bot's latest reply, then those named just before.
    // The sections on manner go to anyone with little loaded.
    result.sections = [];
    // The records tell a whole life with few dates in it. In the years long before the story nearly all of it lies ahead.
    const records = longAgo ? null : index.records;
    if (records && (cfg.backstory || cfg.mannerWhenThin)) {
        const period = periodOf(state.era);
        // A portrait written for several periods goes out without its lines dated later than now (index.js hides
        // them with the same call). What such a line says, and whom it names, the bot has not been told yet.
        const periodSent = cfg.hideLater === false ? null : periodNumber(state.era);
        const namesSent = uid => {
            const sendPeriod = picked.get(uid)?.asOf ?? periodSent;
            const whole = sendPeriod === null ? undefined : records.datedText?.get(uid);
            if (whole === undefined) return records.named.get(uid) ?? [];
            const key = `${uid}|${sendPeriod}`;
            let names = records.namedAt.get(key);
            if (!names) records.namedAt.set(key, names = new Set(findMentions(index, hideLaterLines(whole, sendPeriod).text, true).map(norm)));
            return names;
        };
        const exchange = `${state.userText ?? ''}\n${state.botText ?? ''}`;
        // A scene about the past stays one for a while, though not every message of it says "remember". The past
        // is in play when the newest exchange has such a word, or the messages being read (the newest and the
        // few before it) have two between them.
        const recent = String(state.recentText ?? '');
        const pastInPlay = !!cfg.backstory && (PAST_CUES.test(exchange) || (recent.match(new RegExp(PAST_CUES.source, 'gi')) ?? []).length >= 2);
        const inUserMessage = new Set(findMentions(index, state.userText ?? '', about).map(norm));
        const inRecent = new Set(findMentions(index, recent, about).map(norm));
        // What has come up in this story: the player's facts, and the messages of the chat (or, failing that,
        // the few being read), each on its own so that two names can be looked for in the same one.
        const word = key => new RegExp(`(?<![a-z0-9])${escapeRegex(key)}(?![a-z0-9])`);
        const facts = norm((state.facts ?? []).join('\n'));
        const inFacts = key => !!facts && word(key).test(facts);
        let messages = null;
        const saidWith = (key, others) => {
            if (messages === null) {
                const chat = typeof state.chatTexts === 'function' ? state.chatTexts() : state.chatTexts;
                messages = (chat ?? [`${state.recentText ?? ''}\n${exchange}`]).map(norm);
            }
            const first = word(key);
            const rest = others.filter(o => o !== key).map(word);
            return messages.some(m => first.test(m) && rest.some(re => re.test(m)));
        };
        let thinPeople = 0;
        const rank = aliases => {
            for (const a of aliases) if (inUserMessage.has(a)) return 0;
            for (const a of aliases) if (inLatestReply.has(a)) return 1;
            for (const a of aliases) if (inRecent.has(a)) return 2;
            return null;
        };
        const add = (entry, row, heading, kept, why, sealed) => {
            const size = kept.reduce((sum, k) => sum + k.chars, 0);
            const existing = picked.get(entry.uid);
            if (existing) {
                // The same record serves both purposes for this person.
                existing.cut.sections = [...new Set([...existing.cut.sections, ...kept.map(k => k.heading)])];
                existing.cut.sealed = [...new Set([...existing.cut.sealed, ...sealed])];
                existing.chars += size;
                existing.reason = `${existing.reason} + ${why}`;
            } else {
                picked.set(entry.uid, {
                    uid: entry.uid, title: entry.comment, chars: records.long.get(entry.uid).head + size, person: row.label, reason: why, kind: entry.kind,
                    cut: { uid: entry.uid, sections: kept.map(k => k.heading), period, sealed: [...sealed] },
                });
                row.entries.push(entry.uid);
            }
            result.sections.push({ label: row.label, uid: entry.uid, title: entry.comment, what: heading, chars: size });
        };
        let backstories = 0;
        const order = served.map((s, i) => ({ ...s, i, rank: rank(s.person.aliases) })).sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9) || a.i - b.i);
        for (const { person, all, row, rank: named } of order) {
            const own = row.entries.map(uid => picked.get(uid)).filter(Boolean);
            // A record that is already going out whole needs no sections.
            const names = [...person.names, ...all.flatMap(namesNow)];
            const candidates = all.filter(e => e.kind === 'p' && e.def === 0n);
            const dossier = findDossier(index, names);
            if (dossier) candidates.push(dossier);
            const long = [...new Set(candidates)].filter(e => records.long.has(e.uid) && !picked.has(e.uid));
            if (!long.length) continue;
            // Known this turn: the name the person is in the scene under, the names in the titles of the entries
            // chosen for them, and every name those entries use in their text as it is sent.
            const known = new Set(person.names.map(norm));
            for (const p of own) {
                for (const part of String(p.title).split(/\s+[—–]\s+/)[0].split(/\s*\/\s*/)) known.add(norm(part));
                for (const n of namesSent(p.uid)) known.add(n);
            }
            const sceneNames = [...new Set(person.names.map(norm))];
            const aliases = new Set([...person.aliases, ...names.map(norm)]);
            const verdicts = new Map();
            const isSealed = n => {
                if (verdicts.has(n)) return verdicts.get(n);
                const secret = records.secrets.get(n);
                // A secret counts before its period, and an identity only in the person's own record.
                let sealed = !!secret && period < secret.from && (!secret.own || aliases.has(n));
                if (sealed) sealed = !known.has(n) && !inFacts(n) && !(secret.own && saidWith(n, sceneNames));
                verdicts.set(n, sealed);
                return sealed;
            };
            const measure = (entry, headings) => {
                const info = records.long.get(entry.uid);
                const sealed = new Set();
                const kept = [];
                for (const heading of headings) {
                    const paragraphs = info.sections.get(heading);
                    if (!paragraphs) continue;
                    for (const p of paragraphs) for (const n of p.names) if (isSealed(n)) sealed.add(n);
                    const keep = keptParagraphs(heading, paragraphs, period, sealed);
                    // The heading with its rules, the paragraphs and the blank lines between them.
                    if (keep.length) kept.push({ heading, chars: heading.length + 12 + keep.reduce((sum, i) => sum + paragraphs[i].len + 2, 0) });
                }
                return { entry, kept, sealed, chars: kept.reduce((sum, k) => sum + k.chars, 0) };
            };
            const best = headings => long.map(e => measure(e, headings)).sort((a, b) => b.chars - a.chars || a.entry.uid - b.entry.uid)[0];

            if (pastInPlay && named !== null && backstories < BACKSTORY_PEOPLE) {
                // What the person's entries already tell of the past, as it is sent: a line of a dated portrait
                // that is still hidden in this period tells nothing yet.
                const backOf = uid => {
                    const sendPeriod = picked.get(uid)?.asOf ?? periodSent;
                    const body = sendPeriod === null ? undefined : records.datedBack?.get(uid);
                    return body === undefined ? records.backstory.get(uid) ?? 0 : hideLaterLines(body, sendPeriod).text.length;
                };
                const have = own.reduce((sum, p) => sum + (p.cut ? 0 : backOf(p.uid)), 0);
                const found = best([BACKSTORY]);
                if (found.chars >= BACKSTORY_MIN && found.chars >= have + BACKSTORY_GAIN && found.chars >= have * 1.5) {
                    backstories++;
                    add(found.entry, row, 'backstory', found.kept, 'backstory (the past is in play)', found.sealed);
                } else if (!found.chars && found.sealed.size) {
                    result.sections.push({ label: row.label, uid: found.entry.uid, title: found.entry.comment, what: 'backstory', chars: 0, held: [...found.sealed] });
                }
            }
            // Facts added to a portrait afterwards say who the person is and whom they know, not how they speak
            // and carry themself. They are left out of the count, so a short portrait that gained facts is topped
            // up exactly as it was before.
            const loaded = own.filter(p => !p.cut).reduce((sum, p) => sum + p.chars - (index.byUid.get(p.uid)?.added ?? 0), 0);
            // A portrait written for the years before the story only says how they were then; the long record says how
            // they turned out.
            const ofThen = own.some(p => { const e = index.byUid.get(p.uid); return e?.kind === 'p' && !e.group && e.def !== 0n && index.eras.every((era, i) => !has(e.def, i) || era.startsWith('MHA-VIG-')); });
            if (cfg.mannerWhenThin && !ofThen && loaded < THIN_CHARS && thinPeople < MANNER_PEOPLE) {
                const found = best(MANNER_SECTIONS);
                // One section after another, in the order above, until the person has about enough.
                const kept = [];
                let total = loaded;
                for (const k of found.kept) {
                    if (total >= MANNER_TARGET) break;
                    kept.push(k);
                    total += k.chars;
                }
                if (total - loaded >= MANNER_MIN) {
                    thinPeople++;
                    add(found.entry, row, 'manner', kept, 'manner (little else is loaded)', found.sealed);
                }
            }
        }
    }

    // ---- who is only talked about ---------------------------------------------------------------------------------
    result.cards = [];
    if (cfg.mentionEntries) {
        let mentions = 0;
        // Everyone who got a short entry this turn, under every name they go by, and the names that found none.
        const talkedOf = new Set();
        const without = [];
        // Names in the HUD's Scene line first: it says what is happening now, and the bot often names someone
        // there and nowhere else. They are talked about, not placed in the scene: the line also names people who
        // are only heard or thought of ("All For One's voice halts the titan").
        const sceneLine = findSceneLineMentions(index, state.beat, about);
        const fromLine = name => sceneLine.some(n => norm(n) === norm(name));
        for (const name of [...sceneLine, ...findMentions(index, state.recentText ?? '', about)]) {
            if (cfg.maxMentions > 0 && mentions >= cfg.maxMentions) break;
            if (claimed.has(norm(name))) continue;
            claimed.add(norm(name));
            const theirs = entriesFor([name]);
            const brief = theirs.filter(e => e.kind === 'm' && !presentUids.has(e.uid) && has(longAgo ? e.def : e.def | e.prim, eraIdx)).sort(byPriority)[0];
            if (!brief) {
                without.push({ name, theirs });
                continue;
            }
            for (const e of theirs) for (const n of namesNow(e)) talkedOf.add(norm(n));
            if (picked.has(brief.uid)) continue;
            mentions++;
            pick(brief, name, fromLine(name) ? 'only mentioned (in the Scene line)' : 'only mentioned');
        }
        // Cards. The book's short entries cover only some periods and some of a person's names; whoever is
        // talked about and got none gets the basic-info lines of the portrait they would get if they were here:
        // the one for this era, else the one whose range covers it, else the last earlier one. Never a later
        // one, which would describe what has not happened yet. One per person, after the short entries, so that
        // a person found under one name with a short entry does not get a card under another.
        const basic = cfg.mentionCards ? index.records?.basic : null;
        const period = periodOf(state.era);
        for (const { name, theirs } of basic ? without : []) {
            if (result.cards.length >= CARD_PEOPLE || (cfg.maxMentions > 0 && mentions >= cfg.maxMentions)) break;
            const aliases = new Set(theirs.flatMap(e => namesNow(e).map(norm)));
            if ([...aliases].some(a => talkedOf.has(a))) continue;
            // Someone talked about in the years long before the story who has no page there stays a name.
            const portraits = theirs.filter(e => e.kind === 'p' && basic.has(e.uid) && !presentUids.has(e.uid) && !picked.has(e.uid) && (!longAgo || has(e.def, eraIdx)));
            const earlier = e => { for (let i = eraIdx - 1; i >= 0; i--) if (has(e.def | e.prim, i)) return eraIdx - i; return null; };
            const portrait = portraits.filter(e => has(e.def, eraIdx)).sort(byPriority)[0]
                ?? portraits.filter(e => has(e.prim, eraIdx)).sort((a, b) => byPriority(a, b) || b.chars - a.chars)[0]
                ?? portraits.filter(e => earlier(e) !== null).sort((a, b) => earlier(a) - earlier(b) || byPriority(a, b))[0];
            if (!portrait) continue;
            // A line that says who the person really is before the story has (IDENTITY_SECRETS) is left off the
            // card: the portrait tells the bot how to keep that to itself, and the card does not carry that part.
            // A card with nothing else on it is not sent.
            const sealed = [...index.records.secrets].filter(([n, s]) => s.own && period < s.from && aliases.has(n)).map(([n]) => n);
            const info = basic.get(portrait.uid);
            const size = info.lines.filter(l => !l.names.some(n => sealed.includes(n))).reduce((sum, l) => sum + l.len + 1, 0);
            if (size < 20) continue;
            for (const a of aliases) talkedOf.add(a);
            mentions++;
            picked.set(portrait.uid, {
                uid: portrait.uid, title: portrait.comment, chars: info.head + Math.min(size, CARD_CHARS) + 60, person: name, reason: `only mentioned${fromLine(name) ? ' in the Scene line' : ''} (a card from the portrait)`, kind: portrait.kind,
                cut: { uid: portrait.uid, sections: [CARD_SECTION], period, sealed, whole: true, limit: CARD_CHARS, note: CARD_NOTE },
            });
            result.cards.push({ name, uid: portrait.uid, title: portrait.comment });
        }
    }

    result.picks = [...picked.values()];
    result.stateMenuText = formatStateMenu(result.stateMenu, state.era);
    // Everyone who got a full entry, with every spelling of their name, so the world book can bring their
    // Quirks along. Cast order is kept.
    // Two answers to "who is here", for telling whether a loaded story scene takes place elsewhere. Physically
    // there: the Cast line, less those it marks as on the phone, and whoever a scene tracker places, under every
    // name they go by. Around: those plus
    // everyone counted as present above and everyone the bot's latest reply names, for a chat with no tracker,
    // where the Cast line alone (about six names) cannot rule anyone out.
    const everyName = label => {
        const names = namesIn(label);
        const all = new Set(names.map(norm));
        for (const e of entriesFor(names)) for (const n of namesNow(e)) all.add(norm(n));
        return all;
    };
    const physical = new Set();
    const remote = new Set((state.castRemote ?? []).map(norm));
    const here = (state.cast ?? []).filter(name => !remote.has(norm(name)));
    for (const name of [...here, ...(state.trackerSeen ?? state.trackerPresent ?? [])]) for (const a of everyName(name)) physical.add(a);
    const around = new Set([...claimed, ...physical]);
    for (const name of inLatestReply) for (const a of everyName(name)) around.add(a);
    result.physical = [...physical];
    result.around = [...around];
    result.presentPeople = result.people.filter(p => p.entries?.length).map(p => ({
        label: p.label,
        ...(p.powers ? { powers: p.powers } : {}),
        ...(p.mine && played.kind === 'custom' ? { own: played.text } : {}),
        aliases: [...new Set(p.entries.flatMap(uid => namesNow(index.byUid.get(uid)).map(norm)))],
    }));
    return result;
}

/**
 * Tells whether a lorebook is the characters book this rule table was built from.
 * @param {ReturnType<typeof buildCharacterIndex>} index
 * @param {{uid: number, comment: string}[]} entries
 * @returns {boolean}
 */
function isCharactersBook(index, entries) {
    if (entries.length < 200) return false;
    let same = 0;
    for (const e of entries) if (index.byUid.get(e.uid)?.comment === e.comment) same++;
    return same >= entries.length * 0.6;
}

return { CHARACTER_DEFAULTS, normalizeName, buildCharacterIndex, characterView, dossierPagesToKeep, dossierPageExtras, findDossier, findDossierRequests, findMentions, namesSomeone, findSceneLineMentions, findHidden, findContacts, splitRecord, addRecordInfo, addStartingStates, cutRecord, formatStateMenu, mergeChanges, whoIsPlayed, formatPlayer, formatChanges, whatIfsNow, selectCharacters, isCharactersBook };
})();

// ---- lib/fronts.js ----
const __mha_fronts = (() => {
const { normalizeEra } = __mha_core;
const { normalizeName } = __mha_characters;
const { applyEdits } = __mha_whatif;
/**
 * MHA - Helper Bot Extension — the other fronts of a battle.
 *
 * Pure logic with no SillyTavern, DOM or network dependencies, so it can be unit-tested in Node.
 *
 * When an event splits into fronts that run at the same time (U.S.J., Deika, the war at Gunga and Jaku), the story
 * book plays the front the player is on, and the others would wait for the player. The story book holds a
 * timetable for each such event: entries with `extensions.mha_story.kind === 'timetable'`, switched off so that
 * SillyTavern never loads them, whose `extensions.mha_story.timetable` lines the fronts up step by step:
 *
 *   { id, era, title, pace: 'battle'|'days', ends: ['10', '09.07'],
 *     fronts: [{ id, label, people: [names] }],
 *     steps: [{ label, at: { front: ['03.01'] }, now: { front: 'line' }, far: { front: 'line' } }] }
 *
 * The step the event is at comes from the scene codes the bot names in its routing comments: the furthest step
 * whose scenes it has named. A battle also moves one step on by itself every few replies in which it did not move,
 * so that the world goes on while the player stays in one place or leaves the book's scenes, but never more than a
 * few steps past the furthest step named: a long talk cannot run the battle to its end. It never goes back.
 * Each reply, the bot is sent the lines of the current step for every front that the player is not on.
 */




const FRONTS_DEFAULTS = Object.freeze({
    // Send the bot what is happening on the other fronts of a battle at this moment.
    otherFronts: true,
    // In a battle, how many replies in a row without the event moving before it moves one step on by itself.
    frontsEvery: 3,
    // How many steps at most a battle moves on by itself past the furthest step whose scenes the bot has named. There
    // it waits for the story. 0: it never moves by itself.
    frontsAhead: 2,
});

const RE_CODE = /^\d\d\.\d\d$/;
const asText = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/**
 * Reads the timetables of a story book.
 * @param {{uid: number, meta: any}[]} entries The book's entries whose `extensions.mha_story.kind` is 'timetable'
 * @returns {Map<string, any[]>} The timetables of each period, in book order
 */
function readTimetables(entries) {
    const byEra = new Map();
    for (const e of entries ?? []) {
        const t = e?.meta?.timetable;
        if (!t || typeof t !== 'object') continue;
        const era = normalizeEra(t.era);
        if (!era || !Array.isArray(t.fronts) || !Array.isArray(t.steps)) continue;
        const fronts = t.fronts
            .filter(f => f && asText(f.id) && asText(f.label))
            .map(f => ({ id: asText(f.id), label: asText(f.label), people: new Set((Array.isArray(f.people) ? f.people : []).map(normalizeName).filter(Boolean)) }));
        const known = new Set(fronts.map(f => f.id));
        const codeStep = new Map();
        const steps = t.steps.filter(s => s && typeof s === 'object').map((s, i) => {
            for (const [front, codes] of Object.entries(s.at ?? {})) {
                if (!known.has(front) || !Array.isArray(codes)) continue;
                for (const code of codes) if (RE_CODE.test(code) && !codeStep.has(code)) codeStep.set(code, { step: i, front });
            }
            const lines = field => Object.fromEntries(Object.entries(s[field] ?? {}).map(([k, v]) => [k, asText(v)]).filter(([k, v]) => known.has(k) && v));
            return { label: asText(s.label), now: lines('now'), far: lines('far') };
        });
        if (fronts.length < 2 || steps.length < 1 || !codeStep.size) continue;
        const arc = {
            uid: e.uid,
            id: asText(t.id) || String(e.uid),
            era,
            title: asText(t.title) || 'An event on several fronts',
            pace: t.pace === 'days' ? 'days' : 'battle',
            // Where the event is over: a whole chapter ("10"), or a scene and the rest of its chapter ("09.07").
            ends: (Array.isArray(t.ends) ? t.ends : []).map(x => /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(String(x).trim())).filter(Boolean)
                .map(m => ({ chapter: Number(m[1]), from: m[2] === undefined ? 0 : Number(m[2]) })),
            fronts,
            steps,
            codeStep,
            // What a what-if changes in these lines (see whatif.js).
            edits: Array.isArray(e.meta.edits) ? e.meta.edits : null,
        };
        if (!byEra.has(era)) byEra.set(era, []);
        byEra.get(era).push(arc);
    }
    return byEra;
}

/**
 * Where one event stands, read from every reply of the bot.
 * @param {ReturnType<typeof readTimetables> extends Map<any, (infer A)[]> ? A : any} arc
 * @param {{era: string|null, code: string|null}[]} trail Every reply of the bot, oldest first (see sceneTrail in core.js)
 * @param {number} every Replies without movement after which a battle moves one step on by itself; 0 for never
 * @param {number} [ahead] How many steps at most it moves by itself past the furthest step whose scenes were named
 * @returns {{step: number, ended: boolean, front: string|null, last: number, moved: number, held: boolean}|null} null
 *   while the bot has named none of the event's scenes. `front` is the front of the last of its scenes the bot
 *   named, `last` the reply that named it, `moved` how many steps the event has moved by itself since a scene was
 *   last named, `held` whether it is waiting for the story because it has gone as far ahead as it may
 */
function arcProgress(arc, trail, every, ahead = FRONTS_DEFAULTS.frontsAhead) {
    let step = -1, ticks = 0, started = false, ended = false, front = null, last = -1, moved = 0, named = -1;
    const limit = Math.max(0, Math.round(Number(ahead)) || 0);
    const moves = () => started && !ended && arc.pace === 'battle' && every > 0 && limit > 0;
    const tick = () => {
        if (!moves()) return;
        if (++ticks < every) return;
        ticks = 0;
        if (step < arc.steps.length - 1 && step < named + limit) { step++; moved++; }
    };
    (trail ?? []).forEach((r, i) => {
        // A reply in another period (a film, a flashback period) leaves this event's clock alone.
        if (r.era && r.era !== arc.era) return;
        const hit = r.code ? arc.codeStep.get(r.code) : null;
        if (hit) {
            started = true;
            ended = false;
            front = hit.front;
            last = i;
            moved = 0;
            named = Math.max(named, hit.step);
            if (hit.step > step) {
                step = hit.step;
                ticks = 0;
            } else {
                tick();
            }
            return;
        }
        // A scene from the event's aftermath: it is over.
        const [chapter, scene] = (r.code ?? '').split('.').map(Number);
        if (started && r.code && arc.ends.some(x => x.chapter === chapter && scene >= x.from)) {
            ended = true;
            return;
        }
        tick();
    });
    const held = moves() && step < arc.steps.length - 1 && step >= named + limit;
    return started ? { step, ended, front, last, moved, held } : null;
}

/**
 * What is happening on the other fronts at this moment.
 * @param {Map<string, any[]>|null} timetables From readTimetables
 * @param {{era: string|null, code: string|null}[]} trail Every reply of the bot, oldest first
 * @param {string|null} era The current period
 * @param {Set<string>} present Every normalised name of everyone in the current scene
 * @param {{frontsEvery?: number, frontsAhead?: number}} cfg
 * @param {Set<string>} [on] The what-ifs that hold in this story (see whatif.js)
 * @returns {{arc: string, uid: number, title: string, pace: string, step: number, steps: number, label: string, moved: number, held: boolean,
 *   here: string[], shown: string[], text: string}|null} null when no event of the period is under way. `here` are the
 *   labels of the fronts left out because the player is on them, `shown` those sent, `text` the note ('' when
 *   every front with a line is one the player is on)
 */
function frontsNow(timetables, trail, era, present, cfg = FRONTS_DEFAULTS, on = new Set()) {
    const arcs = era ? timetables?.get(era) : null;
    if (!arcs?.length) return null;
    const every = Math.max(0, Math.round(Number(cfg.frontsEvery ?? FRONTS_DEFAULTS.frontsEvery)) || 0);
    const ahead = Math.max(0, Math.round(Number(cfg.frontsAhead ?? FRONTS_DEFAULTS.frontsAhead)) || 0);
    // Of the events under way, the one whose scenes the bot named last.
    let best = null;
    for (const arc of arcs) {
        const progress = arcProgress(arc, trail, every, ahead);
        if (progress && !progress.ended && (!best || progress.last > best.progress.last)) best = { arc, progress };
    }
    if (!best) return null;
    const { arc, progress } = best;
    const step = arc.steps[progress.step];
    // The player is on the front of the scene the bot last named, and on any front whose people are in the scene.
    const here = new Set(progress.front ? [progress.front] : []);
    for (const f of arc.fronts) if ([...f.people].some(n => present?.has(n))) here.add(f.id);
    const labelOf = f => applyEdits(f.label, arc.edits, on);
    const lines = [];
    const far = [];
    for (const f of arc.fronts) {
        if (here.has(f.id)) continue;
        const now = applyEdits(step.now[f.id] ?? '', arc.edits, on), seen = applyEdits(step.far[f.id] ?? '', arc.edits, on);
        if (now) lines.push(`- ${labelOf(f)}: ${now}`);
        if (seen) far.push(seen);
    }
    const shown = arc.fronts.filter(f => !here.has(f.id) && step.now[f.id]).map(labelOf);
    const title = applyEdits(arc.title, arc.edits, on);
    const text = lines.length ? formatFronts(title, lines, far) : '';
    return {
        arc: arc.id, uid: arc.uid, title, pace: arc.pace,
        step: progress.step, steps: arc.steps.length, label: step.label, moved: progress.moved, held: progress.held,
        here: arc.fronts.filter(f => here.has(f.id)).map(labelOf), shown, text,
    };
}

/** The note itself. */
function formatFronts(title, lines, far) {
    return [
        `[Elsewhere right now: ${title}. What is happening at this moment on the fronts the current scene is not on. Background for the narrator: nobody in the current scene knows any of it unless they can see or hear it from where they are, or word reaches them. Where the story has already changed what happened to these people, where they are or whether they came at all, the story wins.]`,
        ...lines,
        ...(far.length ? [`Seen or heard from a distance: ${far.join(' ')}`] : []),
    ].join('\n');
}

return { FRONTS_DEFAULTS, readTimetables, arcProgress, frontsNow, formatFronts };
})();

// ---- lib/recast.js ----
const __mha_recast = (() => {

/**
 * MHA - Helper Bot Extension — a canon person as a girl or a boy, or under another name.
 *
 * The three books are written for canon: some seventy thousand times they say "he" of Shoto and the men around him.
 * For a story in which Shoto is a girl nobody has to edit them. This module finds the words that mean one person in a
 * page about to be sent and changes them in SillyTavern's copy of it; the lorebook stays as it is.
 *
 * Who a "he" means is worked out from the sentence: who was named last, who is doing something, whose page it is. The
 * weights below were fitted to 17,000 such words that were read one by one for Shoto. Where the books say better
 * (the rule's "her", see `fixes`), that wins.
 *
 * Pure logic, no SillyTavern or DOM dependencies.
 */

const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.’'`]/g, '').replace(/\s+/g, ' ').trim();
// (A hyphen stays as it is: with the "u" flag an escaped one is an error.)
const escapeRegex = s => s.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&');

/** The words that change, by the sex the page is written in. "her" and "his" are decided where they stand (see `swapWord`). */
const TO_F = { he: 'she', him: 'her', his: 'her', himself: 'herself', boy: 'girl', man: 'woman', son: 'daughter', brother: 'sister', guy: 'girl', lad: 'lass', nephew: 'niece', grandson: 'granddaughter', sir: 'ma\'am', handsome: 'beautiful', male: 'female', gentleman: 'lady', 'mr.': 'Ms.' };
const TO_M = { she: 'he', her: 'his', hers: 'his', herself: 'himself', girl: 'boy', woman: 'man', daughter: 'son', sister: 'brother', lady: 'gentleman', lass: 'lad', niece: 'nephew', granddaughter: 'grandson', beautiful: 'handsome', pretty: 'good-looking', female: 'male', 'ms.': 'Mr.', 'mrs.': 'Mr.', 'miss': 'Mr.' };
const words = list => new RegExp(`(?<![\\p{L}\\p{N}])(?:${Object.keys(list).map(escapeRegex).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const RE_M = words(TO_F), RE_F = words(TO_M);
const PRONOUN = /^(?:he|him|his|himself|she|her|hers|herself)$/i;

/** After "her" these show that nothing belongs to her: "hit her and ran" as against "her hand". After "his", that it stands alone. */
const NOT_OWNED = /^(?:[\s]*(?:[.,;:!?)\]”"—–]|$)|\s+(?:a|an|the|this|that|these|those|and|but|or|nor|so|yet|as|if|when|while|who|whom|whose|which|what|where|why|how|because|since|until|before|after|than|though|although|to|too|from|in|into|on|onto|at|with|without|for|of|off|by|up|down|out|over|under|back|away|alone|again|about|against|around|across|along|through|between|behind|beside|near|toward|towards|once|here|there|now|then|instead|anyway|is|was|are|were|be|been|will|would|can|could|has|had|have|may|might|must|should|did|does|do|he|she|it|they|we|you|I|his|her|him|its|their|them|himself|herself|not|never|still|just|only|even|already|soon|either|personally|directly|first|last|enough|every|each|some|any|no|all|both|another|everything|nothing|something|anything|everyone|nobody|someone|somewhere|apart|aside|forward|home|inside|outside|upright|awake|alive|dead|safe|unconscious|free|\p{Lu}[\p{L}]*)\b)/u;

/** One word in the other sex, written as it was: "He" → "She", "HIS" → "HER". */
function swapWord(word, after, to) {
    const key = word.toLowerCase();
    let put;
    if (to === 'f') put = key === 'his' && /^\s*(?:[.,;:!?)\]”"—–]|$|(?:and|or|but|is|was|are|were|as|to|in|that|when|than|alone)\b)/.test(after) ? 'hers' : TO_F[key];
    else put = key === 'her' && NOT_OWNED.test(after) ? 'him' : TO_M[key];
    if (!put) return word;
    if (word.length > 1 && word === word.toUpperCase() && /\p{L}{2}/u.test(word)) return put.toUpperCase();
    return /^\p{Lu}/u.test(word) ? put[0].toUpperCase() + put.slice(1) : put;
}

/** From this share of the pages that carry a name on, the name is taken for that one person. */
const MOSTLY = 0.75;

/**
 * Everyone the characters book knows by a name: who it is, and "m", "f" or "" for a name that says nothing. `many` marks
 * a name that several people go by.
 * @returns {Map<string, {id: string, sex: string, many: boolean, ids: Set<string>}>}
 */
function peopleTable(index) {
    if (index.peopleTable) return index.peopleTable;
    const entries = [...index.byUid.values()].filter(e => e.kind !== 'r' && e.names?.length).map(e => ({ sex: e.sex ?? '', names: [...new Set(e.names.map(norm).filter(Boolean))] }));
    // Entries that share a long name are the same person.
    const lead = new Map();
    const root = n => { while (lead.get(n) !== n) n = lead.get(n); return n; };
    const join = (a, b) => { for (const n of [a, b]) if (!lead.has(n)) lead.set(n, n); if (root(a) !== root(b)) lead.set(root(b), root(a)); };
    const long = e => e.names.filter(n => n.includes(' '));
    for (const e of entries) for (const n of long(e)) join(long(e)[0], n);
    // One that has short names only is the person whose name they are, if there is just one.
    const short = new Map();
    for (const e of entries) if (long(e).length) for (const n of e.names) short.set(n, (short.get(n) ?? new Set()).add(root(long(e)[0])));
    const idOf = new Map();
    for (const e of entries) {
        if (long(e).length) { idOf.set(e, long(e)[0]); continue; }
        const theirs = new Set(e.names.flatMap(n => [...(short.get(n) ?? [])]).map(root));
        if (theirs.size === 1) idOf.set(e, [...theirs][0]);
        else { for (const n of e.names) join(e.names[0], n); idOf.set(e, e.names[0]); }
    }
    const count = new Map();
    for (const e of entries) for (const n of e.names) {
        const id = root(idOf.get(e));
        if (!count.has(n)) count.set(n, new Map());
        const c = count.get(n).get(id) ?? { n: 0, sex: '' };
        c.n++;
        c.sex ||= e.sex;
        count.get(n).set(id, c);
    }
    // How many entries somebody has: a main character has dozens, somebody's mother a handful.
    const pages = new Map();
    for (const e of entries) { const id = root(idOf.get(e)); pages.set(id, (pages.get(id) ?? 0) + 1); }
    const table = new Map();
    for (const [n, by] of count) {
        const list = [...by].sort((a, b) => b[1].n - a[1].n);
        const all = list.reduce((sum, [, c]) => sum + c.n, 0);
        const [id, first] = list[0];
        const many = first.n < all * MOSTLY;
        table.set(n, { id, sex: first.sex || (many ? '' : list.find(([, c]) => c.sex)?.[1].sex ?? ''), many, ids: new Set(many ? list.map(x => x[0]) : [id]), pages: many ? 0 : pages.get(id) ?? 0 });
    }
    index.peopleTable = table;
    return table;
}

/** Who goes by a name as it stands in a text. The same few hundred names come up all the time, so what was found is kept. */
const seenIn = new WeakMap();
function whoIs(table, raw) {
    if (!seenIn.has(table)) seenIn.set(table, new Map());
    const seen = seenIn.get(table);
    if (!seen.has(raw)) {
        if (seen.size > 20000) seen.clear();
        seen.set(raw, table.get(norm(raw.replace(/[’']s$/, ''))) ?? null);
    }
    return seen.get(raw);
}

/** Whoever a word like these means is a man (or a woman) without a name. */
const NOUNS_M = /(?<![\p{L}])(?:father|dad|brother|son|husband|uncle|grandfather|grandpa|nephew|grandson|man|boy|guy|gentleman|lad|king|prince)(?![\p{L}])/giu;
const NOUNS_F = /(?<![\p{L}])(?:mother|mom|mum|sister|daughter|wife|aunt|grandmother|grandma|niece|granddaughter|woman|girl|lady|lass|queen|princess)(?![\p{L}])/giu;
const NOUNS_ANY = /(?<![\p{L}])(?:teacher|principal|doctor|chief|officer|policeman|detective|driver|villain|hero|pro|mentor|boss|leader|student|pupil|classmate|friend|child|kid|patient|opponent|attacker|stranger|someone|somebody|anyone|person|reporter|guard|thug|thief|fighter|partner|roommate|listener|speaker|rescuer|victim|enemy|commander|sidekick|examiner|teammate|trainee|recruit|companion|colleague)(?![\p{L}])/giu;
const RE_CAPS = /(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}'’-]*(?:[ .-]+(?:(?:of|the|and|for)[ ]+)?\p{Lu}[\p{L}\p{N}'’-]*)*/gu;
const PREPOSITION = /(?:^|\s)(?:of|to|with|for|from|by|at|on|in|about|against|after|before|behind|between|beside|near|over|under|around|into|toward|towards|without|like|than|through|across|beyond|past|and|or)\s+(?:the\s+|his\s+|her\s+|a\s+|an\s+|their\s+|young\s+|old\s+)*$/i;

/** Reads one line: its sentences, who is named where, and which of them does something. */
function readLine(line, table, sex) {
    const stops = [0];
    for (const m of line.matchAll(/[.!?]+["”’)\]]*\s+|[;]\s+|:\s+/g)) stops.push(m.index + m[0].length);
    const sentenceAt = p => { let s = 0; while (s + 1 < stops.length && stops[s + 1] <= p) s++; return s; };
    const found = [];
    for (const m of line.matchAll(RE_CAPS)) {
        // The longest name of the book from each word on: "Katsuki Bakugo", then "Bakugo".
        const parts = [...m[0].matchAll(/[\p{L}\p{N}'’-]+/gu)];
        for (let i = 0; i < parts.length;) {
            let hit = 0;
            for (let j = Math.min(parts.length, i + 5); j > i && !hit; j--) {
                const from = m.index + parts[i].index, to = m.index + parts[j - 1].index + parts[j - 1][0].length;
                const raw = line.slice(from, to), who = whoIs(table, raw);
                if (!who) continue;
                found.push({ at: from, end: to, id: who.many ? null : who.id, ids: who.ids, sex: who.sex, name: true, owns: /[’']s$/.test(raw) || /^[’']s?\b/.test(line.slice(to)) });
                hit = j - i;
            }
            i += hit || 1;
        }
    }
    const inName = p => found.some(f => f.name && p >= f.at && p < f.end);
    for (const [re, s] of [[NOUNS_M, 'm'], [NOUNS_F, 'f'], [NOUNS_ANY, '']]) for (const m of line.matchAll(re)) {
        if (!inName(m.index)) found.push({ at: m.index, end: m.index + m[0].length, id: `noun ${m[0].toLowerCase()}`, sex: s, name: false, owns: /^[’']s\b/.test(line.slice(m.index + m[0].length)) });
    }
    found.sort((a, b) => a.at - b.at);
    const label = found.find(f => f.name && /^(?:[-•]\s*)?$/.test(line.slice(0, f.at)) && /^[^.!?]{0,60}?:\s/.test(line.slice(f.end)));
    for (const f of found) {
        f.s = sentenceAt(f.at);
        f.side = f.owns || PREPOSITION.test(line.slice(Math.max(0, stops[f.s]), f.at));
        f.rival = f.sex !== (sex === 'm' ? 'f' : 'm');
    }
    return { stops, sentenceAt, found, label };
}

const FEATURES = ['bias', 'own', 'ownAlone', 'label', 'labelOther', 'same', 'prevS', 'before', 'after', 'absent', 'lastIs', 'lastOther', 'lastNameIs', 'lastNameOther', 'subj', 'subjOther', 'subjPrev', 'subjPrevOther', 'tokIs', 'tokOther', 'tokSameIs', 'tokSameOther',
    'him', 'his', 'self', 'noun', 'himSubj', 'himSubjOther', 'hisSubj', 'hisSubjOther', 'selfSubj', 'selfSubjOther', 'heSubj', 'heSubjOther', 'startPrev', 'startPrevOther', 'one', 'two', 'more', 'nounNext', 'nounIs', 'nounOwn', 'story', 'world', 'quote', 'ownLastOther', 'ownSubjOther', 'ownTokOther', 'ownPrevOther', 'near', 'nearOther', 'relOther', 'relIs', 'ownerRival'];

/**
 * What speaks for a word meaning this person.
 * @param {object} L The line, as read by `readLine`
 * @param {{at: number, word: string}} t
 * @param {(m: object) => boolean} isMe
 * @param {{own: boolean, kind: string, ownerRival?: boolean}} page
 * @param {{at: number, s: number, me: boolean}[]} done The words before it in this line, and whether they meant this person
 */
function featuresOf(line, L, t, isMe, page, done) {
    const f = {};
    const s = L.sentenceAt(t.at);
    const w = t.word.toLowerCase();
    const pronoun = PRONOUN.test(w);
    const type = /^(?:he|she)$/.test(w) ? 'he' : /^(?:him)$/.test(w) || (w === 'her' && NOT_OWNED.test(line.slice(t.at + 3))) ? 'him' : /self$/.test(w) ? 'self' : pronoun ? 'his' : 'noun';
    const seen = L.found.filter(m => m.end <= t.at && (isMe(m) || m.rival));
    const here = seen.filter(m => m.s === s), prev = seen.filter(m => m.s === s - 1);
    const subjectOf = list => list.find(m => !m.side) ?? null;
    const subj = subjectOf(here), subjPrev = subjectOf(prev);
    const last = seen.at(-1), lastName = seen.filter(m => m.name).at(-1);
    const tok = done.at(-1), tokSame = tok && tok.s === s ? tok : null;
    // Someone named or meant after the last thing said of this person stands between the two.
    const others = new Set(seen.filter(m => !isMe(m) && (m.name || m.sex)).map(m => m.id ?? 'x')).size;
    f.bias = 1;
    f.own = page.own;
    f.ownerRival = !page.own && page.ownerRival;
    f.ownAlone = page.own && !others;
    f.label = !!L.label && isMe(L.label) && L.label.s < s;
    f.labelOther = !!L.label && !isMe(L.label) && L.label.rival && L.label.s < s;
    f.same = here.some(isMe);
    f.prevS = prev.some(isMe);
    f.before = seen.some(isMe);
    f.after = L.found.some(m => m.at > t.at && m.s === s && isMe(m));
    f.absent = !L.found.some(isMe);
    f.lastIs = !!last && isMe(last);
    f.lastOther = !!last && !isMe(last);
    f.lastNameIs = !!lastName && isMe(lastName);
    f.lastNameOther = !!lastName && !isMe(lastName);
    f.subj = !!subj && isMe(subj);
    f.subjOther = !!subj && !isMe(subj);
    f.subjPrev = !subj && !!subjPrev && isMe(subjPrev);
    f.subjPrevOther = !subj && !!subjPrev && !isMe(subjPrev);
    f.tokIs = !!tok && tok.me && !tokSame;
    f.tokOther = !!tok && !tok.me && !tokSame;
    f.tokSameIs = !!tokSame && tokSame.me;
    f.tokSameOther = !!tokSame && !tokSame.me;
    f.him = type === 'him';
    f.his = type === 'his';
    f.self = type === 'self';
    f.noun = type === 'noun';
    f.himSubj = f.him && f.subj;
    f.himSubjOther = f.him && f.subjOther;
    f.hisSubj = f.his && f.subj;
    f.hisSubjOther = f.his && f.subjOther;
    f.selfSubj = f.self && f.subj;
    f.selfSubjOther = f.self && f.subjOther;
    f.heSubj = type === 'he' && f.subj;
    f.heSubjOther = type === 'he' && f.subjOther;
    const opens = type === 'he' && !here.length && !tokSame;
    f.startPrev = opens && !!subjPrev && isMe(subjPrev);
    f.startPrevOther = opens && !!subjPrev && !isMe(subjPrev);
    f.one = others === 1;
    f.two = others === 2;
    f.more = others > 2;
    if (type === 'noun') {
        const next = L.found.find(m => m.at > t.at);
        f.nounNext = !!next && isMe(next) && /^,?\s*(?:the\s+)?$/.test(line.slice(t.at + t.word.length, next.at));
        const lead = here.filter(isMe).at(-1);
        f.nounIs = !!lead && /^(?:[’']s)?\s*(?:,|is|was|as|remains|seems|looks)\s*(?:like\s+)?(?:a|an|the|his|her|their|not)?\s*(?:[\w-]+,?\s+){0,4}$/i.test(line.slice(lead.end, t.at));
        f.nounOwn = page.own;
    }
    f.story = page.kind === 'story';
    f.world = page.kind === 'world';
    f.quote = /[“"][^”"]*$/.test(line.slice(0, t.at));
    f.ownLastOther = f.own && f.lastOther;
    f.ownSubjOther = f.own && f.subjOther;
    f.ownTokOther = f.own && (f.tokOther || f.tokSameOther);
    f.ownPrevOther = f.own && f.subjPrevOther;
    f.near = !!last && isMe(last) && t.at - last.end < 25;
    f.nearOther = !!last && !isMe(last) && t.at - last.end < 25;
    // "Hawks, who has his own reasons": a relative clause belongs to whoever stands in front of it.
    const rel = last && /^(?:\s*\([^)]*\))?,?\s+(?:who|whose|whom)\b[^,;.]*$/.test(line.slice(last.end, t.at));
    f.relIs = !!rel && isMe(last);
    f.relOther = !!rel && !isMe(last);
    return f;
}

/** Fitted weights, in the order of FEATURES (see the note at the top). */
const WEIGHTS = /* weights */ {"bias":-1.76,"own":-0.25,"ownAlone":4.5,"label":2.11,"labelOther":-0.77,"same":0.83,"prevS":0.07,"before":1.57,"after":-0.87,"absent":0.99,"lastIs":0.31,"lastOther":-0.06,"lastNameIs":0.18,"lastNameOther":-0.68,"subj":-1.77,"subjOther":0.92,"subjPrev":0.06,"subjPrevOther":-0.54,"tokIs":1.29,"tokOther":-0.89,"tokSameIs":1.32,"tokSameOther":-0.72,"him":-0.07,"his":0.42,"self":-0.49,"noun":0.21,"himSubj":1.23,"himSubjOther":-1.12,"hisSubj":2.9,"hisSubjOther":-1.71,"selfSubj":2.77,"selfSubjOther":-1.69,"heSubj":2.01,"heSubjOther":-1.76,"startPrev":0.73,"startPrevOther":-0.4,"one":-0.18,"two":-0.44,"more":-0.89,"nounNext":5.81,"nounIs":0.83,"nounOwn":-4.01,"story":0.01,"world":-0.4,"quote":-1,"ownLastOther":2.76,"ownSubjOther":0.23,"ownTokOther":0.75,"ownPrevOther":1.13,"near":-0.09,"nearOther":0.32,"relOther":0.07,"relIs":-0.05,"ownerRival":-1.6} /* end */;

const internals = { FEATURES, featuresOf, readLine, WEIGHTS, RE_M, RE_F, norm };

const score = (f, weights) => { let z = 0; for (const k of FEATURES) if (f[k]) z += weights[k] ?? 0; return z; };

/**
 * Which of a line's words mean one person.
 * @param {string} line
 * @param {{names: Set<string>, ids: Set<string>, sex: 'm'|'f'}} me `sex` is what the books have
 * @param {Map} table See peopleTable
 * @param {{own: boolean, kind: string, ownerRival?: boolean}} page
 * @returns {{at: number, word: string, me: boolean, sure: number}[]}
 */
function whoIsMeant(line, me, table, page, weights = WEIGHTS) {
    const re = me.sex === 'm' ? RE_M : RE_F;
    const tokens = [...line.matchAll(re)].map(m => ({ at: m.index, word: m[0] }));
    if (!tokens.length) return [];
    const L = readLine(line, table, me.sex);
    const isMe = m => m.name && (m.id ? me.ids.has(m.id) : [...(m.ids ?? [])].some(id => me.ids.has(id)));
    if (!page.own && !L.found.some(isMe) && !page.carried) return tokens.map(t => ({ ...t, me: false, sure: 9 }));
    const done = [];
    return tokens.map(t => {
        const z = score(featuresOf(line, L, t, isMe, page, done), weights);
        done.push({ at: t.at, s: L.sentenceAt(t.at), me: z > 0 });
        return { ...t, me: z > 0, sure: Math.abs(z) };
    });
}

// ---- whose words change ---------------------------------------------------------------------------------------------

const OTHER = { m: 'f', f: 'm' };
const cap = s => s[0].toUpperCase() + s.slice(1);
const wordsOf = s => String(s ?? '').trim().split(/\s+/).filter(Boolean);
/** Spellings people use that the books do not: "Shouto", "Todoroki Shoto", "Bakugou". */
const spellings = name => {
    const n = norm(name), w = n.split(' ');
    const out = [n];
    if (w.length === 2) out.push(`${w[1]} ${w[0]}`);
    for (const x of [...out]) out.push(x.replace(/ou/g, 'o').replace(/uu/g, 'u'), x.replace(/oh(?= |$)/g, 'o'));
    return [...new Set(out)];
};

/**
 * The person of the characters book that a name stands for.
 * @returns {{id: string, label: string, names: string[], sex: string}|null}
 */
function personOf(index, name) {
    if (!index?.byName) return null;
    const table = peopleTable(index);
    const hit = spellings(name).map(n => table.get(n)).find(x => x && !x.many);
    if (!hit) return null;
    index.peopleNames ??= new Map();
    if (!index.peopleNames.has(hit.id)) {
        const names = [], own = new Map();
        for (const e of index.byUid.values()) {
            if (e.kind === 'r' || !e.names?.length) continue;
            if (!e.names.some(n => { const t = table.get(norm(n)); return t && !t.many && t.id === hit.id; })) continue;
            for (const n of e.names) {
                const t = table.get(norm(n));
                if (t && !t.many && t.id === hit.id && !names.some(x => norm(x) === norm(n))) names.push(n);
            }
            // The name in front of the title is what the book calls them: "Shoto Todoroki — internship field portrait".
            const lead = String(e.comment ?? '').split(/\s+[—–]\s+/)[0].split(/\s+\/\s+/)[0].trim();
            if (e.kind === 'p' && names.some(n => norm(n) === norm(lead))) own.set(lead, (own.get(lead) ?? 0) + 1);
        }
        const full = names.filter(n => /^[^\s]+ [^\s]+$/.test(n));
        const label = [...own].sort((a, b) => b[1] - a[1])[0]?.[0] ?? full[0] ?? names[0] ?? name;
        index.peopleNames.set(hit.id, { id: hit.id, label: full.find(n => norm(n).split(' ').includes(norm(label))) ?? label, names, sex: hit.sex });
    }
    return index.peopleNames.get(hit.id);
}

/** Words in front of a name that are no name themselves: "Mr. Compress", "Hero Crust". */
const TITLE = /^(?:Mr|Mrs|Ms|Miss|Mister|Sir|Lady|Dr|Doctor|Professor|Principal|Teacher|Captain|Master|Pro|Hero|Villain|Class|Big|Little|Young|Old)\b/i;
const fullOf = new WeakMap();
/**
 * The names somebody was born with or lives under, given name first: "Tomura Shigaraki" and "Tenko Shimura", "Toshinori
 * Yagi" for All Might. None when the books have only what a hero or a villain is called.
 */
function fullNames(person) {
    if (!fullOf.has(person.names)) {
        const goesBy = w => person.names.some(n => norm(n) === norm(w)), turned = n => wordsOf(n).reverse().join(' ');
        const twos = person.names.filter(n => /^\p{Lu}[\p{L}’'-]* \p{Lu}[\p{L}-]*$/u.test(n) && !TITLE.test(n)).sort((a, b) => /ou|uu/i.test(a) - /ou|uu/i.test(b));
        // Names of that kind are listed family name first as well, or one of the two words stands alone; "All Might" has neither.
        const born = twos.find(n => goesBy(turned(n))) ?? twos.find(n => wordsOf(n).some(goesBy));
        const out = [];
        for (const n of [born, ...twos.filter(x => goesBy(turned(x)) || wordsOf(x).every(goesBy))]) {
            if (n && !out.some(x => [norm(x), norm(turned(x))].includes(norm(n)))) out.push(norm(person.label) === norm(turned(n)) ? person.label : n);
        }
        fullOf.set(person.names, out);
    }
    return fullOf.get(person.names);
}
const bornName = person => fullNames(person)[0] ?? null;
/** Two ways of writing one name: "Bakugo", "Bakugou". */
const same = (a, b) => spellings(a).includes(norm(b)) || spellings(b).includes(norm(a));
const OF_A_FAMILY = ['family', 'house', 'household', 'home', 'estate', 'residence', 'siblings', 'children', 'brothers', 'sisters', 'kids', 'parents', 'clan', 'name', 'line', 'bloodline', 'blood'];
/** Words beside which a name of theirs is somebody else's: "Enji" and "Todoroki", "Ishiyama" and "Ken"; "Fa Jin" is a Quirk. */
function besides(table, id, word) {
    const out = new Set(norm(word) === 'jin' ? ['fa'] : []);
    for (const [name, x] of table) {
        const w = name.split(' ');
        if (w.length === 2 && !x.ids.has(id) && w.includes(norm(word)) && !w.some(y => NO_NAME.test(cap(y)))) out.add(w[0] === norm(word) ? w[1] : w[0]);
    }
    return [...out];
}
/** How many letters two names begin with alike, if that is enough to take one for a form of the other: "Toshinori", "Toshiko". */
const alike = (name, other) => { const a = norm(name), b = norm(other); let n = 0; while (n < a.length && a[n] === b[n]) n++; return n >= Math.min(3, a.length) ? n : 0; };

/**
 * Which words of a person's names a new name takes the place of: "Shoko" for "Shoto Todoroki" → [["Shoto", "Shoko"]].
 * A third element lists the words beside which it is not theirs (see besides).
 */
function renames(index, person, left, newName) {
    const to = wordsOf(newName);
    if (!to.length) return [];
    const typed = spellings(left), asTyped = wordsOf(left);
    const goesBy = w => person.names.some(n => norm(n) === norm(w));
    const written = person.names.find(n => typed.includes(norm(n))) ?? person.label, hero = wordsOf(written);
    const fulls = fullNames(person).map(wordsOf), born = fulls[0];
    // The full name that was typed, or that the word typed is a part of. None: it is what a hero or a villain is called.
    const from = fulls.find(f => typed.includes(norm(f.join(' ')))) ?? (hero.length === 1 ? fulls.find(f => f.some(w => norm(w) === norm(written))) : undefined);
    const pairs = [];
    const put = (a, b, more = []) => {
        if (!a || !b || norm(a) === norm(b) || pairs.some(([x]) => norm(x) === norm(a))) return;
        const not = wordsOf(a).length === 1 ? [...besides(peopleTable(index), person.id, a), ...more] : [];
        pairs.push(not.length ? [a, b, not] : [a, b]);
    };
    if (to.length === 1) {
        // One new word is the given name. For somebody typed by a hero name it may be a form of that instead ("Magne = Magnus"),
        // or take its place ("Hawks = Falcon").
        const given = (from ?? born)?.[0];
        const best = from ? null : [given, ...hero.filter(goesBy)].filter(Boolean).map(w => [alike(w, to[0]), w]).sort((a, b) => b[0] - a[0])[0];
        if (best?.[0]) put(best[1], to[0]);
        // ("Star" alone is the beginning of "Star and Stripe" and an ordinary word.)
        else if (given && (from || hero.length > 1 || person.names.some(n => wordsOf(n).length > 2 && norm(wordsOf(n)[0]) === norm(written)))) put(given, to[0]);
        else put(written, to[0]);
        return pairs;
    }
    const shares = (a, b) => a.some(w => b.some(x => same(w, x)));
    const likeBorn = !!born && to.some(x => alike(born[0], x));
    // Several, for somebody typed by a hero name of several: another form of that, "Mr. Compress = Lady Compress".
    const form = !from && hero.length > 1 && shares(hero, to) && !likeBorn;
    // Else word for word with the full name that shares one with them ("Toya Todoroki" for "Toyoko Todoroki", not "Dabi").
    const full = form ? null : [from, ...fulls].find(f => f && shares(f, to)) ?? from ?? (likeBorn ? born : null);
    if (!full) {
        put(written, to.join(' '));
        return pairs;
    }
    // The family name may come first: "Todoroki Shoto = Todoroki Shoko".
    const [given, family] = full, first = to[0], last = to.at(-1);
    const asBook = same(first, given) || same(last, family), turned = same(first, family) || same(last, given);
    const [newGiven, newFamily] = !asBook && (turned || (asTyped.length === 2 && same(asTyped[0], family) && same(asTyped[1], given))) ? [last, first] : [first, last];
    put(given, newGiven);
    if (!same(family, newFamily)) put(family, newFamily, OF_A_FAMILY);
    return pairs;
}

const SAYS_F = String.raw`(?:female|girl|woman|lady|she\/her|fem)`;
const SAYS_M = String.raw`(?:male|boy|man|guy|he\/him|masc)`;
const readSex = s => (new RegExp(`^${SAYS_F}$|^f$`, 'i').test(s) ? 'f' : new RegExp(`^${SAYS_M}$|^m$`, 'i').test(s) ? 'm' : '');

/** The longest description of one person that is sent, in characters: some 700 words. */
const LOOKS_MAX = 4000;
/** What a description starts with. After a new name a comma, a bracket or a dash will do as well: no name has one in it. */
const DESCRIBED = /[:;：；]/, AFTER_NAME = /[,，(（]|\s[-–—]\s/;

/**
 * Reads the lines of the "Gender swap" field: "Shoto Todoroki", "Shoto Todoroki = Shoko", "Shoto = Shoko; short hair".
 * @param {string[]} lines
 * @returns {{name: string, newName: string, looks: string, to: string, cut: boolean}[]} `cut`: the description was too long
 */
function parseSwaps(lines) {
    const out = [];
    for (const raw of lines ?? []) {
        const line = String(raw ?? '').replace(/^\s*[-•*]\s*/, '').trim();
        if (!line) continue;
        const at = line.search(DESCRIBED);
        let looks = at < 0 ? '' : line.slice(at + 1).trim();
        let head = (at < 0 ? line : line.slice(0, at)).trim(), to = '';
        head = head.replace(/\(([^)]*)\)/g, (all, x) => { const s = readSex(x.trim()); if (s) { to = s; return ' '; } return all; });
        // (Not "Lady": that is Lady Nagant's name.)
        head = head.replace(new RegExp(`^(${SAYS_F.slice(3, -1).replace('|lady', '')}|${SAYS_M.slice(3, -1)})(?:\\s+|!)`, 'i'), (all, x) => { to = readSex(x); return ''; });
        let [left, right = ''] = head.split(/\s*(?:=>|->|→|=)\s*/);
        const more = AFTER_NAME.exec(right);
        if (more) {
            const rest = right.slice(more.index + more[0].length) + (at < 0 ? '' : `${line[at]} ${looks}`);
            looks = (/[(（]/.test(more[0]) ? rest.replace(/[)）]/, '') : rest).trim();
            right = right.slice(0, more.index);
        }
        const name = left.replace(/\s+/g, ' ').trim(), cut = looks.length > LOOKS_MAX;
        if (cut) looks = `${looks.slice(0, LOOKS_MAX).replace(/\s+\S*$/, '')} …`;
        let newName = right.replace(/\s+/g, ' ').trim().slice(0, 60);
        // "shoko": a name all the same, and it is going to stand on every page.
        if (newName === newName.toLowerCase()) newName = newName.replace(/(?<![\p{L}'’])\p{Ll}/gu, c => c.toUpperCase());
        if (name) out.push({ name, newName, looks, to, cut });
    }
    return out.slice(0, 20);
}

const NAME = String.raw`(\p{Lu}[\p{L}'’-]*(?:[ ]\p{Lu}[\p{L}'’-]*){0,2})`;
const F_WORD = '[Gg]irl|GIRL|[Ww]oman|WOMAN|[Ff]emale|FEMALE|[Ss]he/[Hh]er|daughter|sister|wife|girlfriend|fianc[ée]e|lady|heroine|princess', M_WORD = '[Bb]oy|BOY|[Mm]an|MAN|[Mm]ale|MALE|[Hh]e/[Hh]im|son|brother|husband|boyfriend|fianc[ée]|gentleman|prince';
const ENDS = String.raw`(?![’']s)(?=\s*(?:[.,;:!?)\]"”*]|$|\n|(?:and|who|in|with|of|from|at|here|version|instead|now|but|she|he|named|called|since|through|whose|like|just|rather|this|by|for|to|too|as well|again|after all)\b))`;
/** "The only woman Hawks trusts" is somebody else. */
const WHOM = '(?:[Oo]nly|[Ff]irst|[Ll]ast|[Oo]ther|[Aa]nother|[Ee]very|[Ee]ach|[Aa]ny|[Oo]ne|[Nn]o)';
/** Ways of saying in passing that somebody of canon is a girl or a boy in this story. The name is the first group. */
const SAID = ['f', 'm'].map(s => {
    const adjective = s === 'f' ? '[Ff]emale|FEMALE|[Ff]em|FEM' : '[Mm]ale|MALE|[Mm]asc', person = s === 'f' ? '[Gg]irl|woman|lady' : '[Bb]oy|man';
    const noun = s === 'f' ? F_WORD : M_WORD;
    return { to: s, list: [
        new RegExp(String.raw`(?<![\p{L}])(?<!${WHOM}[ ])(?:${adjective})(?:!|[ ]|-)(?:version of |!)?${NAME}`, 'gu'),
        // "A girl Izuku", and not "the girl Izuku likes" or "a girl Izuku met".
        new RegExp(String.raw`(?<![\p{L}])(?<!(?:${WHOM}|[Tt]he|[Tt]hat|[Tt]his)[ ])(?:${person})(?:!|[ ]|-)(?:version of |!)?${NAME}(?![\p{L}])${ENDS}`, 'gu'),
        new RegExp(String.raw`(?<![\p{L}])${NAME}\s*[([](?:[^)\]]{0,40}[\s,;])?(?:${noun}|${s === 'f' ? 'F' : 'M'})\b`, 'gu'),
        new RegExp(String.raw`(?<![\p{L}])${NAME}(?:,[^.,\n]{0,50},|\s*\([^)]{0,60}\))?\s+(?:is|was|being|are)\s+(?:(?:actually|now|always|born|also|really|secretly|here|instead|in this story|in this world|in this AU)\s+)*(?:(?:an?|the|my|his|her|their|our|your)\s+)?(?:(?!not\b|never\b|no\b|like\b|as\b|than\b|with\b|to\b|for\b|and\b|or\b|the\b|a\b|dressed\b|disguised\b|afraid\b|looking\b|dating\b|saving\b|about\b)[\p{L}-]+\s+){0,2}(?:${noun})${ENDS}`, 'gu'),
    ] };
});
const SWAPPED = [
    new RegExp(String.raw`(?<![\p{L}])(?:[Gg]ender[- ]?(?:bent|bend|bended|swapped|swap|flipped)|[Rr]ule[- ]?63|[Ss]ex[- ]?swapped)(?:!|[ ]|-)(?:version of |!|of )?${NAME}`, 'gu'),
    new RegExp(String.raw`(?<![\p{L}])${NAME}\s*[([,:-]?\s*(?:(?:is|was|but|has been)\s+)?(?:gender[- ]?(?:bent|bend|bended|swapped|swap|flipped)|rule[- ]?63|sex[- ]?swapped)\b`, 'gu'),
];
/** Capitalised words beside a name that are not part of it. */
const NO_NAME = /^(?:Now|Here|So|And|But|Or|Also|Then|In|On|At|Of|Since|While|Because|When|If|Is|Our|My|His|Her|Their|Your|The|This|That|With|As|Yes|No|Well|Note|Setting|Story|Canon|Only|Even|Both|Where|Meet|Pro|Hero|Heroine|Villain|Student|Class|Mr|Mrs|Ms|Miss|Dr|Sir|Young|Little|Big|Old|Baby|Child|Adult|Teen|Teenage|Kid|Dear|Poor|Future|Version|Number|One|Dark|Evil|Quirkless|Alternate|Actually|Basically|Apparently|Technically|Obviously|Currently|Today|Plus|However|Anyway|Remember|Okay|Ok|Oh|Hey|Sensei|Senpai|San|Kun|Chan|Sama|(?!OC$)\p{Lu}{2,}|\p{Lu})$/u;
const NOT_MEANT = /\b(?:wish(?:es|ed)?|hop(?:e|es|ing)|dream\w*|pretend\w*|imagin\w*|dress\w*|disguis\w*|cosplay\w*|joke\w*|teas\w*|mistak\w*|if only|as if|as though|thinks?|thought|call(?:s|ed)?|acts?|looks?)\b[^.!?\n]*$/i;
/** What stands in front of "a female Shoto Todoroki" when that is who is described: nothing, "I am", "Shoko Todoroki (", "Playing as". */
const IS_ME = /^\W*(?:(?:i|she|he|they|you|user)\b\W*)?(?:(?:am|is|are|m|be|play|plays|playing|as)\b\W*)*(?:(?:just|basically|simply|essentially|actually|literally)\s+)?(?:(?:an?|the|my)\s+)?$/i;
/** And what does not stand behind it then: "Female Shoto Todoroki is my twin". */
const NOT_ME = /^\W*(?:s|is|was|has|had|will|lives|my|her|his|their|and\s+(?:i|me|her|his|my))\b/i;
const NAMED = /^[^.!?\n]{0,30}?\b(?:named|called)\s+(\p{Lu}[\p{L}'’-]*(?:\s\p{Lu}[\p{L}'’-]*)?)/u;

/**
 * Gender swaps a text of the player's states: "Shoto is a girl", "fem!Shoto", "genderbent Shoto Todoroki".
 * @param {ReturnType<import('./characters.js').buildCharacterIndex>} index
 * @param {string} text
 * @param {string} [called] Whom the text describes, when it is a persona's
 * @returns {{name: string, newName: string, looks: string, to: string, self: string}[]} `self`: whether they are that person themself, "yes" or "maybe"
 */
function swapsSaid(index, text, called = '') {
    const out = [];
    const source = String(text ?? '');
    if (!source || !index?.byName) return out;
    /**
     * Whether one word of several is this person. "Kiyomi Todoroki", "Kiyomi (Kiki) Todoroki", "Mrs. Bakugo" and "Shoto Yamada"
     * are somebody else, and nothing is said of Shoto; "Quirkless Izuku", "the Winged Hero Hawks" and "Aizawa Sensei" are them.
     */
    const isThem = (person, w, i, before) => {
        const word = norm(w[i]), fulls = fullNames(person).map(n => wordsOf(n).map(norm));
        // In a line of capitals a name looks like "AU".
        const plain = x => NO_NAME.test(/^\p{Lu}{2,}$/u.test(w[i]) ? cap(x.toLowerCase()) : x);
        if (/^(?:Jr|Junior|Sr|Senior|II|III)$/i.test(w[i + 1] ?? '')) return false;
        if (!fulls.some(f => f[1] === word)) return !fulls.some(f => f[0] === word) || !w[i + 1] || plain(w[i + 1]);
        if (w.some((x, k) => k !== i && !plain(x))) return false;
        const front = [before, ...w.slice(0, i)].join(i ? ' ' : '');
        const title = /\b(Mr|Mister|Mrs|Ms|Miss|Madame?)\.?\s*$/i.exec(front)?.[1];
        if (title && (besides(peopleTable(index), person.id, w[i]).length || /^(?:mr|mister)$/i.test(title) !== (person.sex === 'm'))) return false;
        const nicknamed = /(\p{Lu}[\p{L}'’-]*)\s+["“”'‘’([][^"“”()[\]\n]{1,30}["“”'’)\]]\s*$/u.exec(front)?.[1];
        return !nicknamed || personOf(index, `${nicknamed} ${w[i]}`)?.id === person.id;
    };
    const take = (m, to, self = false) => {
        const front = source.slice(0, m.index), after = source.slice(m.index + m[0].length);
        const before = front.slice(-80).split(/[.!?\n]/).at(-1).replace(called || /^(?!)/, 'I');
        if (NOT_MEANT.test(before)) return;
        // The longest part of the capitalised words that is somebody: "Now Shoto Todoroki".
        const w = m[1].split(' ');
        for (let len = w.length; len > 0; len--) for (let i = 0; i + len <= w.length; i++) {
            const name = w.slice(i, i + len).join(' ');
            // A name of one word that is an ordinary word as well ("Star", "Twice") is not enough.
            if (len === 1 && (name.length < 3 || /^(?:Star|Twice|Stain|Mic|Spinner|Destro|Class|Pro|Hero|Mount|Mt|The|She|Her|Quirk|Sensei|Eraser|Present|Lock|Rock|Crust|Edge|Ending|End|Slide|Slice|Mustard|Curious|Trumpet|Skeptic|Gentle)$/.test(name))) continue;
            const person = personOf(index, name);
            if (!person?.sex || (len === 1 && !isThem(person, w, i, source.slice(0, m.index + m[0].indexOf(m[1]))))) continue;
            const way = to || OTHER[person.sex];
            if (way === person.sex || out.some(x => personOf(index, x.name)?.id === person.id)) return;
            // Theirs for sure with a subject ("She is a female …") or as the very first words; further down it may be one of a list.
            const mine = self && IS_ME.test(before) && !NOT_ME.test(after);
            const sure = /\b(?:i|she|he|they|you|user|am|is|are|m|be|plays?|playing|as)\b/i.test(before) || !/\p{L}/u.test(front.replace(/^\W*(?:an?|the|my)\s+$/i, ''));
            out.push({ name, newName: NAMED.exec(after)?.[1] ?? '', looks: '', to: way, self: !mine ? '' : sure ? 'yes' : 'maybe' });
            return;
        }
    };
    // "A female Shoto Todoroki" may be the one who is described; "Shoto Todoroki is a girl" is about somebody else.
    for (const { to, list } of SAID) list.forEach((re, i) => { for (const m of source.matchAll(re)) take(m, to, i < 2); });
    SWAPPED.forEach((re, i) => { for (const m of source.matchAll(re)) take(m, '', i === 0); });
    return out;
}

/** Which sex the player's own words give the canon person they play: "Gender: Female", "she/her", or how they write of them. */
function sexPlayed(text) {
    const s = String(text ?? '');
    const given = /\b(?:gender|sex)\b\s*(?:[:=|-]|is)?\s*[*_"“[(]*\s*(female|woman|girl|f|male|man|boy|m)\b/i.exec(s) ?? /\bpronouns?\b\s*(?:[:=|-]|are)?\s*[*_"“[(]*\s*(she|he)\b/i.exec(s) ?? /\b(she|he)\s*\/\s*(?:her|him)\b/i.exec(s);
    if (given) return /^(?:female|woman|girl|f|she)$/i.test(given[1]) ? 'f' : 'm';
    const f = (s.match(/\b(?:she|her|hers|herself)\b/gi) ?? []).length, m = (s.match(/\b(?:he|him|his|himself)\b/gi) ?? []).length;
    const opening = /\b(?:is|as|a|an)\s+(?:[\w-]+,?\s+){0,4}?(girl|woman|boy|man)\b/i.exec(s.slice(0, 400));
    if (opening) { const to = /girl|woman/i.test(opening[1]) ? 'f' : 'm'; if (to === 'f' ? f >= m : m >= f) return to; }
    if (f >= 4 && f >= 4 * m) return 'f';
    if (m >= 4 && m >= 4 * f) return 'm';
    return '';
}

/**
 * Everybody who is of the other sex, or goes by another name, in this chat.
 * @param {ReturnType<import('./characters.js').buildCharacterIndex>|null} index
 * @param {object} x
 * @param {{name: string, newName: string, looks: string, to: string}[]} [x.set] The player's lines (see parseSwaps)
 * @param {string[]} [x.off] Ids the player has switched off: nothing found in the chat switches them on again
 * @param {string[]} [x.facts]
 * @param {{name: string, text: string}|null} [x.persona]
 * @param {string} [x.setup] The player's first messages
 * @param {{name: string|null}|null} [x.played] Whom the player plays (see whoIsPlayed in characters.js)
 * @param {{name: string, text: string}[]} [x.notes] What the bot has noted on people, the player's own included
 * @returns {{id: string, label: string, names: string[], sex: string, to: string, rename: string[][], looks: string, from: string, player: boolean}[]}
 */
function swapsNow(index, x) {
    const out = [];
    if (!index?.byName) return out;
    const off = new Set(x.off ?? []);
    const add = (s, from) => {
        const person = personOf(index, s.name);
        if (!person || out.some(o => o.id === person.id)) return;
        if (from !== 'you' && off.has(person.id)) return;
        const to = s.to || OTHER[person.sex] || 'f';
        const rename = renames(index, person, s.name, s.newName);
        if (to === person.sex && !rename.length && !s.looks) return;
        // "Magne" is called that in the note as well, with the name of the book beside it.
        const typed = person.names.find(n => spellings(s.name).includes(norm(n)));
        const shown = !typed || wordsOf(typed).every(w => wordsOf(person.label).some(l => norm(l) === norm(w))) ? person.label : `${typed} (${person.label})`;
        out.push({ ...person, shown, to, rename, looks: s.looks ?? '', from, player: !!x.played?.name && personOf(index, x.played.name)?.id === person.id });
    };
    for (const s of x.set ?? []) add(s, 'you');
    for (const s of swapsSaid(index, (x.facts ?? []).join('\n'))) add(s, 'your facts');
    // The player's own version of somebody: their persona says it, in so many words or by the way it is written.
    const me = x.played?.name ? personOf(index, x.played.name) : null;
    if (me?.sex) {
        const own = String(x.persona?.text ?? '');
        const sex = swapsSaid(index, own).find(s => personOf(index, s.name)?.id === me.id)?.to || sexPlayed(own.length >= 40 ? own : `${own}\n${x.setup ?? ''}`) || sexPlayed((x.notes ?? []).filter(n => personOf(index, n.name)?.id === me.id).map(n => n.text).join('\n'));
        if (sex && sex !== me.sex) {
            // "Shoko Todoroki" played as Shoto Todoroki, or "born Toyoko instead of Toya".
            const called = String(x.persona?.name ?? '').trim();
            const instead = new RegExp(`(?<![\\p{L}])(\\p{Lu}[\\p{L}]+)\\s+(?:instead of|rather than|not|in place of)\\s+(${[...new Set(me.names.flatMap(wordsOf))].filter(w => /^\p{Lu}[\p{L}’']{2,}$/u.test(w)).map(escapeRegex).join('|') || '(?!)'})(?![\\p{L}])`, 'u').exec(own);
            if (instead) add({ name: me.names.find(n => wordsOf(n).length > 1 && wordsOf(n).some(w => norm(w) === norm(instead[2]))) ?? me.label, newName: instead[1], looks: '', to: sex }, 'your persona');
            const full = wordsOf(called).length === 2 && !personOf(index, called) && me.names.some(n => wordsOf(n).length === 2 && wordsOf(n).filter(w => wordsOf(called).some(c => norm(c) === norm(w))).length === 1);
            add({ name: me.label, newName: full ? called : '', looks: '', to: sex }, 'your persona');
        }
    }
    // "Shoko Todoroki is a female Shoto Todoroki": the persona is that person, and its own name is what they go by.
    const called = String(x.persona?.name ?? '').trim(), mine = wordsOf(called);
    for (const s of swapsSaid(index, x.persona?.text, called)) {
        const person = s.self && !s.newName && (mine.length === 1 || !personOf(index, called)) ? personOf(index, s.name) : null;
        const born = person ? wordsOf(bornName(person)) : [], likeIt = !!born.length && mine.some(w => alike(born[0], w));
        const theirs = mine.length === 2 ? born.some(w => mine.some(x => same(w, x))) && (s.self === 'yes' || likeIt) : mine.length === 1 && likeIt;
        add(theirs ? { ...s, newName: called } : s, 'your persona');
    }
    for (const s of swapsSaid(index, x.setup)) add(s, 'your first messages');
    for (const n of x.notes ?? []) for (const s of swapsSaid(index, `${n.name} (${n.text})`)) if (personOf(index, n.name)?.id === personOf(index, s.name)?.id) add(s, 'the bot\'s note');
    return out;
}

// ---- the pages ------------------------------------------------------------------------------------------------------

/** A short key for a line, to look up what was worked out for it word by word (see tools/girl-table.mjs). */
function lineKey(line) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    const s = String(line).trimEnd();
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** How sure the rule has to be before a word is changed: on the person's own pages, and on everybody else's. */
const SURE_OWN = 1, SURE_OTHER = 2;

const finders = new WeakMap();
/** Finds the old name of a pair where it is theirs. */
function finder(pair) {
    if (!finders.has(pair)) {
        const [from, , not] = pair, x = not?.length ? `(?:${not.map(escapeRegex).join('|')})` : '';
        finders.set(pair, new RegExp(`(?<![\\p{L}\\p{N}])${x && `(?<!(?<!\\p{L})${x} )`}${escapeRegex(from)}(?![\\p{L}\\p{N}])${x && `(?! ${x}(?!\\p{L}))`}`, 'giu'));
    }
    return finders.get(pair);
}
/** The line with the new name in place of the old one, in the case it was written in. */
function renameIn(text, pairs) {
    let out = text;
    for (const pair of pairs ?? []) {
        const [from, to] = pair;
        out = out.replace(finder(pair), m => (m === from ? to : m === from.toUpperCase() ? to.toUpperCase() : m[0] === m[0].toUpperCase() ? to : m));
    }
    return out;
}

/** Finds any name of theirs, whole or a single word of it. */
const patterns = new WeakMap();
function namesOf(s) {
    if (!patterns.has(s)) patterns.set(s, new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...new Set([...s.names, ...s.rename.map(([from]) => from)])].filter(Boolean).map(escapeRegex).join('|')})(?![\\p{L}\\p{N}])`, 'iu'));
    return patterns.get(s);
}

/**
 * Whether a title stays as it is. In front of a name it goes with that name: "Mr." turns in "Mr. Aoyama" when he is the one
 * who is meant, and never in "Mr. Compress" or "Sir Nighteye", where it belongs to a name they made for themselves.
 */
function keepsTitle(s, word, after) {
    if (!/^(?:sir|mr\.?|ms\.?|mrs\.?|miss)$/i.test(word)) return false;
    const next = /^ (\p{Lu}\p{L}*)/u.exec(after)?.[1];
    if (!next) return false;
    if (/^sir$/i.test(word) || !s.names.some(n => wordsOf(n).some(w => norm(w) === norm(next)))) return true;
    const born = s.names.some(n => norm(n) === norm(`${word} ${next}`)) ? bornName(s) : null;
    return !!born && !wordsOf(born).some(w => norm(w) === norm(next));
}

/** Whose page an entry is: the ids of the people its title or its rule names as its own. */
function pageOwners(table, names) {
    return new Set((names ?? []).map(n => table.get(norm(n))).filter(x => x && !x.many).map(x => x.id));
}

/**
 * A page's text for a story in which these people are of the other sex or go by another name.
 * @param {string} text
 * @param {ReturnType<typeof swapsNow>} swaps
 * @param {Map} table See peopleTable
 * @param {{kind?: 'characters'|'story'|'world', owners?: Set<string>, ownerSex?: string}} [page]
 * @param {Record<string, Record<string, string>>} [stored] By "id|sex": what was worked out line by line for that person.
 *   For each line's key either "*" (all its words mean them), "" (none do), the numbers of those that do, or "=" and the
 *   line written anew
 */
function recastText(text, swaps, table, page = {}, stored = {}) {
    if (!text || !swaps?.length) return text;
    // A page that is not theirs and does not name them has nothing to change: that is most of them.
    const here = String(text);
    const about = swaps.map(s => ({ s, own: !!page.owners?.has(s.id), me: { sex: s.sex, ids: new Set([s.id]) } }))
        .filter(x => x.own || namesOf(x.s).test(here));
    if (!about.length) return text;
    const said = new Set();
    return here.split('\n').map(raw => {
        let line = raw.replace(/\r$/, '');
        const end = raw.slice(line.length);
        if (!line.trim()) return raw;
        const jobs = [];
        for (const x of about) {
            if (x.s.to === x.s.sex || !x.s.sex) continue;
            const lines = stored[`${x.s.id}|${x.s.to}`];
            const known = lines?.[lineKey(line)];
            if (known?.[0] === '=') line = known.slice(1);
            else jobs.push([x, known]);
        }
        const changes = [];
        for (const [{ s, own, me }, known] of jobs) {
            const re = s.sex === 'm' ? RE_M : RE_F;
            if (known !== undefined) {
                const which = known === '*' ? null : new Set(known.split(',').filter(Boolean).map(Number));
                [...line.matchAll(re)].forEach((m, i) => { if (!which || which.has(i)) changes.push({ at: m.index, word: m[0], to: s.to, sure: 99 }); });
                continue;
            }
            const at = { own, kind: page.kind ?? 'characters', ownerRival: !own && page.ownerSex === s.sex, carried: page.kind !== 'characters' && said.has(s.id) };
            for (const t of whoIsMeant(line, me, table, at)) if (t.me && t.sure >= (own ? SURE_OWN : SURE_OTHER) && !keepsTitle(s, t.word, line.slice(t.at + t.word.length))) changes.push({ at: t.at, word: t.word, to: s.to, sure: t.sure });
            if (page.kind !== 'characters' && namesOf(s).test(line)) said.add(s.id);
        }
        changes.sort((a, b) => a.at - b.at || b.sure - a.sure);
        let out = '', from = 0;
        for (const c of changes) {
            if (c.at < from) continue;
            const after = line.slice(c.at + c.word.length);
            out += line.slice(from, c.at) + swapWord(c.word, after, c.to);
            from = c.at + c.word.length;
        }
        out += line.slice(from);
        for (const { s } of about) if (s.rename.length) out = renameIn(out, s.rename);
        return out + end;
    }).join('\n');
}

/** Whoever has no more entries than this is hardly ever meant by a first name alone (Tomoko Shiretoko is Ragdoll). */
const FEW_PAGES = 22;

/**
 * What was said in the chat under a new name, with the name the books know: "Shoko" → "Shoto". Somebody else may go by
 * that name: next to a person with a few entries (Shoko Haimawari, a mother in Vigilantes) it is the one the player has
 * named so, and next to one of the cast (Mina Ashido) only together with the family name. A whole name of somebody else
 * stays ("Kota Izumi" with an Izuku called Izumi).
 * @returns {((text: string) => string)|null} null when nobody goes by another name
 */
function canonNames(swaps, table) {
    const pairs = (swaps ?? []).flatMap(s => {
        const mine = Math.max(0, ...s.names.map(n => table.get(norm(n))).filter(t => t?.id === s.id).map(t => t.pages));
        const free = [];
        for (const [from, to] of s.rename) {
            const t = table.get(norm(to));
            const own = !t || (!t.many && t.id === s.id);
            if (own || (!t.many && t.pages <= FEW_PAGES && t.pages * 3 <= mine)) free.push([to, from, besides(table, s.id, to)]);
        }
        if (free.length === s.rename.length) return free;
        const full = s.names.find(n => wordsOf(n).length === 2 && s.rename.some(([from]) => wordsOf(n).includes(from)));
        return full ? [[renameIn(full, s.rename), full], ...free] : free;
    });
    return pairs.length ? text => renameIn(String(text ?? ''), pairs) : null;
}

// ---- the note to the bot --------------------------------------------------------------------------------------------

/** People for whom the books' pages were gone through line by line, with what the note says of their looks. */
const SHEETS = {
    'shoto todoroki|f': {
        is: grown => (grown ? 'a woman' : 'a girl'),
        text: grown => (grown ? 'She is the youngest child of Enji and Rei Todoroki and the younger sister of Toya, Fuyumi and Natsuo. Hair long and straight, white on her right and crimson on her left; right eye dark grey, left eye turquoise in a large burn scar.' : 'She is the youngest child of Enji and Rei Todoroki and the younger sister of Toya, Fuyumi and Natsuo. Hair long and straight to the middle of her back, split down the middle, white on her right and crimson on her left; right eye dark grey, left eye turquoise in a large burn scar; tall for a girl. At U.A. she wears the girls\' uniform and lives on the girls\' side of Heights Alliance, on the fifth floor with Momo Yaoyorozu and Tsuyu Asui, so Class 1-A has thirteen boys and seven girls.'),
        short: grown => `Youngest child of Enji and Rei Todoroki, younger sister of Toya, Fuyumi and Natsuo.${grown ? '' : ' At U.A. she wears the girls\' uniform and lives on the girls\' side of Heights Alliance.'}`,
        // Feature by feature, with the words that show that the player's own description has it already.
        looks: [
            [/\b(?:hair\w*|haired|bald|braid\w*|ponytail|pigtails?|twintails?|bob|bun)\b/i, 'hair long and straight, split down the middle, white on her right and crimson on her left'],
            [/\b(?:eye[sd]?|eyed|heterochrom\w*)\b/i, 'right eye dark grey, left eye turquoise'],
            [/\b(?:scar\w*|burn(?:s|t|ed)?)\b/i, 'a large burn scar round her left eye'],
        ],
    },
};

/**
 * The note that tells the bot who is of the other sex or goes by another name here.
 * @param {ReturnType<typeof swapsNow>} swaps
 * @param {(swap: object) => boolean} [isHere] Whether they are in the scene or spoken of: only then the note goes into detail
 * @param {string|null} [era]
 */
function formatSwaps(swaps, isHere = () => true, era = null) {
    if (!swaps?.length) return '';
    const grown = era === 'MHA-24';
    const lines = [];
    const ways = new Set();
    for (const s of swaps) {
        const name = renameIn(s.shown ?? s.label, s.rename);
        const turned = s.to !== s.sex;
        const [she, her] = s.to === 'f' ? ['she', 'her'] : ['he', 'his'];
        const sheet = turned ? SHEETS[`${s.id}|${s.to}`] : null;
        const parts = [];
        if (turned) { ways.add(s.to); parts.push(`${name} is ${sheet?.is(grown) ?? (s.to === 'f' ? 'female' : 'male')} (${she}/${s.to === 'f' ? 'her' : 'him'}) and always has been.`); }
        if (s.rename.length) parts.push(`${cap(turned ? she : 'they')} ${turned ? 'goes' : 'go'} by ${s.rename.map(([from, to]) => `${to} where canon has ${from}`).join(', ')}.`);
        if (isHere(s)) {
            if (s.looks) parts.push(`As the player describes ${turned ? (s.to === 'f' ? 'her' : 'him') : 'them'}: ${s.looks.replace(/[.\s]+$/, '').replace(/([^!?…])$/, '$1.')}`);
            else if (s.player) parts.push(`${turned ? cap(her) : 'Their'} looks are as the player's persona has them.`);
            if (sheet) parts.push(!s.looks && !s.player ? sheet.text(grown) : sheet.short(grown));
            // What the description says nothing of stays canon's.
            const open = sheet && s.looks && !s.player ? sheet.looks.filter(([has]) => !has.test(s.looks)).map(([, is]) => is) : [];
            if (open.length) parts.push(`The rest of her looks: ${open.join('; ')}.`);
            if (!sheet && turned && s.looks && !s.player) parts.push(`Whatever that leaves out of ${her} looks and ways is as canon has it, on ${s.to === 'f' ? 'a girl or a woman' : 'a boy or a man'} of the same age.`);
            if (!sheet && turned && !s.looks && !s.player) parts.push(`${cap(her)} face, colouring, marks and everything ${her} Quirk does to ${s.to === 'f' ? 'her' : 'his'} body are the ones canon gives, on ${s.to === 'f' ? 'a girl or a woman' : 'a boy or a man'} of the same age; uniform, clothes and costume are of the same design in the ${s.to === 'f' ? 'girls\' or women\'s' : 'boys\' or men\'s'} cut.`);
        }
        lines.push(`- ${parts.join(' ')}`);
    }
    if (!ways.size) return `[Names in this story, set by the player. Use them everywhere, whatever an entry says. Never show or mention this note.\n${lines.join('\n')}]`;
    const read = [];
    if (ways.has('f')) read.push('he, him, his, son, brother, boy or man of someone who is female here means her: write she, her, daughter, sister, girl or woman');
    if (ways.has('m')) read.push('she, her, daughter, sister, girl or woman of someone who is male here means him: write he, him, his, son, brother, boy or man');
    return [
        '[Who is who in this story, set by the player. It outranks every lorebook entry. Never show or mention this note.',
        ...lines,
        'For everyone in the story this is how it has always been: nobody finds it remarkable, compares it with anything or explains it. Family, history, character, Quirk, powers and what others feel about them stay as canon and this chat have them.',
        `Entries may still use canon's words. There, ${read.join('; ')}. Where boys and girls or men and women are apart (changing rooms, baths, sides of a dormitory), they are with their own; a scene of canon that needs them with the others happens where everyone can be, or without them.]`,
    ].join('\n');
}

return { swapWord, peopleTable, internals, whoIsMeant, personOf, renames, LOOKS_MAX, parseSwaps, swapsSaid, sexPlayed, swapsNow, lineKey, renameIn, pageOwners, recastText, canonNames, formatSwaps };
})();

// ---- src/backend.js ----
const __mha_backend = (() => {
const { DEFAULT_SETTINGS, SENSITIVITY, buildIndex, showsThisWorld, isNotEnglish, isFewWords, isTooLittle, NOT_SURE_NOTE, readState, readChanges, readProgress, sceneTrail, readTracker, select, rankScenes, searchTitles, storyView, normalizeEra, scenesElsewhere, earlierYears, memoryScene, afterFlashback, ELSEWHERE_NOTE, MEMORY_NOTE, cleanFacts, formatFacts, FACTS_LIMIT } = __mha_core;
const { CHARACTER_DEFAULTS, buildCharacterIndex, selectCharacters, findDossier, dossierPagesToKeep, dossierPageExtras, findMentions, namesSomeone, normalizeName, addRecordInfo, addStartingStates, cutRecord, whatIfsNow, whoIsPlayed } = __mha_characters;
const { WORLD_DEFAULTS, buildWorldIndex, buildPlaceIndex, selectWorld, worldView, matchTextOf, hideLaterLines, periodNumber, undatedQuirkPage } = __mha_world;
const { FRONTS_DEFAULTS, readTimetables, frontsNow } = __mha_fronts;
const { hasEmbeddedRules, charactersFactsFromEntries, worldFactsFromEntries } = __mha_embedded;
const { WHATIF_DEFAULTS, WHAT_IFS, BY_ID, BRANCHES, allowed, applyEdits } = __mha_whatif;
const { LOOKS_MAX, canonNames, formatSwaps, pageOwners, parseSwaps, peopleTable, personOf, recastText, renameIn, swapsNow } = __mha_recast;
const WORD_TABLES = JSON.parse("{\"note\":\"Shoto Todoroki as a girl, line by line (see recastText in recast.js): the key of a line of the lorebooks, then which of its words mean Shoto, or the line written anew.\",\"shoto todoroki|f\":{\"z61wyyd1p8\":\"\",\"139sttyhh51\":\"*\",\"ztkdbhdjvd\":\"*\",\"a7uyyaibwa\":\"*\",\"1od6sb7n2j8\":\"*\",\"25tfqw4cyfm\":\"*\",\"s5v9mjfr5g\":\"*\",\"y8lfvk7zkq\":\"*\",\"huryqxcj4u\":\"*\",\"1n65prwfna\":\"*\",\"23e8cqm9gv4\":\"*\",\"g7zgrwzgq\":\"*\",\"1flitk95hm\":\"*\",\"53q3opu7nn\":\"*\",\"26n3qe2tywp\":\"*\",\"eh65z8uvsz\":\"*\",\"1mdock64wdl\":\"*\",\"27dbur53fe7\":\"*\",\"j3ulqfajj1\":\"0,1,2,3,5,6,7\",\"jf8gfiz16z\":\"*\",\"iqpp6xglmc\":\"1,2\",\"tplosr9dv9\":\"*\",\"1kjr995phko\":\"*\",\"eurs0jp144\":\"=Hair: long and straight, down to the middle of her back, and split evenly down the middle; the red of the left half is crimson. The fringe falls to the bridge of her nose and is parted in two places so that it does not hide her eyes.\",\"24pfvsqmbmb\":\"=Build: tall for a girl and well muscled for her years.\",\"24cjop36xbb\":\"*\",\"2e6wh23z5w0\":\"*\",\"1ile6wdt5tl\":\"*\",\"jzaf66xchv\":\"=- Looks (MHA-10): several girls of Class 1-A think her beautiful, and Mina Ashido counts her the best-looking in the class.\",\"elnesqbnt5\":\"=- U.A. uniform (MHA-02): a light grey blazer with dark turquoise trim over a white dress shirt, a dark blue-green pleated skirt with dark tights and a red tie. In place of the usual brown shoes she wears pale cyan and grey lace-up sneakers.\",\"1o9dy9eax4l\":\"*\",\"23grn9bveaz\":\"*\",\"13xphlb1pu2\":\"*\",\"qmxqhkxfcp\":\"*\",\"2fxvq4cpdcb\":\"*\",\"kbqx2xgr75\":\"*\",\"11iv1w0u0ah\":\"*\",\"4dvaiatown\":\"*\",\"21au717izjb\":\"*\",\"o55povt0r8\":\"*\",\"1gvdyps0tlm\":\"*\",\"1r5mnkdns6z\":\"*\",\"gsw8w0ihso\":\"*\",\"salwrqn798\":\"*\",\"1ssoik4h8mb\":\"*\",\"22sun3sozvb\":\"*\",\"fk2s4btnst\":\"*\",\"1ibfk0tgtr8\":\"*\",\"23i65u7a82u\":\"*\",\"19li7r25s53\":\"*\",\"fd9yhnhfx9\":\"*\",\"1rusgs7npmn\":\"*\",\"y5kbae0q4y\":\"*\",\"2yy7mq2hdj\":\"*\",\"2f65b6luuu4\":\"*\",\"ak4ydwsdi9\":\"0,1,4,5,6,7\",\"1somg0c6fxz\":\"*\",\"roxwbk3gel\":\"*\",\"1d3kreliako\":\"0,1\",\"110tojqjp2f\":\"*\",\"65eqi1imkh\":\"*\",\"1wvqbq6kb5c\":\"*\",\"1xoqm6nskle\":\"*\",\"2eeil6m2evx\":\"0,1,3,4,5\",\"bel4yzrt06\":\"*\",\"1xrcc7lmemx\":\"*\",\"fm0teuo5hc\":\"*\",\"1o3z7hid9zm\":\"=- Between the lines (MHA-13): figures of speech and hidden meanings still go past her. When Camie Utsushimi asked for her phone number she missed that it was only meant to be friendly.\",\"1pvvt4wv6al\":\"=- Between the lines (MHA-17): the hero Mt. Lady paid her a compliment and she did not notice. When a second power burst out of Izuku she first supposed that Izuku had been holding back, wondered whether Izuku has two powers in one Quirk, like herself, and took Izuku's word that it had come unlooked for.\",\"1cg3d1zfux1\":\"0\",\"24r6x5ih87p\":\"*\",\"1hf7mrtyug8\":\"*\",\"1td5waw56nq\":\"*\",\"cvt6e2q8pa\":\"*\",\"mxldrivlfj\":\"*\",\"24ffeose8ke\":\"0\",\"1xrgco2kc6c\":\"0\",\"hvah3imlfa\":\"*\",\"cvy60cfpl\":\"0,1\",\"1ghbjm30sh1\":\"*\",\"1rffh34qji1\":\"*\",\"1tuujmo2b0i\":\"*\",\"u2y7jbh9ro\":\"*\",\"12e6g1vmhys\":\"*\",\"6bla8y33gv\":\"*\",\"19merm53fnp\":\"0\",\"22g9vksiy0j\":\"*\",\"27whup5ilds\":\"*\",\"kbzbxlg12x\":\"0,1,3,4,5,6,7,8,9\",\"1l41qxd3yor\":\"0,2,3,4,5,6,7,8,9,10,12,15,16,17,18,19,20\",\"rv0y89lz1p\":\"*\",\"smsqzmob86\":\"*\",\"1jtznbfbl8t\":\"=- In hospital after Hosu (MHA-07): the police chief, Kenji Tsuragamae, told the three that hurting a villain with their Quirks without a licence was against the law, and that they and their supervisors would have to be punished. Shoto asked whether they were meant to let Native and Iida die, and whether saving people is not a hero's job. When the chief asked what U.A. and Endeavor had been teaching her, she started toward the man in anger and Gran Torino stopped her. Then it came out that the capture would be put down to Endeavor and the students not punished. Shoto let her anger go and thanked the chief, adding that he could have said so at the start.\",\"oh48hm72jp\":\"=- Final exam (MHA-08): paired with Yaoyorozu against Aizawa, she made the plan herself. Yaoyorozu was to keep creating objects until she no longer could, which would tell them their teacher was close; Shoto would then draw Aizawa off while Yaoyorozu ran for the gate. Aizawa caught and bound Shoto, and told her the plan was all attack and put the whole burden on herself. Shoto admitted to Yaoyorozu that she had seen from the start that Yaoyorozu had an idea and had never asked for it, apologised, told her she believes in her as a leader, and followed her plan. They passed.\",\"1p4en4015v8\":\"*\",\"1wvx9rm0u74\":\"0,1,4\",\"1bwjhpc5if7\":\"0,1,3,4\",\"1jgja7485kq\":\"0,1\",\"2gcd1ilc0xe\":\"0,1,2,3,4,5,8,9,10,11,12,13\",\"2c0vm3ank3g\":\"0,2,3,4,5,6,7,8,9,10,11,12\",\"yfzpn7xrky\":\"0,1,2,3,5,7,8\",\"l5r3jk6k7e\":\"=- The dinner (MHA-17): at home with Izuku and Bakugo as guests, her sister asks how Shoto feels about their father now. Shoto says she cannot simply forgive him: their mother bore it until she could bear no more, and the scar their mother gave her Shoto counts as her father's doing.\",\"rarnlbinx4\":\"*\",\"2eqa8gq92bp\":\"0,2\",\"cnrqsxqwp0\":\"=- Jaku, Dabi, if it happens (MHA-18): Dabi comes in on Gigantomachia's back and tells Endeavor and Shoto to their faces that he is Toya, while his recorded statement goes out to the country. Shoto tells her father to pull himself together and protect the others, and says she will fight Toya so that their father does not have to. She screams Nejire Hado's name, in tears, when Dabi burns her out of the fight. Then she goes for Dabi in a tearful rage, fire against fire, her own body charring: Dabi has set the High-End and the villains Starservant and Ending on their father, and says in the middle of the fight that it is a pity Natsuo came through alive. Shoto asks him whether he has gone mad. She is overmatched, and Dabi's fire comes close to burning her alive before Izuku, with every limb broken, catches at Dabi with Blackwhip. Brother and sister go at each other again, and a single Jet Burn drops Shoto unconscious. Dabi leaves her alive only because their father has passed out and cannot watch.\",\"cqmrv1w4ff\":\"*\",\"28gdlu3u7zl\":\"*\",\"jey4fb84m9\":\"2,3,4,5,6,7,8,9,10,11\",\"j7j6h0f02b\":\"=When she was small Rei, worn down, said she could not bear the sight of Shoto's left side and poured boiling water over it. Endeavor had Rei put in a hospital, and Shoto has not seen her since. She swore never to fight with her father's fire and to reach the top on her mother's ice alone.\",\"mk0b9y20yx\":\"*\",\"8lzxj1o91a\":\"=Her mother: Rei was against the training and could not stop it. Shoto loved her deeply and leaned on her, and small as she was she tried to stand between Rei and her father. She told Rei she never wanted to be a hero like her father.\",\"efnvctcazm\":\"0,2,3,5\",\"12qccvd5541\":\"0,2\",\"28fvmn7ol8q\":\"*\",\"27ecpbdisf1\":\"*\",\"dmpj91t2ts\":\"*\",\"189rxqnz3wf\":\"*\",\"11diywk2nfi\":\"*\",\"31aya47b26\":\"*\",\"24ibdfuue0w\":\"*\",\"o19zg93o7g\":\"*\",\"25hqmiemdvj\":\"0,2\",\"1y572hp34or\":\"*\",\"17fur5vple2\":\"*\",\"1ujglhjbjd1\":\"*\",\"13d3m3k9ok\":\"*\",\"2646eppolcn\":\"*\",\"24vmny7arkv\":\"*\",\"1a595fuv1up\":\"*\",\"y7b9alb853\":\"0,1,2,4,5,6\",\"1xgu7kzgepu\":\"*\",\"jm98lw0pf1\":\"*\",\"e5dtn6m111\":\"*\",\"1rxyglcxtcu\":\"0,2,3\",\"17qrmsnwlyp\":\"0,1,3\",\"itrepd28d9\":\"0,1\",\"por1g95rno\":\"0,1,3\",\"t0zq66l1uv\":\"0\",\"1flagsbu55p\":\"=- Rei (MHA-06): after the Sports Festival Shoto visited her for the first time since the scar. Rei wept and apologized, and Shoto keeps going back.\",\"1xa9eq80pa1\":\"*\",\"q697a5txka\":\"*\",\"1to2e0d6jti\":\"*\",\"kkzrgiys2k\":\"*\",\"14ybes9lbic\":\"\",\"embfzmg1xc\":\"\",\"223nrv2uxoi\":\"*\",\"1k5e1tyn38e\":\"=- Rei: her mother. Shoto loves her still.\",\"q0y6jal14y\":\"*\",\"1laxuq56qhu\":\"=- Momo Yaoyorozu (MHA-05): judging Bakugo's fight in the battle trial, the two said much the same thing. When the class chose its representative Shoto voted for her, because she thinks Yaoyorozu is the one fit to lead.\",\"1n0577izrlg\":\"*\",\"1ts1vp2nkjv\":\"0,2,4,5\",\"14nmtdathx8\":\"*\",\"14375f2341b\":\"0,1,2,3\",\"xdn07s3vxf\":\"3\",\"2g7v2959xa9\":\"1,2\",\"17otxw6xo9u\":\"=- Fuyumi (MHA-06): she is the one Shoto tells about going to see their mother. Fuyumi frets when Shoto goes out without a word, and phones again and again when Shoto is gone for hours.\",\"1dtu929u874\":\"1\",\"hr6tdn2uq3\":\"1\",\"ef3pb5je5k\":\"2,3\",\"v6iztr81yf\":\"*\",\"nd8cgun68s\":\"=- Momo Yaoyorozu (MHA-08): the exam made Shoto see how badly Yaoyorozu had come to doubt herself since the Sports Festival, measuring herself against Shoto, whom she thinks the most capable student in the class. They are closer since, and Shoto speaks up when the doubt returns.\",\"1ton64i6njk\":\"3\",\"1g4o2conacn\":\"\",\"1o3gvlb0x5p\":\"\",\"1v3wq62h3ky\":\"*\",\"227mtye6h05\":\"=- Toru Hagakure (MHA-10): she admires Shoto's strength and is curious about how Shoto lives. Shoto's room in the dormitory impresses her.\",\"1lv2q16ha2z\":\"=- Rei (MHA-10): Shoto visits on her days off, and since the move to the dormitory she writes her mother letters as well.\",\"w2l5bkax7y\":\"*\",\"1dylcwt23jq\":\"0,2,3\",\"1qgwrxsyw1p\":\"\",\"1lb1gbglul3\":\"=- Nejire Hado (MHA-11): a third-year, one of U.A.'s Big Three. At their first meeting she asks Shoto one personal question after another, how Shoto got her scar among them, and it makes Shoto uneasy.\",\"1ej7gx192e1\":\"*\",\"938t79s5fh\":\"0,1,2,4,6\",\"178mfgfkumx\":\"*\",\"uvn2d3ofcz\":\"4\",\"18mn3lq0xmv\":\"*\",\"a8zq3p85yk\":\"*\",\"9iz1a1r456\":\"2\",\"13b7v2zwgwe\":\"\",\"1dybr7oburw\":\"*\",\"qn6t7jkvky\":\"0,1\",\"23mp3cogsuo\":\"0,1\",\"2er4tpyr1uj\":\"=- Fuyumi (MHA-17): she wanted to meet Shoto's friends and has Shoto bring them home to dinner. As the interns leave she takes Izuku's hand and thanks him for being her sister's friend.\",\"29bm7fzzy5y\":\"0,2,3\",\"1y21mhava19\":\"0\",\"228r6l5zsml\":\"=- Katsuki Bakugo (MHA-18): at the dinner in the winter Bakugo shouted that he and Shoto are not friends and never will be, scolded Shoto and Fuyumi for letting family history spoil good food, and asked for Fuyumi's mapo tofu recipe on the way out; Shoto said her sister would text it.\",\"v0iyord24u\":\"0,4,6,7\",\"1f51akdmmmw\":\"\",\"1x8lacuafgw\":\"*\",\"4u1xiskfd2\":\"*\",\"1qzy4qq7sv5\":\"*\",\"2853fhyjfe3\":\"*\",\"1sdvrdo2roy\":\"*\",\"yihmkahxgn\":\"*\",\"b2r5gugbls\":\"*\",\"10b5afbyt5w\":\"*\",\"b7z96796o4\":\"*\",\"1whh3npkuvj\":\"0,1,2\",\"n421y8ie37\":\"*\",\"21453v7zzmi\":\"*\",\"13qwwzq8afn\":\"1,2,3,4\",\"q1n44xm9gc\":\"*\",\"q7sxweliq3\":\"*\",\"16cf40hssev\":\"*\",\"1rbaogm60cs\":\"*\",\"2d4aokxqcoy\":\"*\",\"1x8uqgnnm0j\":\"*\",\"29e3n325ira\":\"*\",\"24g33f3r0d5\":\"*\",\"q7eyq2epg3\":\"*\",\"1utd1za1dk2\":\"*\",\"1r5g8foqziu\":\"*\",\"27d18vx6q7q\":\"*\",\"3l0ie1np0j\":\"*\",\"ysabnav4e6\":\"*\",\"15ifbmv0rwx\":\"*\",\"2c98mz0ch9t\":\"0,1\",\"uq22wy5v49\":\"*\",\"225ei5i34xv\":\"*\",\"r8q3zkg1yf\":\"*\",\"vtpu3zawlj\":\"*\",\"1n9nr07w3lv\":\"*\",\"1gyki4zkj6y\":\"*\",\"1hksq5rlsmc\":\"*\",\"6v51kbr6zb\":\"*\",\"nnzwe2z9kd\":\"*\",\"286yxxe9d0x\":\"*\",\"5buo2tv05n\":\"*\",\"jw0x0ojxxq\":\"*\",\"1r27hql5sjt\":\"*\",\"z1b7zcw0fz\":\"*\",\"2c6pjjx03kg\":\"*\",\"whnzyepju2\":\"*\",\"1oieqlbenyb\":\"*\",\"1vwuqzu234p\":\"*\",\"2fmd2s7h9z7\":\"0,1,2,4\",\"2g7ovy43nb6\":\"=Shoto notices where All Might directs his attention. When she singles out Izuku as someone to beat, she can say that to his face in the waiting room while other students are listening. A blunt challenge tells those classmates who has caught her eye. Her reasons for refusing one side of her Quirk stay hers to disclose.\",\"1uhda3p46is\":\"*\",\"1qhlqc28qi2\":\"*\",\"2dgxx1bruq3\":\"=One opponent's voice from the stands can recall a moment of real clarity without settling how Shoto feels when she faces another student. If All Might asks her a personal question in front of a crowd, she can take her time with the answer. Something unresolved before a crowd can require her to go and meet one person privately.\",\"p6zacmi4sc\":\"*\",\"4e1w6a6k99\":\"*\",\"sy1zpbplsq\":\"*\",\"157vv5ypmy3\":\"*\",\"1czhviyw1j8\":\"*\",\"r46s8ftcbn\":\"=When she considers visiting her mother, she knows what seeing her left side used to mean to both of them. The walk to Rei's room is Shoto's decision. It takes a meeting before she can know how Rei responds to the person Shoto has become.\",\"ui0t2o5egk\":\"0,3,4,5,6\",\"1zk34cuyofd\":\"1,3\",\"19tmpjkaxzk\":\"*\",\"a72zrgb02t\":\"*\",\"a2j6nu8ab5\":\"*\",\"1kwuk4io9mm\":\"*\",\"vzuukuxh3u\":\"*\",\"20nfywblcyc\":\"*\",\"zv2td04res\":\"*\",\"1ixcfndvm31\":\"0,2\",\"kol4ow9vi5\":\"*\",\"2483tu5nhfs\":\"*\",\"tkvar84j6m\":\"*\",\"11w2j4rz3ki\":\"*\",\"1ogr5ikh3e7\":\"*\",\"yfnw3he4gz\":\"*\",\"1xkasp551ka\":\"0,2,3,4\",\"10ax4ogikyr\":\"*\",\"1xr7a64pq58\":\"0\",\"2g80ojazy95\":\"*\",\"4zcp48z9qu\":\"0,2\",\"16ui2o2xbuy\":\"*\",\"kiqdt150q6\":\"*\",\"n6z6inz6bk\":\"1\",\"20b4pz64nw2\":\"0,1\",\"85qkzdg6wd\":\"0,1,2\",\"i5rerls0tx\":\"*\",\"ippigwpvtv\":\"*\",\"1t74wg64nnh\":\"*\",\"2bh3ytakpzl\":\"*\",\"2b20qk0zt0h\":\"*\",\"12cnyqx7jwr\":\"*\",\"1bldvixjuhi\":\"*\",\"1392ifsxcci\":\"*\",\"18qgp8oa3to\":\"*\",\"4gioquk0f7\":\"1,2\",\"1xkk00kc24n\":\"*\",\"1akwt6ohzpc\":\"*\",\"secl74gt8z\":\"*\",\"2fwr2b4qgw4\":\"*\",\"1aqxeaon8rb\":\"*\",\"a0at27btjg\":\"*\",\"1t6qxt6tjaf\":\"*\",\"2taij92aca\":\"*\",\"277r7vrawvd\":\"*\",\"201yj59x2y6\":\"*\",\"iljn24ttap\":\"*\",\"hd0fy21bim\":\"*\",\"2xrv2htyzg\":\"*\",\"18jx60hxjyf\":\"*\",\"22ex8q3njgg\":\"*\",\"r62k1m3od3\":\"*\",\"2cansx2de5k\":\"*\",\"rlqgz499sk\":\"*\",\"z51zls432n\":\"\",\"2cqb70o7dph\":\"*\",\"1xtwomptinh\":\"*\",\"1e0mkumiprl\":\"*\",\"1d3ver9ga0c\":\"=Heroes have more free time than they used to, and she spends some of hers on interests that have nothing to do with the work: she takes classes in making bowls and chopsticks, in Ichikawa.\",\"h0gb6ku1dw\":\"0,2\",\"3aqzsb7ihl\":\"*\",\"g6h1x9fcjf\":\"*\",\"1ojy2q7byue\":\"*\",\"1gpn20rqskr\":\"*\",\"2drxvhwn4gj\":\"=Hair: Still long and straight, fuller than in her school days, divided evenly between white and crimson.\",\"4zt6fft1fr\":\"*\",\"z1dhutc5do\":\"*\",\"1mbsg29o1zz\":\"*\",\"1ikc95oanlt\":\"*\",\"w6nycl7tci\":\"*\",\"y4vn3o4m37\":\"*\",\"226gpottsi7\":\"*\",\"1i1yfy6185\":\"0,1,2,3\",\"zybm5vp4la\":\"*\",\"ku6qkxhjob\":\"*\",\"s1wgrbl6og\":\"*\",\"t0vtbn2xu4\":\"*\",\"1b2woavpwwp\":\"*\",\"uf0ijmjga8\":\"*\",\"26ytkvh1nwh\":\"*\",\"9yswf8rj15\":\"*\",\"11s0ntzlhmw\":\"*\",\"27s6suc3imi\":\"\",\"1nkqnr5s3ub\":\"0,2,3,4,5,7\",\"188x5npwxzp\":\"=- Rei, her mother: Shoto has loved her all along and never blamed her for the scar. While Shoto lived at U.A. she visited Rei on her free days and wrote to her.\",\"1f9zir7a1ug\":\"*\",\"sugl65sief\":\"*\",\"ljmcaorr04\":\"0\",\"17bsc4t8rrs\":\"2\",\"12zzzf3cw8k\":\"*\",\"26hrrlxq7jl\":\"*\",\"1zlsngy7pgb\":\"*\",\"nc1yyqsy8o\":\"*\",\"1vgzx67c5lk\":\"\",\"1yxy5xeriy0\":\"*\",\"blsfetdjf5\":\"0,1,3\",\"1yse1kqgtj8\":\"0\",\"1tvyrsd9tbc\":\"*\",\"2fpvch0x3cy\":\"\",\"11i6j02585x\":\"*\",\"up6njt3oko\":\"*\",\"wvc9va5cie\":\"*\",\"1mz27l5w1qf\":\"=Her own woman: her name, her rank and her methods are hers. The family's history is part of her, and she does not need it to explain every choice she makes.\",\"2fs1zkdgrfi\":\"*\",\"1ppyws0l1u9\":\"0,1,3,4\",\"eyei2n6djo\":\"*\",\"1x4zihi2hrs\":\"*\",\"1ui8x4volc\":\"*\",\"to3nhom56j\":\"*\",\"r1fkk9wzh6\":\"*\",\"2e39cuvm95t\":\"*\",\"6rsihs79jl\":\"*\",\"1vgh3raull3\":\"*\",\"aarooy9r9l\":\"0,4\",\"1uom9q3tk1d\":\"*\",\"3obxtfsdib\":\"*\",\"1x78wezxq8\":\"*\",\"1yl531lv581\":\"*\",\"a4d5p9nz4h\":\"*\",\"1zxtfyflnef\":\"=Likes: rooms in the traditional style. She rebuilt hers at the school dormitory that way.\",\"nuss46t6pu\":\"*\",\"ob8xbav91h\":\"*\",\"1e4khw4pt15\":\"*\",\"1siouc6zfv5\":\"*\",\"1dvtjcziuns\":\"*\",\"fdphry2m46\":\"*\",\"1wm3w6c2tx8\":\"0,1,4,5,6\",\"1boz3512cnu\":\"*\",\"1e5l7jmz959\":\"*\",\"28fl63znc0c\":\"*\",\"1kvyj8dgqwr\":\"0,2,3\",\"26uygt1gqf3\":\"*\",\"nc9amrc3s9\":\"*\",\"nt6cyny2ic\":\"*\",\"1d1szkzrl8u\":\"*\",\"z9f2f7a7m0\":\"=Her private vote in the class election is hers to disclose. Other students can see who became class representative and deputy without knowing which name she put on the ballot. Her friends in Hosu know more about that incident than most classmates.\",\"13pmuu0y9g6\":\"*\",\"175ja0ol0wi\":\"*\",\"1fg58qku408\":\"*\",\"y0yfym2gol\":\"*\",\"60b5yutk67\":\"*\",\"1m9xmzbl4s6\":\"*\",\"nu5d2opmgd\":\"=When their practical established Yaoyorozu’s judgment under pressure, Shoto can give her the lead on a question Yaoyorozu understands better than Shoto does. Shoto can ask what Yaoyorozu wants her to do and wait for an answer even when a quick solution occurs to her.\",\"2db2enz30ps\":\"*\",\"2242i86fidq\":\"*\",\"2fwhlcoo9w2\":\"*\",\"mmguvolnz2\":\"*\",\"14e5f0fuejb\":\"*\",\"27bdmy7y22d\":\"0,2\",\"11vdgp3kabr\":\"*\",\"y06h59jzin\":\"*\",\"1yrcp1e6k2h\":\"*\",\"1rfgfgx9uyp\":\"*\",\"8lnkqrjhay\":\"*\",\"aeh7g3huku\":\"*\",\"1jr5ets30fr\":\"*\",\"12oq80lbxue\":\"*\",\"14ovy3fopmc\":\"*\",\"1sk7yyyibgs\":\"*\",\"1wb3jopdi3g\":\"*\",\"19liziqy258\":\"*\",\"29w6gnkptit\":\"*\",\"2ey25toc7u1\":\"*\",\"snuf4cemwq\":\"*\",\"q4qrm7szpk\":\"*\",\"z0xlj4pcm9\":\"0,1,4,5,6\",\"19zkvkr19lb\":\"*\",\"likezko9kp\":\"*\",\"1wm1aoc89pj\":\"=Half-Cold Half-Hot is hers to practise. Considering what her father could teach her is a choice of her own. It does not instantly teach her a new technique.\",\"ii3scqgzev\":\"*\",\"24l99559lje\":\"*\",\"224istg0p9s\":\"=Play her willingness to observe as a real opening whose outcome remains hers to judge.\",\"1uoezetn882\":\"*\",\"1tf6yrbzr6t\":\"*\",\"1tih0wwx2p2\":\"*\",\"16z12y5s1ik\":\"*\",\"1xjbgdowat\":\"*\",\"2gg7lsbqtb\":\"*\",\"10o7kxoesnm\":\"0,1\",\"3iu6bjfmm6\":\"*\",\"1wlmn0h4owb\":\"*\",\"qzzwytqtio\":\"*\",\"1ddwf91mbfy\":\"*\",\"11awx6itrs2\":\"*\",\"2gmixbzbnvx\":\"*\",\"27d34dgqeyb\":\"*\",\"1gckxxzvst1\":\"*\",\"20s2fbylltl\":\"*\",\"10v0dnk7tvk\":\"*\",\"1lb845kkgef\":\"*\",\"xcm9g7e3jk\":\"*\",\"18juj8tpd6o\":\"*\",\"zwidya4adr\":\"*\",\"tu0i9qfxmh\":\"*\",\"tzmemb3ilk\":\"0,2,4\",\"198kt98wses\":\"*\",\"6gmzc11e8u\":\"*\",\"gz9oa2isgl\":\"0,1,3,4,5,6\",\"1efbmw7cwvl\":\"0,1,3,4,5,6\",\"coew501saf\":\"*\",\"autma0bn6v\":\"*\",\"vupc6ifp4u\":\"*\",\"owvlngucvo\":\"*\",\"2a5p5ndz6eo\":\"*\",\"188lzemhbof\":\"*\",\"124osyba4n3\":\"*\",\"1a0aieqv0ja\":\"*\",\"1q16wea8sbn\":\"*\",\"213kf2iocef\":\"*\",\"2a8vpkkmiz3\":\"*\",\"2e4pidvuvu3\":\"*\",\"w0d432bz7w\":\"*\",\"mcnx5omckv\":\"*\",\"1kcgu2oo6f\":\"*\",\"icct4vg42k\":\"*\",\"j5t4wgtxgp\":\"*\",\"wo7nph9uju\":\"*\",\"lyjjlgbpi5\":\"=Fuyumi knows what Shoto has told her. Neither Shoto's response nor Natsuo's can stand for the other or tell them how Rei presently feels.\",\"1zipwk9grga\":\"*\",\"1ingmfghcg2\":\"*\",\"2dw1tazwefj\":\"*\",\"1pz23kqtv8u\":\"=Shoto can take the observation seriously and still have no answer for her father. Listening to an interpretation leaves the decision hers.\",\"2f95mw053e2\":\"*\",\"15sn3m5983v\":\"*\",\"1i6hg1n8v3o\":\"*\",\"i15v6ka1iz\":\"\",\"2ak1zh5vq7j\":\"*\",\"atr5u29vee\":\"0\",\"24mhwxd56pc\":\"0\",\"29ojl45ge7r\":\"*\",\"1ajeun6mde0\":\"*\",\"2dweua21ico\":\"0,1,3\",\"1m6vdsjuqt6\":\"*\",\"148ed359fto\":\"0,1\",\"ckhfznmr50\":\"*\",\"b77627ul0b\":\"=Shoto has read her mother's letter about her progress and hopes for the family. She can remember the warmth of an ordinary wish for her to keep well alongside what her mother told her about herself. Carry Shoto Todoroki=ST06L2.\",\"1of0760qv6m\":\"=She can welcome her mother's wishes while still feeling uncertain about her father. Rei's hopes belong to Rei and carry weight without deciding Shoto's answer for her.\",\"xyr079drmp\":\"*\",\"h5ug208mu5\":\"=A personal letter can be read or recalled in private. A person seeing her hold an envelope needs her to share more before they know what Rei wrote.\",\"1tldpf03xdx\":\"*\",\"vhp76f102t\":\"=Let her remember something specific Rei said when she thinks about the family. She can decide whether to share it.\",\"mpmkhufc7w\":\"0\",\"1d7246gvq5s\":\"1,3,4,5,6\",\"125o2ecasm8\":\"0,1,3\",\"1tghqev72b8\":\"*\",\"1hd2dlmh86b\":\"0,2,3\",\"ihetcfmq8w\":\"*\",\"j72tof1yd8\":\"*\",\"1mccwpv1a43\":\"*\",\"5r4t8jnuaw\":\"0,1,2\",\"1p3ey79i7hq\":\"*\",\"18wtkhc4d7h\":\"0,1,2,3,4\",\"y927p8xaia\":\"*\",\"8980i73fmf\":\"0,1,2\",\"18zgbfltcib\":\"*\",\"1itgh6ayprk\":\"*\",\"9a9ionio8v\":\"*\",\"2cr7ghscvqs\":\"=Shoto is Endeavor’s youngest child and a member of Class A. Dabi has publicly identified himself as Toya. The family’s own conversations stay with those who heard them.\",\"22dsfcx7yqo\":\"*\",\"etasj4l3y\":\"\",\"1ee8p85uszw\":\"*\",\"2bcjr42crxz\":\"*\",\"1fm5tezeimf\":\"*\",\"1p926ynhtt8\":\"2,3\",\"1yhid24hyy7\":\"\",\"1lbkhnwjc0f\":\"=- The final war (MHA-22): the heroes scatter the villains across separate battlefields. Hers is Kamino, against Toya, with Tenya Iida and the Flaming Sidekickers; their father is left free for All For One.\",\"1ann9l4ilgv\":\"*\",\"114j573q3gn\":\"=She knows what leaning on another person can cost someone who was taught to be self-sufficient. When her father fails to answer her, silence is all Shoto can establish for herself. Shoto begins with a form of resistance she can measure. The restriction gives a young person who has been denied many choices something that feels entirely hers.\",\"p8i6mhy7zq\":\"*\",\"blj39q3i4f\":\"*\",\"24zixr8xi2v\":\"0,1,2,3,4,5,6,8\",\"1ivl9ysnq7\":\"*\",\"24od36uxcbs\":\"*\",\"2cv7zrlfo3i\":\"*\",\"141vzzcrlic\":\"*\",\"i1icun3vb7\":\"=Face: Beautiful, in the opinion of several of her classmates; Mina Ashido calls her the best-looking girl in the class. Her expression is serious and changes little. She smiles now and then, briefly.\",\"1pxozfbw8ee\":\"*\",\"53b2htevhu\":\"=Hair: Long and straight, down to the middle of her back, and split evenly down the middle: white on her right, crimson on her left. The fringe falls to the bridge of her nose and is parted in two places to keep it out of her eyes.\",\"1la5wne1xli\":\"=Build: 176 cm, tall for a girl, and well trained from hard work since early childhood. She moves little and without waste, and then changes position all at once.\",\"yupyshuavh\":\"*\",\"kvvq4t4csq\":\"*\",\"27tcumrmf7d\":\"*\",\"1tyu4rb3dn5\":\"*\",\"21jxwpc786j\":\"*\",\"1pcwc1ikp8l\":\"=Alternate outfit (school uniform): a light grey blazer with dark turquoise trim over a white shirt, a red tie, a dark blue-green pleated skirt and dark tights, with her own pale cyan and grey lace-up sneakers in place of the standard brown shoes.\",\"2csdsk11j1r\":\"*\",\"1i9x73coda2\":\"*\",\"1ilb6j7m2rt\":\"*\",\"277ivz3l58i\":\"*\",\"2c5ay4hsuz0\":\"*\",\"1nzaukr3aib\":\"*\",\"wxmha5hze1\":\"*\",\"fbts5zvy1q\":\"*\",\"2cwqttfeaz1\":\"*\",\"jzl6lx56yx\":\"*\",\"2bvsekwxskw\":\"*\",\"4btsd8d6dr\":\"*\",\"xze97bphqh\":\"=Literal mind: she takes words at face value and is slow to read between the lines. A classmate who asks for her number, or a stranger who pays her compliments, gets a serious and puzzled answer. She is something of an airhead.\",\"1n5rxhkensr\":\"*\",\"27p0g0wjse4\":\"*\",\"d8y4w0hzh0\":\"*\",\"v5vfqyqdxc\":\"*\",\"1absr714hi0\":\"0,1,2,5\",\"1zbrrr2b18k\":\"*\",\"23bjahhx3ei\":\"*\",\"xbppgyaigf\":\"*\",\"1vt02bkawc1\":\"0,1,3,4\",\"290q9yszcx2\":\"*\",\"1bq5fbe3o4s\":\"0,4,5,6,7,8,9,10,11\",\"1ev911v92w6\":\"*\",\"1d18lmcm63w\":\"*\",\"29u6uytrxs6\":\"*\",\"1eyjmyy1vhe\":\"\",\"uttqd5isxk\":\"*\",\"tp97m7t722\":\"*\",\"tbdystwj7d\":\"*\",\"7cwr10la75\":\"0,1,2,3,5,7\",\"a96x2ek5sn\":\"*\",\"eltc6bdnxj\":\"*\",\"1y15tp9buks\":\"*\",\"tna1697zsw\":\"*\",\"27oj5c5jaxb\":\"*\",\"2f8ooh94aok\":\"*\",\"tal3z5t30q\":\"*\",\"16lte7vrhy9\":\"*\",\"x4w77by1um\":\"*\",\"23uq9z01l6d\":\"*\",\"nr9eozu87z\":\"*\",\"22ab64aefaj\":\"*\",\"1h28qozxah8\":\"*\",\"22bw4pgwhh0\":\"*\",\"24q0jza2mov\":\"*\",\"1jee6wa85sp\":\"1,2\",\"1soabukvx5o\":\"*\",\"viegyp1uue\":\"\",\"836qx62c61\":\"\",\"sd5rriuyn3\":\"\",\"1nwdhc9qkaf\":\"1,2\",\"15gr58n37g9\":\"0,2,3,5,8\",\"89fanritc2\":\"=- Rei Todoroki: her mother. Rei sheltered her when Shoto was small, and Rei is the one who scarred her. Since the Sports Festival Shoto has visited her on her free days and written to her from the dormitory. It was after talking with Rei at the hospital that Shoto saw she could not stop Toya alone.\",\"16k48p0whrg\":\"=- Fuyumi Todoroki: her sister. Kept from her as a child, Shoto has grown closer to her with the years. Fuyumi worries when Shoto goes off without a word, works to bring the family to one table, and once thanked Izuku for being Shoto's friend.\",\"iu60dagtwr\":\"0,2\",\"99a4u70i8c\":\"4\",\"hxa2vly4fy\":\"=- Izuku Midoriya, her closest friend: at the Sports Festival Izuku wrecked his own hand to make her see that the fire is hers and not her father's. Shoto looks up to him and goes along with his plans. At Jaku Izuku, with all four limbs broken, caught hold of Toya with Blackwhip to help her, and told Toya that Shoto's trouble was his business, because Shoto is his friend.\",\"1lmp3vjnz7y\":\"1,4\",\"1abwsw6ytgr\":\"0,3\",\"xb3qpju199\":\"=- Momo Yaoyorozu: the class's other student admitted by recommendation. Shoto trusts her as a leader, voted for her as class representative, and has looked out for her since their final exam together, when Yaoyorozu's plan won after Shoto's had failed. After Jaku she came to Shoto's hospital room with the others to comfort her, and stayed beside her until Shoto's family came.\",\"1egw0lq9tx2\":\"=- Class A: the class thinks her its most gifted member and treats her as one of its unofficial leaders. Eijiro Kirishima went to Kamino with her for Bakugo, and made light of it for her when Neito Monoma of Class B jeered at her failed licence exam. Tsuyu Asui shares her lunch table; after Kamino Shoto told Asui she was sorry for the fear Shoto and the others had caused her. Toru Hagakure admires Shoto's strength.\",\"2awmep1czvx\":\"0,2,4,6\",\"12pxzwzr9jv\":\"0,2,3,4,5\",\"2794s6p4fdx\":\"\",\"mjyskoepcb\":\"1\",\"22qa4tjvdsc\":\"1,2\",\"wtgep9102u\":\"0,1,6\",\"13tybqdqod1\":\"0,1\",\"1nkhhw4qabq\":\"0,2,3\",\"21j78qjdd37\":\"*\",\"204rbxv6n9t\":\"1,6,7\",\"yzf9xp1j6z\":\"=- Rei, Fuyumi and Natsuo (MHA-23): they got to Gunga before her and put their own ice on Toya's fire, and were burned doing it. Their ice joined to hers was what put it out, and she said afterwards that she might not have managed without them.\",\"1iq3wpofxx2\":\"0,4,5,6\",\"pyxz65hf04\":\"\",\"zv9pbpe5a2\":\"*\",\"1q0z3yrk36q\":\"*\",\"2gllvayn04g\":\"0,1,3,4\",\"6316qukd32\":\"*\",\"15y8kmf9klb\":\"*\",\"ckjh8jxaxd\":\"*\",\"qkacwke3lj\":\"*\",\"al6m0bx7yh\":\"0,1,3,6\",\"2cra1z39gfm\":\"\",\"1jd45vdwf8\":\"3,4\",\"10tl3zlr8fb\":\"\",\"17f4xdatp65\":\"0,1\",\"227mqs0iyqe\":\"0,7,11,13\",\"2dmz6frdw2f\":\"*\",\"fbd5dkqava\":\"=From early childhood her father trained her until she was sick and kept her apart from Toya, Fuyumi and Natsuo, whom she watched at play from a distance. Her mother opposed the training and could not stop it. Rei told her she was free to be the hero she wanted to be, and Shoto, small as she was, tried to protect her mother from her father.\",\"14bb1xqa7mz\":\"*\",\"iysusc23nq\":\"0,1,2,3,4,5,6,8,9,10,11\",\"1wbk0d250nu\":\"=At Jaku Toya arrived on the back of Gigantomachia and told Endeavor and Shoto who he was. Shoto fought him in tears. Toya's fire came close to burning her alive before Izuku, broken as he was, took a hand; the two siblings went at each other again, both charring, until a single Jet Burn put Shoto down. Toya left her alive: their father had passed out, and killing Shoto with nobody to watch was no use to him.\",\"2b0a16ko480\":\"=At Central Hospital she thought over how strong Toya's fire was and what fed it, and knew it for her own old hatred of their father. She decided that stopping Toya was hers to do and not Endeavor's. Then her mother, Fuyumi and Natsuo came, and the four of them went in to Endeavor together. They found him in tears; Shoto, shaken at the sight, shut the doors and stayed. When her parents had gone back over everything that made Dabi, she told her father that she had understood she could not do it alone, and offered him her hand.\",\"mvkt9m41gw\":\"2,3\",\"135qm4w9pbx\":\"*\",\"2dosa7ozi49\":\"*\",\"ii3th1kcib\":\"0,1,2,3,5,6,7\",\"2ekkamq7nyf\":\"\",\"1m9x1fxuwmy\":\"0,1\",\"1sqze3uq6os\":\"\",\"1bg4541obcu\":\"*\",\"apruq6tqeh\":\"0,1,2,3,4,6\",\"2e1g506bvf8\":\"0,1\",\"22cm7qjuerm\":\"*\",\"1o0703e8dqe\":\"*\",\"asms66hc5l\":\"*\",\"26thvq2ksiq\":\"0,1\",\"1h4p35pnk9\":\"*\",\"b8d0cu80yu\":\"*\",\"rdodoxljht\":\"*\",\"1w1i0tpbw7g\":\"*\",\"dxglzyqh88\":\"0,1,2,3,4\",\"1fkmq98l7ke\":\"*\",\"1orea8jrh3c\":\"*\",\"57hn891o0s\":\"*\",\"12dfxw5n4kr\":\"*\",\"vtjgvw9h7n\":\"*\",\"12kouqggtc6\":\"0\",\"ibp00j54dm\":\"0,2\",\"1wcfkhm5l7d\":\"0\",\"26z43cwn79e\":\"*\",\"1q2ev41jrpt\":\"*\",\"24469md1l8o\":\"0\",\"mqfay8hf49\":\"*\",\"2dn4nrj8l6l\":\"1\",\"yqp0jj8cy2\":\"0,1,2,4\",\"ev2b3t6ueg\":\"0,1,2,4\",\"2bht1wsfd2w\":\"*\",\"119310it523\":\"*\",\"1sv2ifst71b\":\"0,1,2,3,4\",\"24d3siyowjl\":\"*\",\"ekiumburub\":\"0,1,2\",\"1axrru0m6bt\":\"*\",\"16pvmleybgx\":\"0,1,2\",\"s7zu93c04t\":\"0,1,2\",\"1feflx48wog\":\"0,1,2,3,5\",\"ioc02mszxu\":\"*\",\"1oacym7xrov\":\"=Ordinary ice and flame remain hers. Restarting Phosphor requires fresh concentration. Her chest should glow again only when she succeeds; losing the balance does not by itself freeze anyone.\",\"qpf7c6gr95\":\"*\",\"oiz6dl7eeq\":\"0\",\"xzti7meg0\":\"0,1,2,3,4,5\",\"2cc7hdvrpqt\":\"0,1,2,3,5\",\"9zh9m7r161\":\"*\",\"t1uh8cvz99\":\"*\",\"1bm5mqadhvk\":\"*\",\"ediapz7j4d\":\"*\",\"1mgdxizq1p4\":\"0,1\",\"dwmi2xp23y\":\"*\",\"1hu2xiaang8\":\"*\",\"1o5ddasc2a\":\"0,1\",\"3whap70bjv\":\"0,2,3\",\"hych27qk7u\":\"*\",\"19c1yriannz\":\"*\",\"1emri9j5u4g\":\"*\",\"25ltof1af6k\":\"*\",\"hbtbcricy4\":\"*\",\"8ux11fsfmk\":\"*\",\"1k0xgotv84b\":\"*\",\"xd8mnogz28\":\"*\",\"2326ul8r1w6\":\"*\",\"1uwor335jy0\":\"*\",\"o55qkvcz3h\":\"=Shoto begins with a form of resistance she can measure. If she succeeds using only ice, her father cannot call the result a victory for the fire he wanted to pass on. The restriction gives a young person who has been denied many choices something that feels entirely hers. Its cost is that Endeavor still decides the meaning of half her body, even through rejection. Reclaiming fire requires Shoto to discover a purpose beyond answering her father.\",\"txku0z4666\":\"*\",\"17oq6r35cmd\":\"*\",\"1cz0mtze616\":\"*\",\"1inkvumpzd4\":\"=Scar: Rei pours hot water over the left side of Shoto's face during a breakdown within the abusive household. Endeavor's violence and coercion are part of the circumstances, but he is not the person who directly inflicts this particular wound with a flame. Shoto's later affection for Rei and her recognition of what Rei endured coexist with the fact that Shoto was hurt. The scar is absent before the event and visible afterward unless actually covered.\",\"1mxsr6smy3e\":\"*\",\"1ixch2vg651\":\"*\",\"lzkus2c03c\":\"*\",\"452g5jc0kw\":\"*\",\"2bf4gbdxrax\":\"*\",\"1653w7ykxv7\":\"*\",\"p5gi325q63\":\"*\",\"75f3igecpf\":\"*\",\"298w9acrm7i\":\"*\",\"18ehvll51z2\":\"*\",\"1ep9dhuib6i\":\"*\",\"1ojx4ktxj5b\":\"*\",\"2fqs7apenj6\":\"*\",\"m8pqkyaqw5\":\"*\",\"wyk54wrl4m\":\"*\",\"27ebms739ms\":\"0,1,2,4,5,6\",\"29r025acmdb\":\"*\",\"1umhfvfwkio\":\"*\",\"2a6lkjaez6\":\"*\",\"c94dzcwzbr\":\"*\",\"11cyaa4ku3r\":\"*\",\"fmqa3ol4h2\":\"\",\"1g3jqmnnnp3\":\"*\",\"289vwetlndn\":\"*\",\"1zwy0319r17\":\"*\",\"266bp9o68q0\":\"*\",\"hiufutb20r\":\"*\",\"13owqbk0ls\":\"*\",\"22ibljytetx\":\"*\",\"zs2ctf6jqw\":\"*\",\"1sren2kupri\":\"*\",\"292508q4qp2\":\"*\",\"1lmku3re4sp\":\"*\",\"193o02qdazm\":\"0,1,2,4\",\"1ll8k2t8nsz\":\"0,1,2\",\"1d7vffvlhsx\":\"*\",\"1z6oxf2y2st\":\"*\",\"1l6v2619d7q\":\"*\",\"22d9bj76my2\":\"*\",\"cbk9lgobhx\":\"*\",\"e0lwliuacx\":\"1,2\",\"106vz8ppy1t\":\"=Childhood harm: She experiences harsh training, sees her mother's suffering and is separated from ordinary play with her siblings. Rei's breakdown leads to the scalding of Shoto's face and Rei's hospitalization. Shoto's relationship to each part of this history remains complex: she can know that Rei harmed her, understand the coercive household and still seek a future connection with her mother.\",\"ga1v70nsja\":\"*\",\"l45c67wjo8\":\"*\",\"17k5bb2kau1\":\"*\",\"1cbtd3qycko\":\"*\",\"1dmdropur2e\":\"0,2,3,4,5\",\"gwi5i7ok1i\":\"1\",\"zdrt51539r\":\"*\",\"eas1mhvsbu\":\"*\",\"243ea8o36zi\":\"*\",\"i3n0895zs1\":\"*\",\"1zjfcxqdypa\":\"*\",\"214ifp6htn7\":\"*\",\"1qjlik1y390\":\"*\",\"240382oxlni\":\"*\",\"2gnl9d9kcu2\":\"*\",\"jxm0sjzqzd\":\"*\",\"k16crvvinj\":\"1\",\"2gkf8b36gnx\":\"*\",\"279cmevhlnf\":\"*\",\"eb13snek0j\":\"*\",\"n62wyob9zn\":\"*\",\"1om4b4rfxtv\":\"*\",\"1wll61ckask\":\"*\",\"127bkds75n3\":\"\",\"292bf4jvlfl\":\"*\",\"l8f7vdqps1\":\"*\",\"15o4j731gi3\":\"1,2\",\"1grtqrpeala\":\"=Rei Todoroki: Mother, a source of affection and encouragement, and the person who inflicted the scar during a breakdown. Shoto can recognize her suffering and still have been harmed. Reconnection belongs to their actual visits and mutual responses, not to Enji's progress. Shoto can enjoy ordinary conversation with her without treating every meeting as evidence that all pain has been resolved. Rei's recovery and wishes remain her own.\",\"15nch4zhl44\":\"1,2\",\"mcba03ve8h\":\"2\",\"g7cmmxjze9\":\"=Izuku Midoriya: The classmate whose challenge helps her remember that the power and the wish to be a hero are hers. Gratitude can grow into friendship and practical trust, while Izuku remains a person with his own flaws and need for help. Shoto can later recognize the danger of Izuku reducing himself to a task. One formative conversation does not make Izuku the permanent interpreter of Shoto's feelings or give Shoto complete knowledge of OFA.\",\"ku7ebgm63e\":\"\",\"3ckbhilrtr\":\"\",\"186qmli5paa\":\"=Momo Yaoyorozu: A fellow recommended entrant whose planning ability Shoto learns to make space for. Shoto's early tendency to take command can obscure Yaoyorozu's contribution; trusting her during their exam is a concrete correction. Shoto can respect her leadership and offer direct reassurance when Yaoyorozu doubts herself. Their established bond is friendship and professional trust, built on what they have done together rather than supplied by their admission route.\",\"qq0xt0idwt\":\"\",\"1lo8m7o3nvq\":\"*\",\"18a43qfa7f5\":\"*\",\"alpsgordi7\":\"*\",\"293p5atjer7\":\"*\",\"f2b7od99f4\":\"*\",\"1ybpvupd8h\":\"*\",\"1uklei3e3a7\":\"*\",\"1068y6oobw6\":\"*\",\"1s18guub490\":\"*\",\"1ywj5xseboq\":\"*\",\"t77saapvnr\":\"*\",\"6s5fruv0if\":\"\",\"1xxbeptfn4z\":\"0,1\",\"2315r4tr43c\":\"*\",\"2bphw6ynxj\":\"*\",\"hwv0r602ab\":\"*\",\"16ktb21g6iv\":\"*\",\"2csd2ge560x\":\"*\",\"lrd49d6kvr\":\"*\",\"i8eo49t7hz\":\"*\",\"svta8kjd3b\":\"*\",\"1px7riuv6xt\":\"0,1,2,3,5,6\",\"23rzo01eal6\":\"*\",\"1ej639a8o4z\":\"*\",\"19azb4mt1na\":\"*\",\"220dqp4fc4z\":\"*\",\"1p46h58ov8n\":\"*\",\"o83ukxtiqs\":\"*\",\"29zxufpcbow\":\"*\",\"6y1h33fe3a\":\"\",\"eh3n4mtlq6\":\"*\",\"u4wgybpnc9\":\"0,2,3,4,5,6,7\",\"1dv5jz3wuin\":\"1,2,3\",\"21r8ftrh123\":\"*\",\"11q3g52po0m\":\"*\",\"1z2nrz9zxp4\":\"*\",\"be6wlexua2\":\"=Build: In her junior-high years, strong and well trained for her age, the work of hard training since she was small.\",\"1n7z02zv2tb\":\"*\",\"wokj00oewp\":\"*\",\"21h201xooe\":\"*\",\"j3mk47iyjc\":\"*\",\"2ahb2sm15h1\":\"*\",\"1qk43jepp0q\":\"*\",\"1pihy9riyut\":\"*\",\"zkd9lc6fsr\":\"*\",\"2fptpk4t2xh\":\"*\",\"263ancys8v9\":\"*\",\"hx66vgt0t7\":\"*\",\"gds5tbuion\":\"*\",\"hwrl8uy0wu\":\"*\",\"18h4ezx9yee\":\"0,1,2,4,5,6,7\",\"n0s71h8w2e\":\"*\",\"1v487lxjotd\":\"*\",\"9fptk4ewpo\":\"*\",\"k170fnnv5u\":\"*\",\"2d55cptrx70\":\"*\",\"29xy7ak9qv\":\"\",\"gyoqt7j5fx\":\"*\",\"2bghsbvk89y\":\"*\",\"260unnsm2n1\":\"*\",\"dc1qwovusu\":\"*\",\"hmt3q3n6ji\":\"*\",\"zd4zfr55i4\":\"=Shoto is Endeavor’s youngest child and a student of Class 2-A. The family’s own conversations stay with those who heard them.\",\"m40lzf5fym\":\"\",\"22hyg392map\":\"2,3\",\"1hx6k0ozcy2\":\"*\",\"b5svonkw45\":\"*\",\"4uztwz98o4\":\"0,1,2,3,4,5,6,8\",\"1yf4ce2yy5u\":\"*\",\"25t54gkda9t\":\"*\",\"29zocah5hu3\":\"0,1,2,5\",\"dgr6ucmicm\":\"0,1,4,5\",\"bf8z940vf9\":\"0,4,5,6,7,8,9,10,11\",\"joepqv5tvz\":\"*\",\"2ahcie34pp9\":\"*\",\"188c27ehs26\":\"\",\"21wwkt9jilc\":\"*\",\"1tgs9q09ad0\":\"*\",\"qrns55lwh\":\"*\",\"27jpbz24bj\":\"*\",\"vmufej34r2\":\"*\",\"1gmn9xm7okb\":\"*\",\"ke34fwwyuv\":\"\",\"1o1i6m434av\":\"\",\"mvunympcx1\":\"1,2\",\"rhbtz44p1j\":\"0,2,3,5,8\",\"19to579wvdm\":\"2,4\",\"1mil3t7jpfa\":\"\",\"uma4abkne4\":\"1\",\"5fmhhnlj2i\":\"1,2\",\"mb6m6hex3\":\"0,1,6\",\"972h12zxf9\":\"0\",\"1k8yk81rqdg\":\"0,2,3\",\"1arnqihr968\":\"0,2,7,8\",\"1um9q7w7mn5\":\"*\",\"uspr2eo4gi\":\"0,4,5,6\",\"p2b2j9wem5\":\"0,1,3,4\",\"5daksfnqrf\":\"0,7,11,13\",\"1kvmqrxnc51\":\"*\",\"20fher9qcbi\":\"*\",\"dx29syqkb0\":\"0,1,3,6\",\"ibe1f2biu2\":\"4,5\",\"1vkrkzl8s71\":\"2,3\",\"26dpt7a2txp\":\"\",\"1xv1ftlfvrl\":\"0,1\",\"dn47mys42k\":\"*\",\"2998pbd8j4r\":\"0,1\",\"wjwin0uy8e\":\"*\",\"1ey1emjtre7\":\"*\",\"ua0a0dedpb\":\"*\",\"2772lx1nn7u\":\"*\",\"2bnwp2u8ohy\":\"*\",\"17rzxjfgyuv\":\"*\",\"ga1blmdz7k\":\"*\",\"23fw53w3thb\":\"*\",\"22fd7hnwtj2\":\"0,1,2,3,5,6,7,8,9\",\"124r6gtu2rj\":\"*\",\"1fq59fnz280\":\"*\",\"azhfmsvalh\":\"*\",\"1sjpwdjkacr\":\"*\",\"2aywn5idm8r\":\"*\",\"2a0zov67r87\":\"*\",\"1jvszgf47kb\":\"0,1,2,4\",\"22d1hxrw8gx\":\"*\",\"7g89wsyo6u\":\"0,1,2,3,5,6\",\"2b2su91ga3o\":\"*\",\"269117pzyni\":\"0,3,4,5\",\"1mvlxiykacz\":\"*\",\"1xfdhri9e5o\":\"\",\"1a1x0790dub\":\"\",\"2gkczcgailx\":\"\",\"vc5tkr34as\":\"\",\"n772g85m1o\":\"0\",\"i73sobmw0z\":\"=Shoto Todoroki: A real acquaintance from the remedial setting and a subject of playful teasing and visual humor. She finds Shoto good-looking and uses a flattering illusion during the children's activity. Those facts do not establish a close friendship, knowledge of Shoto's private family history or the right to decide Shoto's feelings. A continuing friendship can grow through their own meetings.\",\"1k0i966uqdd\":\"\",\"1af3t1omwkh\":\"\",\"246gtd230kn\":\"\",\"1lgu5wlkhuy\":\"\",\"12w06hiblb7\":\"\",\"1xco1mpktkx\":\"\",\"1l909kdlf1w\":\"\",\"21ewd0brevj\":\"\",\"20iimqjsgad\":\"13,15,16,17,18\",\"ijo8y7dxv0\":\"\",\"j2vutwv609\":\"\",\"wlr3j188fz\":\"=- Shoto Todoroki (MHA-07): Endeavor's youngest child. Stain respects her skill and her will to save her friends. Shoto thinks him a murderous fanatic out of step with his time.\",\"1gklslfiwfn\":\"\",\"ivwtmmt1du\":\"\",\"1qedbp1iyuv\":\"\",\"24tpbwu8auh\":\"\",\"switst28ik\":\"4\",\"au58xvjax8\":\"\",\"20mn7g9zl4n\":\"\",\"1n4jptygcr4\":\"\",\"29ls5tnpoef\":\"\",\"yt9nfhowdl\":\"3\",\"debfswauog\":\"\",\"1cxpt3hzrls\":\"*\",\"14oosk7my4w\":\"\",\"1zbfv7ftxyc\":\"\",\"k4grmqlzg8\":\"*\",\"19u0k6e7vl1\":\"\",\"281oc3qy5tb\":\"\",\"2ell31izeiq\":\"\",\"1rl6ji1ta5h\":\"=Family: wife Rei; daughters Fuyumi and Shoto, the youngest; son Natsuo; an eldest son, lost on Sekoto Peak as a boy.\",\"2bot1l9vmon\":\"4\",\"132x1djeuus\":\"1\",\"1474q34jabw\":\"*\",\"1adrajnjrsb\":\"3\",\"2n0wcumjb\":\"1,3\",\"23p9j962jse\":\"1,3\",\"1u0nv29420g\":\"0,3\",\"1z9at4ab5qn\":\"2\",\"1il0suvzz13\":\"5,11,12,14,15,17\",\"1x6x7zhu9jv\":\"0,1,2,3,4\",\"25piuk93qao\":\"2,10,11\",\"169nh11vuuu\":\"\",\"11bdabvkpa5\":\"\",\"25sbss47gfu\":\"=His first son loved training with him, and Enji trained him without the harshness he later used on Shoto. A doctor at Central Hospital found that the boy had his mother's resistance to cold and not his father's to heat. Deeply disappointed, Enji stopped out of fear for the boy and told him to find another dream, play with the others and make friends. The boy trained alone instead. Enji decided on more children, partly to make him give up. Rei called it too cruel and begged him to leave the boy some hope; Enji said it was the only way to make him quit. The two more children only made the boy more desperate.\",\"10x35dh6h43\":\"\",\"8vy3rg8mc7\":\"0\",\"18fa7gpsy1s\":\"1\",\"img6tlvou2\":\"*\",\"2fzlq4nzfga\":\"\",\"n21tgf9876\":\"1\",\"5uyk1o5yy8\":\"2,3\",\"1o4px8vgyhy\":\"2\",\"14t2g1p0koe\":\"1,2\",\"1kh3fr1t5qs\":\"\",\"1uk6fgfamtc\":\"3\",\"22v854427ud\":\"=- Fuyumi: neglected like her brothers for Shoto's sake. The years when she was small were the family's happiest and steadiest. He has relied on her to look after the younger children.\",\"1z00cpusw3b\":\"\",\"1iqwr82x5p8\":\"3\",\"1gbpslq6cbf\":\"\",\"1w0ft8ucmn3\":\"\",\"149z824yp01\":\"\",\"1kg3tu13fj1\":\"5,6\",\"1hk10mj5oyo\":\"\",\"1vln9z22jjr\":\"\",\"lmf51535s5\":\"\",\"3l5pp0mcfb\":\"\",\"1kiwfknarpy\":\"\",\"1vqgyo9ua6p\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor, Number Two behind All Might; mother Rei, in a hospital since Shoto was small; an elder brother mourned as dead; younger brother Natsuo and younger sister Shoto. Second of the four children, the elder daughter.\",\"1ge03usugkm\":\"*\",\"1bsx066dt00\":\"*\",\"23xd7hog3y0\":\"=- The homecoming (MHA-15): she had dinner ready for the whole family, greeted her father happily, congratulated him, and told her glaring brother and sister to at least say hello. When Natsuo shouted at their father and stormed out, she panicked and told Shoto in a rush that she was glad things were getting better and hoped they could soon be a family. She watched Shoto tell their father that she had not forgiven him but thought him a great hero, and was a little relieved. When her father got up and she asked where he was going, he said he had used the wrong words with Natsuo.\",\"54dt86zynk\":\"=- The winter dinner (MHA-18): on the phone with her father about Shoto's work at his agency, she told him to bring the three students home and promised an amazing dinner. She introduced herself to Izuku Midoriya and Katsuki Bakugo, was delighted that they enjoyed the food, and tried in vain to keep Natsuo from leaving. While the three helped her clear the table she asked Shoto how she felt about their father now, and admitted that she too resents him at times but wants to get past it for the family's sake. As the three left, her father thanked her for the idea, and she answered with a smile.\",\"1alfiqge952\":\"1\",\"mtj90d09gt\":\"\",\"1sh7uofo6cv\":\"0\",\"1gzqc5bkb5e\":\"\",\"5meb3120p5\":\"=Once Shoto was born with both powers, their father kept the other children away from her and left them to their mother and hired carers. From the time Shoto's training began their mother had to spend her time shielding Shoto, and less of it with the rest.\",\"14lq52te2x2\":\"=- Shoto Todoroki: her younger sister, the youngest of the family. She does not forgive their father either.\",\"1eelp1o6f2q\":\"*\",\"efzgjtkxjr\":\"*\",\"utptef9odi\":\"0,1,3\",\"mqff862ty1\":\"*\",\"1bbgako1ps9\":\"*\",\"1ftuch3ybsq\":\"*\",\"1p7hwb3bq2y\":\"\",\"2c99k4mfkiz\":\"1,2,3\",\"51kdzu5p0y\":\"\",\"8603491bj6\":\"2,9\",\"9mqg6e6gmq\":\"=- The pool (MHA-09): at the class's training session he tried to cross the pool on his tape without touching the water. Yuga Aoyama, whose stomach gave out halfway across on his laser, swerved into him, and both fell in. When it came down to Todoroki, Izuku and Bakugo, he cheered Todoroki on, until Aizawa turned the class out.\",\"1ascc6cz180\":\"\",\"9wb2fhsc54\":\"\",\"xbz0uuqrys\":\"\",\"1y2xoli8vum\":\"0,1\",\"4hdr5d1q8c\":\"\",\"1ykpp2dikl8\":\"1,2,3\",\"1jqj8jzf5e4\":\"\",\"23188pgtzlz\":\"=His greatest early contradiction is that he wants warmth while treating certain people with startling coldness. He can celebrate almost everything around him and then shut himself against Shoto. The exception seems justified to him because his memory of Endeavor's dismissiveness is vivid and because Shoto once hurt his attempt at friendship. The feeling is real; the conclusion that he fully understands both of them is not. He can be sincere and unfair at the same time.\",\"1hory0x4s2\":\"\",\"wxbowkbv5y\":\"\",\"r1p0lhk3op\":\"\",\"18vwtmzqelq\":\"\",\"1476lxtjcf7\":\"\",\"27bzp8l6pms\":\"\",\"16x4jdjn0b8\":\"\",\"2cegebk1zuq\":\"\",\"16k6kcvtv49\":\"\",\"20hry67kcjk\":\"\",\"6xvqz4d7hg\":\"\",\"uij9uwtt9f\":\"\",\"tpas26b0ye\":\"\",\"210yaayipii\":\"\",\"kxx4i1pnzb\":\"\",\"261ifgcrot5\":\"0,1\",\"bcnt4bblh5\":\"\",\"1wo1u04r6oh\":\"\",\"40mudpmydb\":\"\",\"5394t8hlfj\":\"\",\"bw377unrf3\":\"1,2\",\"116lr0la438\":\"7,8\",\"1g9liiajnj7\":\"\",\"a6mc2kevoi\":\"\",\"1nn8hp8yva7\":\"\",\"6oiafm3cpn\":\"1,2,5\",\"1oqtz8gmr3d\":\"\",\"68q9yua3x5\":\"\",\"2asgwn2szs6\":\"0,1,2\",\"gjsgtbkm4r\":\"\",\"2jyejd8yhp\":\"\",\"10o2d39l7cf\":\"\",\"16644slvf18\":\"\",\"2d76pc60vl7\":\"\",\"wq1edrzmvv\":\"11,12,13,14\",\"8ywxpdcn93\":\"\",\"2eyyz7z8v3t\":\"\",\"do82679nm7\":\"3\",\"2cstfb0s5et\":\"\",\"2dworis8tyi\":\"\",\"xjtl3ke2e8\":\"\",\"1x1rhsr6xsh\":\"\",\"yrclef2qdl\":\"\",\"1c6eqlenvpz\":\"11,13\",\"47ylhbn2c3\":\"\",\"2qqao8rz38\":\"3\",\"1w6hrxgw2fv\":\"\",\"a3lxhc4a8k\":\"2\",\"2bvlifctq1j\":\"\",\"zigff1lfs8\":\"\",\"ir9h6mnd8g\":\"\",\"14bgqk6w7pt\":\"\",\"10yn0vl8kbu\":\"1\",\"2f52gnryiax\":\"\",\"1utr2mveftu\":\"\",\"1xjykomqinv\":\"*\",\"289vl136uom\":\"=- Midoriya against Todoroki (MHA-06): during their match he called Midnight and asked whether to stop it. Adrenaline, he said, was keeping Izuku from feeling how badly he was hurt; Recovery Girl would probably not mend him in one session, and even if he won he might not be fit for his next match. He and Midnight let it run to the last exchange, and stepped in then for fear the two would kill each other. Both attacks struck the concrete he threw up between them, and the shockwave wrecked the whole ring. When the smoke cleared he remarked that great power is not always a good thing, and that he found both students amazing.\",\"27xq2spk9cj\":\"\",\"1fpoz84n06o\":\"\",\"11x3mtze546\":\"=- At Hosu General Hospital (MHA-07): the day after Stain's capture, Gran Torino and Manual brought him to Izuku Midoriya, Tenya Iida and Shoto Todoroki. He told them that Stain was alive and under treatment for burns, broken bones, punctured lungs and other grave injuries, and gave them credit for helping bring the Hero Killer in. He set out how the law on Quirks came about, and told them that all six of them, the three students and their three supervisors, Endeavor among them, faced punishment. When Todoroki asked whether they were meant to let Native and Iida die, he asked in turn whether breaking the law was all right so long as it ended well; when the girl asked whether saving people was not a hero's job, he sighed and asked what U.A. and Endeavor had been teaching them. Todoroki started toward him in anger, and Gran Torino stopped the girl and told her to hear the chief out. Then he said that all this was his view as a policeman: made public, the fight would likely win the students the public's applause and bring the penalties with it. Few people had seen what happened, few heroes had been there, and Stain's burns fitted Endeavor's fire; that was what let the capture go down as Endeavor's, and he chose it because he did not want to ruin their futures. The students and their supervisors agreed. Todoroki let her anger go, thanked him, asked him to see to it and told him he could have said so at the start.\",\"3uawbmwwr\":\"\",\"1gmuorp8ccs\":\"\",\"dmpsg41lwe\":\"\",\"3ui3b74xta\":\"1,2\",\"27nftjm8et9\":\"1\",\"j9ecwiubag\":\"=- Shoto Todoroki: Endeavor's youngest child.\",\"1g3n1a10rbp\":\"*\",\"1odg64ucxp3\":\"\",\"dviv88vs7l\":\"\",\"13sajcmfbm1\":\"2,3\",\"1kf8l75cy33\":\"*\",\"g2knnj9rxq\":\"\",\"eb1ic7gzx8\":\"=- Todoroki and Yoarashi (MHA-10): he breaks Shoto Todoroki's wave of ice with his own waves and calls the power nothing. Inasa Yoarashi blows the villains back with a whirlwind, but the two students will not agree on a plan, miss the villains completely and start arguing in front of him. He watches in disgust, his sidekicks stun Todoroki with a cement gun, and he scolds the two for letting themselves be distracted in a fight. Tired of the games, he sends a wave at Yoarashi in the air, and the boy dodges it straight into a cement shot. Then he takes Todoroki by the neck, paralyses her at point-blank and tells her she is reaping what she sowed. Seeing that Yoarashi, further off, can still move, he sends his sidekicks on to wreck the first-aid station, drops Todoroki and goes to finish Yoarashi.\",\"2d9iwe1cin3\":\"=- The prison (MHA-11): the two students work together at last and trap him in a spiral of hot wind and flame. He is impressed that Yoarashi can steer his wind on the heat of Todoroki's fire, and tells them that it does not make up for their foolishness but that he commends them for trying. He pours his bottle of water over his head, asks what they would do if their joint attack were not enough, and blows the twister apart with his waves. Then he turns on them, his face badly dried out, and demands to know what they can do next. They have nothing left. As he goes to finish them, Izuku Midoriya comes down on him with a kick, and the exam ends soon after.\",\"z01meua6uf\":\"=- Remedial course (MHA-12): the Commission has put him in charge, and for Todoroki, Yoarashi, Katsuki Bakugo and Camie Utsushimi he sets a trial of his own. First he scolds Todoroki, Yoarashi and Bakugo for their exam and tells them they lack heart, and that the trial will show whether they can be real heroes. Then he lets the children of Masegaki Primary School loose on them. He watches with their teacher, Komari Ikoma, and tells her that adults have failed the coming generation of Quirk users by looking down on them. He is sure the trainees can set these children back on the right road.\",\"24t8r7ny6wy\":\"\",\"1h72galsvg7\":\"\",\"fa81sxe9zo\":\"\",\"mg43msgtov\":\"=- In hospital (MHA-07): the next day at Hosu General Hospital he and Gran Torino brought the police chief to Tenya, Izuku and Shoto Todoroki. The chief told them that if the fight came out, all six of them, the three students and their three supervisors, Endeavor among them, would be punished; then he kept it quiet and thanked the students. Tenya apologised to Masaki for ignoring his advice. Masaki shed a tear, knowing that as the boy's supervisor he had to answer for his own negligence, then chopped Tenya on the head and told him never to do it again.\",\"2sf0drkp02\":\"\",\"2d39wjvuyve\":\"0\",\"ucgzoivi3q\":\"\",\"8ageykzo6j\":\"\",\"7zmv6nf1xt\":\"5\",\"2aeed1sm3fd\":\"\",\"1dfwdvk3un6\":\"\",\"2f1gg6k7jai\":\"\",\"25jpc7c59jy\":\"*\",\"k3ux61z44p\":\"\",\"1nm8lfdnwdd\":\"\",\"28bsqz2xs5\":\"\",\"1bw3c6zjk8n\":\"\",\"ysbmue2kwt\":\"\",\"msd678c5yz\":\"\",\"8yuf4h1o6t\":\"\",\"fy0d3x4gbp\":\"\",\"1op270fm5ri\":\"\",\"tcfu6uiss\":\"\",\"192js73r8zs\":\"\",\"1m4j7y7ad3f\":\"=- Shoto Todoroki (MHA-11): Mina counts her the best-looking girl in the class.\",\"2737825jx8f\":\"*\",\"1x9okg6f8na\":\"\",\"106wnqzy03h\":\"\",\"8cduue81p3\":\"\",\"145yixp9gw0\":\"4,5\",\"mswfoot43n\":\"1,2\",\"1ate1xxbpnj\":\"\",\"1fmu0ljtv14\":\"*\",\"fdkavrakeg\":\"0,1,2,3\",\"2d6im08tuna\":\"4,7,9,10,11\",\"1b4sz4tpqrt\":\"\",\"aqawhq6g4y\":\"*\",\"1berz8ckhib\":\"*\",\"1d9u7jgn201\":\"\",\"1evxkj1rct8\":\"2\",\"t2gya7k226\":\"1,2\",\"1tnwjddbxic\":\"\",\"lzs9rml8x0\":\"1\",\"1xs4jwkmx8a\":\"*\",\"1rv80yg02ag\":\"\",\"jbw89pz37r\":\"*\",\"1bk1z0k4hay\":\"*\",\"2f8fg1oumgx\":\"*\",\"ac6x3zfq4n\":\"*\",\"26dxa625sch\":\"11\",\"1p07e7fmtu6\":\"1\",\"nyey3y5app\":\"\",\"14hjnwls8dk\":\"\",\"2byjzq7sqa1\":\"=- In the alley (MHA-07): as Stain lifted his sword over him, Native cursed him, and Tenya Iida's attack spared him the blow. Stain brought the boy down and rebuked him for coming after revenge without first trying to save Native. By the time Shoto Todoroki came, Stain had frozen Izuku Midoriya as well, and Shoto moved the three of them away from Stain with her Quirk. When Izuku could move again, Native pointed out that he had been frozen first and still could not stir; Native and the students compared blood types and worked out that how long the hold lasts depends on blood type. Once Tenya was up and fighting again, Native begged the three to stop and run, since Stain was after only him and Tenya; Shoto answered that Stain gave them no opening to run.\",\"u01ecphcau\":\"*\",\"xq7aim5nyi\":\"\",\"1cvjq11ezw4\":\"\",\"13qgwfy8euq\":\"\",\"1uk94u37hct\":\"\",\"1vyr6ccry86\":\"\",\"64t2wls56r\":\"\",\"2gel6mqojn5\":\"\",\"1ntp9xfx235\":\"\",\"1b0c07exnz3\":\"\",\"1kwyjgv741p\":\"=When he was about eight he heard his father tell Shoto not to look at her brothers and sister, because they belonged to a different world. For a while he envied Shoto, thinking both parents favoured her, and his mother, growing afraid of her husband, found it hard to look at children who resembled him.\",\"a697247jeh\":\"\",\"1dg309guc52\":\"\",\"1d4kyrhke70\":\"\",\"1v4s1hyno74\":\"\",\"1qcwxru8tad\":\"\",\"200wslc0o36\":\"\",\"1sn7hli59br\":\"\",\"1jwmflu5nx1\":\"0\",\"nf27pjv3eu\":\"\",\"1t7iaqp32oo\":\"\",\"1f5gj9htyqv\":\"\",\"ng0fvve756\":\"\",\"b0zq2kr3ul\":\"\",\"14ov5bqp2jf\":\"\",\"nazabzg49y\":\"*\",\"iergu6m2fq\":\"*\",\"1svt57k2tuw\":\"\",\"1eiyj1w5kg4\":\"\",\"2fmegsjxy5q\":\"\",\"152xwm6o419\":\"0,2\",\"zr7sfxeefo\":\"*\",\"15jyouy567k\":\"5\",\"8mnq3r7ae\":\"3\",\"1oor2o1rnte\":\"\",\"1dxi9spm073\":\"=- Shoto Todoroki (MHA-06): Endeavor's youngest child, a U.A. student. Her first internship is at the agency.\",\"1i0hjlgquvb\":\"*\",\"217zyio97ju\":\"*\",\"pf8ux99skz\":\"\",\"euhqyo0rvo\":\"\",\"ycm7uojloo\":\"\",\"1110jeuiboq\":\"\",\"20esdatxru2\":\"*\",\"1as6msgpspq\":\"*\",\"nx9cepkom4\":\"5,6,7\",\"2a7j9f79doi\":\"*\",\"h5l08z46a9\":\"*\",\"214b4ttrpqc\":\"*\",\"2fahl3scli9\":\"6,7,8\",\"s2htrytw00\":\"*\",\"27uqo92kygy\":\"5\",\"20v06po1s78\":\"=When Enji's training of Shoto began, in her early childhood, she tried to stop it and was struck for it. She comforted the girl and urged her to push through, and when Shoto said she was afraid of growing up to be like her father, she told her she was not bound by her blood.\",\"d7q4my59nc\":\"\",\"5dt5ykgzu0\":\"*\",\"j1a2n9zbep\":\"*\",\"13nv4or5jtf\":\"*\",\"12sxspxrd6s\":\"*\",\"5dz39g9qze\":\"*\",\"7lwys41n1i\":\"0,2,3\",\"1dsr6eewtxo\":\"*\",\"28scozb6af4\":\"\",\"1lbe1u4pnqg\":\"1\",\"koma845j30\":\"*\",\"yhxdxtd3xi\":\"=- Shoto (MHA-10): since Shoto moved into the U.A. dormitory she can come less often, and they keep in touch by letter.\",\"26kv3670s0a\":\"\",\"ng4oj1h0dv\":\"\",\"ps69tzl5mb\":\"\",\"7wlw0kdn0e\":\"\",\"2b2j4wuj8au\":\"\",\"1m7ucsmlys5\":\"\",\"1ptvoexa7l0\":\"\",\"2cga3ulktdi\":\"\",\"2cb6yc6d4tx\":\"\",\"2b2jpqbvfn6\":\"\",\"2e79ezyhcjz\":\"\",\"28xwch6o07o\":\"\",\"je3ixn2em5\":\"3,4,5\",\"1t9vpnt4xmh\":\"\",\"1lg5f06vah0\":\"\",\"zjb1ucvik9\":\"1,2\",\"1ftjutqtsuc\":\"\",\"2515f07nkz5\":\"=- At the hospital (MHA-07): the next day at Hosu General Hospital he and Manual brought the police chief, Kenji Tsuragamae, to Izuku, Shoto Todoroki and Tenya Iida, and when Shoto flared up he told her to hear the man out. The students were let off. Sorahiko's pay was docked and his teaching licence revoked for six months.\",\"1t40yg2fgdn\":\"0\",\"1e3f870rph6\":\"\",\"sztcbjhq7u\":\"\",\"2g77mdccbqg\":\"\",\"6kuz04yw7\":\"\",\"g1qnblssz3\":\"\",\"xrlnv0jrsu\":\"\",\"vcj5fcjes5\":\"\",\"iikys8fhza\":\"*\",\"1cu97yddcuz\":\"\",\"10lzc8edmzd\":\"\",\"1uv8xy47pn4\":\"\",\"2bj2qvjhu3z\":\"\",\"qkn88v0lsn\":\"\",\"1pjyu3x1qcx\":\"4,9,10,11\",\"2fch4hd9zy9\":\"3\",\"syzgx0rubc\":\"3\",\"1mb4mpp51tm\":\"\",\"11u284oje0q\":\"\",\"1bl1o78v2tj\":\"4\",\"14r6shsn3dn\":\"=- Battle trial (MHA-04): stripping to go unseen, she told Ojiro not to look, and he pointed out that he could not see her anyway. Shoji's ears picked her up as she crept towards the heroes. Todoroki's ice froze her bare feet to the floor, and when Todoroki thawed the building the hot water came down on her.\",\"9foral4ayi\":\"=- Moving in (MHA-10): she had talked her parents into letting her live at U.A. Aizawa told the class that but for All Might's retirement he would have expelled every one of them except Bakugo, whom the villains had carried off, and Jiro and her, who had lain unconscious in hospital while the plan to go to Kamino was made. In the contest for the best room she and Mina were the keenest of all: they shoved Tokoyami aside to get into his, and at Todoroki's tatami room she said Todoroki would grow up to be a big shot. Her own room, girly and full of cute things, everyone called ladylike; when Mineta used the visit to go through her drawers she let him have it. She voted for Sato, for his cake.\",\"13t9dnv0jdy\":\"\",\"1sm7cv67rbs\":\"*\",\"gfi6hiflli\":\"\",\"24l3uxvg7su\":\"*\",\"1mgzt5p8ypv\":\"\",\"26k3e5mbxzl\":\"\",\"lxu5wj0a7v\":\"\",\"uz8wignk9i\":\"\",\"1oir6hm4oeq\":\"*\",\"6gd7msl74t\":\"1,2,3\",\"vwmn074yly\":\"\",\"16qgq979gx1\":\"\",\"22l6sslhi85\":\"\",\"fxwcdwhmm7\":\"\",\"22dc1m5kssh\":\"\",\"1jgzjin1woa\":\"\",\"1cr4cj3fvv8\":\"4\",\"1so1i0wfzuq\":\"\",\"x9wg1drym2\":\"\",\"1flh9fl3nxp\":\"\",\"2o46zlrddl\":\"1,2\",\"1gz6isflhxo\":\"1,3\",\"1fj88r6xrzz\":\"\",\"41vdfqiba6\":\"=- Forest camp (MHA-09): on the way in she and Ochaco beat Pixie-Bob's earth beasts together: Ochaco floated one, Tsuyu flung it high with her tongue, and Ochaco let it fall. On the night of the test of courage the two walked as the fifth pair. When Himiko Toga ambushed them and cut Ochaco's arm, Tsuyu flung Ochaco clear with her tongue and told her to run for help. Toga cut her tongue and pinned her to a tree by the hair. Ochaco came back, threw Toga down and held her there; Toga, talking of love, got her needle into Ochaco's leg and twisted free as Izuku, Shoto Todoroki and Shoji arrived. Tsuyu stopped Ochaco from chasing a villain whose Quirk they did not know. Then she flung the three classmates, made weightless by Ochaco, after Mr. Compress, and ran with Ochaco to the villains' meeting point, too late: Bakugo was gone.\",\"16uru969eb7\":\"\",\"7ou2uq35dx\":\"\",\"357b7vas5z\":\"\",\"tf2u1zn32l\":\"=- Shoto Todoroki, if it happens (MHA-17): a Class 1-A student. She told her she was beautiful, told her to smile more, and found her obliviousness cute; the playful compliments went straight over the girl's head.\",\"1li9tba40hr\":\"\",\"22givx9q5v4\":\"\",\"11tq804122d\":\"\",\"28107egow6l\":\"1\",\"qedvws2481\":\"\",\"1eb46nsrnvt\":\"\",\"1ev2mxdjhf5\":\"*\",\"14296nw6zop\":\"\",\"sa0zt3xgru\":\"*\",\"2cfpv2c9kwp\":\"\",\"1q1nu99wktj\":\"\",\"1wvcynnh0fv\":\"\",\"1drfsoss7gh\":\"2\",\"27o4qql0gsn\":\"\",\"v4t3hisek8\":\"\",\"b5b3s5zyuy\":\"\",\"164zezcxloz\":\"\",\"1s1oanba62z\":\"\",\"9udqxsb095\":\"\",\"als6vghpjy\":\"\",\"20tm2a8nlhl\":\"\",\"udh5c0qzjc\":\"\",\"1vlfm0z2wsc\":\"\",\"1lgwoo3y9qj\":\"\",\"uvmm0oqiwr\":\"\",\"a7r092i2pe\":\"\",\"1i4gfupik5\":\"\",\"1jdiabw9otx\":\"\",\"1wyu3ern8j6\":\"\",\"cr6punou5m\":\"\",\"1jbu5gxwh7k\":\"\",\"jvgdg259dq\":\"\",\"xquthu889q\":\"*\",\"1zrsyeawcs4\":\"\",\"1yb3has44pi\":\"\",\"186t4180dl1\":\"\",\"3r41u1wtca\":\"\",\"1dwt3iy32d\":\"\",\"133fsztcktd\":\"\",\"euhwthtlo9\":\"=- The agencies (MHA-18): the group went from one hero office to the next. Shoto Todoroki was not the one, nor was Minoru Mineta, nor were Neito Monoma, Katsuki Bakugo and Denki Kaminari. The three blond heads reminded her that her hero was blond too. When every hero who had been in the riot had been seen, she was sad, and still sure that she had made no mistake.\",\"1q9y6wfp42d\":\"\",\"2ar3qzcnorv\":\"\",\"vi7lamod6d\":\"\",\"16qdbzb4ugo\":\"\",\"up372mt23k\":\"\",\"2euww2npgx0\":\"\",\"1af95voai8s\":\"1\",\"y3zay90t8\":\"\",\"36nw7o6d8m\":\"1\",\"22zo3537kdz\":\"\",\"132ude3siya\":\"\",\"l19hx6e68a\":\"\",\"54ozd037xy\":\"3\",\"1we3g1mg4oj\":\"\",\"9ocwp23tbh\":\"\",\"9osljtb1qo\":\"\",\"1tuxx7ozrue\":\"\",\"68spvm969w\":\"\",\"7mdtedwty8\":\"\",\"hbdt6tz2gs\":\"\",\"16v0hz5y9s1\":\"\",\"okkxqnyzz3\":\"0,1,3\",\"2fuon94k27q\":\"3,7\",\"2c3t5wf61tq\":\"4,5\",\"s2c4jkkl4d\":\"4\",\"1aqybrdti9r\":\"5\",\"1qrofhagbo8\":\"\",\"xi525rfx9c\":\"\",\"1q3fnpwrzcj\":\"\",\"mbcya47m9\":\"\",\"16f0srenigp\":\"\",\"1gl2ziung3o\":\"\",\"wp2wgm028v\":\"\",\"1u0yk9j76u6\":\"\",\"2dmeno688te\":\"\",\"17u3ig06vq\":\"\",\"ip8x41zpoc\":\"\",\"1n151259x7w\":\"\",\"q9kqger52v\":\"\",\"28kjixosdn7\":\"2\",\"zpmez0js77\":\"5\",\"8peq6zr7gc\":\"*\",\"t7yu6lh4pc\":\"*\",\"1js7yu7o68e\":\"\",\"21crb7stera\":\"\",\"34p6mcdd4r\":\"\",\"1uh569a1g6z\":\"\",\"bd0ot5yy0g\":\"\",\"1lcpisnfis0\":\"\",\"9xitvhdgay\":\"\",\"1tf9wku7k50\":\"\",\"1dx2vyu8mc6\":\"\",\"1j8hhy8qpb7\":\"\",\"j28ysr4et0\":\"\",\"13z0s5tckhe\":\"\",\"h4hdfzyqaa\":\"\",\"1uwtw8kdyp0\":\"1\",\"2560huacdo3\":\"\",\"1pg0slrlpb\":\"\",\"xltw3fvxtt\":\"\",\"1rkaqttc28w\":\"\",\"1wtdr3ccija\":\"\",\"ckxdrg20jt\":\"\",\"teg9xrsyvr\":\"\",\"5rp8dkwhf9\":\"\",\"1zrx3b742pa\":\"*\",\"1eepwua7yk6\":\"*\",\"136p16xr25g\":\"1\",\"1r4bwdscitv\":\"\",\"1pd343q4dcm\":\"\",\"271vxtba4g9\":\"\",\"jswj9glkeo\":\"\",\"128w4znxi1m\":\"0,2,3,4\",\"h7f8dy3mhh\":\"\",\"prrk3201f5\":\"2\",\"1gch2khunou\":\"\",\"1uhfi57tz8f\":\"\",\"bhvsrx7vwm\":\"\",\"1s8w4vb3b72\":\"=On the call Rei said that Shoto's left side, her father's side, had become unbearable to her, and that she could not raise the child any more. Shoto, a small girl, overheard her. Rei then poured boiling water over the left side of Shoto's face, which left the scar around the girl's left eye, and Enji had Rei put in a hospital.\",\"ld8f8b4d7i\":\"\",\"20kfv5rlbtv\":\"\",\"ghpzxc6uvo\":\"\",\"213rr628xeg\":\"*\",\"2mnk43n1mv\":\"\",\"7ykoe00bh9\":\"\",\"1caha0e33oi\":\"\",\"1l5gaad2y3o\":\"0,2\",\"qt8l5ad0k6\":\"\",\"s5yjtpc83q\":\"\",\"1bh55dsrmuo\":\"1\",\"dtflmgp9bb\":\"\",\"1s4ke5stmt8\":\"\",\"1goxzhxbyuz\":\"\",\"1lxbyq2s670\":\"\",\"1acnnxiv9ci\":\"\",\"1k44n1bmwzj\":\"1\",\"umf08tydi1\":\"=- Shoto Todoroki: to her, the best-looking of the whole class.\",\"di7k82zdro\":\"\",\"25ilxxnzlix\":\"\",\"16g9nnpp3zs\":\"=- Shoto Todoroki, in full: at school she measured herself against Shoto more than anyone, and thought her always a step ahead. In the exam against Aizawa Shoto told her that she had voted for Momo as class representative, because Momo plans better than she does. They have helped each other through their troubles since.\",\"27tg8vj8to9\":\"\",\"1mcibm99zbu\":\"*\",\"2u82cvz4m0\":\"\",\"cpy0soofeb\":\"*\",\"caxmbj0biv\":\"*\",\"1a4k7grk3p2\":\"\",\"p96mg0rkbm\":\"\",\"1u0v19ball4\":\"1,2\",\"x68bs6ybk1\":\"\",\"1rtw61xc79u\":\"\",\"20y4oqyu939\":\"\",\"2cb6bghziv6\":\"\",\"1zim9l9h2ea\":\"\",\"155diiajw34\":\"\",\"ko6rcz95v9\":\"*\",\"169qwco7h6d\":\"0\",\"1gttefhoks0\":\"\",\"s563mkrme4\":\"*\",\"1qpdj4yrerq\":\"\",\"1dmj417ot0m\":\"\",\"rbarlv3pv1\":\"*\",\"6o8ghr3ymk\":\"0,2\",\"25bfhh0b9ir\":\"=Rei pays attention to the person beneath the role assigned to them. Her remembered encouragement of Shoto gives the girl room to want heroism for herself, even within a house that treats her ability as the answer to her father's ambition. This is an important source of Rei's warmth: she can recognize a wish without immediately asking what it will achieve for the family. In a quiet visit, a small piece of ordinary news can matter because it belongs to the child telling it.\",\"52znhkiusn\":\"=Her gentleness has been damaged, interrupted, and recovered. It is not evidence that she has always been safe for her children. The scalding of Shoto remains her act, committed during a severe breakdown within an abusive household. She can understand the circumstances that led there without making those circumstances a request that her daughter deny what happened. Her apology matters most when it leaves the injured person free to respond.\",\"2gjh72yyjzi\":\"=When Shoto visits, she can meet the present encounter instead of forcing a full reckoning at the doorway. Shoto's news, a pause, or an awkward question gives them something real to respond to. Reconnection can contain affection and uncertainty in the same visit. A good day does not invalidate a difficult day afterward.\",\"22yneosy30b\":\"=When the scar is discussed, she takes responsibility for her act. She need not supply graphic recollection or an argument that her own suffering was greater. If Shoto chooses to speak about what the incident meant to her, Rei can listen without correcting the girl's experience into the story she herself finds easiest to bear.\",\"iirowa3ea2\":\"=MHA-05–13, renewed connection: Shoto's Sports Festival experience leads her to begin visiting her mother. Their contact develops through visits and correspondence. Recovery is a continuing process, and Shoto's decision belongs to her rather than to Enji's public career.\",\"tpnf39hk50\":\"*\",\"2b7obtskgo1\":\"=The later prognosis for Toya and his eventual death belong to separate moments. During terminal visits she knows what has been medically communicated, not an exact future date. The brief exchange between Toya and Shoto remains theirs; Rei's presence does not decide either child's private feelings.\",\"1xd9njqwbq0\":\"=MHA-01–04: She remains hospitalized. Shoto's later decision to visit has not yet happened. No hidden family reconciliation is supplied by the beginning of Shoto's school year.\",\"coae80nbnd\":\"=Shoto Todoroki: The daughter she encouraged and injured, who later chooses renewed contact. Their relationship includes apology, forgiveness on Shoto's terms, letters, and growing familiarity. She calls Shoto the family's hero without assigning her permanent responsibility for repairing them.\",\"72ctt70ajj\":\"=No professional combat education, hero license, named attack repertoire, or measured maximum range is established. Her intervention does not grant Shoto's trained output, Phosphor, or Great Glacial Aegir. The family's contributions buy a possibility that Shoto's decisive cooling helps realize.\",\"103cye8z2h\":\"\",\"1v7y0k1gxv1\":\"\",\"hr6z812u4m\":\"\",\"1cwpxjtsl9\":\"\",\"25r1eorru0\":\"1\",\"2g0koyxy0xg\":\"\",\"234bzlthdv6\":\"2\",\"26w2jrxq7bv\":\"\",\"sl567y3upe\":\"\",\"yae5w0jkhs\":\"*\",\"1ez42ph1qyu\":\"\",\"7pp7ethtew\":\"\",\"si6bo7yv1u\":\"*\",\"13ou9fh368v\":\"4\",\"1h2nmy2936n\":\"\",\"1p9q1oeubs\":\"1\",\"2g9n8qvmfvh\":\"\",\"agrv9dvteg\":\"*\",\"1irqjmra5wn\":\"\",\"1mro38gx2at\":\"\",\"1c3na2kbhz1\":\"\",\"11hsv82rs24\":\"0\",\"ktwpapql0w\":\"\",\"21gbcbzg56x\":\"\",\"t4yons4rof\":\"\",\"y6zbpgp5ob\":\"\",\"1xhm6uouwud\":\"=- Shoto Todoroki: at the press lesson at U.A. she interviewed her first and told her to smile more. When Shoto beat her brother in the final war, Mt. Lady admitted that she had not thought her attentive enough for it, and cheered her.\",\"16tsygfq3f1\":\"\",\"rryw75danu\":\"=- Shoto Todoroki: she has admired Shoto's strength since the attack on the U.S.J., where Shoto froze the villains around her without knowing that she was standing there. Shoto's quiet private life made her curious.\",\"22c1p82il7m\":\"=She thanks people specifically. Shoto's friends matter to her because they are part of her sister's life, and she can express gratitude for that connection. The thanks need not imply that they are responsible for completing Shoto's recovery or rescuing the entire household.\",\"29nt3kcg22n\":\"=When Shoto brings friends, she is interested in the life they share with her sister. Asking about school or noticing their different manners gives the guests space to be themselves. Izuku's politeness and Bakugo's bluntness can produce different responses without making either boy an appointed family therapist.\",\"1u3cjahjeze\":\"\",\"180srz6iii3\":\"\",\"hshzxgtqew\":\"=Her invitation to Shoto's friends is a development in the household's openness. People who know Shoto through school enter a place shaped by a very different version of the girl's life. Fuyumi's warmth makes the encounter possible, while the dinner also reveals what hospitality cannot resolve by itself.\",\"1zp5xjgi3bg\":\"*\",\"adm76tf321\":\"=MHA-05–13: Shoto's renewed contact creates hope. The family's actual visits and information determine what she knows about her sister's experiences. Shared family membership does not place her in school battles or film missions.\",\"1qpnlm033cz\":\"0\",\"1rhaabbu2c8\":\"=She appreciates seeing Shoto's connections beyond home. Shoto's friends give her access to an ordinary part of her sister's life that the old household often prevented. Curiosity and gratitude can coexist without turning the visitors into instruments for her hopes.\",\"18im5l8wzyh\":\"=Shoto Todoroki: Her younger sister, whose childhood isolation limited ordinary sibling life. She welcomes Shoto's reconnection with Rei and wants to know the life the girl is making. Shoto's quietness is not permission for her to decide what Shoto feels, and Shoto's hero work does not make her the permanent solution to family problems.\",\"2eym4s6vsmu\":\"\",\"1g49eu9vl2h\":\"=Her ice ability can form protective ice around her and contribute cooling against Toya at Gunga. The contribution helps create the conditions for Shoto's decisive technique. It is substantial civilian action under extraordinary pressure, not a demonstration of combat ability equal to Shoto's.\",\"d3l9wribrz\":\"\",\"1wrue438uh9\":\"\",\"ubefo11zut\":\"*\",\"1nzixderce6\":\"\",\"dv29drbzo4\":\"\",\"1eoskj6sxrb\":\"\",\"w6kykb9pyo\":\"0\",\"1niv5zkerai\":\"\",\"6kf7j2s9u4\":\"\",\"1utus5z6xz6\":\"\",\"1di4fpow1et\":\"\",\"afwxqbnvuh\":\"\",\"oyuurv6dfg\":\"5\",\"3grxoz5rp8\":\"*\",\"bk8h3hphbf\":\"0\",\"apvgl64cpj\":\"\",\"vxf2wrn51\":\"\",\"1xik4gy69ne\":\"\",\"8pukbp51mk\":\"3\",\"1mycxyhystf\":\"2,3\",\"as91375yum\":\"\",\"1xp0pdaszmu\":\"\",\"2dp4sowr3ww\":\"2\",\"tst1xqfo6e\":\"\",\"1tpj35w5gc3\":\"\",\"26fxmv7lw3e\":\"1\",\"1bukoqaciyi\":\"1\",\"17iyuag0vqb\":\"\",\"127wgsz9y9h\":\"*\",\"9nuj0k8sum\":\"\",\"2929clqpwjm\":\"\",\"v07dsk4y3d\":\"2,3,5,6\",\"1pb9ndhf0oh\":\"2\",\"1lr90ei1udn\":\"1,2\",\"c90z16uv8v\":\"\",\"1es2ebu3sqw\":\"\",\"29h52om210h\":\"\",\"14t38wq5rhk\":\"\",\"2gfc7dwsnnl\":\"\",\"16j6owkkfn8\":\"\",\"3ne45kgtz0\":\"=Shoto Todoroki: Youngest sister assigned the role of successful replacement in Toya's thinking. Shoto's own abuse, isolation and choices remain distinct. Dabi can understand some of what was done to her while still targeting her as a means to hurt Endeavor. Shoto's determination to stop and address him is not automatic forgiveness. Their later shared preference and brief apology offer a particular connection, not proof that the violence was necessary to make them brother and sister.\",\"2fqj2eksp22\":\"\",\"1k2dxftwx4t\":\"\",\"29yomyu6u88\":\"\",\"21gioj7a4dx\":\"*\",\"2bou00czp5k\":\"\",\"tedmuoe16u\":\"\",\"sft1r7vglm\":\"*\",\"25n6xl4wj59\":\"\",\"25jm23gr4b5\":\"=Remedial instruction — MHA-12: He supervises Shoto, Bakugo, Inasa, and the real Camie in the exercise with the elementary-school children. Camie's situation is distinct from the other three's demonstrated failures; the initial exam impersonator was Toga. Reaching the children completes that lesson, not the entire route to a license. Kugo's unexpectedly visible encouragement reveals the care beneath the threatening instructor manner.\",\"2alagtspl1u\":\"1\",\"17it3wgq08u\":\"\",\"1vtg3716ceh\":\"0\",\"2vtpco5quw\":\"\",\"ljacoz27yi\":\"=If Shoto told her about the class election vote, Momo knows Shoto's trust in her judgment predates the exam. That conversation was private. She can trust Shoto with another idea without telling their classmates about it.\",\"1shhh1yq65c\":\"1\",\"2g7npeub3hl\":\"\",\"1her0qe867m\":\"3\",\"1xmc8vpr2hr\":\"\",\"k7tomzlbrh\":\"\",\"25war6tnvjr\":\"1,2\",\"80ylrdq07i\":\"12,17,19,20\",\"1zwvomwt3lx\":\"2,3,4\",\"nxmcbs6r3w\":\"3,5,6,8\",\"s2epleh2kt\":\"\",\"1i9p9yibm3h\":\"=- Remedial course (MHA-13): he greeted the two from U.A.; Bakugo asked whether Camie had been at the exam, and Inasa told him that it had not really been Camie. Set on becoming best friends with Shoto, he asked her favourite food, cold zaru soba; they disagreed on their tastes, and Shoto suggested they not force a friendship. Endeavor sat in the stands cheering loudly for his daughter, and Inasa glared at him and promised himself never to become like him. Gang Orca told Inasa, Shoto and Bakugo they needed extra guidance and lacked heart, and set the four to win over an unruly class from Masegaki Primary School, who dragged Inasa down and beat him. He asked which of them wanted to be heroes and scooped some of them up, telling them they could not be heroes while they made trouble for their teachers; a child shot back that he was the trouble, since he had failed and they had to sit through the course because of him. He apologised for talking down from his high horse, forehead to the floor, and later praised Shoto for doing her best when Shoto failed with them too. On Camie's idea the four let the children attack without hitting back, then played with them: he spun children through the air on his wind, and he and Shoto built them a playground of ice. Beating the children, he thought, would only have filled them with hatred, as he had been filled. The four passed. Outside he saw Endeavor talking to Shoto and found no hatred left in his eyes. He punched himself in the face for nerve, went up to the new Number One and told him he would be cheering him on, and Endeavor thanked him.\",\"1krrwxws05d\":\"2,4,6,11\",\"1wczmp1bssg\":\"*\",\"272xr7gr5mm\":\"\",\"wf7g2cfisk\":\"=- Remedial course (MHA-13): with Inasa and Seiji she went to the gymnasium, where she met Shoto Todoroki and Katsuki Bakugo. She found Shoto beautiful at once, said how much she looked forward to training beside her and asked for Shoto's phone number, which Shoto gave her without seeing why she wanted it. In costume she introduced herself to the others, and Yokumiru Mera explained her situation.\",\"2dsr54ekjru\":\"=- Shoto Todoroki (MHA-13): she thought Shoto beautiful on sight, and liked her all the more for her kindness to the children. She also made an illusion of her.\",\"14ty7d8tp5y\":\"*\",\"1i5ce3k3kqh\":\"\",\"24neqvqm1a5\":\"\",\"1jpr5we84q0\":\"\",\"28f9fc0w8l\":\"2\",\"1cbqdvkerz1\":\"\",\"qykdi08fs6\":\"\",\"1j3cdcogzcl\":\"\",\"1sfrnz4i9rb\":\"\",\"14pdpfrphov\":\"=- Shoto Todoroki (MHA-12): a first-year of Class 1-A. At their first meeting Nejire asked her one personal question after another, how Shoto got her scar among them, and made her uneasy.\",\"186ir0ceb6f\":\"\",\"1m644umlqun\":\"\",\"efivg4x9wf\":\"\",\"f1p8w35mvz\":\"\",\"pf77aw58pk\":\"\",\"1boudfb2529\":\"\",\"1ldqh4sqwmx\":\"1\",\"dik38emyd6\":\"4,5\",\"2a3ek8vlm4b\":\"*\",\"127rp5jg3iy\":\"3,4\",\"25al6glzrr8\":\"4,5\",\"20o7ixw4ycn\":\"\",\"1pvf5783d0p\":\"*\",\"1azdsxsvnc3\":\"\",\"h6s1noeicl\":\"\",\"1a8ieaoezkr\":\"\",\"ndop2py5io\":\"\",\"1lrbf1n28rp\":\"7\",\"othi2r47o7\":\"=- The homecoming (MHA-15): he was eating with Fuyumi and Shoto when their father came home. Fuyumi greeted and congratulated him; Natsuo glared, at the new scar above all, and when Fuyumi told her brother and sister to make an effort he got up to leave. His father told him to say it if he had something to say, and he did: his mother and Fuyumi might seem to have forgiven him, but he was the same man who had neglected his children and left them listening to their mother scream and their little sister cry; there was the eldest too; beating a powerful villain made up for none of it; because of him Natsuo hardly knew his own little sister; and he was incapable of change. His father heard him out in silence and said calmly that he would face his past and atone. Surprised and disgusted, Natsuo left. Shoto, who had never seen him so worked up, told their father afterwards that she agreed with all of it.\",\"1z6le1y4v1r\":\"\",\"7wveilzxw5\":\"2\",\"10k51l1fx3n\":\"\",\"vzbpjk7049\":\"\",\"8njhhl2mwf\":\"\",\"120wny7psxc\":\"3,4,6\",\"12qivfwv4k2\":\"=Shoto's training drew their mother away from the older children, since she had to step in, and Natsuo was a little envious, believing both parents favoured his little sister. Growing afraid of her husband, their mother found it hard to look at her children, who resembled him, and for a time things were strained between her and Natsuo.\",\"6hoz1ypm31\":\"\",\"1kka77l2k8w\":\"\",\"22gygdsv12q\":\"\",\"1rsqgdos9y5\":\"1\",\"1sdv4z3hyjv\":\"\",\"2d839s7m2ut\":\"\",\"12ga3fbdaf7\":\"=- The clean-up after Cider House (MHA-17): after Bakugo and Todoroki's fight with the gang, All Might called him in to help mop up. He knew Bakugo on sight as U.A.'s bad boy, was surprised to find that the two students had beaten every one of the villains and gathered evidence against them too, and hugged them both, telling them they would be top pros for sure. The support item he waved off had crumbled away in front of them.\",\"291kb1i7b62\":\"\",\"rao9gd1z8n\":\"\",\"231yowqrb9f\":\"\",\"1kuhyc08s4i\":\"\",\"1xygrlv1syc\":\"3,4,5\",\"9u98z5y7ec\":\"*\",\"2aegpr6ka0o\":\"\",\"1q76vx7j0uh\":\"\",\"1zcfm5l0xf4\":\"\",\"bwakt1d2ka\":\"=Family: wife Rei, in a hospital since Shoto was small; son Natsuo; daughters Fuyumi and Shoto, the youngest, of U.A.'s Class 1-A. An eldest son is mourned as dead.\",\"j4tgwku53a\":\"\",\"1aq97diuh5i\":\"\",\"2gcu0deptkm\":\"2\",\"1167m2x9tz2\":\"\",\"1osjogkvkzb\":\"1\",\"28d229j82ph\":\"2,3,5,6\",\"14pub668xam\":\"\",\"46g8ccxhx6\":\"\",\"10stmocfx1u\":\"\",\"hrm342jack\":\"0\",\"1r5jl9zjqqc\":\"0,1,2,8,9\",\"19as3fqg9fh\":\"1\",\"9x4gt6wfow\":\"2\",\"kd9feftiao\":\"0\",\"n5ho36i9um\":\"1,2\",\"1joj1z54b9w\":\"=- Izuku Midoriya and Katsuki Bakugo: the classmates Shoto brought. Enji has set all three one task, to reach a villain before he does, and works with each on the step that holds them back.\",\"1yqdoafmx2h\":\"*\",\"xxa6l4mkeq\":\"\",\"djh4woq7or\":\"*\",\"1c1eb0c6rux\":\"\",\"16l4d5eor2c\":\"\",\"nww1aucl26\":\"\",\"15sqrhwlv0n\":\"\",\"1rkr0w8zrib\":\"\",\"ktahux76un\":\"\",\"1ow3yvns3q\":\"\",\"kszutkeqs1\":\"\",\"3vl6d4qfkn\":\"=- Shoto Todoroki: she counts her the best-looking in the class.\",\"lsfdo6m4de\":\"=The battle trial: stripping to go unseen, she told Ojiro not to look, and he pointed out that he could not see her anyway. Shoji's ears picked her up as she crept towards him. Todoroki's ice froze her bare feet to the floor, and when Todoroki thawed the building the hot water came down on her.\",\"28bubsetjsn\":\"=The U.S.J.: the villains' warp sent her to the landslide zone with Todoroki, who beat the villains there alone without knowing Toru stood beside her.\",\"15cs34r1jq6\":\"\",\"21uha59a6st\":\"=- Shoto Todoroki: she admires her strength and is curious about the quiet life Shoto leads outside class. Seeing Shoto's tatami room, Toru said she would grow up to be a big shot.\",\"2dpqpmx0g28\":\"1\",\"1hm4zc9djdl\":\"\",\"111gsispgok\":\"\",\"c4pafx7wwe\":\"\",\"2g6119redf8\":\"\",\"15teey9mu3r\":\"*\",\"1t0kdvem6kp\":\"\",\"1yzpt9k1p82\":\"=Family: wife Rei, in a hospital since Shoto was small; son Natsuo; daughters Fuyumi and Shoto, the youngest. Toya, the eldest, was lost as a boy in a fire on Sekoto Peak and is mourned as dead.\",\"1f89bjq21ag\":\"1\",\"1ffctqi3odz\":\"\",\"14b8bqmaxtv\":\"\",\"29vab8ozkim\":\"3\",\"o8ifvzgyyd\":\"\",\"dga6plusl9\":\"\",\"c1fk1smmrv\":\"\",\"111dp6q8k6\":\"\",\"uz5swjbgns\":\"0\",\"m81gzm6qw6\":\"\",\"cx2trv2kr7\":\"1,3\",\"19y3g8i5fk6\":\"\",\"wy0amuxarx\":\"\",\"1t2rah2c9ij\":\"\",\"twltrbqq86\":\"*\",\"1xrqqepoc0z\":\"*\",\"1o53p3naebc\":\"*\",\"1prqpjh83q5\":\"0,1\",\"2ftc61yofna\":\"0\",\"1ybsls3aid8\":\"=- The cavalry battle: Shoto picked her for the team, which won, and she felt she had only followed Shoto's orders.\",\"1tn8t8xpxfm\":\"*\",\"25b30t21klc\":\"\",\"13iggx3hrk1\":\"=- Shoto Todoroki, as a friend: in the final exam Shoto told her she had voted for Momo as class representative, and they have been close since. Shoto encourages her when the doubt comes back, and they help each other through their troubles. She thinks Shoto the most capable student in the class. When Shoto's father fought the Nomu Hood on television, Momo was the one who turned and said Shoto's name.\",\"8hq3h4ofbt\":\"\",\"16emu49u6ri\":\"*\",\"pies5eixda\":\"=- Shoto Todoroki: the Class 1-A student she interviewed first at the press lesson. She told Shoto she was beautiful, told her to smile more, and found her obliviousness cute; the playful teasing went straight over Shoto's head.\",\"2cju386a14c\":\"\",\"1nih60ptmnm\":\"\",\"185h6avc40m\":\"\",\"4hj4welftw\":\"\",\"cjd3mst0cf\":\"\",\"qjr69v464y\":\"\",\"b60koa0fdo\":\"\",\"9yxfqovowj\":\"1\",\"12h4njjhl7k\":\"\",\"1w476t8b3vc\":\"8,9,10,11\",\"zznuquprqs\":\"*\",\"18zvw0guybw\":\"0,1,2\",\"musd4ore8z\":\"\",\"1w1fg4ip7v1\":\"\",\"1qyg2w5rdqx\":\"1\",\"1if6dvhi5op\":\"*\",\"voyaql7c3\":\"\",\"2exgsa1c2q5\":\"\",\"1njm48kvnrd\":\"\",\"1fbkvf2ktp1\":\"\",\"1qqw9n8wg15\":\"1\",\"1bc49u4628r\":\"\",\"1cjprvfg02\":\"\",\"j5ewm4y5re\":\"\",\"ph5ulpin75\":\"3\",\"85w3d1dbay\":\"\",\"1qji87f6bu3\":\"0,3\",\"jrwmefoaf6\":\"\",\"42ldev2zj8\":\"0\",\"1b54hhkgbje\":\"4,5\",\"bhxem9j5gh\":\"7\",\"ppwsn5t48n\":\"0\",\"282hhg0j4yf\":\"1\",\"2cb02y8vaux\":\"\",\"1wdsruq41uz\":\"\",\"owab6p9gcb\":\"1\",\"21syq6j6azx\":\"\",\"jrhfmq3q6m\":\"\",\"hjap3a5wgk\":\"\",\"159bk1nrrxe\":\"\",\"zywsb7kapm\":\"\",\"entbg3n7hk\":\"\",\"1f1o7jbts31\":\"\",\"1cja9shvbbl\":\"1,3\",\"1n1566coy9z\":\"\",\"1xzzbowycxp\":\"\",\"21b6cl67mr6\":\"0,1,3\",\"189xua8m2cc\":\"\",\"1q0xugeskja\":\"\",\"pyd8aoieaj\":\"\",\"1ii4jw21m00\":\"\",\"mpj1j71zp4\":\"2,3,4\",\"1yrxwn8vfjt\":\"1\",\"dwmavfn47a\":\"\",\"251706he39y\":\"\",\"1eoio5c306d\":\"\",\"84byg9i0hk\":\"\",\"4je399c5ll\":\"\",\"1bdf9unl4wt\":\"\",\"crww52y1q3\":\"\",\"1kmda6a9gf5\":\"\",\"meuful04hu\":\"\",\"6ymoe23ayy\":\"\",\"ity38auo99\":\"\",\"pmxsyqykob\":\"=- Shoto Todoroki: Endeavor's youngest child. Stain respects her skill and her will to save her friends; Shoto thinks him a murderous fanatic out of step with his time.\",\"1ul811cbtnm\":\"5,6,7\",\"qxvqamyh3\":\"=- At the gate (MHA-20): the evacuees sheltering at the fortified school did not want Izuku there, and when Ochaco's speech to them brought Izuku to tears, Mineta ran to comfort him; Iida held him back, saying it was not their place. When the crowd took Izuku in, he ran up with Kota to hug him. He helped the boys bathe Izuku, and afterwards, in the common room, complained that Todoroki looked good without even trying.\",\"2czfzzvacl8\":\"\",\"41deld7jkf\":\"\",\"27g9kyb0fib\":\"=- Shoto Todoroki, as a friend: they help each other through their troubles, and Shoto encourages her when the doubt comes back. Momo thinks her the most capable student in the class. When Shoto's father fought the Nomu Hood on television, Momo was the one who turned and said her name.\",\"1qkfwxyefp\":\"=After the war: she went with Shoji, Kirishima and Ashido to see Shoto in hospital, and tried with them to comfort her. Ashido broke down over Midnight, and Momo held her while they both cried. She stayed by Shoto as long as she could, and left when Shoto's family came to talk with her.\",\"23e7zmt34lc\":\"\",\"vq5hq748q3\":\"=On the first day she came first in Aizawa's Quirk test. In the vote for class representative she came second to Izuku, who then handed the post to Iida, and she became vice-representative. At the U.S.J. she sheltered herself and Jiro under an insulating sheet while Kaminari's discharge felled the villains round them. At the Sports Festival she won the cavalry battle on Shoto's team, feeling she had only followed Shoto's orders; Tokoyami put her out of the ring in the first round of the tournament, and an internship with Uwabami spent on photo shoots and a hairspray commercial deepened her doubt. In the final exam, paired with Shoto, she ran when Shoto's plan failed and then turned back, and her own plan beat Aizawa. At the forest camp a Nomu wounded her head, and the tracker she fixed to it led the heroes to the League. She went to Kamino with Kirishima, Shoto, Izuku and Iida to bring Bakugo back without a fight. In the licence exam the huge amplifier she made for Jiro's jacks knocked out Seiai Academy's examinees, she held their strategist Saiko Intelli handcuffed to her until her friends broke in, and passed with 94 points. She played keyboard in Jiro's band at the school festival, and lost to Kendo's team in the joint training with Class 1-B after firing the Lucky Bag over a wall of letters to her own.\",\"1iccw341nt2\":\"*\",\"njeupt4l1l\":\"\",\"jdh3zuppe6\":\"\",\"1h1fsfwu2ib\":\"\",\"g2wtxfrobw\":\"\",\"m5fxq0fveb\":\"\",\"hyanpvyvrr\":\"0\",\"1ad1goyy7yt\":\"\",\"16xru4rlbwf\":\"\",\"2ef1q2yi8a9\":\"0,1,3\",\"1ij6nzp4cok\":\"\",\"2c62i785rjr\":\"=- Holding the line (MHA-23): at Jaku word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight died; as Mina turned, Eijiro, back from the escort, punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line.\",\"1eted1efwv0\":\"\",\"zeu1wzi6kc\":\"\",\"1p4byxvgimw\":\"2\",\"2onwva5xxn\":\"*\",\"1uik613fqgk\":\"=Shoto Todoroki in hospital: she was among the classmates at Shoto's bedside. She had seen Dabi's broadcast and knew what it meant for Shoto's family. Crying, still grieving Midnight, she told Shoto it would be all right, and Momo held her while both of them cried. When Fuyumi and Natsuo came in she guessed they were Shoto's sister and brother, greeted them, and told them Shoto's throat was too hurt for her to talk.\",\"2aaeoezr7sj\":\"\",\"1i1ma1en65e\":\"\",\"1sb126e6ci4\":\"*\",\"1u4tmkwkaco\":\"\",\"26zw4l54y3f\":\"\",\"1xq1s9n3yb9\":\"\",\"119dmaa4mj8\":\"\",\"yf735bxn5f\":\"\",\"4lcvmr3d9v\":\"*\",\"29sxoo3zd1w\":\"\",\"1x1k9gtx7jv\":\"=- Shoto Todoroki (MHA-23): at Jaku she heard that Shoto had beaten her brother Dabi. She had worried Shoto was not the type to pay attention, and Shoto proved her wrong; she cheered her for it, and the news spurred her team on.\",\"2fp0m8yfkf7\":\"\",\"ounsq4oe23\":\"\",\"2b05xg2jkia\":\"1\",\"sjj5d4tqo2\":\"\",\"3u6212bonq\":\"\",\"2d76rq4edre\":\"\",\"zf97p0o49y\":\"\",\"2ey1vln3dbe\":\"\",\"1dvu5kh7vjh\":\"3\",\"2336mme67h4\":\"\",\"1um8ehfac73\":\"\",\"g3xknzqnxj\":\"\",\"1oye39i50fb\":\"1\",\"1unlvwdmyz3\":\"1\",\"1c9lnrqha6d\":\"\",\"2aq4vhf80ai\":\"\",\"ey7pr9v8nk\":\"\",\"294ord1o0cj\":\"\",\"18zsrjtnkaw\":\"\",\"1t7ylua42dz\":\"\",\"15jlxnimebt\":\"\",\"1x7wpagh220\":\"\",\"1bxdb67q2xd\":\"\",\"2b1yxa00ikk\":\"\",\"wd3zw28zg7\":\"\",\"1yd0l2r9aml\":\"=- Shoto Todoroki: at their first meeting she asked Shoto one personal question after another, how she got her scar among them, and made her uneasy. At Jaku Shoto trusted Nejire to fight beside her while her father was unresponsive, and screamed Nejire's name in tears when Dabi burned her.\",\"1iox1rwyh1z\":\"\",\"4mit9qtfkj\":\"\",\"1wrmcdf411f\":\"7\",\"1h38gjt7w7j\":\"\",\"3uxar8l7b4\":\"\",\"haid6q2gpr\":\"\",\"1xoqyyzlh93\":\"2,3\",\"nh5yumzn4t\":\"\",\"lo3rwjz5fb\":\"\",\"1lhyhhzfbg8\":\"1\",\"2b0ujzsu64s\":\"\",\"26rekye9x5m\":\"\",\"3hunf31vyc\":\"\",\"jodcxcg93v\":\"\",\"29ek6ku3n0v\":\"\",\"25t5gu81ug5\":\"1,2,7\",\"1jtxx45pq5u\":\"\",\"1c8ya6pckdc\":\"\",\"seyntzol6f\":\"\",\"2506pevarsm\":\"1\",\"efq23kjzfw\":\"3\",\"2612npyaaqd\":\"0\",\"1g7u3n3322r\":\"\",\"nut0jb85ir\":\"\",\"uvbgz4clz9\":\"\",\"1tsynqm13xz\":\"\",\"be645nii61\":\"*\",\"yd7iwehgja\":\"=Seiji takes school decorum seriously. Inasa takes giving a person his full attention just as seriously, which can make an apology painfully conspicuous. With Camie he is much more likely to engage with what she means than to stop and correct how she phrased it. Shoto and Endeavor are two different people whose expressions Inasa once struggled to distinguish. What he says to one should follow the last encounter he actually had with that person.\",\"fb9a7sxycd\":\"=- Shoto Todoroki (MHA-02): Endeavor's youngest child, at U.A. on a recommendation. After their race at the recommendation exam Inasa spoke to her warmly and was brushed off with her father's cold eyes.\",\"1w3m4v3bk3w\":\"\",\"21nseq227ml\":\"\",\"2blf92qc8kf\":\"\",\"n76kg2p1s3\":\"\",\"3icuwrvmdg\":\"4,6,7\",\"f6h859si47\":\"10\",\"x4b0bbf88c\":\"=- Shoto Todoroki (MHA-14): she took to Shoto on sight on the remedial course, asked for her phone number, which Shoto gave her without seeing why she wanted it, and liked Shoto all the more for her kindness to the children. She also made an illusion of Shoto there.\",\"kquqm1ep9y\":\"\",\"1ev2ohm6z99\":\"\",\"l41e96luyw\":\"\",\"1hxj3rwwbml\":\"\",\"cic3xpud6k\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor; mother Rei; younger brother Natsuo and younger sister Shoto. The eldest brother, set aside when his own fire proved too much for his body, was lost as a boy in a fire on Sekoto Peak and is mourned as dead; the family keeps an altar for him.\",\"fddbpqcdxh\":\"=Guilt: the feeling that she could do nothing for Shoto when Shoto was small has never left her.\",\"ecs1x2uz33\":\"=- Rei Todoroki: her mother, sent to a hospital after she scalded Shoto's face when Shoto was small. Fuyumi has visited her there for years.\",\"17j95961837\":\"=- Shoto Todoroki: her younger sister, the youngest of the four, born with both powers and raised apart from her and Natsuo.\",\"1lsyfzdy186\":\"=- Izuku Midoriya and Katsuki Bakugo (MHA-19): Shoto's classmates, who trained with Shoto at their father's agency over the winter. She had the three to dinner. Natsuo left early, a villain called Ending seized him on the road, and Bakugo pulled him free.\",\"preszm51ar\":\"\",\"f2fjhc938q\":\"\",\"25pvbwwr4jo\":\"=- Shoto Todoroki: kept from her as a child; she saw what their father did to Shoto and could not make herself step in.\",\"17eaxhreguf\":\"=- Shoto (MHA-09): since their father allowed it she has looked after Shoto, doing the parent's chores their father thought beneath him, the parent meetings at Shoto's school among them.\",\"4wg0ulc9h2\":\"=- Shoto (MHA-16): Shoto sympathises with her wish for a real family.\",\"cu7h4gzqad\":\"=- Shoto (MHA-19): she was glad to learn Shoto has friends at U.A. Shoto is grateful to her for what she meant by the winter dinner, though it went badly.\",\"1jrdlzxia4j\":\"\",\"1ujrb52slke\":\"=- After Kamino (MHA-10): Shoto, gone to see their mother again, left her messages unanswered and came home late. She told Shoto she had been worried and scolded her for going out when things were so dangerous, then told her nervously that the crashes from the training room were their father, at it since he got home.\",\"2566ibxp6xt\":\"=- The homecoming (MHA-16): she had dinner ready for the whole family, greeted her father happily, congratulated him, and told her glaring brother and sister to at least say hello. When Natsuo shouted at their father and stormed out, she panicked and told Shoto in a rush that she was glad things were getting better and hoped they could soon be a family. She watched Shoto tell their father that she had not forgiven him but thought him a great hero, and was a little relieved. When her father got up and she asked where he was going, he said he had used the wrong words with Natsuo.\",\"1hay6i4s0a4\":\"=- The winter dinner (MHA-19): on the phone with her father about Shoto's work at his agency, she told him to bring the three students home and promised an amazing dinner. She introduced herself to Izuku Midoriya and Katsuki Bakugo, was delighted that they enjoyed the food, and tried in vain to keep Natsuo from leaving. While the three helped her clear the table she asked Shoto how she felt about their father now, and admitted that she too resents him at times but wants to get past it for the family's sake. As the three left, her father thanked her for the idea, and she answered with a smile.\",\"fxk3xobm2q\":\"1\",\"1o8fiy071ka\":\"0\",\"1wdc6xugz6m\":\"*\",\"18n9lxqq2cv\":\"=- After the fire (MHA-23): when Shoto said it was as well they had been there to cool Toya, since her ice alone might not have been enough, Fuyumi heard it with alarm. Then Shoto collapsed, Himiko Toga's flood of copies swept toward them, and their father pulled the family under him until the flood came apart in the air. Recovery robots took them to Recovery Girl, and Natsuo watched over Fuyumi, their mother and Toya while their father and Shoto went back to the fight.\",\"2e9a9jrsisf\":\"*\",\"evv1zieg6z\":\"\",\"2ah3lnc2r2n\":\"\",\"efjxi4z22g\":\"2\",\"27bf3yrsb4a\":\"\",\"szdl8e9w98\":\"1,2\",\"24vh08v7s17\":\"0\",\"lusavzrexj\":\"\",\"o1zuk9h54m\":\"\",\"16ly4v5lkyt\":\"\",\"2b8vw4fwiz0\":\"\",\"1im6uphqsgx\":\"1\",\"1xvjl2j3pu6\":\"\",\"5vma629bfd\":\"1,2\",\"2d6jh4zg8e\":\"*\",\"2aquqk6cn8h\":\"2\",\"4gjs5hb9j6\":\"2\",\"2akyhap36f8\":\"\",\"1wqclmz21ki\":\"1\",\"4qvo7ge629\":\"*\",\"1kclu7h4p44\":\"\",\"xzmvn5yuer\":\"2\",\"m69vyfoon5\":\"*\",\"zsuw9994ut\":\"=- Shoto Todoroki: her youngest, a U.A. student in Class A, hero name Shoto. Since the Sports Festival Shoto has come to see her. The burn scar around Shoto's left eye is from her.\",\"2cpc0jqxryk\":\"=- Fuyumi and Natsuo (MHA-16): the two came to see her together, and she was glad of it. Fuyumi brought clothes for the cold week ahead, which Rei looked forward to. Rei told Natsuo he looked lively, Fuyumi teased him about the new girlfriend who kept him away, and he told his mother she had a healthy colour. She told them about Shoto's letters on school and her friends, and that she was glad Shoto was working to catch up through the remedial classes for her licence. Natsuo asked why Shoto did not just text her; she said she could not have a phone in the hospital, and he urged her to get one. Then Natsuo brought up their father's rise to Number One. Fuyumi tried to stop him, and Rei let him go on. He said the world had no idea what their father had done, and that in ten years he had never apologised to her. She told him that was not so: their father had come many times, each time bringing the flower she once told him she liked. She did not think he was leaving the past or his family behind; he was trying to face them.\",\"4asbk48dzs\":\"=- New Year's Eve (MHA-19): Shoto came to see her, and they had lunch together in the hospital cafeteria, the first meal the two had shared like that in a long time; Shoto saw how much better she was. Shoto told her that she had her provisional hero licence at last, and Rei was very happy and proud of her.\",\"zbp8o1y91\":\"=- A letter (MHA-19): later that winter she wrote to Shoto that she hoped her daughter would not catch cold in the chilly weather to come, that she had been going on more outings, and that her doctors said she could be discharged soon. She wanted to live with her children again, and to make up for her past mistakes.\",\"1tcd4t85htz\":\"=- Central Hospital (MHA-19): with Fuyumi and Natsuo she went to Central Hospital, where Enji and Shoto were being treated. Reporters crowded them at the door with questions about Endeavor and Dabi, and they walked past without a word. They found Shoto among classmates, unable to speak for her burns, and Shoto was surprised to see her mother at the back. The four went in to Enji together and found him in tears, apologising. When he began to speak of the pain in his heart she cut in to ask what pain he meant, and told him the rest of them had carried those regrets far longer than he had. Startled, he asked why she was there. She said she had come to talk about their family and about Toya, the flower he had once given her in her hand, held upside down. As they went back over how Toya was lost, she told Enji he could not claim to hurt more than anyone, and that he was not the only one who had failed to see their son. She asked him why he never went to Sekoto Peak; he said he had not known what to say to the boy, and she said that she had not known either. She told him the burden was not his alone, that even with his heart breaking they would make him stand, and that he had no choice but to fight Toya. Stunned, he asked whether she was truly his wife. She said Shoto had suffered more than any of them and had every right to hate her, yet still called her Mom, had made friends at U.A. and was doing all she could to save them: she was the family's hero.\",\"tpk3yj1vcj\":\"*\",\"10mntrjfgno\":\"\",\"2ewxcv9av78\":\"0\",\"121u23eqgkw\":\"=- The visit (MHA-23): recovered, she comes to Central Hospital to see Toya, pushing Enji's wheelchair. Fuyumi and Natsuo tell Shoto she did not have to come, Rei says the same to the two of them, and Enji says it of her. The staff warn them that Toya can speak for only a few minutes a day: his body is ruined, the life-support pod he lies in is all that keeps him alive, and he is dying slowly. Enji tells Toya he is retiring, and that he will come every day so they can talk. When he tells Rei, Fuyumi and Natsuo to use the time Shoto won them, Fuyumi says she wants to talk too, and Rei says there is so much she wants to say. Toya only watches as his heart monitor quickens, and the staff send them away until tomorrow. Before they go Shoto asks Toya his favourite food; soba, Toya says, and Shoto tells him it is hers too.\",\"pzdad3wo2w\":\"5,6,7,8,9,10,11,12,13\",\"yj71bo5ev7\":\"\",\"wem3bwfkbs\":\"=When Enji began training Shoto, in her early childhood and without mercy, Rei tried to stop it and was struck for it. She comforted the girl and urged her to push through, and when Shoto said she was afraid of growing up to be like her father, Rei told her she was not bound by her blood and could become whatever she wanted.\",\"1ouzg3qad7b\":\"=On the phone to her mother one day she said she could no longer cope with the marriage, was afraid of her own children and could not raise Shoto any more, and asked for help. Shoto appeared in the doorway, the red of her father's hair on her left side, and Rei snapped and threw the boiling water from a kettle beside her over the child. The next moment she came back to herself, wept, apologised to Shoto frantically and tried to soothe the burn with her ice. Enji, without sympathy, had her committed, and spoke of her as a madwoman.\",\"1fh3oh5u9m8\":\"=Her eldest was lost not long after. The news brought on a relapse so severe that Shoto was not allowed to visit her for a time. For about ten years she did not see Shoto.\",\"4sosfd6efw\":\"=The day after the Sports Festival she was at her window, looking out, when Shoto came in, and she turned to her. When she apologised, Shoto told her she had never held it against her, knew Rei had not meant to hurt her, and had forgiven her long ago. Through her tears Rei smiled. Since then Shoto has come to see her on her days off, and the two have grown close again.\",\"yl232s7t0p\":\"=For Shoto: that she be happy and save people. Rei told her so the day Shoto came back to her.\",\"3i35rjd0g7\":\"\",\"d3r0nyrdi\":\"\",\"177j6nkmfn8\":\"\",\"11rzslaxgph\":\"\",\"1ooeuwskffo\":\"\",\"1uxa0o1115f\":\"3\",\"6s4c8gvtd9\":\"3\",\"1n5l3u2dzlp\":\"\",\"1nvoe9x23zw\":\"\",\"23l1xm4w4pv\":\"3\",\"bphnwhkgqv\":\"\",\"5ccz01m8bc\":\"\",\"exdbx9zn9m\":\"\",\"1s6rnozui9p\":\"8\",\"16nijhse69j\":\"\",\"1w1c6hyxzn1\":\"\",\"28npoxfuzbo\":\"0,3\",\"zijb1novsr\":\"\",\"17e0oumgyti\":\"\",\"1hq4sk9b88j\":\"\",\"1737ygt5m7f\":\"\",\"hokza26jqb\":\"\",\"1hgtzt3ruc6\":\"3,5\",\"28eimvdeqmd\":\"1\",\"ewl2v3ay1x\":\"\",\"g5i7r5gdmo\":\"\",\"1fvtwypxwsf\":\"=At Gunga, with his mother, his brother and both sisters round him and every one of them looking at him, he was glad for a moment and wondered why it could not have come sooner. Then Shoto's ice put him out. With the breath he had left he told them he hated them and wished them all dead with him, and his father apologised to him and to the rest.\",\"zb4yyscjmx\":\"\",\"2de62kzd1kz\":\"0,3\",\"21e9bzmx1de\":\"1\",\"cnwi1yy5ay\":\"=- Shoto Todoroki: Endeavor's youngest child. Hawks respects her deeply for not turning her back on her parents after what they did to her.\",\"2dbvob2nhz7\":\"\",\"1phl9nj5mxd\":\"0,2\",\"18esnpz5sq1\":\"\",\"284lcmpz436\":\"*\",\"236lnltwbyt\":\"\",\"cnjk6mtl68\":\"=Shoto Todoroki: Classmate and eventual colleague with a quieter social style and her own complicated family history. Shared danger and school life can build friendship. Ochaco's empathy does not make her the automatic person to whom Shoto explains every private detail. She can offer an opening and let Shoto decide how much to say.\",\"18rnr6er0mm\":\"*\",\"1saxqg264lp\":\"\",\"20tf55wgb25\":\"\",\"2dvli6walfm\":\"\",\"uajkuoiwzu\":\"\",\"38ru081cd6\":\"\",\"mn22eqv25z\":\"\",\"1425fqmja59\":\"*\",\"24lwrx64rw7\":\"\",\"6plhmg7b1k\":\"\",\"uxi5xvs1rl\":\"\",\"cl1ek7siir\":\"\",\"6kmns5g93r\":\"\",\"14jwrwrsdt2\":\"*\",\"nho5wc4pxu\":\"=The practical exam with Shoto becomes a turning point because Shoto recognizes her judgment and asks for it. She has to act on that invitation, choose a plan and carry it through against Aizawa. Passing does not remove doubt forever; it gives her a concrete experience of being trusted and proving useful under pressure.\",\"1g3166thorj\":\"=MHA-07: The practical exam pairs her with Shoto against Aizawa. Shoto's invitation to use her judgment and her commitment to the plan mark the confidence turn. The successful outcome is reached through the exercise, while future situations may still provoke doubt.\",\"223o9d2adhs\":\"=Shoto Todoroki: A fellow recommendation student and the partner whose expressed trust helps her act during the Aizawa exam. She respects Shoto's ability while learning that Shoto's confidence in her judgment has substance. Their established bond supports cooperation and friendship; how close it grows remains dependent on actual play rather than the exam's emotional importance alone.\",\"s23ce135tz\":\"\",\"29crp0htywt\":\"\",\"4esmde90fd\":\"1\",\"22ufn6v8181\":\"\",\"j6vtgov4ad\":\"\",\"222hzem1dkn\":\"\",\"15tnljaj7ks\":\"\",\"23myjyxwy6a\":\"\",\"tgtotc8mbd\":\"\",\"15l66qai9f2\":\"\",\"tsy409yzuc\":\"\",\"70ftmajzzm\":\"\",\"1b7u5p46t5w\":\"\",\"2757ps27e9v\":\"\",\"2fxbjja226k\":\"\",\"26ed9gtx6hn\":\"\",\"1s6rayedn7n\":\"=Shoto Todoroki: Intervenes at the border, saves Rody, and captures Sidero. Shoto's actions change the partnership's ability to continue. Shoto is not the opponent she faces in the later headquarters duel; that battle belongs to Leviathan.\",\"1q7s41kyenl\":\"\",\"vhhn3wi788\":\"\",\"14159wbxwwd\":\"\",\"17ibsg66nz7\":\"\",\"26dp9m9civh\":\"\",\"tmia1nytla\":\"\",\"ssxtrmkjal\":\"\",\"r35jfr2tr9\":\"\",\"5pipf9zf8j\":\"\",\"nu1j5eae00\":\"\",\"2exllwld3gl\":\"\",\"1or35cq50x2\":\"\",\"dbdbdvhsgn\":\"1\",\"1z5cu0fsw1w\":\"\",\"ks8ohlqh4l\":\"0,1\",\"12ywen64ihq\":\"\",\"10piytu23r6\":\"\",\"v4z5wae3qa\":\"\",\"1zvj4no9ya6\":\"\",\"2gbj3x20gqs\":\"\",\"rk400gwmbs\":\"\",\"1240gby18v1\":\"=When asked to hold a position for another person's preparation, she can do the disciplined work. Her Kamino role is not a request for her to stand decoratively beside Shoto. Timing, interference, and the ability to absorb or redirect pressure are what let Shoto act. She can demand focus from Shoto without taking possession of Shoto's family conflict.\",\"amyf9two5r\":\"\",\"161py6m4gfs\":\"=Kamino support — reached MHA-22: Following the heroes' separation operation, she works with Kido and Onima to support Shoto against Dabi. She states her continuing professional trust in Endeavor and makes the commitment to Shoto concrete through protection while Shoto prepares Phosphor. The first stopping effort succeeds temporarily, and she reports it.\",\"wq39fhgogn\":\"\",\"1qjd7b1tv34\":\"=Shoto Todoroki: An intern who arrives as both a developing hero and the agency head's daughter. She challenges any assumption of special comfort, recognizes the work, and later protects Shoto at Kamino. Shoto's preparation and decisions remain Shoto's own. Support does not require Shoto to reassure her about Endeavor or thank her in the middle of every dangerous moment.\",\"1us2bdvy2cd\":\"\",\"a7z6jitskw\":\"\",\"pc4zz0mnf3\":\"\",\"hb16k03jiv\":\"=Shoto Todoroki: Connected to Inasa's conflict and later cooperation. Nagamasa can see the consequences of their behavior while remaining outside private family knowledge. He does not need to choose one student as entirely right in order to want both to act usefully.\",\"1x6czdglosk\":\"\",\"1aezvmb67js\":\"\",\"1l6fop76wzr\":\"0\",\"25pdkp4h5qf\":\"=Shoto Todoroki: A recognizable U.A. student whose autograph she requests at the examination. That supports social enthusiasm and awareness of Shoto's public performance, not an established friendship or intimate knowledge of the Todoroki family. She can later recognize that the actual person has concerns outside the image that made her excited to meet Shoto.\",\"1rjwa5m08to\":\"\",\"2296m03aci3\":\"\",\"20nghp0gm2z\":\"\",\"1ya39j4txu9\":\"\",\"1ahrq6q5too\":\"\",\"puqlosngbl\":\"\",\"b2z7fgsibr\":\"\",\"1txz0j049nf\":\"\",\"25beinoy4af\":\"\",\"c8jbx50bce\":\"\",\"1jj9strwy5h\":\"0\",\"1lysfpazm7k\":\"\",\"81kjpspeb3\":\"\",\"1nbx8aa3qva\":\"\",\"2eyhq5v3tp5\":\"1\",\"b0djpq57ra\":\"\",\"l82qyre14d\":\"\",\"10qatfidx7a\":\"\",\"1vta9lgujzx\":\"\",\"209z4erbion\":\"\",\"1u7770lmb0t\":\"\",\"299whyppwrb\":\"\",\"1vgccd37w92\":\"1\",\"214i7gcn12q\":\"\",\"eismrmdj9p\":\"*\",\"kowmoot49t\":\"*\",\"zfcdmv4ew6\":\"\",\"w2k64aszj5\":\"\",\"xawwym85w6\":\"\",\"1e32gqa2bbd\":\"\",\"1rqhxd6klpo\":\"\",\"v2c2kyvhnm\":\"\",\"1e1qovtj6dy\":\"\",\"fzbsd96cw4\":\"\",\"21oh3p5343q\":\"\",\"29xd1aeu81x\":\"\",\"19786i33bas\":\"\",\"21u8jtxnj8u\":\"\",\"z07b7p6l1h\":\"\",\"2e65i6cctxz\":\"\",\"25w844kgds0\":\"\",\"lyygzq6hh9\":\"\",\"1axtyq8dbiz\":\"*\",\"tunpy20vwp\":\"\",\"zrweu5jzn3\":\"\",\"21rg0zl6ogd\":\"*\",\"1x66wnbtkx0\":\"\",\"d0qeoa0oq8\":\"\",\"1q5g1rb6wj0\":\"\",\"217iwbe3ygf\":\"\",\"17f2qzdarsk\":\"\",\"n6lnlb1kxg\":\"*\",\"260l30psjcb\":\"\",\"ofpb8t2axu\":\"\",\"16fsd9hgzkg\":\"\",\"uqoz5s42l7\":\"\",\"1lgpeyaxamc\":\"\",\"1hp54l755nm\":\"\",\"w7j8wtrl9a\":\"\",\"1kzout5gyea\":\"\",\"tti5f536vh\":\"\",\"1664ihhm6hv\":\"\",\"29fu5u0grmp\":\"*\",\"29u821yok51\":\"\",\"89v42nnugl\":\"\",\"1w35w09bj4c\":\"\",\"122rpagvtsq\":\"\",\"se75j5hgxh\":\"\",\"p0o4qwga0o\":\"\",\"15ijt7eph54\":\"\",\"1e3tmylwju7\":\"5\",\"1vb2ij3b59h\":\"*\",\"14lmsozo2nm\":\"\",\"1wg6zn7zhpn\":\"1\",\"t8vnesyolm\":\"\",\"11vq8qguct1\":\"\",\"1nr0vzwd5x3\":\"\",\"1s5f4xo43pv\":\"\",\"1ht1ux735w2\":\"0\",\"1b1lx6fs229\":\"0\",\"4sp3gzdsnc\":\"\",\"c2gc7ur6v1\":\"1,2\",\"ijvrzfyd69\":\"=- Shoto: Rei tells her that she may become whoever she wants to be.\",\"ufb5vcz65z\":\"\",\"21k7fr1zj34\":\"*\",\"29g5sxzjog\":\"1,2\",\"2177kmurapl\":\"\",\"26owa4hsvoh\":\"\",\"ik44i9i0rd\":\"=Family: his wife Rei; his daughters Fuyumi and Shoto; his son Natsuo. Toya, the eldest, has died.\",\"8pziqj4lbl\":\"\",\"2cy8mnd63eb\":\"1,2\",\"22pb6pxd8px\":\"\",\"3n99oi6x0o\":\"\",\"194e6w6z9rt\":\"3\",\"1voug7u2jvu\":\"6\",\"1oif1c8rs7a\":\"\",\"oqecncch84\":\"\",\"16woxscxav7\":\"3\",\"294hr3w5e0m\":\"\",\"1wdi2ez2v87\":\"\",\"17jultrx4le\":\"\",\"tjs288pt7\":\"\",\"150tz1qcw\":\"\",\"opq47u5c95\":\"\",\"10sx1ulfpa\":\"1\",\"1a9xwrsgeub\":\"1\",\"dtcrqc8027\":\"\",\"r4aks9m286\":\"*\",\"x8ifem4ph7\":\"\",\"2am56sxc93d\":\"4\",\"y3pai1ht6a\":\"\",\"1aovim6fhjx\":\"\",\"26piy4yngbw\":\"\",\"l5yr0ajhwe\":\"\",\"1um2c935fvn\":\"\",\"gg2sk5vph4\":\"0\",\"ez1j6a4r5v\":\"3\",\"jr9b9rw4il\":\"\",\"bhcdvy4jq1\":\"0\",\"26mecp8654h\":\"\",\"d5sd9ixpei\":\"\",\"36azyh2kkg\":\"\",\"1ucd0u2kb8e\":\"\",\"1aotg01nsr2\":\"\",\"1ao58cik5cg\":\"\",\"1r9v5yl9ddn\":\"\",\"tq8vw8sxx4\":\"\",\"l3kicqyoh5\":\"\",\"feiyexbfvg\":\"\",\"33h65rfvip\":\"\",\"ukuwlqvztg\":\"\",\"1cb8lb5ufxy\":\"\",\"1w6ffwxd8k6\":\"\",\"adzsadf3zq\":\"\",\"1ff7vxhfntd\":\"\",\"jkoog4xjsh\":\"1\",\"1cixy4saw85\":\"2,4\",\"2epu01sbdcn\":\"\",\"1pcfcmiu8ey\":\"\",\"2fthk9hah2y\":\"\",\"hsuc04yjav\":\"\",\"epppmppkt9\":\"\",\"59f7elltq8\":\"\",\"1xzbt7nn1vf\":\"\",\"whw5z0qqwj\":\"\",\"2f3dk1lupd6\":\"\",\"21otqshxylt\":\"\",\"8zbwmepw5s\":\"\",\"1e68o3jo4jk\":\"\",\"k6aqztsge8\":\"\",\"1jjptv3jd46\":\"\",\"152osicbdkd\":\"\",\"1zgh87xzjlx\":\"*\",\"12kk4mpe4ls\":\"\",\"1kflojxc8qv\":\"\",\"pzt4d2kfp0\":\"*\",\"yv214yaxhv\":\"\",\"oy72arpwjr\":\"\",\"1o22fmw70lp\":\"\",\"ax43f2web6\":\"*\",\"139ttm7rgrv\":\"=Low, and breaking off. She guesses at once that the two in the doorway are Shoto's sister and brother, greets them, and tells them why Shoto does not answer.\",\"22b7su8d5tv\":\"\",\"2bvj51qjqiw\":\"=Two weeks to prepare, then the day itself with the pros in the stands. Momo spends the time reading up on what things are made of. First comes the obstacle race. For the cavalry battle Todoroki wants Momo in her team, with Iida and Kaminari, for insulation and defence. Whoever gets through stands alone in the ring.\",\"2eajeuvuy0r\":\"=Eager to be noticed, and expecting to be. In Todoroki's team she does exactly what Todoroki tells her. Alone in the ring there is no one to give the plan, and she feels it. If she loses there before she has made one useful thing, it shakes her more than the defeat itself.\",\"hz3eob5dqf\":\"\",\"11bf90lwwmi\":\"=Being asked for help makes her glow. For the practical she has lost her trust in her own head. Todoroki plans at once and she follows; she sees a weak point in Todoroki's plan and keeps it to herself. If Todoroki stops and asks what she thinks, she can hardly believe it. Then it comes out: “I do, Todoroki! I do have a plan! A special operation to beat Mr. Aizawa!”\",\"20ffq33fbc4\":\"\",\"2mofco4wgz\":\"*\",\"18z2vkcxite\":\"\",\"49aunksi8w\":\"\",\"116pawkxpqf\":\"\",\"2dh56i10vtj\":\"1,2\",\"p06w6iis4u\":\"\",\"28gu3xqjaf\":\"\",\"283tlepgnr8\":\"*\",\"s4mlu3epm\":\"\",\"f4jgtrdpyc\":\"\",\"xdctd29orx\":\"=Back to complaining: even straight out of the bath Todoroki stays far too cool for his liking.\",\"sy4si3drbw\":\"\",\"g338g59x84\":\"\",\"h1d51kmxnd\":\"5,6\",\"16omyp8sybv\":\"4\",\"1yd2771hqyi\":\"1\",\"gt0ncc7yer\":\"\",\"24zdzwnywa4\":\"\",\"1wdkcndgkfg\":\"\",\"1w9vhabj71n\":\"\",\"1qkhs0q6ubc\":\"1\",\"1w9oi05l3v4\":\"\",\"rcmixk5yl5\":\"\",\"2cq0oevpkib\":\"\",\"gbzik2op0j\":\"\",\"1udt2m2k3z5\":\"\",\"mv8ofunam8\":\"0,2\",\"1ib0ul6quki\":\"\",\"1vtzm1vxa28\":\"\",\"1utundyzd4s\":\"\",\"9jpfr66x0o\":\"\",\"kdm96xc6x\":\"*\",\"x75xij849z\":\"\",\"22to5fzgvru\":\"\",\"1l8p2klrfwn\":\"\",\"1tm9hxinxzy\":\"\",\"28izv34z2z6\":\"\",\"yshezrpcxk\":\"\",\"1i2lsmxdsd0\":\"\",\"h356ei1n53\":\"\",\"295lxe3op3p\":\"3\",\"1q5ujkrw8xz\":\"\",\"15jcaqi2r2r\":\"\",\"9dvip8ohw9\":\"\",\"29qr6q0gdbg\":\"\",\"1afz8nnzc5b\":\"\",\"wxva8aqbzj\":\"\",\"1230slnjhid\":\"\",\"l8r0pjvn0t\":\"\",\"1r9cb39old9\":\"\",\"2bwododmzi6\":\"\",\"yrnwmlglyh\":\"4,5\",\"nqik75ymsr\":\"4\",\"1qxayqdyx5c\":\"\",\"21y163rcy2d\":\"0\",\"1ox1lueyk9e\":\"2\",\"oknkzhqpz8\":\"\",\"shlmhnbq6i\":\"\",\"ung86vuzt7\":\"0\",\"75w3graaq6\":\"\",\"vdc3c3dbdd\":\"\",\"2eq29b6r34u\":\"\",\"29wtse4kq6b\":\"*\",\"148gzb5f224\":\"\",\"25ck1w1e4ba\":\"*\",\"155oz69cj5v\":\"*\",\"9rqrpeqv7y\":\"\",\"1eykvzqzob3\":\"\",\"1b9kp3dhn72\":\"0\",\"2go42xc9zs6\":\"2\",\"12syo9qgk8z\":\"\",\"183ckepwb2q\":\"\",\"1nmmbk2fu9m\":\"\",\"2f6bvsldaxm\":\"\",\"2dkbtcpjwsa\":\"\",\"vchgq9plu8\":\"\",\"thjq2mfkwt\":\"\",\"pbkp39ivqj\":\"\",\"163tdihz8g7\":\"0\",\"24jj2tqpm9m\":\"\",\"20qhpivtc4c\":\"\",\"1mq4hvdzmxo\":\"\",\"1z7ma8etjco\":\"\",\"25rmnc64lv0\":\"\",\"5ns1yt6v1u\":\"\",\"gpdiyqhfep\":\"\",\"1459aawkxks\":\"\",\"191073iyc52\":\"\",\"14ffv0yjy7r\":\"3,5\",\"1u9cw9ceomd\":\"\",\"1qdw7syqvfr\":\"\",\"10uxn1tqwb9\":\"\",\"13qiv5tjcai\":\"0\",\"njq7w6cje1\":\"1,2\",\"11pg4f44bhq\":\"4\",\"29fxmrntarf\":\"\",\"1fi8mvzsik5\":\"\",\"kzxkiklwht\":\"4\",\"tgpyp6p1sg\":\"3\",\"1ildapfmyhj\":\"\",\"x62iwjj8m0\":\"\",\"ojy05k71s9\":\"\",\"3dps5pxbyc\":\"2,3\",\"2wsl7vmfs9\":\"*\",\"1rnmrneg8kf\":\"\",\"vqzjj0prlw\":\"\",\"88udbiqexw\":\"\",\"12q0km7ya3i\":\"\",\"1y88nled2pi\":\"\",\"x6ekw8x3ce\":\"2\",\"12xyhb9yizg\":\"\",\"z8sxb2ywti\":\"\",\"10bp020fs1r\":\"\",\"1zj2f0sylci\":\"\",\"2g1zsqgcb3u\":\"0\",\"1ww4b9r48ch\":\"\",\"eixpqeejsi\":\"\",\"28wf55gaach\":\"\",\"db8xpatcq1\":\"\",\"2ei0dmunput\":\"\",\"qekfchdlgo\":\"\",\"1h1wx3zrb2r\":\"\",\"wawmmsrh69\":\"\",\"5hxw2izxid\":\"\",\"75p61v1pre\":\"\",\"1mv1rlae0yo\":\"\",\"29grcd7y1xw\":\"\",\"1x57tplcqca\":\"0\",\"263m0lbavq6\":\"\",\"zzipeqvbrq\":\"\",\"qo2lp6338n\":\"=Fuyumi teaches at an elementary school and lives in the big family house with her father and Shoto. All the cooking is hers, ever since the housekeeper hurt her back and retired. Shoto starts in U.A.'s Hero Course this spring; the parents' meetings and the rest of what a parent does for Shoto fall to Fuyumi, because their father thinks such things beneath him. Natsuo is away at university and seldom comes. She visits their mother in hospital by herself or with Natsuo and brings her clean clothes.\",\"1szmrfkjmb1\":\"=She may look after Shoto. In Shoto's training, or in anything else her father has decided, she has no say. Her ice is untrained and no part of her work.\",\"2chelqpqkwq\":\"0,1\",\"1dfk9h8av7h\":\"=She can see that something in Shoto has changed since the festival. What it was, and that a classmate called Izuku Midoriya had to do with it, Shoto does not tell her.\",\"179vlxr99mb\":\"*\",\"nomwjmz4go\":\"=Something in the family is mending that she had only hoped for. If news comes that Shoto has been hurt in Hosu, or that villains have attacked the camp, all her calm goes: she wants to see Shoto, then she looks after her.\",\"vp1p7qym6q\":\"=From their mother and from Shoto she knows that the two talk. Shoto has not forgiven their father; she went to the agency to learn. What really happened in Hosu Fuyumi knows as the news tells it.\",\"nr9xjfw3hm\":\"=Worried sick, and angry with Shoto for it. When Shoto stands in the door at last, Fuyumi is relieved first and then scolds her for going out when things are so dangerous.\",\"1jxkqg3ofda\":\"=Shoto has not told her that she may have been anywhere but at the hospital. If this is All Might's last fight, her father comes after him, and he will not have earned the first place by anything he did himself. From the noise she can guess what he thinks of that.\",\"1fr6vuh0ggj\":\"*\",\"198nzzm8zu7\":\"*\",\"2d7r7cbqllj\":\"=Her father is the Number One Hero because All Might has gone, and he is furious about it. Shoto will sit an exam for a provisional licence in September; how it goes Fuyumi will hear from her or from their father. Nobody outside the family has been told what lies behind Shoto's scar, as far as she knows.\",\"162g2xa92si\":\"*\",\"4xdz5qb9cg\":\"=Fuyumi teaches, cooks, keeps the house for her father and herself, and goes to the hospital. Shoto lives at school; she did not pass the licence exam, and has extra lessons for it at weekends. Since she can seldom visit, she writes to their mother instead, who keeps every letter.\",\"pfqyu62a6d\":\"\",\"2e6yjbdpu3h\":\"=Shoto told their father at that table that she has not forgiven him, and that she wants to see what kind of father he will be. Shoto understood what Fuyumi had wanted from the evening. Fuyumi knows about the flowers, and that their mother is still afraid of the man who brings them. What became of the League of Villains she has not heard.\",\"284bncyq69v\":\"\",\"2b9q9xs1kbc\":\"\",\"if0i6at8x0\":\"0,1\",\"q9u08jjl9b\":\"2\",\"ixdc4y8zjw\":\"*\",\"1cykgizlkdh\":\"*\",\"j46gpn3p95\":\"\",\"1j5u7kh7hkd\":\"\",\"12xno4afrd\":\"0,1\",\"27u04pskmif\":\"2\",\"28r4sppugev\":\"=Away from Enji and in treatment she has become herself again, quiet and kind. What she did to Shoto has not left her. She does not ask why Shoto stays away.\",\"1z63pkf0c5s\":\"0,1\",\"16gr578ktb6\":\"=An ordinary day off for everybody else, the day after U.A.'s Sports Festival. Rei is at her window, looking out. If the door opens and Shoto comes in, nobody has told Rei that she would: Shoto was a small child when Rei last saw her, and she comes by herself.\",\"1mt2i8blx2l\":\"*\",\"2b7x0n51do9\":\"=Shoto has forgiven Rei, long ago, as she told her, and now comes to see her on her days off. Shoto tells her about school, and Rei asks. Fuyumi comes as before, with clean clothes.\",\"7xaxl7lkn6\":\"*\",\"1ojwzoizpmv\":\"*\",\"c80mwdfuwh\":\"\",\"1s5tybunjui\":\"=Natsuo respects that she has some faith in his father and does not share it. He has a girlfriend at university, and Fuyumi teases him about her. Shoto wrote that she was working hard to catch up with her class. How Shoto has done in the joint training Rei will read in the next letter.\",\"98761z058y\":\"=Shoto means to come on New Year's Eve, and there is time for the two of them to eat together in the hospital cafeteria, which they have not done for a very long time. For the winter Shoto works at her father's agency, and Rei writes to her.\",\"hdme7pfsja\":\"=If Shoto tells her that she has her provisional licence at last, Rei is happy and proud. Of a new house that Enji may want to build for her and the children she knows only what one of them tells her. If something happens to Natsuo on the road one night, she hears of it later. She has not met Shoto's friends.\",\"188kr9ioyjq\":\"\",\"1ol456g2g6m\":\"\",\"783aedloa8\":\"\",\"jqt0up4ewd\":\"=Rei lives in the shelter at U.A. with Fuyumi and Natsuo, among the other people who have had to leave their homes. After ten years of visits she has two of her children round her all day, and the third in a dormitory on the same grounds. If Shoto and her class move out for good, Rei goes with the others to wish her luck.\",\"9kgss8knm1\":\"0\",\"22orzuiyum8\":\"*\",\"2b1scvsncwq\":\"*\",\"2ld6gslnh2\":\"\",\"1wr9jpjhdn6\":\"0\",\"1saj5v6dgzy\":\"\",\"2bn1n0l5ivv\":\"\",\"ff1yrnf1hd\":\"\",\"2bz2h2imuwx\":\"\",\"1mahgwdmdt5\":\"=Camie has been let into the course after all and joins it today, with Inasa beside her and Seiji looking on. At the entrance she meets Shoto Todoroki and Katsuki Bakugo of U.A. The commission's man, Mera, explains to everyone why she has been added. If Gang Orca sends the other three to win over a class of unruly children from Masegaki Primary School, he sends her with them.\",\"1n5rj6ghra4\":\"=Takes to Shoto on sight. She tells her how much she looks forward to training with her and asks for her telephone number. She likes children and hugs the first one within reach; if the girls hiss at her, that does not put her off. If all four get nowhere, she is the one to say that they should show the children who they are with their Quirks and not meet force with force.\",\"t8o0phvjmi\":\"=To Bakugo's face, in slang: his way with children is out of date. If she has to take the test with three who failed, she asks Gang Orca why. If she makes an image of Shoto, it speaks more sweetly than the real Shoto ever would.\",\"535tymf9u2\":\"=In good spirits. Since she saw how kind Shoto was to the children she likes her even better. Her school does not allow her to date schoolmates, as she has remarked in passing.\",\"7r0tjlb0aj\":\"\",\"1vujaznbmg3\":\"\",\"djcv8der7v\":\"\",\"3vdmkcshqy\":\"\",\"18n4gh2hsbi\":\"\",\"1zegnhblvv6\":\"\",\"12aoydhp4yb\":\"\",\"10ouwx4uf1a\":\"2,4\",\"1jz42xxzf7s\":\"\",\"10axp1f4fcv\":\"\",\"1u4esk1h5pn\":\"\",\"1sodwcgxg6l\":\"\",\"c0irpn9gw1\":\"\",\"1v2024tzble\":\"\",\"10fnh8cs5ir\":\"\",\"nxinoq3o2l\":\"\",\"o1e17ycdnq\":\"\",\"1coa9w34rv8\":\"\",\"282vknfgkn9\":\"\",\"155bvmmmux1\":\"1\",\"13a869ef54e\":\"1,3,4\",\"cswvpcjrx5\":\"4\",\"162uwv1xbtt\":\"*\",\"1tibi2yaa5j\":\"0\",\"cy9rm7hvut\":\"*\",\"6us2mzwg5v\":\"*\",\"w2ksd9gxm1\":\"\",\"2ck9q15wb64\":\"*\",\"24egt398r5\":\"\",\"ms6h6nwlkw\":\"\",\"13mh8ef0x50\":\"\",\"1rwrps0pp3r\":\"\",\"i4ro641p2\":\"\",\"2fx4shwtgd5\":\"\",\"qxjllr3k8p\":\"=Shoto is starting in U.A.'s Hero Course, as their father always meant her to. Natsuo hardly knows her: as children they were kept apart, and he could not say what Shoto likes to eat. Shoto has not visited their mother for about ten years. The eldest brother is dead, and Natsuo holds their father to blame.\",\"250db50m8ad\":\"=After ten years Shoto has gone to see their mother, and she goes again on her days off. Natsuo hears of it from their mother and from Fuyumi. For the rest it is lectures, his own place and the hot months of the year.\",\"w7aflr2qzy\":\"=Glad for his mother. The heat gets to him, and he says so. If there is news that Shoto has been hurt, or that villains have attacked U.A.'s summer camp, he wants to hear from Fuyumi how Shoto is.\",\"24j8i2btgkn\":\"0,1\",\"1nmwhcmhrza\":\"1\",\"9cojeaofbw\":\"\",\"zn3bai69u4\":\"\",\"20qkmcccwme\":\"\",\"1v78iuk1xva\":\"\",\"143xpxnew4z\":\"\",\"1n0h2yb3wp9\":\"1,2,3\",\"1ldr48fifyl\":\"1,2\",\"sec3bx5guz\":\"1\",\"23ljrqxczl3\":\"\",\"px8ko5xlpl\":\"\",\"akeml1rz28\":\"\",\"10zn3kf5coo\":\"\",\"qcd1sg982q\":\"1\",\"29f14c8rm5e\":\"\",\"ybq41nt3ka\":\"\",\"151zlwtlkj0\":\"\",\"155m6qba0y9\":\"0\",\"z60uhvd456\":\"\",\"9oqznjd7s7\":\"\",\"1hjgramcbbw\":\"=- Shoto Todoroki: at their first meeting Nejire asked her where her scar came from. At Jaku they attacked Shigaraki together, and Shoto screamed Nejire's name in tears when the fire hit her.\",\"1adfv0k2n26\":\"\",\"1dgmvk9bakg\":\"2\",\"2a1wiq1zhv5\":\"=- Shoto Todoroki: Moe met her as an intern and told her that being the boss's daughter would buy her nothing. In the final war Moe, Kido and Onima shielded her from Dabi's fire with their own bodies while Shoto got her attack ready. Shoto said she was sorry; Moe told her not to waste her energy. Now they run the agency together.\",\"ui16tr88ki\":\"\",\"18fkqusfv2i\":\"=- Shoto: the youngest. As a child Shoto was kept away from her, and Fuyumi saw what their father did to her and was too afraid to step in. That guilt made her a teacher. When she was allowed near Shoto she looked after her like a mother, school meetings included. Shoto is one of the country's top heroes now. Fuyumi was glad above all to learn that she had made friends.\",\"33jk098o2i\":\"2\",\"1bf6gysepq\":\"3,4\",\"n8lqgduhi9\":\"*\",\"1w3oco4e08c\":\"\",\"e1uon7u5jb\":\"\",\"1pnzq63mxh5\":\"\",\"xkructt80m\":\"=- Shoto: her youngest. Rei told her that her blood did not bind her and that she could become who she wanted. In a breakdown Rei poured boiling water over her, and the scar on Shoto's face is from her mother. Shoto came to her ten years later, said that she had never held it against her, and visited her on her days off. Rei calls her the hero of the family.\",\"4q3qhtgi1q\":\"\",\"1sq1vrr656r\":\"*\",\"19p57iy2on6\":\"\",\"8aokhhkix4\":\"3\",\"1s1pec1fhlt\":\"\",\"18ao483tmxp\":\"\",\"hkakcrhd06\":\"1,4\",\"1zifejhhgwz\":\"\",\"uhcz10hf9b\":\"\",\"qbfb930blk\":\"\",\"127bbwrv2el\":\"\",\"rtalcurjem\":\"\",\"1sghqa4iuj0\":\"\",\"12263kzncbh\":\"\",\"1fcfua51ku9\":\"=- Shoto Todoroki: Camie took to her on sight on the remedial course and asked for her phone number, which Shoto gave her without seeing why she wanted it. Shoto's kindness to the children there made Camie like her all the more. Shoto is one of the country's top heroes now.\",\"a2r4wv75bo\":\"\",\"um102gkqz5\":\"0,2,3,5,6,7\",\"1c7oik7jaoi\":\"9\",\"1d5wm7jf7hd\":\"\",\"12odn1yo2jp\":\"\",\"1zn6r0fwr6r\":\"\",\"12e50nfdlwt\":\"\",\"1siird4lwpu\":\"\",\"1zfzbvh1fh\":\"*\",\"1p0ddfafdrq\":\"\",\"32iunt69ex\":\"\",\"1ymt2b55x4w\":\"\",\"17bzbwuygfr\":\"\",\"8ci6re7f7q\":\"\",\"gmwu6q8tjs\":\"\",\"2e663jt2s5n\":\"0,1,3\",\"1fq0unql1tl\":\"\",\"979cl19nuq\":\"1\",\"7ncnlusv15\":\"\",\"15fmxhwgg4b\":\"\",\"1qu7vw2gkh6\":\"\",\"urcshj91t7\":\"=After the raids: she went with Shoji, Kirishima and Ashido to see Shoto in hospital, and tried with them to comfort her. Ashido broke down over Midnight, and Momo held her while they both cried. She stayed by Shoto as long as she could, and left when Shoto's family came to talk with her.\",\"yp3vl4d04y\":\"\",\"ce3kya0xej\":\"0,1,3\",\"j2g91s1bnu\":\"\",\"1amg2vbfdea\":\"\",\"6agvt97bz1\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to guard Gigantomachia in the ruins of Jaku General Hospital. He came there through the warp gates Neito Monoma had copied from Kurogiri, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight died; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"o24x8j6syn\":\"\",\"2bps5kujhh8\":\"=The raids in March: after the giant had gone on at Gunga, she helped tend the wounded heroes and told Mirio Togata about the sedative. When the fighting was over she, Kirishima, Momo Yaoyorozu and Rikido Sato found the body of Midnight, their teacher. Later she was among the classmates at Shoto Todoroki's bedside in hospital. She had seen Dabi's broadcast and knew what it meant for Shoto's family. Crying, still grieving Midnight, she told Shoto it would be all right, and Momo held Mina while both of them cried. When Fuyumi and Natsuo came in she guessed they were Shoto's sister and brother, greeted them, and told them Shoto's throat was too hurt for her to talk.\",\"2r524869ww\":\"\",\"1hb8km1sf9r\":\"\",\"199qw0pugxy\":\"*\",\"l79qtebf74\":\"\",\"1yu1jxazlpr\":\"\",\"28p01hszhae\":\"*\",\"147hl3250xy\":\"\",\"20g1vgmasug\":\"\",\"owks9u2jyr\":\"\",\"1i3inhzvfua\":\"\",\"227arosydwy\":\"=Bringing Izuku back: the class worked out that he was with Endeavor's team, and pressed Endeavor until he gave them a satellite phone that could find him. Mineta and Sero said they wanted to help him even though what they had with him had only ever been school. With Principal Nezu's leave the class trailed him for a month, catching escaped prisoners on the way and training with the Wild, Wild Pussycats to keep up, and caught up with him as the villain Dictator was beaten. When Izuku would not stop, Tsuyu swung Mineta on to him, and he stuck to Izuku with a string of his balls; after Mineta had had his say, Izuku said sorry and flung him on to a rooftop with a tendril of Blackwhip. He came back to the class once Iida and Kirishima had caught Izuku, and heard Bakugo apologise to him. The evacuees sheltering at U.A. did not want Izuku there, and when Ochaco's speech to them brought Izuku to tears, Mineta ran to comfort him; Iida held him back, saying it was not their place. When the crowd took Izuku in, he ran up with Kota to hug him. He helped the boys bathe Izuku, and complained in the common room afterwards that Todoroki, fresh from the girls' bath, was far too cool for his liking. In a break from training Kaminari wondered with him whether the fight ahead would be easier, and Bakugo and Momo set out why it would not. When the class learned that Yuga was the traitor who had told All For One that they would train at the U.S.J. and where the forest camp had been moved to, Mineta was stunned and in tears. The class would not leave when Nezu asked them to, and heard Yuga's despair and Izuku's plea to let him help. Mineta went out with the class's search squad to hunt the villains, and they found nothing. That night, the last before they left for Troy, a fortress outside U.A.'s barrier, he told Izuku they had all been so busy that he had had no time to talk about girls.\",\"1uvl25g5bih\":\"\",\"e2tks376qg\":\"\",\"1got3gn96td\":\"\",\"peq1365iau\":\"1\",\"2f74c3s7q28\":\"\",\"1n84au76kkc\":\"\",\"1t77ktwhcnv\":\"\",\"24wxee1h2ep\":\"\",\"1h0gqboupj2\":\"4,9,10,11\",\"14101pvmho6\":\"3\",\"1i7q5ia1trz\":\"3\",\"iftyxq4c2d\":\"\",\"ju4vxo3d5o\":\"\",\"21n2z43plv2\":\"\",\"2c1e5ax7ioe\":\"\",\"eyb1vuypt2\":\"*\",\"2kwbkrw2b\":\"0\",\"2g9uu53egef\":\"0\",\"1c5ui46jcma\":\"\",\"1f690i1xqyk\":\"\",\"1ksoi1trecz\":\"\",\"dl0tqwzseq\":\"\",\"zwstr9bf4h\":\"\",\"1wmqr3r4rb4\":\"=- Midoriya against Todoroki: during their match he called Midnight and asked whether to stop it. Adrenaline, he said, was keeping Izuku from feeling how badly he was hurt; Recovery Girl would probably not mend him in one session, and even if he won he might not be fit for his next match. He and Midnight let it run to the last exchange, and stepped in then for fear the two would kill each other. Both attacks struck the concrete he threw up between them, and the shockwave wrecked the whole ring. When the smoke cleared he remarked that great power is not always a good thing, and that he found both of them amazing.\",\"1ji33yvfuj6\":\"\",\"ez6brg7595\":\"\",\"1j0toyotg7j\":\"\",\"1kdig3qckxj\":\"\",\"1192hn33rnt\":\"\",\"258f3o0qau1\":\"=- At the hospital: the next day at Hosu General Hospital he and Manual brought the police chief, Kenji Tsuragamae, to Izuku, Shoto Todoroki and Tenya Iida, and when Shoto flared up he told her to hear the man out. The three were let off. Sorahiko's pay was docked and his teaching licence revoked for six months.\",\"1ttt0ptzvbc\":\"\",\"2e23uvihyr3\":\"\",\"29hqbuanxcz\":\"=Family: wife Rei; son Natsuo; daughters Fuyumi and Shoto, the youngest. Toya, the eldest, was mourned as dead for years after a fire on Sekoto Peak and came back as the villain Dabi. He is alive, a prisoner, and dying.\",\"1l38zrt4ihe\":\"\",\"2gftendfua1\":\"\",\"2c8jv7xxe08\":\"3\",\"nekvwzbngq\":\"\",\"7eju86usx3\":\"\",\"1ktt73vkmu6\":\"\",\"2c4jpurcpjn\":\"1,3\",\"1wkttt0hv8p\":\"\",\"1d2xo2c8eqi\":\"\",\"1x3f0opusbr\":\"\",\"po1shd2010\":\"*\",\"22iyq8s59wf\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor; mother Rei; younger brother Natsuo and younger sister Shoto. The eldest brother, Toya, set aside when his own fire proved too much for his body, was mourned as dead for years after a fire on Sekoto Peak. He is alive, a prisoner, and dying.\",\"1yuyhau3vgo\":\"=- Rei Todoroki: her mother, sent to a hospital after she scalded Shoto's face when Shoto was small. Fuyumi visited her there for years.\",\"26qavgxvhrk\":\"0\",\"2b9o0qqpxft\":\"\",\"211c9bxofpn\":\"\",\"14ajrucb2vp\":\"0,2\",\"yitkzq3grd\":\"=- Shoto: she sympathises with Fuyumi's wish for a real family.\",\"1s1qvrk7scg\":\"=- Shoto: Fuyumi was glad to learn she has friends at U.A. Shoto is grateful to her for what she meant by the winter dinner, though it went badly.\",\"12zay49bh\":\"\",\"1gpjspseyj8\":\"=- After Kamino: Shoto, gone to see their mother again, left her messages unanswered and came home late. Fuyumi told her she had been worried and scolded her for going out when things were so dangerous, then told her nervously that the crashes from the training room were their father, at it since he got home.\",\"m8bdx3ysea\":\"=- The homecoming: she had dinner ready for the whole family, greeted her father happily, congratulated him, and told her glaring brother and sister to at least say hello. When Natsuo shouted at their father and stormed out, she panicked and told Shoto in a rush that she was glad things were getting better and hoped they could soon be a family. She watched Shoto tell their father that she had not forgiven him but thought him a great hero, and was a little relieved. When her father got up and she asked where he was going, he said he had used the wrong words with Natsuo.\",\"1cc71qffat0\":\"=- The winter dinner: on the phone with her father about Shoto's work at his agency, she told him to bring all three home and promised an amazing dinner. She introduced herself to Izuku Midoriya and Katsuki Bakugo, was delighted that they enjoyed the food, and tried in vain to keep Natsuo from leaving. While the three helped her clear the table she asked Shoto how she felt about their father now, and admitted that she too resents him at times but wants to get past it for the family's sake. As the three left, her father thanked her for the idea, and she answered with a smile.\",\"13hp5gneb3q\":\"1\",\"2eqvwpkzie4\":\"0\",\"vobiw736sk\":\"*\",\"289k0wj3fgb\":\"=- After the fire: when Shoto said it was as well they had been there to cool Toya, since her ice alone might not have been enough, Fuyumi heard it with alarm. Then Shoto collapsed, Himiko Toga's flood of copies swept toward them, and their father pulled the family under him until the flood came apart in the air. Recovery robots took them to Recovery Girl, and Natsuo watched over Fuyumi, their mother and Toya while their father and Shoto went back to the fight.\",\"16hvt7imx9k\":\"0\",\"1c2e6jg97hl\":\"\",\"216bax28z6p\":\"\",\"22mhm1tz9x6\":\"1\",\"169n9eildse\":\"0\",\"gu4q73xuzi\":\"\",\"qjxytret2o\":\"\",\"2g93azn9xys\":\"\",\"xtwuar6mot\":\"\",\"1slzd6bd534\":\"7\",\"5m1h2jusvc\":\"=- The homecoming: he was eating with Fuyumi and Shoto when their father came home. Fuyumi greeted and congratulated him; Natsuo glared, at the new scar above all, and when Fuyumi told her brother and sister to make an effort he got up to leave. His father told him to say it if he had something to say, and he did: his mother and sister might seem to have forgiven him, but he was the same man who had neglected his children and left them listening to their mother scream and their little sister cry; there was the eldest too; beating a powerful villain made up for none of it; because of him Natsuo hardly knew his own little sister; and he was incapable of change. His father heard him out in silence and said calmly that he would face his past and atone. Surprised and disgusted, Natsuo left. Shoto, who had never seen him so worked up, told their father afterwards that she agreed with all of it.\",\"1h06q2jjd32\":\"1\",\"cd9k1o8jvh\":\"\",\"29c9yrbobe4\":\"2\",\"lvxk42w3qc\":\"1,2\",\"25zkcv88jjt\":\"*\",\"qxlidbhiu4\":\"2\",\"trqdad8et3\":\"2\",\"2fjwdvss3b9\":\"=- Shoto Todoroki: her youngest, a U.A. student in Class 2-A, hero name Shoto. After the Sports Festival Shoto began to visit her in hospital. The burn scar around Shoto's left eye is from her.\",\"8p0gv47zd0\":\"*\",\"8rdmvlfxrw\":\"=- Fuyumi and Natsuo: the two came to see her together, and she was glad of it. Fuyumi brought clothes for the cold week ahead, which Rei looked forward to. Rei told Natsuo he looked lively, Fuyumi teased him about the new girlfriend who kept him away, and he told his mother she had a healthy colour. She told them about Shoto's letters on school and friends, and that she was glad Shoto was working to catch up through the remedial classes for her licence. Natsuo asked why Shoto did not just text her; she said she could not have a phone in the hospital, and he urged her to get one. Then Natsuo brought up their father's rise to Number One. Fuyumi tried to stop him, and Rei let him go on. He said the world had no idea what their father had done, and that in ten years he had never apologised to her. She told him that was not so: their father had come many times, each time bringing the flower she once told him she liked. She did not think he was leaving the past or his family behind; he was trying to face them.\",\"258h1a5tds8\":\"=- New Year's Eve: Shoto came to see her, and they had lunch together in the hospital cafeteria, the first meal the two had shared like that in a long time; Shoto saw how much better her mother was. She told Rei she had her provisional hero licence at last, and Rei was very happy and proud of her.\",\"18anagj1t0w\":\"=- A letter: later that winter she wrote to Shoto that she hoped Shoto would not catch cold in the chilly weather to come, that she herself had been going on more outings, and that her doctors said she could be discharged soon. She wanted to live with her children again, and to make up for her past mistakes.\",\"ea1xq0alk8\":\"=- Central Hospital after the raids: with Fuyumi and Natsuo she went there to Enji and Shoto, who were being treated. Reporters crowded them at the door with questions about Endeavor and Dabi, and they walked past without a word. They found Shoto among classmates, unable to speak for her burns, and Shoto was surprised to see her mother at the back. The four went in to Enji together and found him in tears, apologising. When he began to speak of the pain in his heart she cut in to ask what pain he meant, and told him the rest of them had carried those regrets far longer than he had. Startled, he asked why she was there. She said she had come to talk about their family and about Toya, the flower he had once given her in her hand, held upside down. As they went back over how Toya was lost, she told Enji he could not claim to hurt more than anyone, and that he was not the only one who had failed to see their son. She asked him why he never went to Sekoto Peak; he said he had not known what to say to the boy, and she said that she had not known either. She told him the burden was not his alone, that even with his heart breaking they would make him stand, and that he had no choice but to fight Toya. Stunned, he asked whether she was truly his wife. She said Shoto had suffered more than any of them and had every right to hate her, yet still called her Mom, had made friends at U.A. and was doing all she could to save them: Shoto was the family's hero.\",\"1n5y4uneg7t\":\"*\",\"uybemx3vwh\":\"\",\"2fyqvatzfxz\":\"0\",\"o9tguop7bh\":\"=- The visit: recovered, she comes to Central Hospital to see Toya, pushing Enji's wheelchair. Fuyumi and Natsuo tell Shoto she did not have to come, Rei says the same to the two of them, and Enji says it of her. The staff warn them that Toya can speak for only a few minutes a day: his body is ruined, the life-support pod he lies in is all that keeps him alive, and he is dying slowly. Enji tells Toya he is retiring, and that he will come every day so they can talk. When he tells Rei, Fuyumi and Natsuo to use the time Shoto won them, Fuyumi says she wants to talk too, and Rei says there is so much she wants to say. Toya only watches as his heart monitor quickens, and the staff send them away until tomorrow. Before they go Shoto asks Toya his favourite food; soba, Toya says, and Shoto tells him it is hers too.\",\"287pexxk98m\":\"=- Outside: Natsuo tells Enji he is done with him and will marry his girlfriend without a wedding and without introducing her; Fuyumi says she has left her teaching post, and the mother of one of her pupils has found her new work. Enji tells them he will spend the rest of his life making amends and shielding the children from the fallout. As Shoto heads back to school she calls to her parents that she will be all right, with her classmates there for her, and that she will be the person she wants to become, and Rei smiles at how much Shoto's life has changed.\",\"1xw4pm3hpth\":\"=The day after the Sports Festival she was at her window, looking out, when Shoto came in, and she turned to her. When Rei apologised, Shoto told her she had never held it against her, knew her mother had not meant to hurt her, and had forgiven her long ago. Through her tears Rei smiled. From then on Shoto came to see her on her days off, and the two grew close again.\",\"297ia5nw5kv\":\"\",\"aeemogosrf\":\"=- Shoto Todoroki: at Jaku she heard that Shoto had beaten her brother Dabi. She had worried Shoto was not the type to pay attention, and Shoto proved her wrong; she cheered her for it, and the news spurred her team on.\",\"1sgo1313xur\":\"=When asked to hold a position for another person's preparation, she can do the disciplined work. In Kamino she did not stand decoratively beside Shoto. Timing, interference, and the ability to absorb or redirect pressure were what let Shoto act. She could demand focus from Shoto without taking possession of Shoto's family conflict.\",\"75xh72hvki\":\"0,1,2,3\",\"13cvywdytmw\":\"4,7,9,10,11\",\"fe0q3yq496\":\"\",\"2dpmgq0idmi\":\"=Shoto Todoroki: An intern who arrived as both a developing hero and the agency head's daughter. She guarded Shoto in Kamino against Shoto's own brother.\",\"21feg85ye1j\":\"\",\"2bxb4ro9kw0\":\"\",\"pjnyx4ccji\":\"\",\"lw16804hb5\":\"\",\"28op8nba1f0\":\"\",\"73w5r76ltr\":\"=- Todoroki and Yoarashi: he broke Shoto Todoroki's wave of ice with his own waves and called the power nothing. Inasa Yoarashi blew the villains back with a whirlwind, but the two students would not agree on a plan, missed the villains completely and started arguing in front of him. He watched in disgust, his sidekicks stunned Todoroki with a cement gun, and he scolded the two for letting themselves be distracted in a fight. Tired of the games, he sent a wave at Yoarashi in the air, and the boy dodged it straight into a cement shot. Then he took Todoroki by the neck, paralysed her at point-blank and told her she was reaping what she sowed. Seeing that Yoarashi, further off, could still move, he sent his sidekicks on to wreck the first-aid station, dropped Todoroki and went to finish Yoarashi.\",\"247aqakc4j6\":\"=- The prison: the two students worked together at last and trapped him in a spiral of hot wind and flame. He was impressed that Yoarashi could steer his wind on the heat of Todoroki's fire, and told them that it did not make up for their foolishness but that he commended them for trying. He poured his bottle of water over his head, asked what they would do if their joint attack were not enough, and blew the twister apart with his waves. Then he turned on them, his face badly dried out, and demanded to know what they could do next. They had nothing left. As he went to finish them, Izuku Midoriya came down on him with a kick, and the exam ended soon after.\",\"1k1rql1l6os\":\"=- Remedial course: the Commission had put him in charge, and for Todoroki, Yoarashi, Katsuki Bakugo and Camie Utsushimi he set a trial of his own. First he scolded Todoroki, Yoarashi and Bakugo for their exam and told them they lacked heart, and that the trial would show whether they could be real heroes. Then he let the children of Masegaki Primary School loose on them. He watched with their teacher, Komari Ikoma, and told her that adults had failed the coming generation of Quirk users by looking down on them. He was sure the trainees could set these children back on the right road.\",\"1uxns1kx6z4\":\"\",\"i90ifgpi7l\":\"\",\"1lvflbj5lno\":\"\",\"1bj7rn8g7ji\":\"\",\"1mie7cjhomf\":\"\",\"nnnb7n1dxx\":\"\",\"haervucl1t\":\"\",\"11rkvcge489\":\"\",\"1tsxgxyxlln\":\"=- Shoto Todoroki: she took to her on sight on the remedial course, asked for her phone number, which Shoto gave her without seeing why she wanted it, and liked her all the more for her kindness to the children. She also made an illusion of her there.\",\"2bln9sa0tob\":\"\",\"163ov1ec68f\":\"\",\"df5fmb8ew6\":\"\",\"bbtvqxwc4l\":\"\",\"23borv59x3y\":\"*\",\"1qfk7ts9rnc\":\"*\",\"18y6kl36fn\":\"\",\"4aituiwbe\":\"\",\"2e3g2307zxn\":\"\",\"1251jzk1l2t\":\"\",\"1k3l9tjvru0\":\"\",\"24qu5qufdsk\":\"4,6,7\",\"235xn0a4kow\":\"10\",\"lvp95rd000\":\"\",\"1t4anih3vr3\":\"0\",\"6uc1xxq2b2\":\"0\",\"1s22pd42at4\":\"\",\"1u6cehcqruz\":\"1\",\"22gmdk0z4ek\":\"1,3\",\"1buf243tgxu\":\"*\",\"1txzv9rd208\":\"\",\"1bousxp4yz1\":\"*\",\"kciklu3pmj\":\"0\",\"2e82takczvr\":\"\",\"xxebdh4h41\":\"1\",\"ft9pcv3cm8\":\"\",\"vzslw6ijxu\":\"0\",\"9gig6qj1d2\":\"\",\"1usrw3v2jmq\":\"\",\"1l3gtrt4t1a\":\"\",\"1gfes19l05j\":\"\",\"a7qjsmc8dn\":\"\",\"1ekpv4rvnwc\":\"\",\"farvbj9qx4\":\"\",\"2crzg3rupii\":\"\",\"io3q8pbe1i\":\"\",\"1d4ps9j4txc\":\"\",\"1sobc4y4gh1\":\"\",\"1c1j4dexdzc\":\"\",\"2bf79b01aw4\":\"\",\"joj1i3t46q\":\"\",\"1ytlara3o7m\":\"\",\"1n12tfe6fxm\":\"\",\"1v8wqov21b7\":\"\",\"1h8aq6cz9ad\":\"=Sure of herself again since the finals, in which her plan beat Aizawa. If the tower is seized, she reminds the others at first that none of them has a licence. Once they have decided to go, she thinks ahead about what each of them will need. If Todoroki stays behind to hold the enemy, she is worried until Todoroki tells her to keep her eyes on the goal.\",\"16tgo0x83to\":\"\",\"14nt08pjjiz\":\"\",\"1n6pkrtf5x2\":\"\",\"vq69gd7bd1\":\"\",\"gd610ob6qd\":\"\",\"1wndvdynmd5\":\"\",\"1h01xcji7xh\":\"3\",\"12ilvi9kem8\":\"\",\"bj1cz46hzo\":\"\",\"1do9yi9k0qh\":\"\",\"ub5yvf63cj\":\"\",\"1wpwk0l3srw\":\"\",\"2m5i24qccr\":\"\",\"10g3mywx3vm\":\"\",\"5dpmvavkjl\":\"\",\"1i8qxqhom0q\":\"\",\"22vdivorvzr\":\"\",\"23r6ijbd136\":\"\",\"1695zfmal5q\":\"\",\"1762yyvtmz0\":\"\",\"tr50c1d0bc\":\"\",\"ha97l0urbp\":\"\",\"27v7um44sb5\":\"\",\"ckozrigr67\":\"\",\"1yl8ivaxr00\":\"\",\"169068ohkez\":\"*\",\"qsj9h3indq\":\"2,3\",\"15rxcmcnpsi\":\"\",\"r7hr82potm\":\"\",\"1er8ashdrs\":\"\",\"2e1x41megnn\":\"=- The fight at the factory (MHA-18): between the oil and the gas neither Bakugo nor Todoroki could use their Quirks, no call for help got out, and the robots hemmed all three in. Izuku called him a one-man army. Then he broke open the outer wall himself, and outside stood the whole of Class 1-A with the pro heroes Blackbelt and Odd-Eye. He made robot after robot and yelled that he would never fall to people who need teamwork, until his Quirk ran out of control, trapped him and brought the building down.\",\"ilh73srx1\":\"\",\"26q063z1uue\":\"\",\"2e7z5n16qbu\":\"\",\"287k7xtqur8\":\"\",\"1ed1dn5cl6r\":\"\",\"20jpclq9lsv\":\"\",\"204kiyyqtke\":\"\",\"10goj904t99\":\"\",\"21u8efg314u\":\"\",\"zv337xz1ph\":\"\",\"p15dtgvdae\":\"\",\"27jof9udqj2\":\"\",\"dwz43z8ckd\":\"6\",\"1fcoemhk93\":\"*\",\"uavwc4bbpf\":\"\",\"2f6wgno48jw\":\"\",\"1ef86tne1rj\":\"\",\"25421jegpdy\":\"\",\"160h6homuhr\":\"\",\"2b91go252j0\":\"\",\"272q7r2mhot\":\"\",\"1khq9b2qfds\":\"\",\"1lrv00168ap\":\"\",\"1dg5l47ozms\":\"\",\"7z3uqpnxtx\":\"*\",\"25n2r6m47w9\":\"\",\"znzp2zx375\":\"\",\"2e81b91kq76\":\"\",\"1u42j6d7hjl\":\"\",\"1kj47ivv4nc\":\"*\",\"2envb57q05w\":\"\",\"2f4chy0uq77\":\"\",\"22bljhqhbwz\":\"\",\"21j5uqbvy1k\":\"\",\"1s9789pcbmw\":\"1\",\"1kwqo6ji3pg\":\"*\",\"14z4wh67k42\":\"\",\"u9eg5opzl\":\"0,1,3\",\"ntm3xl9ek9\":\"=- The apology is heard by Sero and Midnight. The stands see the scale and a girl thawing out her opponent.\",\"bbzq03143d\":\"*\",\"1b5atrx6qe2\":\"*\",\"2d1paduz0um\":\"*\",\"54ajd82uk6\":\"*\",\"561kjxzv1g\":\"*\",\"1mwf2lxyk1d\":\"1,2,3\",\"2b47qbxq70a\":\"*\",\"1bj1e5qj899\":\"*\",\"gakmeuve6z\":\"=Shoto comes to see a mother she has not visited in years. The route takes her away from the public stadium to the relative quiet of a patient room. Approaching the door, entering and finding the words to speak are separate choices. There is room for Rei to be surprised and for Shoto to wait for her reply.\",\"2311ibwxmop\":\"*\",\"lroxcd85ga\":\"\",\"1ypn5n5oq29\":\"\",\"bspbnbllmo\":\"\",\"pr1a36euxm\":\"\",\"ap3wvlrufg\":\"\",\"442whokqn\":\"\",\"1lasro9szeh\":\"\",\"19vna5agpbn\":\"\",\"bhvrdataqr\":\"\",\"fi2429iylf\":\"\",\"2cijwd6zr7d\":\"\",\"8hgfnof7x\":\"\",\"ob9c19s23t\":\"\",\"1u6ru7c9l9q\":\"*\",\"241gkr6srxp\":\"\",\"2f9oiowdt9r\":\"\",\"cadtqg7s3y\":\"*\",\"vfm1h4w83s\":\"\",\"ftgi8qiera\":\"\",\"il6ozfk95g\":\"\",\"1tc9uj9d88e\":\"\",\"fzra7adxkn\":\"\",\"1drf37bq0e9\":\"\",\"1e6i39db0ir\":\"\",\"166gdv1ck4r\":\"\",\"19iuxn6c8av\":\"\",\"cpisjsk7h3\":\"\",\"1tnnp2cv1pm\":\"\",\"133lt9bu0r3\":\"\",\"1tvcgddp0so\":\"\",\"1glz5mq551r\":\"\",\"1b1cwi6hl0y\":\"\",\"qpzp895w0l\":\"=Fuyumi has brought the family together for a meal. It costs her something when one of them cannot remain. Natsuo can tell his father how growing up in that house felt to him. Shoto has memories and choices of her own. Their sister's wish for a different future gives neither Natsuo nor Shoto an obligation to forgive.\",\"28apb4xgurg\":\"*\",\"1cs6mjpwp2z\":\"*\",\"zvlcazgxq6\":\"*\",\"1a859wy65ct\":\"*\",\"1qvl3umtorc\":\"\",\"1ox0w1x9of5\":\"=The broadcast presents Shoto's contribution. Classmates who waited to see both of them can point out the sliver of Bakugo left at the edge of the frame. He knows he was interviewed and has his own perfectly audible opinion about the edit. The people who watched the original intervention can still credit both students.\",\"1s5ol343rxj\":\"*\",\"1egpp78znv2\":\"\",\"1r3gcczgy3e\":\"*\",\"1huggv3uvpc\":\"*\",\"2dx8w18oqs\":\"=Shoto can ask to learn a professional technique without surrendering her judgment about her father. The same days at the agency carry different stakes for the other two trainees.\",\"1gnv5miag8k\":\"*\",\"1ons2bghybg\":\"=Shoto remembers much of her childhood through the hours she spent training. Her siblings have memories of family life from which she was absent. A simple question about the food can open a silence or bring out an answer her brother knows better. Fuyumi can love her brother and sister and still want something different from a visit than either of them does.\",\"w6uxepgejf\":\"=Fuyumi reaches her father at work to ask him to bring Shoto and Shoto's two friends for dinner on Saturday. Her wish to meet her sister's friends gives the invitation a personal purpose. The call gives Endeavor a request to pass on. There is still room for a student to have other plans.\",\"hmtuqgh1re\":\"\",\"1lzrmy66ecv\":\"=Endeavor tells Fuyumi about providing another home for the family and about preparing for Rei's return. He says he has already spoken with Natsuo and Shoto. Fuyumi has just received a proposal she can question and react to. No one has moved house in this conversation.\",\"1dsr4uiqeka\":\"\",\"1wgnmibtd9b\":\"*\",\"1chvk3ojy7k\":\"\",\"1dmp3gg8a04\":\"\",\"1b8hvuu2cnw\":\"\",\"hu2kdevnoq\":\"\",\"15xthqocsq8\":\"0\",\"1kpjdsac7mz\":\"0\",\"vm67q9xxaq\":\"\",\"i1vngoiiwa\":\"\",\"22pzryrhh6k\":\"\",\"2aexq1372u5\":\"\",\"1s4sytuvdyj\":\"\",\"pkxkdgahz2\":\"\",\"1y8wn3od51v\":\"\",\"11wx46x1k0r\":\"\",\"oc75gpjhsd\":\"\",\"131hshauun0\":\"\",\"1lqrnpsn5fq\":\"*\",\"22mmzafmr44\":\"0,1,2,3,5,6,7,8\",\"14j0d2eivfk\":\"1\",\"1ubaqzgyhqw\":\"\",\"1lucw34ffcw\":\"\",\"1jsdn8wgcyo\":\"*\",\"wl6foc0u5f\":\"\",\"1h9vg5rpv49\":\"\",\"25ivlvgadfi\":\"\",\"zcvsq2a7q9\":\"\",\"zh7n160zqd\":\"*\",\"og90tfhkbp\":\"\",\"v6hoppuq4d\":\"\",\"1et7y3ob4ie\":\"\",\"cpx9ssrt69\":\"=Iida's mobility could bring him nearer the two Todorokis very quickly, yet the heat matters to his body and equipment before he reaches them. A rescuer can be close enough to see a colleague in danger and still have to work from outside the hottest area.\",\"264t5xvsmkw\":\"\",\"poinn7ayk5\":\"\",\"7tnmd4krav\":\"\",\"u0wwdn7cq0\":\"\",\"1jf1awr6gr0\":\"*\",\"178rijrkdbk\":\"*\",\"14tlxfd4so4\":\"*\",\"eqc90i0z6o\":\"\",\"yymneavds6\":\"7,8,10\",\"ez6xeavj8h\":\"\",\"1e240z1uogj\":\"3\",\"235ykztb90y\":\"\",\"k6r1kiz0p3\":\"\",\"1ej3y1ykaz7\":\"\",\"21dmly2030f\":\"*\",\"2gbbntn084l\":\"*\",\"fzf6x7rv3l\":\"1,2\",\"21287ln8pru\":\"*\",\"ed1vxu53lj\":\"*\",\"116x36s8jv2\":\"*\",\"nr9ki4oj35\":\"0\",\"f1rqgbicn5\":\"=The Kamino team reports that Shoto has stopped Dabi and his Blueflame. Tsukauchi and All Might can treat that as the field team’s current assessment and respond to the news. The report gives them an outcome, not the siblings’ conversation or an eyewitness view of Dabi.\",\"1lc7yhqmaa0\":\"*\",\"19trj9ejv3o\":\"\",\"ctffd81aib\":\"=The word that reaches Endeavor at Gunga is that Shoto has stopped her brother at Kamino. He has not watched the two of them fight. His concern for both children can coexist with a continuing obligation to the people fighting beside him.\",\"wdoarj7qih\":\"\",\"1ouu4tr4ro3\":\"0\",\"ue0g0gun98\":\"1\",\"m5gfjv0a60\":\"\",\"295koalpgq9\":\"=Toya has seen enough of Shoto's work to attempt the same pattern in his own body. His learning has always depended heavily on observation. The physiology and accumulated injuries of these two siblings leave them very different prospects for sustaining it.\",\"xyaflpd7xp\":\"\",\"103gtia6vwo\":\"\",\"2c96v5tduer\":\"\",\"ybkwp6en05\":\"0,2\",\"1n8n9xmtx4q\":\"\",\"1jffk488qkx\":\"\",\"dw9jqr83s5\":\"\",\"1hmqon9ftku\":\"\",\"1pgy3sqjzf9\":\"\",\"hh7mgabtdf\":\"2\",\"1ip4dbe9vwb\":\"\",\"qmz9l7zcfy\":\"\",\"1vaen0rsjoz\":\"\",\"2bhrh5plsg2\":\"0\",\"1x7lmxierc4\":\"\",\"83lpjfcdl7\":\"\",\"1rbcvaof89q\":\"\",\"1eqv4gwogi9\":\"\",\"20dp4kdgb6t\":\"\",\"1biow9xuw5t\":\"1,2\",\"21z698i1yh9\":\"\",\"1w6zm6mgsg2\":\"\",\"1xt6pi7abq6\":\"\",\"274zrvzy1wy\":\"\",\"2bh3d7n2jf8\":\"*\",\"1ba5osroost\":\"*\",\"1tk1j8t0rk7\":\"1,3\",\"1apnlde5fad\":\"0,2\",\"3phj2friu6\":\"*\",\"di3cjo2nci\":\"*\",\"12ymfvlpovs\":\"\",\"11ltkrcy81i\":\"\",\"2mbpl0gza3\":\"\",\"1p9xtfd48j3\":\"\",\"y5t79rcthw\":\"\",\"1ppn3559l4n\":\"\",\"jqg02vikvx\":\"\",\"j8z0rkwoi4\":\"\",\"1bwb0nah8yj\":\"\",\"dtmzftn3ra\":\"=Togata sits at the top, while Kamui Woods and Mt. Lady are names Shoto has yet to surpass in this conversation. Shoto's quick responses and even treatment of fans earn praise. Aizawa expects Bakugo’s filmed outburst to hurt his standing. Monoma and Honenuki are attracting notice in their own right.\",\"rwgmzsk62y\":\"*\",\"do5geuv34p\":\"*\",\"2blrvj5lyxv\":\"\",\"16fjbierwac\":\"\",\"1wpguyzwj15\":\"\",\"1b8tr89som1\":\"\",\"kfk6mi61y1\":\"\",\"1syt0g2bvso\":\"\",\"1s1ymses7zl\":\"\",\"1rf0c326d2i\":\"\",\"b1waoqf4l9\":\"\",\"cft1fw8v1e\":\"\",\"63bu8d302k\":\"\",\"2fa1is88f4a\":\"\",\"269p352p2ha\":\"\",\"js3jj3olwo\":\"\",\"1ejbf0u7elp\":\"\",\"1v7qbjoi6rl\":\"\",\"1kj6katqfxx\":\"\",\"o4svpvceu5\":\"\",\"15igqdlca86\":\"\",\"19kez4vmk97\":\"\",\"26wtjpzmpsm\":\"\",\"1ajjjocwwrv\":\"\",\"1scwwnxw4zh\":\"\",\"p8zzc806r5\":\"\",\"23dtfsm8zya\":\"\",\"2qzop5uaj8\":\"\",\"3b4818uiz3\":\"\",\"8mfkq93ra9\":\"\",\"1ggk1udzarx\":\"\",\"1nhpns6rxmh\":\"\",\"1e0d1nxe7i5\":\"\",\"15e8fo1owlo\":\"\",\"2bavfyuy561\":\"\",\"ixvp4ow4mb\":\"\",\"y34er6orxs\":\"\",\"absgc7dbqa\":\"\",\"2cc9eo90lae\":\"\",\"2e54dqodcul\":\"\",\"praeedk99z\":\"*\",\"1stylzojf5l\":\"\",\"5dtmg07j7w\":\"\",\"22bunvb99v8\":\"\",\"3thm8re5pz\":\"\",\"ujciwh6yay\":\"\",\"13thuq9pow9\":\"\",\"27i9rjnyy57\":\"\",\"f3iatsp7kh\":\"\",\"5oxnsbt5ac\":\"\",\"7vpupdlds6\":\"\",\"w23e7juc3j\":\"\",\"2dv52ut15u8\":\"\",\"29udca0pbkb\":\"\",\"1tj9b0vxux1\":\"\",\"138tvdwwi28\":\"\",\"sremasfu0a\":\"\",\"2eup5f3ug2w\":\"\",\"1t24i10ke02\":\"\",\"18gvtg25yio\":\"\",\"119foife9z8\":\"\",\"210pq0ac9i0\":\"\",\"2rmenhi8zy\":\"\",\"1idbbs2z963\":\"\",\"23lucpebuov\":\"*\",\"1dsukq8bp4a\":\"\",\"xi9optqgb4\":\"\",\"1s0zl50opq9\":\"\",\"1ql94andhlq\":\"\",\"4u17yogksr\":\"\",\"1ta8fonqb0s\":\"\",\"h4pmis9txo\":\"\",\"j62dzmajtc\":\"\",\"1e5ndcr797d\":\"\",\"13866kxlu4v\":\"\",\"1elmywpq8ct\":\"*\",\"266un5rskiq\":\"\",\"10n3c6t472w\":\"\",\"sse1f4y1am\":\"\",\"9agelsrcmp\":\"\",\"1iira7s3417\":\"\",\"pc154ql8l3\":\"\",\"1b9oszv1j8h\":\"\",\"13bd61j32ns\":\"\",\"wl1mbeif9l\":\"\",\"1y4qq5p3pql\":\"2\",\"1fiv50clpqm\":\"\",\"o540inilts\":\"\",\"1c832562eyz\":\"\",\"14dnt883foc\":\"\",\"1mogo5sl7c3\":\"\",\"20q1pj6fq77\":\"\",\"249gsu57pfh\":\"\",\"1gxkd4eaasa\":\"\",\"rwej04cu73\":\"\",\"7rk67ow36r\":\"\",\"8clz5yl5xz\":\"\",\"lu4r8a4sa8\":\"\",\"1joon3o8ekk\":\"\",\"1mwu9pcil4v\":\"\",\"26d1w149dak\":\"\",\"17dy1pka8r1\":\"\",\"28og3u78l6g\":\"\",\"2244yzb48bu\":\"\",\"mw3s8cn7vu\":\"\",\"hsx2u103nc\":\"\",\"19k49dru3rg\":\"\",\"28w731o6r9i\":\"\",\"14ggal34yjz\":\"\",\"17betitcpnd\":\"\",\"7rjhd0lo6s\":\"\",\"gm12x3vojg\":\"\",\"24tckq2c1ss\":\"\",\"1xryp42cqeg\":\"\",\"1vz6czfjgn8\":\"\",\"y0bskgkhvf\":\"\",\"11hm8nknvp0\":\"\",\"v47l3oxjre\":\"*\",\"1rh3fqf28j9\":\"\",\"1o1z9xbzenc\":\"6\",\"gcrb2epwmd\":\"\",\"1xtwqeb1237\":\"\",\"14ygjyc0vfh\":\"\",\"1aepjf2ic0y\":\"*\",\"103fs3ap23g\":\"\",\"1obgr2pylvg\":\"\",\"17cr5puoq2y\":\"\",\"1zc8eqxvq0d\":\"\",\"txsjpj195v\":\"\",\"1gvzxl2xua9\":\"*\",\"26alkkekwh0\":\"=- For years her youngest daughter, Shoto, did not visit, because she believed her mother could not bear to see her. After the Sports Festival (MHA-05) she comes, and keeps coming.\",\"9nb5w2xwci\":\"\",\"gzjsekwucp\":\"0\",\"x4r1cwmfip\":\"\",\"611pzc166v\":\"\",\"qvcn9evx0a\":\"\",\"14hn529pzcd\":\"\",\"1i0pe86q6mf\":\"\",\"vym2g8ttkb\":\"\",\"1mun98dmv0d\":\"1\",\"1udt8ohihwe\":\"\",\"rhj2pep6vs\":\"\",\"17llqnkhjsd\":\"*\",\"1vvaixcfcx5\":\"\",\"1v78rxnqoc7\":\"\",\"lax736131q\":\"\",\"1zrwljp5ja9\":\"\",\"1urux5kiwta\":\"\",\"2f4oohjhowz\":\"\",\"1kacp235toc\":\"\",\"heo09szfz0\":\"\",\"1kanjgmq23i\":\"\",\"62mbqy9rns\":\"\",\"2gbg5thb3r2\":\"\",\"1jr897m6omn\":\"\",\"ewtxa1mn9x\":\"\",\"1165d1zo25r\":\"\",\"t2eeyhnkn\":\"\",\"ksc2h705sx\":\"\",\"rgx8mgrw6m\":\"\",\"i2xt3eieju\":\"\",\"1sb7utbmqf6\":\"\",\"1jeu36wrv8e\":\"\",\"1vy33tyz8u7\":\"\",\"jogo7d6d6m\":\"\",\"jwz2q27o4k\":\"\",\"1xwbv9v6ax9\":\"\",\"e0q2r153r1\":\"\",\"294pcu96wjp\":\"\",\"8aha7im2r3\":\"\",\"22bo74d52vk\":\"\",\"o988dka4j6\":\"\",\"ibc4o5bl0w\":\"\",\"2e7wuh4rm6m\":\"\",\"t6rrthwxr0\":\"\",\"q05ruk294\":\"\",\"1se4ytapsxo\":\"\",\"kno3tospva\":\"\",\"1fm7yih7nob\":\"\",\"1l5obpd4szz\":\"\",\"hvsik0s5ii\":\"\",\"1402vptm4kx\":\"\",\"1x3xv97pph3\":\"\",\"161e94n8443\":\"\",\"4f676z9h9s\":\"\",\"klvdx3h5ku\":\"\",\"cdvr1qdzrg\":\"\",\"uwvc5gdmft\":\"\",\"1p0ejvk09ie\":\"\",\"26yiahm8671\":\"\",\"1s0dggn3ir9\":\"\",\"henizw3hj5\":\"\",\"9c4fqw6m4g\":\"\",\"1vswfluzl6t\":\"\",\"2v4dcfqsvs\":\"\",\"1jfw29zoalp\":\"\",\"1sv8nq2is6d\":\"\",\"1zpron0va2b\":\"\",\"2aso7fkblbd\":\"\",\"21cgqzvbvi3\":\"\",\"yzg8cwehfh\":\"\",\"dxwx7oywqh\":\"\",\"20nyk4xs22n\":\"\",\"g89gnfptgo\":\"\",\"1lz0lkzhmyo\":\"\",\"1p3mvmu82em\":\"\",\"rpsbb5e9bv\":\"\",\"ar4ls80shb\":\"\",\"1xyhh9zp1sr\":\"\",\"1rntrj20ueq\":\"\",\"14lz0u5vfzb\":\"\",\"28e34r6isjp\":\"\",\"cp17swz12w\":\"\",\"1zqv41qi4of\":\"\",\"1nmgwc3lnup\":\"\",\"1djqp0juf00\":\"\",\"22n8b6w10bx\":\"*\",\"2f9pjc10zdv\":\"*\",\"w62xx7ldep\":\"*\",\"1p1ypiybjwx\":\"*\",\"1p0epfkfwod\":\"*\",\"wkbflzemhx\":\"*\",\"1ijhsm0qrly\":\"*\",\"11akp59oump\":\"*\",\"dzaqdugx2n\":\"*\",\"1rn8x4wcstx\":\"*\",\"t5sl9vzi8k\":\"*\",\"1h1ddp49ahz\":\"*\",\"2d4yi0bjjix\":\"*\",\"1zhcg7xovew\":\"*\",\"13kbsf5sgxv\":\"*\",\"219ut6hkx0a\":\"*\",\"ip66y1i2sv\":\"*\",\"1gnw4grhoqb\":\"*\",\"gpekdoclqd\":\"*\",\"1t85qsp1v6n\":\"*\",\"10t3774xiox\":\"*\",\"1g0husv8x96\":\"*\",\"11dty0qfwjn\":\"*\",\"12zum1uwg9s\":\"*\",\"aok50h9v96\":\"*\",\"2bvielov0x7\":\"*\",\"1v6vv1b0mca\":\"*\",\"1cqdwrbqc8c\":\"*\",\"6mynvovqe0\":\"*\",\"bakt70kvfm\":\"*\",\"1xb7vvflfaf\":\"*\",\"d6n34o3ljx\":\"*\",\"1fb5yojw0lv\":\"*\",\"1buyu1vhzt\":\"*\",\"1lwxbr4dd0\":\"*\",\"1bmryxcv8ra\":\"*\",\"4g0cdddqde\":\"\",\"1kc1s6q1mzy\":\"\",\"1z9ti68o4ql\":\"\",\"1nko273k57m\":\"\",\"15x3ngvwh6k\":\"\",\"2171eq3843d\":\"\",\"5ixw5wxz1a\":\"\",\"1086vann9ua\":\"\",\"15vnlp2iei\":\"1\",\"1b6wsgexvx0\":\"\",\"1ujimvvz59e\":\"\",\"zaip114dvc\":\"\",\"i0pof51wsf\":\"\",\"1b4hk8h009j\":\"\",\"1sxgde7cvps\":\"\",\"156z3hu8aax\":\"\",\"17hzr7go3os\":\"\",\"1ux1r1o9ck6\":\"\",\"16xt7uqjjhd\":\"\",\"1cjebt7zoi1\":\"\",\"220lmwi01x1\":\"\",\"1plzznh8ca1\":\"\",\"17qighrjufd\":\"\",\"8z8taxsqhx\":\"\",\"2p4fycb5w3\":\"\",\"25whpgfza6h\":\"\",\"1xvgqd4xkn1\":\"\",\"27mvnl75109\":\"\",\"26lhsv7zp3a\":\"\",\"jtha6b3iso\":\"\",\"40rhm6kxcs\":\"\",\"1y6foxzkjzf\":\"\",\"1tjrqaduvru\":\"\",\"2ah47gwsgcv\":\"\",\"2djr3749ik9\":\"\",\"263paudhs\":\"\",\"hl271hqnal\":\"\",\"79q4zjdyo1\":\"\",\"1tatdj95fks\":\"\",\"mlaxisopvh\":\"\",\"a9a4c4k1ao\":\"\",\"2bdmzgz0ocr\":\"\",\"2g19fuh9du6\":\"\",\"xcblab0tdb\":\"\",\"151weqy1v9n\":\"\",\"1piyneh6rzl\":\"\",\"imm9yu98b1\":\"\",\"zz69csc9r4\":\"\",\"13zfnzelr74\":\"\",\"154rnqqlo6x\":\"\",\"242f25qdn90\":\"\",\"rs7mmbfnle\":\"\",\"vigb8pkwyw\":\"\",\"1a9lmi06gmo\":\"\",\"1ouacxhfy36\":\"\",\"2ga4hy8cyyc\":\"\",\"jajl7m96p0\":\"\",\"mw7hmq5d56\":\"\",\"15z6f630dj4\":\"\",\"1clzhwkr3wq\":\"\",\"xo6ybg9k47\":\"\",\"22q7b495tks\":\"\",\"u0fw89qtjm\":\"\",\"txz2l5lm7r\":\"\",\"898tzfozp0\":\"\",\"1f41nez5zut\":\"\",\"1fynz0ml1em\":\"\",\"gvjl8l25tp\":\"\",\"29l9h82bvr\":\"\",\"1va4qdbjtki\":\"\",\"2e6cqt5po2n\":\"\",\"208ebeb2bxk\":\"\",\"1a0iq6vltqt\":\"\",\"1nwmayjtdzj\":\"4\",\"2awt27pgf6l\":\"\",\"rkezoz4oeh\":\"\",\"174u9odxa0e\":\"\",\"2ebqgs8qk2q\":\"\",\"77zxt7s91t\":\"\",\"2lvozyt9bv\":\"\",\"1gfa4i8mtfj\":\"\",\"fu7h6zz3d4\":\"\",\"24wniezsj54\":\"\",\"11o8a6uctgp\":\"\",\"1tas0el8m1g\":\"\",\"s36gbmlrtc\":\"\",\"256e7a4f425\":\"\",\"ynv1757jzy\":\"\",\"1rmtjylyuzb\":\"\",\"5p08h89bci\":\"\",\"21u2ovs2xqh\":\"\",\"217kuj6c4bz\":\"\",\"1m5fjqhyx0j\":\"\",\"2bty94xa6fh\":\"\",\"1lawszpcvmp\":\"\",\"39505uv7mz\":\"\",\"dmwsltgyk7\":\"\",\"5lh70rg92a\":\"\",\"1qwhyhy86xa\":\"\",\"19hxcmcd0t3\":\"1,2\",\"1yhny3i24d0\":\"\",\"c643xaj9ya\":\"\",\"1hm30ramjwy\":\"\",\"edokxw1f3s\":\"\",\"eeof9v56ou\":\"\",\"qyfzs4jzr7\":\"\",\"279j3rppjc0\":\"\",\"1xbhzktyyqb\":\"\",\"yj026twmpw\":\"\",\"1xzv9v99enu\":\"\",\"12yibgabd8x\":\"\",\"2a5qp82f60f\":\"\",\"1zt325eruv8\":\"\",\"186rff3sg9u\":\"\",\"24pl0x8drsz\":\"\",\"2c0rcsw4ou9\":\"\",\"74nbnfdk50\":\"\",\"v8aksf2t2v\":\"\",\"2fc9iyu2klr\":\"\",\"1914px556bx\":\"\",\"1kwqmud9z8\":\"\",\"17c2zqs4lyz\":\"\",\"mpjkfwt3qn\":\"\",\"1pc39qdwsns\":\"\",\"kxvtw56j87\":\"\",\"18410vqb1uw\":\"\",\"1oh8rnt272q\":\"\",\"2arjc7p6cn\":\"\",\"2392wgjefju\":\"\",\"1v5nvxx3kin\":\"\",\"19dy8jju1a3\":\"\",\"rrx4zte5vu\":\"\",\"299hmd2w881\":\"\",\"251vblqsni6\":\"\",\"acw1n0k6wt\":\"\",\"1wp8i200kh9\":\"\",\"h4n262o7gn\":\"\",\"20c3opglch1\":\"\",\"27fmzg8prs7\":\"\",\"6c8cwvoaeb\":\"\",\"kprj0wqu9\":\"\",\"9iy6ehw3da\":\"\",\"1er1msw6xto\":\"\",\"1c6r4qfao4k\":\"\",\"250shlzdsir\":\"\",\"1vix4sdrx1o\":\"\",\"10iocd4gi1x\":\"\",\"pqmqxujql5\":\"\",\"6p2b27thzc\":\"\",\"z1shbdvpj3\":\"\",\"28l25r2f41f\":\"\",\"1rt7amsl9uj\":\"\",\"hkupr2948t\":\"\",\"1t7ch9stspi\":\"\",\"eu90va2um4\":\"\",\"11qbc4vyq8z\":\"\",\"2f2daq1c79l\":\"\",\"v1x1kcsvng\":\"\",\"ytwgvqjlxa\":\"\",\"1awx8tvnlqv\":\"\",\"w948q8yx1o\":\"\",\"rrm6iy1b39\":\"\",\"wad49jgvw8\":\"\",\"1c9dlburi6b\":\"\",\"kopzom5nfr\":\"\",\"21bybs3qz55\":\"\",\"2aex7z2r5wp\":\"\",\"1pn1m5gp9f7\":\"\",\"1vd279s1cx4\":\"\",\"1i0kbdqcaxj\":\"\",\"ln0fbkcpo6\":\"\",\"bi7nsjyb3u\":\"\",\"9imzo9l9kv\":\"\",\"17vywwg4yt5\":\"\",\"1alwr8qyc9k\":\"\",\"2cdzhvkazp4\":\"\",\"f0n7j8t855\":\"\",\"2aiiivtxjl5\":\"1\",\"143k837quq2\":\"\",\"v20xmnddsl\":\"*\",\"2adukhy1kw0\":\"*\",\"1xuxva2po0f\":\"\",\"13j0vumlvjb\":\"\",\"11ce2c1f68l\":\"*\",\"1g9df0ijdw5\":\"*\",\"149kpg0ttba\":\"0\",\"38ceff1pq1\":\"\",\"z12chk4cvj\":\"\",\"1jv05xi5bsi\":\"\",\"zl9deiil85\":\"\",\"bf49xuzliu\":\"\",\"25x411m9n8m\":\"\",\"i73divlqne\":\"\",\"1xqnn4msfl5\":\"\",\"klkq1ri696\":\"\",\"xs2p2irf81\":\"\",\"veg3b5sof3\":\"\",\"1siqkin4mul\":\"\",\"tt1f3kuc27\":\"\",\"24e917zn8pu\":\"\",\"tzf50g8ucg\":\"\",\"22nntvvmb3f\":\"\",\"17034g9sxhi\":\"\",\"ejzmdxa6al\":\"\",\"piorekl5v\":\"\",\"1sb2dgmrsql\":\"\",\"1tlsn5g7ndx\":\"1\",\"2ptmrd0ydf\":\"\",\"20092cm9hvy\":\"\",\"13doi385uqp\":\"\",\"1757xud3kmu\":\"\",\"29scuadgigz\":\"\",\"awufzzhv5n\":\"\",\"1grgne1gv8q\":\"\",\"kd0ue4mtpn\":\"\",\"g1v4u587pd\":\"\",\"mn0xattoru\":\"\",\"16mmuxwskmn\":\"\",\"wnhyi3ho2z\":\"\",\"203669oc22z\":\"\",\"16174wk07pn\":\"\",\"1jyu8jkjjlt\":\"\",\"9cq81p0dls\":\"\",\"6914xp8e7x\":\"\",\"1kogt55y442\":\"\",\"1ch26sy2ked\":\"\",\"1pxy5mgzik\":\"\",\"4wf3dwp2rk\":\"\",\"1h4wxk3jn8n\":\"\",\"lyr3jphenr\":\"\",\"ocslr9xce2\":\"\",\"14syh3hi56d\":\"\",\"1o33rtt1qr1\":\"\",\"14cpxew4xx9\":\"\",\"1z7p78cykui\":\"\",\"1a46ru64a6\":\"\",\"2d4pg0pwmox\":\"\",\"8obxj1zn1f\":\"\",\"1abyxzjutgc\":\"*\",\"dstpgw4me2\":\"*\",\"ziux4byhce\":\"=- At Gunga in the Final War she stopped Toya with Great Glacial Aegir, her mother, sister and brother's ice beside hers (MHA-22). Iida had carried her there in time.\",\"1qhy9dnhqfp\":\"*\",\"1vjoeuegb6b\":\"*\",\"197bus3flhj\":\"*\",\"1jkur91fv3v\":\"*\",\"1uiwou7hgvv\":\"*\",\"ud4a6t15ux\":\"*\",\"1fj8c4ssqn0\":\"*\",\"2em1dxag4fy\":\"*\",\"xs9yqsezj4\":\"*\",\"1xpbgs384s5\":\"*\",\"2dx70q4msra\":\"\",\"corh5yttbh\":\"\",\"4yb8ggygf6\":\"\",\"22goy1w4t2g\":\"\",\"heuab372pw\":\"\",\"184tx9139s6\":\"\",\"35rklpfswv\":\"\",\"o9bv10yf0o\":\"\",\"1lhijh7wocd\":\"\",\"26euis2m7dn\":\"\",\"1on5w2hmkjb\":\"\",\"2a6og4t4926\":\"\",\"10f7yz1x8yb\":\"\",\"k7n3etncqn\":\"\",\"5jfe70ah79\":\"\",\"5x2aj5wbrq\":\"\",\"4sc7uai9ga\":\"\",\"2gfr1ix8g7m\":\"\",\"17sqg9otl69\":\"\",\"1fuldc403ob\":\"1\",\"1v78hjlidd2\":\"\",\"qaj53ul876\":\"\",\"27xqo98g1mo\":\"\",\"28n2v8pb4sm\":\"\",\"1j04zynwfjy\":\"\",\"11q90kigl97\":\"\",\"1jhw60mya0w\":\"\",\"3ixqzet5rd\":\"\",\"8nleq0j1mb\":\"\",\"116fx6yfqhc\":\"\",\"1ujhh2xtagd\":\"\",\"11dztnh2clh\":\"\",\"1ll0rgp4rp3\":\"\",\"232iscyi6uh\":\"\",\"p6xjhs38t0\":\"\",\"1qfq9sfw5ox\":\"\",\"1jvaccu0p2u\":\"\",\"mmmu6jc2l6\":\"\",\"qmxxa6hd8b\":\"1\",\"230ixrnq825\":\"\",\"1rt21kf95vc\":\"\",\"8srxoqeduz\":\"\",\"2by29vdh8gp\":\"\",\"1rbkjy6gfer\":\"\",\"cmxqpz375c\":\"\",\"17zcu25vmtz\":\"\",\"15hw2y5holn\":\"\",\"ls2lrzm7i6\":\"\",\"qktstrk8vg\":\"\",\"1dozchjwd97\":\"\",\"1k3e2bjsr9q\":\"\",\"qyopnm3kki\":\"\",\"1pse7pfnmv4\":\"\",\"3v7lwxnt1d\":\"\",\"18y4nfpyalb\":\"\",\"eob17zhvw6\":\"\",\"4f3zyuoxuc\":\"\",\"1sdf1gtphrb\":\"*\",\"4dhkir6do1\":\"\",\"1ouaphhypuk\":\"\",\"4t4s30sr8k\":\"\",\"9srwwqdhk2\":\"\",\"1bw4y47jf9r\":\"\",\"9g5jdbwhx6\":\"\",\"2959iibd843\":\"\",\"15ie1rfcl1v\":\"\",\"pdaifbcvt3\":\"\",\"jjnbmvksxw\":\"\",\"g8a51bf7an\":\"\",\"uwijycjvlo\":\"\",\"1b7ynocj4en\":\"*\",\"1ixtozv54ua\":\"\",\"q0w7xi16mm\":\"\",\"2gjje8clthd\":\"\",\"yvyzvigmhh\":\"\",\"2d4gm38tmdz\":\"\",\"uokxrhik47\":\"\",\"1hki8sich1g\":\"\",\"163hk6n83n5\":\"\",\"10t841kntcx\":\"\",\"1fh2k60nqxu\":\"*\",\"sws8zlzl4v\":\"*\",\"25kybuq6jvc\":\"\",\"44xkc7h0xe\":\"\",\"ctlrsmandm\":\"\",\"wezzrhhaeg\":\"\",\"13ssjr9urz1\":\"\",\"2dt9xbo93br\":\"\",\"2doq75rsh18\":\"\",\"mehffhsp1h\":\"\",\"1rxuuwfkmcz\":\"\",\"12cqczh3u4e\":\"\",\"21ldach7l48\":\"\",\"1l92cbn798u\":\"\",\"1mr12tqshyq\":\"*\",\"l82dno4txx\":\"*\",\"qwmku6yqx1\":\"\",\"53cx20tl5t\":\"\",\"xyikjmyvqz\":\"1\",\"k9x7qxju1j\":\"*\",\"1zpm8thjdhb\":\"\",\"npuk89qedp\":\"\",\"rimu4g5ru1\":\"\",\"1sz2xn1d281\":\"\",\"1tu5ll2xojh\":\"\",\"63r8qovsal\":\"\",\"4revan8w8o\":\"\",\"bjnj7j6tgr\":\"\",\"29m6bxtgmpo\":\"\",\"11jmd31w749\":\"\",\"z6eqt7v1bf\":\"*\",\"hzasb4ko5w\":\"\",\"1mon8t2idpp\":\"\",\"11wa70dypuw\":\"\",\"19o5z51wd84\":\"\",\"13lxhrb8yml\":\"\",\"gelef1glz0\":\"\",\"1dj0d0i6139\":\"\",\"l67o3sjzku\":\"\",\"1i3dmbpw2rp\":\"\",\"1eo4x5fdvkg\":\"\",\"3pfhwi0xg1\":\"\",\"1wtgedxzelv\":\"*\",\"145cg7zptzj\":\"\",\"1gbxinebx5f\":\"\",\"1qyf6jski1\":\"\",\"1xagc0ql3mt\":\"\",\"11ylxbw8f6t\":\"\",\"18ek3zf3hi5\":\"\",\"2cvewycpeh9\":\"\",\"11jsn5qdcol\":\"\",\"1iojkg3wl6f\":\"\",\"ljk1uog1aj\":\"\",\"1sg8rjzxygf\":\"\",\"1jgnyel8if0\":\"*\",\"1vsmmd6aqjb\":\"\",\"29sve15kpm\":\"\",\"10ni5ev57w\":\"\",\"nhfgth8s3j\":\"\",\"1psmimo82qd\":\"\",\"1f3ojm1cdpl\":\"\",\"1b9mwmlr5yc\":\"\",\"24di2ekf9w3\":\"\",\"1h7jhvmwdb1\":\"*\",\"18qr67pdjbh\":\"\",\"1n5zbk1ltd8\":\"\",\"934w22b68h\":\"\",\"28nehjd28fq\":\"\",\"qamzns7fje\":\"=- Endeavor trained Shoto apart from the other children. Rei broke under it and scalded the side of Shoto's face that reminded her of Endeavor. Rei has been in hospital since.\",\"8yj72867zf\":\"*\",\"vs8aivoj0f\":\"\",\"2jif9cyvfz\":\"1\",\"14kiaah29ns\":\"\",\"2e547nzfp99\":\"\",\"1v7xw8ewz45\":\"\",\"g1zzyrgfyd\":\"\",\"1fkhd069ykk\":\"\",\"5axnsb6qaz\":\"*\",\"24w9x1uht9k\":\"\",\"26kz4ts86xa\":\"\",\"s7ibm6ov83\":\"\",\"1t7xpw0ve8t\":\"\",\"2b2a20fsevn\":\"\",\"11rpe64n433\":\"*\",\"jg3og8vvwd\":\"\",\"26tl4tq3aos\":\"\",\"1r96sy4j557\":\"\",\"2zfrj16n2u\":\"\",\"1curq1wlurb\":\"*\",\"dtdkf4p29y\":\"\",\"z3gm1sg2cm\":\"\",\"1u9h82q543g\":\"\",\"235hnahkmx8\":\"\",\"29nmnpxlju2\":\"\",\"7vd9qmkgya\":\"0\",\"21g84z0kg40\":\"\",\"1m12ysnav29\":\"\",\"1gwjk9v9sag\":\"\",\"ai6pk2thoe\":\"\",\"126tknaqwzl\":\"\",\"213glmf3q7b\":\"\",\"6whasfa0mj\":\"\",\"lhx51rs0hk\":\"\",\"2ensw5lueud\":\"\",\"rmja51qwg4\":\"\",\"7ffim56oto\":\"\",\"1e3jerlrw4k\":\"\",\"115ubgg74d1\":\"\",\"1y4zl6ove1k\":\"\",\"1zidpqofur2\":\"*\",\"1m4e8kczywa\":\"\",\"2fkp880in67\":\"\",\"q102j7ueik\":\"\",\"1u1k5tg2o4m\":\"\",\"lowq9wdv2j\":\"\",\"1k47qyz5fp\":\"\",\"2ahvl7rb3tp\":\"\",\"1o159lgddwu\":\"\",\"25d60frflan\":\"\",\"1ayeh5fuuae\":\"\",\"q48u2rti97\":\"*\",\"lioo8gp789\":\"\",\"2dbiffk7ehf\":\"\",\"k6sjshg1y6\":\"*\",\"v6m8beczt3\":\"*\",\"22jiqvgec89\":\"\",\"12jsfzqcidb\":\"\",\"nchz0fyrp5\":\"\",\"1hz9xwr5u8o\":\"\",\"29xhm5b9fxw\":\"*\",\"219arddk8hy\":\"\",\"10ny9pzysob\":\"\",\"1x367q772ae\":\"\",\"1fz8lvj9z61\":\"\",\"1sqeyn0jvod\":\"*\",\"1ymmiy1m36o\":\"*\",\"t32ntb4emp\":\"*\",\"1tixy12gfvn\":\"*\",\"gjj6objp74\":\"*\",\"p3gsd9aiw8\":\"*\",\"1tjaxzqbj7g\":\"\",\"9we7zisj4g\":\"\",\"iwmozgngub\":\"*\",\"1i727kn16hs\":\"0\",\"1nc1i9zxcdj\":\"=Midoriya and Todoroki were close enough at lunch to hear things neither would have said to the stands. Now they are on opposite sides of an open ring. Present Mic’s audience knows their names, previous results and the abilities both have chosen to display. The information each student brings into the fight is considerably more personal.\",\"71qjde5sre\":\"=Midoriya has an already injured hand and a reason to take seriously what Todoroki wants out of this match. Todoroki has every intention of beating the student All Might favors while winning on terms she believes she can call her own. Neither student has entered the ring to give the other an easy victory.\",\"1f5vuyqn0ok\":\"=Endeavor watches his daughter’s side of the field. All Might has his own reason to attend closely to Midoriya’s opening move. To a family watching the television broadcast, those two adults are among the many eminent professionals interested in the Sports Festival. The students in the ring know how differently the attention of those particular men can feel.\",\"xnl58tryh2\":\"=Someone can applaud, look for an absent friend or wonder how the angry winner will react. The medalist has to hear what All Might says to them before they can answer.\",\"1q4n0iyzofi\":\"\",\"gouh3xfy9f\":\"\",\"12ul03a7urv\":\"=Aizawa moves in above Momo as she stands under the hanging Shoto. She tells Shoto to shut her eyes and throws her nesting dolls into the air. They burst as flash grenades. The glare forces Aizawa to look away, which halts him and switches off Erasure. In that window Momo cuts Shoto down and Shoto lands cleanly. Momo tells her she has a plan to beat their teacher.\",\"1ezkdf94onr\":\"=Aizawa whips his cloth down from a rooftop, and Shoto’s flames die as Erasure catches her. Momo pulls her into cover: Momo’s plan needs only time. Aizawa’s eyes are still affected by the injuries he suffered at the U.S.J., and he cannot hold Erasure for long. Momo has Shoto try her ice again and again. When it answers, Shoto raises a towering wall of ice that blots out Aizawa’s view of them. Behind it Momo creates a copy of Aizawa’s capture cloth in an alloy that springs back to a set shape when heated, a catapult to launch it and a mannequin to send out under a cloak. She tells Shoto exactly when she must act.\",\"19q7t178jj2\":\"\",\"yfkjs7aw56\":\"\",\"q3ajxy6f3h\":\"\",\"ztoej71tyj\":\"=Shoto and Bakugo put their equipment together for a lesson outside school. They have already sat through a remedial lecture. This trip will put them on the practical floor, under an instructor who has to judge more than the strength of either student's Quirk. They travel with U.A. staff. A teammate watching them go can wish them luck and still have a completely ordinary lesson to get to.\",\"vxd8f897af\":\"\",\"1c6n3759lfo\":\"\",\"1xo3rbsld4o\":\"\",\"7fv7gx6zmn\":\"1,2\",\"w6cx1mch9\":\"1,3,5,8,10,11\",\"1fv8hwypnu0\":\"*\",\"kfjyxyqp08\":\"\",\"2c88nak69z2\":\"\",\"15oknfsihjx\":\"0,1\",\"26f4ypuofq6\":\"*\",\"px6ikuqahw\":\"0,2,3,4\",\"2dw7mpqzhc8\":\"2,3\",\"1tba89dmgvt\":\"\",\"1567vgztkcf\":\"\",\"1f3831gnzv5\":\"\",\"15nkjux3cuz\":\"\",\"vg1xfey1gv\":\"\",\"y71aivirpy\":\"=Fuyumi has managed to get Natsuo and Shoto, their father and Shoto's guests around the table. Talk about food is one of the few ordinary subjects available to them. Endeavor says he would like to try Natsuo's cooking sometime. It sounds like a small wish from one dinner guest to another. From this particular father it asks Natsuo to imagine making room for another meal together.\",\"2dp8grydzdw\":\"\",\"1iiq7jg53ls\":\"\",\"s2xttlcr2h\":\"\",\"1nibj4i5usu\":\"\",\"152zuprkuqj\":\"\",\"294gw8a6qfy\":\"\",\"gk6plszd7a\":\"\",\"1eqnmqne3wk\":\"*\",\"109mfp22ig2\":\"=Rei calls Shoto the family's hero. Shoto called Rei her mother again, found friends at school and gave the family a reason to reach toward one another. Before this conversation she believed her father's paralysis at Jaku left it to her alone to stop her brother. She now holds out her hand to Enji and asks him to rise so they can face Toya together. Enji, still in tears, reaches back.\",\"1asy559t4hw\":\"0,1,2,4,5\",\"6h3vwr2vnd\":\"\",\"orrj5egwjs\":\"\",\"2gjgbcr10h5\":\"\",\"1thh0el7skk\":\"\",\"13rmeed4oq8\":\"0,1,2,4,5\",\"1scpnv71nos\":\"\",\"2au6mcgf1qk\":\"2\",\"xyr3ippxng\":\"\",\"21v3gdvd1aj\":\"\",\"219rn5xht2c\":\"\",\"1wla3h5lyqr\":\"\",\"mb06nidd25\":\"\",\"1lv2skc57av\":\"0\",\"26antzgulo9\":\"\",\"w68rmkb1u\":\"\",\"16k1kit25tk\":\"\",\"25qvt65p7q5\":\"\",\"regtp7ks95\":\"\",\"2g03hr9vivf\":\"\",\"3tjkrzp3vr\":\"\",\"10466b0uomp\":\"\",\"1xag01apsm6\":\"\",\"gx7m1vsyqp\":\"\",\"1ehmtd0kdxo\":\"\",\"6b5dkmwyej\":\"\",\"t7v1frpik7\":\"*\",\"8jbqj4rtp0\":\"2,3\",\"2blmbpcfy7c\":\"\",\"p2phxxhiho\":\"\",\"a8anvoky2o\":\"\",\"188hu3aj91k\":\"\",\"10y8he8pid6\":\"\",\"1xt2wm3qfsa\":\"\",\"1tfnwfxgm5s\":\"\",\"96k0f9wqba\":\"\",\"22afj0ek88x\":\"1\",\"9qsy9fa4zu\":\"\",\"1qynr2q45ug\":\"\",\"1eap7mh5ly9\":\"\",\"1h90cv2hqbb\":\"\",\"1uzwcfh81l5\":\"\",\"15p1ogu9u3v\":\"4\",\"1789iu06s9a\":\"\",\"37b5q4lzwj\":\"\",\"11qptgz64yl\":\"1,2\",\"12ik4lx0tr\":\"\",\"1aq6rq8k2fw\":\"\",\"8dlwc03scc\":\"\",\"22giga7e9wv\":\"\",\"1tb21c01ahe\":\"*\",\"1epthli2yuf\":\"\",\"1n9r3o5clnc\":\"*\",\"1byyc7u3aud\":\"*\",\"20ltkwo14nu\":\"*\",\"uniwt28u59\":\"*\",\"2c0zzm18c6k\":\"*\",\"190x7kltkox\":\"*\",\"1ljevawyu9j\":\"\",\"20s8w12kka4\":\"\",\"ab5idlg3c0\":\"0,1\",\"24l0k0zs99v\":\"\",\"23qvd6dvu9f\":\"*\",\"1uwioixllgc\":\"0\",\"26z110mqdn2\":\"*\",\"cniub25w0h\":\"*\",\"wvyp8laipz\":\"\",\"1bb7xpa9u99\":\"\",\"cmhcvkxscf\":\"\",\"1ejw1x2bq1v\":\"\",\"xayfpuyf6g\":\"\",\"27d4fo81a0r\":\"\",\"16wcjlj6yy9\":\"0,1,3,4\",\"153v0wv7t04\":\"\",\"6xayz5c00c\":\"\",\"u876yg7co\":\"*\",\"pnwckqjc90\":\"*\",\"wl74nmgnnz\":\"*\",\"uwkdjf2ohp\":\"\",\"29qhj25w6qz\":\"\",\"1yeldvgfzg0\":\"1\",\"1y4jrhricwg\":\"\",\"1nnezcrqjvo\":\"\",\"5h3ucbcpte\":\"\",\"tphmp1hgno\":\"\",\"1gr045im2is\":\"\",\"86ony7kwep\":\"*\",\"28t6vg9pbq8\":\"1,2,3\",\"z6hcavucod\":\"*\",\"1ec6wh7oq6d\":\"\",\"17wdbhh7d3y\":\"\",\"oqti9u8sdn\":\"\",\"1p6afjk5akj\":\"\",\"2gc0cc03ck9\":\"\",\"11mn9fpcqrn\":\"\",\"vk8g0fb2du\":\"*\",\"22ddzzzfa23\":\"0,1\",\"29mdlsa3g33\":\"3\",\"g3ir3zpdma\":\"*\",\"2aox2fa2dh0\":\"3,5\",\"luf76bsuku\":\"*\",\"1xcawzkx714\":\"*\",\"115dksxe7wh\":\"=Shoto remembers her mother crying and recoiling at the left half of her face, the part that reminded Rei of Shoto’s father. Rei scalded her with boiling water. Shoto lays the blame for what happened to her mother and their household at Endeavor’s feet.\",\"19b8puilb1p\":\"*\",\"1q20gsuured\":\"=She intends to win using the ice she associates with her mother. The private account gives Midoriya a reason for the restriction he has seen. A person in the stands could have noticed which hand Shoto used without knowing any of this.\",\"2923k2gop29\":\"\",\"a3hybdv37e\":\"\",\"1hkb1yx8cxq\":\"\",\"wr34ikixob\":\"=He knows what actually carried to him about Shoto’s desire to beat Midoriya and refuse Endeavor’s fire. He has no invitation to speak for either of them. Classmates finding him later have to get past his disposition before they hear anything he might choose to repeat.\",\"ig8kso9ylo\":\"1\",\"1t26y7xwiwy\":\"0,3,6,7\",\"1qljzct9x2c\":\"0,1,2,3,4,5,6\",\"1cz9z34baa9\":\"2\",\"1gpmwrbgbpb\":\"0\",\"23dcionazks\":\"\",\"2g7o9qv9jjj\":\"2\",\"29t47ferpy1\":\"\",\"jfdn6xsgmc\":\"1,2\",\"2cw4op9sfja\":\"\",\"19uzx1oxozc\":\"\",\"qlp774vvut\":\"\",\"1lxfue0j37\":\"*\",\"5b0elnv73u\":\"0\",\"2au1pub1h9j\":\"1\",\"7xxrpbymxm\":\"=Other first-round competitors still have to compete. A friend can look for a better seat, watch another pair, or ask what either student makes of the draw. The update contains no promise about how they will fight or who will advance.\",\"1xkrqp7xefd\":\"*\",\"jrylxprw1r\":\"=Izuku has little left to spend when he challenges Shoto. He is asking why Shoto would let someone else decide which half of her power is hers to use. He knows enough from lunch for that challenge to be personal.\",\"2ggekiw33aj\":\"*\",\"rg02ap4j1b\":\"*\",\"4069eb29uy\":\"*\",\"grnjs9zrlj\":\"1\",\"r7ii1syj72\":\"0\",\"qh255nik8k\":\"=To a viewer this is a boy forcing a battered hand to move again. Izuku can be frustrated that Shoto is withholding part of herself and still want to win. Neither student can hear every judgment in the stands.\",\"sleqcj5mzx\":\"*\",\"26ehk57irl8\":\"=Other children in the family could play together while her father kept her apart for training. After her mother scalded her, her father had Rei committed to a hospital, and Shoto's hatred of her father began there. She remembers the violence surrounding that training and also a different moment with Rei and an All Might television appearance. Her mother gave room to the girl who wanted to be a hero.\",\"1ocr5wfojys\":\"*\",\"pxf576ylog\":\"*\",\"2dfyjrmwuku\":\"*\",\"1di653hpdgj\":\"1,2\",\"r2o9cjs5pt\":\"2\",\"yu41iuwjee\":\"4\",\"1mhoab83x2a\":\"\",\"93l561aa58\":\"*\",\"1d8v28erg7i\":\"0,3\",\"sjd8o9sjc8\":\"1,2,3,4\",\"19gusw2i0ws\":\"\",\"21o8ijsrb13\":\"\",\"1yxxi33sxkd\":\"\",\"b628usnik0\":\"\",\"bs3akl3fbg\":\"\",\"29ghroz1fkz\":\"1,2,3\",\"aqgx1vhksw\":\"\",\"ktaz6nb5bt\":\"2\",\"r6yw8yvko4\":\"0\",\"1744pub3vf5\":\"\",\"1ltf2x2wir\":\"\",\"1xkjsldbrvh\":\"\",\"2bqoufvoj6e\":\"\",\"2g92hzxrkxq\":\"\",\"jhtn6fsheu\":\"\",\"1oeh8x7mvbz\":\"0,2,3\",\"it329lmbq2\":\"1,2,3\",\"1aqb101q7uy\":\"\",\"n5ztc70w9f\":\"1\",\"29dhhmc51r8\":\"\",\"l7mjp37d3x\":\"1,2\",\"c5oxej1tbb\":\"*\",\"2bfvbobakx\":\"2\",\"o4t435emi5\":\"0,3\",\"22xfbp5prrr\":\"*\",\"1av0096qmjp\":\"2,3\",\"217ysv0qwhe\":\"*\",\"1qxlw5txge5\":\"2\",\"ss379adold\":\"\",\"bjgdsbajxz\":\"\",\"1b1k520wgkz\":\"0,1\",\"1etecdbaz83\":\"\",\"qjzdbfa031\":\"*\",\"iltyd1vxe7\":\"*\",\"2cj6gqtcap9\":\"*\",\"mzvy0r1pe3\":\"=It has been years since Shoto visited their mother. An ordinary question from her sister momentarily catches the weight of what Shoto has decided to do. Fuyumi knows Shoto is going. She need not know everything that passed through Shoto's mind in the ring.\",\"11lcg5edaqp\":\"\",\"1thqimg5vz9\":\"\",\"lyvlhde1z4\":\"\",\"1jwhw9afaf7\":\"\",\"jwgd7vsvyc\":\"\",\"1jplf2lt6qy\":\"*\",\"29kv4oeoy60\":\"1,4\",\"15twtwxxf3o\":\"*\",\"1m0clnz0p44\":\"=Izuku turns over how Stain dealt with them and how narrowly they lived. Shoto can consider that with him from the next bed. Neither of them has heard what the authorities intend to do about the fight.\",\"durnmpbplv\":\"1,2\",\"yvuqvbng1n\":\"\",\"1fio7g71x6g\":\"\",\"1abmrbg3lzd\":\"*\",\"1bsgxostepi\":\"*\",\"28btd01smhp\":\"*\",\"1zbt73cp9ov\":\"*\",\"wxtzc69vxd\":\"*\",\"1w3bjdwixx1\":\"\",\"jps616xbw6\":\"\",\"exsa06kimd\":\"\",\"ij47y2dzpe\":\"*\",\"7bkvcewoiu\":\"=When Shoto visited her mother after the festival, she told Rei what had happened and Rei apologized to her. Rei's concern for her future helped Shoto choose what to do with what she inherited. She chose her father's agency to learn from the number two hero. She has yet to forgive him.\",\"7yx0lc37lf\":\"0,2\",\"25t0htzvez6\":\"\",\"12tcmr878x2\":\"1\",\"kh9pt7ztqq\":\"\",\"1pmzj26m9s4\":\"\",\"wv5d4hhlir\":\"\",\"26n9zicz9oy\":\"\",\"2djwp33kiqm\":\"\",\"23u38iqs03i\":\"\",\"kg8jdqdz98\":\"\",\"52v2l2lkos\":\"\",\"i9ug1akdtl\":\"1,3,4,5,6\",\"1xhalnjyzgk\":\"\",\"jaugryu8ta\":\"\",\"2chfhfhkv5t\":\"=The combination works because each student can do something for the other two at that instant. There is a difference between committing to a hit and establishing that their opponent is unconscious.\",\"egcetrxdtj\":\"\",\"1ltu20pqrme\":\"\",\"26nrvstujzg\":\"\",\"52cfj4pg18\":\"\",\"5u75rm86wc\":\"\",\"83nzc5amp5\":\"1\",\"36bvmw5383\":\"4\",\"26l24qada1n\":\"2,3\",\"1tlkhwykrzr\":\"\",\"1bt7y9m8757\":\"\",\"egzw2ca201\":\"\",\"13hd6lqjaul\":\"\",\"16mofoqocip\":\"\",\"1kj6q0wty9f\":\"\",\"2d9tr0j0pw6\":\"\",\"1unwdmtxm6u\":\"*\",\"18sbpwwfcux\":\"*\",\"6ilwaoxvdv\":\"*\",\"1zani3ex7fk\":\"*\",\"1uuaghbrhkd\":\"0\",\"24ncl8alvyu\":\"\",\"1vle75gojd4\":\"\",\"20r1zni3b8l\":\"0\",\"ilt48zon11\":\"0,1,2\",\"1bgybnalkq5\":\"0,1,3\",\"1bl827frdfe\":\"\",\"1lchd5nb8n\":\"\",\"zjh6dg021e\":\"\",\"1mx2mdlsxy8\":\"\",\"1r101xro2d9\":\"*\",\"1tg93x21mj\":\"*\",\"h09qpd1u0x\":\"=The laughter gives three sore students a moment together after a frightening night. Shoto can still be trying to figure out which part they found funny. The three do not leave together: Tenya goes to his family the day his test results come back, Shoto, less badly hurt, returns to her father’s agency, and Izuku stays on in the hospital.\",\"1jdbj87vw3i\":\"\",\"cz3tq7ehpc\":\"\",\"1kxxwa04ief\":\"\",\"euv6mps4on\":\"\",\"1ija5cfvif\":\"\",\"1b6su8bn4t1\":\"=Shoto proposes taking Aizawa’s attention while Momo goes for the exit. Shoto’s speed in formulating an answer impresses Momo and makes it harder for her to voice the idea she already has. Since Tokoyami gave her no time to act at the festival, trusting somebody else’s judgment feels easier.\",\"j4loxqdy84\":\"=Both pupils entered U.A. by recommendation, yet Momo remembers letting Shoto lead in the cavalry battle and how quickly her own chance in the tournament disappeared. Her objections to each option can keep her silent long enough for Shoto to take her silence as agreement.\",\"2f04zoj5n9f\":\"=Shoto asks Momo to keep making something as they move so they can tell when Erasure catches them. Momo chooses small nesting dolls. To Shoto they are a practical signal. To Momo it is far easier to carry out this modest request than to interrupt Shoto with a different plan.\",\"shdhvtyv3b\":\"\",\"1tyder7k03s\":\"=Erasure and the capture cloth interrupt their opening. Shoto ends up suspended with hazards below her. Momo still has a route away, exactly as their first plan required. Being told that Shoto can handle everything is a poor consolation when Momo can see that her partner has been caught.\",\"1ah7gi18yyo\":\"*\",\"23qr7gzwpk4\":\"*\",\"1iigyr3jgfk\":\"*\",\"n0mnkd5zgy\":\"=MHA-07 · Shoto tells Momo one of her class representative votes was hers\",\"1wnu08io3nl\":\"=Shoto apologizes for giving the orders without first asking what Momo thought. Momo received two votes in the class representative election. Shoto gave her one because she thought Momo would be good at the job. What looked like indifference from her decisive teammate turns out to have been genuine respect.\",\"16aox08hvg7\":\"=The admission gives Momo a reason to trust a judgment she already formed. She still has to tell Shoto the plan in her own words.\",\"22fecp6huhd\":\"=Momo knows she cast one vote for herself. Learning who cast the other changes how she reads that old disappointment. The tally was public. What Shoto wrote on her ballot was hers to tell Momo here.\",\"i3ivth5dme\":\"\",\"1g1p6oqmra4\":\"\",\"14nlra9bq9r\":\"\",\"20tjjr63z6g\":\"\",\"6cui9umkaj\":\"\",\"1s77f5ly9z0\":\"\",\"1wm5dkh8dgw\":\"\",\"u8ykkt7xt8\":\"=With two rivals already in view, Bakugo immediately changes the character of the afternoon for the students within earshot. There is someone here he wants to beat. Turning that impulse into a race everyone can take part in still requires agreeing on a course and what is permissible on it. Nobody can claim a heat on the strength of arriving ready to compete.\",\"201nxu7vqgs\":\"*\",\"1v9hnh1rb15\":\"=Shoto's manner is matter-of-fact beside the aggression Bakugo brought to his own run. Both students took seriously the permission to use their Quirks, with conspicuously different effects on the water. Shoto's win determines who gets her heat's place in the proposed decider. The classmates by the pool still have an entirely separate question to settle if they want to know which qualifier would beat the others.\",\"26l4uhawma7\":\"\",\"eqpq54eojf\":\"=Aizawa's permission was for a training session lasting until five. He enforces the same endpoint whether the three have finished racing or are still getting into position. Bakugo's frustration and the others' embarrassment don't buy them another heat. The students have individual results they can argue over on the way out. None of the three won the race that would decide a champion.\",\"2eu57sho76l\":\"0\",\"1ggepg1tadg\":\"\",\"29yx3t18voz\":\"3,4,5\",\"wvsxjg2103\":\"=Bakugo and Todoroki, who is carrying an injured Class B boy, Kosei Tsuburaba, meet a horrifying sight on their return route. Tokoyami and Shoji were the pair ahead of them. The bloody appendage and the stranger near it give them reason to fear for those two. Neither of them yet knows exactly whose injury they are seeing or what has become of the missing pair.\",\"1ep9l02tya6\":\"=The two students have a difficult stretch of forest to defend. Moonfish’s Blade-Tooth can reach them around obstructions. Todoroki uses ice and warns against setting the woods ablaze. Bakugo bridles at the news that he needs protection and suspects Midoriya had something to do with it. He nevertheless has to work around a partner and the terrain.\",\"13vdgb61axf\":\"\",\"sfj72byyny\":\"\",\"1szuydv66m8\":\"\",\"1pec8jpsbrb\":\"\",\"2a9hnuxgrsk\":\"\",\"1nyi21mbimo\":\"=Toga’s advantage changes when Bakugo and his escort, Shoji, Todoroki, Tokoyami and Midoriya, reach the path. She takes notice of the bloodied Midoriya but chooses to leave rather than fight the group. Ochaco and Tsuyu can now trade immediate information with the students who actually arrived. Back on the path, the two groups finally see one another.\",\"aodu2edboj\":\"\",\"a8wdba6rxs\":\"\",\"r6l7ppbk8j\":\"=The students cannot keep up on foot. Ochaco uses Zero Gravity on Midoriya, Todoroki and Shoji. Tsuyu gives those three the launch they need, while Shoji uses his limbs to manage their flight and keep track of the fleeing thief. Ochaco and Tsuyu contribute decisively from the point of departure.\",\"2bzgybmdc8x\":\"\",\"1fuei04acq\":\"\",\"b2ibifti5n\":\"\",\"1hnuov2adsy\":\"\",\"1clcgcopewj\":\"\",\"1hcd27igpjt\":\"\",\"12jvwzm800n\":\"\",\"8vstl6cex4\":\"\",\"1o23ryikmem\":\"2\",\"22c138b1pr\":\"\",\"u7bumjunsz\":\"\",\"327s2bo3bh\":\"=Izuku can consider the idea from his bed without having a destination or the means to walk out and act on it. Whether to make another receiver is Momo’s decision. Even a working one would draw them toward the Nomu on which the device was planted. The students have yet to establish that Bakugo is travelling with that creature or being held at its destination.\",\"16znsd9js5b\":\"\",\"203ake4fjo0\":\"\",\"1q5y408zjot\":\"\",\"1zo79rvlmq1\":\"\",\"3kfvuo1or7\":\"\",\"8y8gr48b59\":\"\",\"21alhfk16dq\":\"\",\"uup19h0jvs\":\"\",\"245fy8n2pot\":\"\",\"1uxy4u11c61\":\"\",\"9g5gpdr368\":\"\",\"9yowlknxin\":\"\",\"124l3iebe59\":\"\",\"22faml8j0kp\":\"\",\"ipd0ay5hgf\":\"6\",\"234m7w197dv\":\"*\",\"1e3ilpgz6lg\":\"*\",\"12yphf0rni3\":\"*\",\"i118r5i0g1\":\"*\",\"1d7foib1nwn\":\"*\",\"1nl2ua0rqu9\":\"*\",\"38ma794aho\":\"\",\"n4x5arqccl\":\"*\",\"24iy3gvlqbu\":\"=Shoto had gone to see Rei, and Fuyumi expected to hear from Shoto afterward. A long stretch of silence left Fuyumi at home with little to go on except a very frightening day's news. Finally Shoto is standing in front of her again.\",\"264fyzkpvr5\":\"*\",\"1s7urxv45j7\":\"=Now that Shoto is within speaking distance Fuyumi asks why she stopped answering. Whatever address the receiver led Shoto to and whatever she did at Kamino, what Fuyumi experienced was the lengthening silence while people she cared about were out of reach. Fuyumi is asking for the account of somebody who was there. Reaching home safely gives Shoto a chance to answer her sister herself.\",\"11lalv9losp\":\"0,2\",\"1awngussup0\":\"\",\"1mblzkj0m25\":\"*\",\"1htmfuzf481\":\"*\",\"1recvfqdce5\":\"*\",\"10n1jvvt49d\":\"*\",\"21hcs4u7i97\":\"*\",\"15mtm85vklb\":\"*\",\"1p6p9aydnzz\":\"*\",\"ay0mtfov7n\":\"*\",\"1xgqqviavhg\":\"*\",\"1w69k636wxz\":\"*\",\"120vhiz4w2f\":\"*\",\"2esr811mmiz\":\"=Ketsubutsu’s greeting is about more than Shindo and Bakugo. Tatami recognizes Shoto from the televised festival and wants her autograph. From Tatami’s perspective she is meeting someone she has watched perform. From Shoto’s, she has come to the stadium as an applicant like everybody else.\",\"kapeecg0t1\":\"*\",\"b3ap2w9mwd\":\"*\",\"mi82mwtujl\":\"*\",\"1of9s2xbs9g\":\"*\",\"1k2u9mlb6tu\":\"=Inasa is talking cheerfully with another successful candidate when Shoto approaches. The warmth goes out of the exchange as soon as Todoroki steps in. Shoto has just seen how easily Inasa can get on with another qualifier and doesn't expect to be cut short so decisively.\",\"1ihr0iv56fm\":\"0,1,2\",\"oxwhdqgu8o\":\"0,1\",\"1rn0ubb6jlm\":\"\",\"1cm9nb3ifxp\":\"=Inasa bends into a deep apology and holds himself responsible for Shoto’s failure. Shoto refuses to give him all that responsibility. Her history as Endeavor’s daughter is hers to face, and hearing someone confront her directly helped her see something she had missed. Inasa is still bowed over as people nearby notice the exchange.\",\"kapwjqgax9\":\"*\",\"1tsd1hzm1zh\":\"1,3\",\"12men59m4fv\":\"*\",\"1qjcy4egzd6\":\"\",\"1pmgcnulnyp\":\"*\",\"17v71db349f\":\"\",\"gu6jle6dzg\":\"\",\"11zjb3m477m\":\"=Shoto’s ice impedes the approaching sidekicks. Ojiro, Mina and Tokoyami come in from their search to help move the casualties. Inasa comes in high with wind of his own. From the aid station these two large-area Quirks look like valuable reinforcements. Izuku and the students moving casualties can use the time they buy. On the front line, the two of them have yet to agree how they will work together.\",\"dnugy0ax0s\":\"\",\"pjdvc9gljo\":\"6,7,8,9,10\",\"22bggmj7wlo\":\"\",\"1pcxj0brk64\":\"\",\"qp3f38u10l\":\"\",\"24htn2ff8vq\":\"\",\"9siv2mcg5k\":\"1\",\"12o92350i4m\":\"0,1,3,5,7,8\",\"27v3ch19g0d\":\"*\",\"1v16yh8ik5b\":\"\",\"1r7lbqqjw90\":\"\",\"b9vh53lq4z\":\"*\",\"lyxy02dh8w\":\"*\",\"4qosf2bn52\":\"*\",\"16kjxpxwvl9\":\"*\",\"1hzxxk9d2y3\":\"*\",\"2ajhx4o7ior\":\"*\",\"k4z74j6lbh\":\"\",\"175c96vgejt\":\"\",\"dn7q7git7q\":\"1,2,3,4,5,6\",\"10rxtfc19t5\":\"\",\"dyc310oxz0\":\"1\",\"1nbwyc75q92\":\"\",\"20vm2a0t12i\":\"\",\"xq7p6gux2r\":\"\",\"1r5de5ijtgq\":\"\",\"1o9f73vkcwg\":\"\",\"3bwg5zlc5l\":\"\",\"6c1odb2blr\":\"\",\"27fpqgiym3t\":\"\",\"7tqbf3x70\":\"\",\"ah97bdx18g\":\"*\",\"16yac4yw128\":\"=Izuku tries to say he is fine although tears are already falling. He thanks his friends and admits he cannot tell them what is wrong. Todoroki thinks heroes can cry when they need to. She offers half her soba, then green onion and wasabi. Sharing from their trays lets the two classmates stay with their friend without forcing him to explain himself.\",\"1jslihkj8hw\":\"\",\"xfdgrft1g0\":\"=The two students go on ahead toward the practical. Coming up the steps behind them, All Might and Present Mic find Endeavor waiting. He has come to see his daughter. He thanks All Might for bringing Shoto. It is a disarming way for the new No. 1 to greet the man whose place he has taken, particularly when Toshinori has come as a teacher escorting two pupils.\",\"1u9nc9v4hez\":\"\",\"1ex2aqtja8r\":\"2,3\",\"scbr2uq8xz\":\"0,3\",\"zxy32xgoss\":\"*\",\"1qq0wcgg1bu\":\"=There was already a classroom lesson that day. Neither of them is leaving the dorm to interrupt the debrief or announcing success in the course.\",\"lra0eibe6u\":\"\",\"6ahv7huy3g\":\"1\",\"h7r4yk1eia\":\"\",\"201c2xgvft2\":\"\",\"239kyxgdm8n\":\"\",\"17dkm13f720\":\"=Takuto tells Bakugo his grenades are lame and runs off crying when Bakugo yells, and a child protests that Bomb is picking on someone smaller. Another exploits the inevitable loud response. The children take one of Shoto's five supply cylinders, mock its shape and turn the number into a nickname. Her serious explanation of first aid is wasted on them. Inasa gets competitive challenges. Camie smothers a boy, Sho, in a hug, and a girl who has made Shoto her favorite guards her against Camie's easy friendliness. The teacher cannot get the room back with an apology.\",\"1u3634bd7iw\":\"\",\"29l4j7sczbh\":\"*\",\"1hah9h70rjw\":\"1,2,4\",\"1mhcxr7p7t9\":\"\",\"1kcaybleceb\":\"12\",\"o7ocbct9ty\":\"*\",\"1cvy6jsuabq\":\"\",\"7l1szr9wyy\":\"\",\"12ndf9hvy6b\":\"5,6,8,9\",\"26h7ci9aygs\":\"*\",\"29apqql6yvt\":\"=Shoto believes the children must know something about her before they can connect. She solemnly begins to introduce herself and her father, apparently prepared to start at the beginning and work forward. The children have already lost interest. Camie's fondness for watching such a good-looking student try with kids guarantees neither attention nor affection from the pupils. The microphone makes the failure rather public.\",\"2amzf2dxj7i\":\"=Camie notices that her circumstances differ from those of the three whose conduct at the exam Gang Orca criticized. Why did she get this assignment too? He calls her an exception and suggests, with brutal frankness, that she might not be very good at reaching the children either. She can shrug off the insult. She likes kids, and one of them already has strong opinions about her friendliness toward Shoto.\",\"1fq57mmej9j\":\"=A dreamy, soft-lit version of Todoroki addresses a girl in the class. The effect gives way to Camie and her mist. The real Shoto sees Bakugo trying desperately to contain his laughter at the impersonation. She has found an opening that threats and earnest introductions could not.\",\"7hnl8s5gto\":\"*\",\"1ba8e34t0a3\":\"*\",\"2773499kuhi\":\"\",\"awtbts1gcp\":\"\",\"1dk52a98o6e\":\"1\",\"vtzmpfr53h\":\"*\",\"23v8phdl8hq\":\"1,4,6,7\",\"hebiajkjsx\":\"*\",\"79rgpndfet\":\"*\",\"a4brqfrnre\":\"2\",\"qb5s47t1hn\":\"1\",\"pmmjq3gkuc\":\"\",\"h2o9fctxoy\":\"*\",\"25ltu1j9gu1\":\"\",\"2apysfww2r0\":\"\",\"2b8fqrvrnxk\":\"\",\"v9cw2i1yyw\":\"\",\"1fntkhwa26f\":\"\",\"1bi177gpfng\":\"\",\"6ope36zyyn\":\"\",\"2af6sdr8ny7\":\"1,2,4\",\"m6rkbtheyx\":\"*\",\"265a2kq5q74\":\"\",\"12buvel11j6\":\"\",\"tagx0uh2d3\":\"*\",\"pra39zm052\":\"1,2,3,6\",\"1kwqserw1xd\":\"*\",\"jysw9rqkle\":\"*\",\"fqjju5shus\":\"*\",\"1379umw678c\":\"\",\"1ujplpfcey4\":\"\",\"bl8y2c6ov\":\"\",\"rvwsrupc55\":\"*\",\"20l0lugs001\":\"0,2\",\"252o56jw8cp\":\"*\",\"1iviej4m725\":\"\",\"4kglng3dyk\":\"\",\"l0q907jfe5\":\"1,2\",\"11oyjdzjtx8\":\"=His anger includes what their mother suffered and what became of Toya. Fuyumi's work to bring the family together around this table is real. So is the time no good meal can give back to her brother and sister. Natsuo is answering for himself, with Enji close enough to hear exactly what part of their separation he cannot make peace with.\",\"1vc7rrmudb8\":\"\",\"e5l8sk8ul5\":\"\",\"20xpsozp1bp\":\"\",\"11zgg6ghzfp\":\"\",\"1n7mpzeg452\":\"\",\"21rw8ixya0j\":\"\",\"1m7uebknc9m\":\"\",\"1agaz68oyat\":\"*\",\"1227pn60efn\":\"*\",\"jrgbwo61rk\":\"\",\"vy9ttygr31\":\"0,1,2,3,4,5\",\"1u0y87xdicz\":\"*\",\"plkg01f5m8\":\"*\",\"1rorrqmryvp\":\"0\",\"zxjgp599c0\":\"\",\"1yeddwbmc8z\":\"\",\"1utgegfwk18\":\"8\",\"3m3fgv2uys\":\"\",\"15pbwo39vv1\":\"*\",\"29poommkaq6\":\"\",\"4d7h60s9dx\":\"\",\"1dbcxevtdd3\":\"=Pony's horns fire Tetsutetsu straight through Shoto's ice wall, and he bears down on Shoto from close range, complaining about the cold even as he attacks. It is difficult for Shoto to use the reach of her Quirk with her opponent practically on top of her. Watching, Kirishima recognizes that Tetsutetsu is doing what he himself was urged to do after his own match.\",\"le8jemd1q4\":\"4,5\",\"1g13gde68ru\":\"*\",\"wgd73sr3j2\":\"\",\"26q5mka2tn8\":\"\",\"1uxzuhjmjfy\":\"\",\"196appx2vf1\":\"*\",\"6x6ol2d7z4\":\"*\",\"2lao5s0l6t\":\"\",\"2bdyvfd6mfj\":\"0,1,2,3\",\"qbfgnqpz7l\":\"\",\"1vq5j49d9jl\":\"\",\"d0k26rf8rt\":\"\",\"irt1685do9\":\"=Pony considers taking Shoto to prison. She would have to carry her captive, and using her horns to support Shoto and her teammates leaves her little to fight Shoji with. Instead she takes Shoto, Tetsutetsu and Honenuki above Shoji's reach. Taking Shoto too prevents her opponent from being revived and turning the fight. She means to keep her side from losing if she cannot win.\",\"2ai1g4zix1g\":\"\",\"288g6cl3rma\":\"\",\"23xqvmpea6y\":\"\",\"1zc17rv57vo\":\"\",\"29e5w1suvps\":\"2,3,4,5\",\"13lqnwmmv8t\":\"=This exchange sets each of them a problem to work on. It does not establish that Shoto has contacted her father or already learned a new move.\",\"28okvctmiyn\":\"1,2,4,5\",\"tp245doovt\":\"*\",\"9ivynb76jt\":\"*\",\"35cq35kply\":\"*\",\"22t56lyww31\":\"0,1,2,3,4,6,7\",\"27r1047xkiu\":\"*\",\"cnrg5heqhe\":\"\",\"pnwihigmgk\":\"\",\"2d2e658fwf\":\"*\",\"1gc6n60s71q\":\"\",\"2dyz51enmtk\":\"*\",\"4sm7faszc6\":\"\",\"hl42wvo28z\":\"=Shoto wants people to feel safe when she arrives. She hears the interviewer's joking compliment as an actual medical concern. When the talk turns to special moves she can describe her ice and fire much more directly. Mt. Lady suggests a smile could help her reassure the people she hopes to reach.\",\"1n88c3e9dgd\":\"*\",\"164jt5fpx0b\":\"\",\"1g7xj4umokc\":\"\",\"i0gvt8il25\":\"*\",\"1nini1dp5dw\":\"*\",\"1ftilofmxp4\":\"2,3,5\",\"1wa9t9srlcw\":\"\",\"151k0mlzefd\":\"\",\"16cg93seofw\":\"*\",\"1omfx6y4kes\":\"1\",\"162gcz26erz\":\"\",\"eh7f4228tk\":\"\",\"1wcr71u8215\":\"=Each of the three trainees has to describe what they can do. Knowing that Shoto asked about Flashfire has not earned her father the right to speak for her.\",\"16ru1244hyv\":\"\",\"283zg7fllwk\":\"*\",\"1yb6i88pbck\":\"3,4,5,6,7,8,9,10,11,12,13,14,15,16,18\",\"ezhcsv960j\":\"\",\"c2xf8rsmg9\":\"1,2\",\"llhugewrmj\":\"2,3\",\"1bf6n2afumn\":\"*\",\"2btljyjg8cr\":\"*\",\"vzhjc0fjy4\":\"\",\"z70h82z8zu\":\"\",\"1r3o7vv0ofh\":\"*\",\"759ysnw2q7\":\"0,1,3,4,5\",\"206x1wxi980\":\"=A city patrol leaves very little time for a professional to explain his decisions as he makes them. The three interns arrive with different reasons to watch Endeavor's hands, pace and choices. Each needs a precise enough task to recognize their own progress before they can hope to match the teacher.\",\"5g6qml5rev\":\"*\",\"1ir5aqj9wj5\":\"\",\"mb0j38b16l\":\"1,2\",\"16ewldwyxlc\":\"\",\"1xutvvv5adc\":\"\",\"1sgxqjryyfl\":\"\",\"29k0y2ixyvo\":\"\",\"1epebmarsqg\":\"\",\"2gobiqc871i\":\"\",\"1k6og8eg2in\":\"\",\"2368r91pvsn\":\"\",\"1maa8cn4lf4\":\"\",\"zmv9nx75s7\":\"\",\"yg47n2921j\":\"1,4\",\"21vk4griy1\":\"\",\"1sb3jsahg8k\":\"*\",\"xi0ti9qljo\":\"=Endeavor rings his daughter from the agency, and they talk about Shoto’s work there. She has heard that Shoto is working alongside friends and is surprised not to have been told by Shoto. School will soon start again. She proposes the following evening, Saturday, and volunteers to cook. The request reaches Endeavor while the three trainees are elsewhere.\",\"2f5nsleq0xi\":\"=The agency has rooms for its staff and trainees. Burnin teases the three about their challenge, then finds them already pushing each other. Shoto wants them to remember how close they came yesterday. Izuku and Bakugo have different ways of answering her concern about storing enough power and aiming it precisely.\",\"j3a2agix5h\":\"*\",\"e61juu0wf6\":\"\",\"1a2fb473mbw\":\"*\",\"m7rvniwm05\":\"\",\"159xg3ujerh\":\"\",\"2fnhdn9an7m\":\"\",\"sw34gj99mg\":\"=The boys offer to help with the dishes. Izuku asks how much Bakugo already knew. Bakugo points out that the old conversation took place where he could hear it. It explains tonight's reaction without making him an intimate confidant of either of them.\",\"2cyzxdshtgl\":\"0\",\"21ctwn9ctni\":\"*\",\"20r8368x6lf\":\"*\",\"1ym7yjnvjg1\":\"*\",\"hl9lzma6gc\":\"*\",\"hjuzgd23xj\":\"1\",\"ti6z0vf2af\":\"\",\"2d2dlo5634b\":\"\",\"a7lftmac7e\":\"0,4,5,6\",\"1vuww66vexk\":\"*\",\"14h7xg7t2a0\":\"=Instead of leading the trainees to another incident, Endeavor brings them to the Todoroki home. Shoto explains Fuyumi's reason for asking them. Bakugo objects loudly to Shoto's choice of the word friends. Izuku has to collect himself before the introduction.\",\"elazuhu4ee\":\"\",\"jtjgarlj4q\":\"\",\"idjhs2x0yj\":\"\",\"1a9bztqqrwc\":\"0,1\",\"235dpzxzfgf\":\"\",\"1zhiv2iyf56\":\"\",\"1xhrwq55fp2\":\"*\",\"9888subg83\":\"0,2,3\",\"27c4flogsfq\":\"=The suspect is alive in custody. His failure to get what he wanted from Endeavor does not settle anything between father and children.\",\"24t1ph5ivxe\":\"\",\"1xmj9gcupev\":\"=Endeavor has driven the trainees back to school. In the family conversation that follows, Fuyumi checks on Natsuo. He tells her he was saved and credits Shoto and the two boys. His sister can react as somebody receiving frightening news at home, after he has survived the incident.\",\"k8qoc2x1ow\":\"\",\"2a5f6sl6e3e\":\"\",\"1a3u3pa75n0\":\"\",\"1d4441jdgr1\":\"\",\"sspuddwcpq\":\"\",\"15rzk7h6y3v\":\"\",\"2aqyhpdi78w\":\"\",\"22344xhhwac\":\"0\",\"r3ssgk9l35\":\"\",\"1ueanybd2uh\":\"\",\"ehvlktcs9j\":\"\",\"xuas754d4f\":\"\",\"27ms7nt8q8e\":\"\",\"1uyg8eurypl\":\"1\",\"x1k4lt0cim\":\"\",\"nuz6ajb8zy\":\"0\",\"1zksubhry7j\":\"\",\"ny5nkoz23e\":\"\",\"17uo07q17sg\":\"\",\"6hphuq6n86\":\"0,4\",\"wuab7ha01k\":\"*\",\"ypk1bvanrx\":\"0,1\",\"3dgpr3uprk\":\"\",\"2ckh1kz4gos\":\"\",\"s9h479qcqt\":\"\",\"1lxwhp59c3m\":\"\",\"15k88nnttcz\":\"\",\"1vs6q373a6\":\"\",\"k3we3oc4jd\":\"0,1\",\"2lqocfzv09\":\"\",\"ldrc51snl1\":\"\",\"gfhtrv0eu1\":\"\",\"1r2dc1tbnsy\":\"\",\"19nhh9s2tdj\":\"1\",\"16a0e34jkky\":\"\",\"o294u9niug\":\"0\",\"23zjyttnuk0\":\"\",\"1sgd6k0avnj\":\"*\",\"n0x9jee3rd\":\"3,4,5\",\"8wmjm783f6\":\"\",\"xp4sa7qrpv\":\"3\",\"27qf4527kg6\":\"\",\"25q65ep8rwv\":\"\",\"219tzepsoze\":\"\",\"gebvwgf1fj\":\"\",\"x3i9zqttuk\":\"\",\"187vayvkb7m\":\"=Neither of the siblings can hear what distant viewers make of the recording. A viewer of the prerecorded broadcast only heard what was put on the recording.\",\"dfqyvc9fjg\":\"\",\"qtn6shg8mm\":\"=Jeanist can feel the giant straining to snap the fibers. Endeavor has barely been able to breathe, let alone react to what his children are doing. He spends the last of himself to fly into the giant’s face and rock him backward, and knocks himself unconscious doing it. Shoto and Izuku see him go, and the huge opponent is still in front of the wounded people they are trying to protect.\",\"26lz6e07qu\":\"\",\"ucsmja74a5\":\"=The siblings bring their father’s techniques against one another, and Toya’s Jetburn knocks Shoto unconscious. Toya refuses to finish his spectacle while Enji is out cold and cannot watch. His parting words address the senseless Shoto as the masterpiece. Atsuhiro calls to Toya as the chance to escape opens.\",\"21nzmzbnkyh\":\"*\",\"22b5efirwwo\":\"\",\"29o6ocx6qv0\":\"\",\"1dhpsz6ami3\":\"2,3\",\"1d7adqbso3k\":\"\",\"6bcdiw26ub\":\"\",\"zs7md4wm6s\":\"*\",\"2fjacqlt3pz\":\"0,1,3,4,5,7,8,9,10,11\",\"95pcs4tidz\":\"*\",\"1gwpholy3gn\":\"*\",\"1gwmpjpjrkp\":\"*\",\"hwiedqnh51\":\"\",\"45ifgv3ysm\":\"0\",\"ktbhn92s3l\":\"\",\"7yiflr9hyq\":\"1\",\"s07i9n52pr\":\"\",\"11z54z1svso\":\"2\",\"24s98d7vrdg\":\"*\",\"3nkj1aanta\":\"\",\"1ke3va8x7ac\":\"*\",\"14jmi6ikcn7\":\"*\",\"1ww7hj7pwc2\":\"*\",\"ojzvof717r\":\"\",\"1apycomsoya\":\"\",\"9v3ek39mkz\":\"\",\"2532hq1p28t\":\"\",\"1o8uxc331ie\":\"\",\"24zcwmxj5oi\":\"\",\"1018f3p3a6w\":\"*\",\"1qi8n6zqkl3\":\"\",\"29u14c6i24p\":\"\",\"19tbinl3ivu\":\"\",\"z1glpb311p\":\"4\",\"nalxszz6qa\":\"0,3\",\"71xq4tc2d5\":\"*\",\"tdt5n0nqms\":\"\",\"cpqwh96wt7\":\"0\",\"1as7oamn9lb\":\"0,2,4\",\"2dk2uu1u7xo\":\"\",\"14evq5d75us\":\"\",\"5s6ddiyfnu\":\"*\",\"25aaasi6oxu\":\"\",\"20imlv2yhwg\":\"*\",\"1tcyyzahdm8\":\"0\",\"5i5yn4o1um\":\"1,2,3\",\"b4yfgwk0d7\":\"\",\"c10wfs44dj\":\"*\",\"v5b216jc17\":\"*\",\"icfl67r93\":\"*\",\"21tq17gx56z\":\"*\",\"abhp6mi480\":\"\",\"edq4jidme1\":\"*\",\"1dtdy6agvu9\":\"0,2,3\",\"1kvkwbd0e2r\":\"=Shigaraki stops short of decaying the ground, and Dabi rushes in. He greets the unexpected sight of his father by threatening the people around him. Shoto meets the first rush of blue fire with ice. Endeavor recognizes his youngest child's intervention while the two sides are still together.\",\"20djpxqtzvt\":\"=Enji is still in view, which gives Toya an audience as well as targets for his first attack. The ice coming up from the hero side is Shoto's answer to an immediate danger to more than one person. From either side of that barrier the siblings can still see the opening confrontation taking shape. Nobody here has crossed to a separate battlefield yet.\",\"xdicfwzq6o\":\"\",\"2exd71f8w2c\":\"=Blue fire rolls through the memorial square and has burned down many of the heroes sent there. Shoto Todoroki and the sidekicks who came with her face Toya, the brother who now calls himself Dabi. Endeavor is assigned elsewhere. Iida is here with Shoto, while the Nomu draws defenders away around the statue. Being near one of the siblings lets a witness hear what that one actually says above the heat.\",\"1alryz7schk\":\"1\",\"1ef0g1hf08c\":\"\",\"1b8myka19rz\":\"\",\"2xhyhs4mqj\":\"3\",\"4u620zw5v2\":\"*\",\"175k0mjahs5\":\"1,2,4\",\"xz1wop4401\":\"=They are talking as brother and sister on opposing sides. Neither has won and Shoto has not demonstrated the finishing move she trained for.\",\"8z6fl1a9sk\":\"\",\"kvblk0l7wz\":\"=Kamino means something different to the people watching the ruined district than it does to the brother and sister facing each other there. Heat can keep an ally too far away to intervene. Toya's account of his lost years, the family's memories and a guarded doctor's account come from different witnesses.\",\"7xtc0djh30\":\"2\",\"ps612n4gzq\":\"0\",\"a8hi4ucwjm\":\"0,2\",\"1koq5kbdsd5\":\"\",\"2c6f2g28oh7\":\"1\",\"skhnmwr3gh\":\"\",\"1jo7glfjz32\":\"\",\"25xbjk4eh87\":\"6\",\"1o66b598xdp\":\"\",\"nbtw5kcmv9\":\"2\",\"8oj6d3t4s7\":\"3,5,6,7,8\",\"qit85sa0mv\":\"0,1,3\",\"1qzvb0l0vnt\":\"*\",\"25ap2n1l9xh\":\"0,1,2,3,5,6,7,8\",\"288tidta0s\":\"*\",\"20j21yra7a7\":\"1,2,3,4,6,7,8\",\"22bjk5pi8av\":\"\",\"1wh32553yj\":\"=It is the last night at U.A., and Class 1-A is in the common room after the baths. Izuku tells Shoto that he is worried about her having to fight Dabi. It was her own decision, Shoto answers. Her father, who sees it as his own duty to stop Dabi, will not like it that he cannot keep his promise. He will have to take that as his punishment. Dabi is their family's crime, and Shoto cannot run away from it and still get where she wants to go.\",\"19x2pbvcyj2\":\"=The classmates get to touch the part of the practice flame that feels cool. Maintaining it takes concentration and the demonstration fades quickly. As Shoto explains how she uses both sides together around her heart, Bakugo keeps the moment competitive. Her father wanted ice to compensate for overheating. Shoto is using both sides on her own terms. She remembers Izuku insisting this power was hers, and thanks him.\",\"1j2d2roqq5u\":\"0,1,2,3,4,5,6\",\"1lgetggir8w\":\"0,2\",\"1jcw939drdy\":\"0,1,2,3\",\"1e1ifr3l8dd\":\"*\",\"16u9q8ouycq\":\"\",\"1lp7azo8f8\":\"0,2\",\"1lbqrn0m7q3\":\"0\",\"rxp2dgqymh\":\"2\",\"1menmdc04rw\":\"\",\"hjkvpga3g9\":\"*\",\"1jdpmolyhcg\":\"\",\"1xwvao0nbni\":\"*\",\"1gs3x770doq\":\"\",\"28e1lnb75mx\":\"\",\"21m0xd9e5bo\":\"=The broadcast gives Bakugo a brief opportunity to show how much he expects of his classmate. His local opponent and responsibilities stay in front of him. The short reaction can coexist with his own urgency, without putting Shoto in the same arena or giving him access to what happened between the siblings.\",\"27z7n3y1h16\":\"2\",\"1ztklpu5naw\":\"\",\"cfyk2htxrf\":\"\",\"1g2bkdxz0gv\":\"\",\"wk67urdqb8\":\"\",\"2ewg5nzngp8\":\"\",\"bniga21fmi\":\"\",\"qqofze2kdb\":\"\",\"1v0jn28740q\":\"\",\"nl6u7i7upa\":\"5\",\"1wn9an3ifdr\":\"\",\"1nsc0lrkzh3\":\"\",\"17tdye112xo\":\"\",\"142znsfi4z7\":\"\",\"rx05pug4e2\":\"0,2,4\",\"1ippukaa8o0\":\"*\",\"1a6radthdxz\":\"\",\"1sr8xzl24km\":\"\",\"1yz0cu7iry5\":\"\",\"18tumcf24wf\":\"\",\"2g57qpe84tu\":\"0\",\"2dpjo7k69oc\":\"\",\"24ffnestz90\":\"\",\"28wgsiyg6c2\":\"\",\"ljupg5w426\":\"=Iida's engines and Shoto's continuous use of both halves of her Quirk are working together. Ice shapes their passage and heat sustains a layer of air that reduces friction as they approach aircraft-like speed. Neither of them could have crossed the distance like this alone. It is still taking a toll on the runner.\",\"9dg4je796u\":\"4,5\",\"jm4h5c4f5u\":\"*\",\"16mxcbp7ze8\":\"\",\"cz2cmupl2m\":\"\",\"4fh6nngc0j\":\"*\",\"j6vuo7djbo\":\"0,1,2,4,8\",\"c2lgls9ahf\":\"*\",\"1tpvj0703qu\":\"*\",\"f0i612bpix\":\"0,1,2,3,4,5\",\"1rwnq439nr0\":\"*\",\"1nyvzivloba\":\"\",\"6qlgyff1uw\":\"\",\"2gcya4qmtkl\":\"\",\"22sscfx2yp4\":\"\",\"1r97u4825ml\":\"\",\"r9bxh5vyhy\":\"\",\"9it77po0mx\":\"*\",\"qlrwrw10gt\":\"*\",\"nnhpyfetg0\":\"\",\"27kzlk0ywc4\":\"\",\"641b9c9bqg\":\"0\",\"bdtux5qs15\":\"=The staff are ready for Toya to rest. A visit here is measured in what his injured body can tolerate, regardless of how much the people outside the glass still want to say. Shoto asks for a moment longer and spends it on the kind of question most siblings would have been able to answer for one another years ago.\",\"1dvbjhydqd2\":\"0,1\",\"1399vjgj696\":\"=Toya gives a brief answer in the little time he has left to speak. Shoto recognizes her own preference in it. Sharing one ordinary taste makes an impression precisely because the siblings never had the everyday closeness to discover it. Nobody in the room needs to interpret it as a settlement of the past.\",\"263gzyyp66j\":\"=After Shoto's question and answer, Toya thinks about the sister who had insisted they could find a way to connect. He manages an apology addressed to Shoto. It takes Toya effort to get the apology out. Years of harm and an irreversible medical condition are still part of the room, even when a few words change what the siblings have been able to say.\",\"1w35c2qcv38\":\"\",\"13la49z8ke4\":\"*\",\"193ldddkkyx\":\"0,1,2,4\",\"1g6v8qb4gtq\":\"*\",\"26llllfzrhr\":\"=One new student admired Todoroki since the Sports Festival. Others saw Dynamight fight live. Their admiration turns into a chase neither of them expected. Iida reminds them that running in the hallway endangers people who are still recovering. Shoto offers to speak individually. Bakugo's alarm is especially funny to people who remember how much distance he used to inspire.\",\"1bqkf38hxwr\":\"0,1,2,3\",\"hcuvdmafmj\":\"*\",\"pdin13039c\":\"*\",\"n02900q2u8\":\"\",\"25ucyr55bdf\":\"\",\"mmrqvs4id2\":\"*\",\"2cbkiumixde\":\"\",\"oy5jzfzvh5\":\"\",\"2envld5lgic\":\"\",\"20agn0n51v9\":\"*\",\"p7b2089liu\":\"\",\"23t830d5j5q\":\"\",\"1qbpzq9elbo\":\"\",\"hpygyzw19q\":\"\",\"b6u3jkdvvy\":\"1\",\"1dgb4qd4b1m\":\"\",\"19bx0kl8hsg\":\"1\",\"29p394ky5o2\":\"\",\"1z5lfwoqfz\":\"*\",\"gddsjf4zad\":\"\",\"286nze7p1r5\":\"*\",\"1lj5z8we7ol\":\"2\",\"wlkl2r6e2d\":\"\",\"1qavmv5haqr\":\"0\",\"kifzv9dtsx\":\"\",\"pvff96bb8c\":\"\",\"1pmjprtp6ub\":\"\",\"utyw8y0sun\":\"0\",\"1hx57mnurty\":\"\",\"cx2030k50e\":\"\",\"1paog5achds\":\"\",\"3xx7p3r00i\":\"\",\"zpbptrvmjc\":\"\",\"28b4xnm9zda\":\"\",\"1bmd2zztqwa\":\"\",\"uo09fg0bcw\":\"\",\"17h9tlncolj\":\"\",\"1g547pk1ag5\":\"\",\"18h8tri66i0\":\"\",\"fdqq32gaim\":\"\",\"130ibtt0iwg\":\"\",\"oei26hd8yq\":\"2,3\",\"1dvwdmiaa24\":\"\",\"12a98ij2uz3\":\"\",\"22xh52c6zcl\":\"\",\"1115zrtpnq4\":\"*\",\"ks93pv3gxr\":\"*\",\"1fgx116eiv3\":\"\",\"c31vlc5poo\":\"\",\"yrzx458tpx\":\"\",\"1waqrz81y6o\":\"\",\"mfnsha0ijl\":\"\",\"raxbu1gwcx\":\"\",\"vxwc5oepw0\":\"\",\"28ydvggi7tu\":\"=Midoriya’s message to Shoto has rather a lot to say about eating lunch, strawberries and dinner. It would be a peculiar time for a classmate who has good reason to fear the Otheon police to worry about a friend’s menu. Shoto and Clair look again at exactly which words Izuku chose and find a destination in them: Klayd.\",\"hycnzc74tp\":\"\",\"evn7ntss84\":\"\",\"22licj5k0ig\":\"\",\"vcqb0q3d52\":\"1\",\"xtazkuetex\":\"\",\"1nhh1d7rmu7\":\"\",\"1c74u5wwboi\":\"0,2\",\"wmzyq9ftf3\":\"*\",\"27x0nzu26hp\":\"*\",\"262fujm1h62\":\"1,2,3,4\",\"41sv23nuc4\":\"*\",\"2f7sv0au31b\":\"\",\"17fv8r2lbzb\":\"*\",\"20b4v7d0png\":\"\",\"2bzsieokv4\":\"\",\"qi3ybm6jxo\":\"=Shoto has to decide whether the familiar faces make this a place where she can learn, or whether she needs to work somewhere else. Izuku and Katsuki each need a supervisor who can take responsibility for what they do in public. A sidekick can teach the part of the job she has actually done. Training here might make one of them quicker at answering the radio, reaching a casualty or recognizing danger on a crowded street before it changes the way they fight.\",\"1s8onjvbpjr\":\"\",\"10enuice5fc\":\"4\",\"jx9pzqdmzm\":\"\",\"sghe26845s\":\"\",\"1ryd6op476w\":\"\",\"x1xsto3t1j\":\"=Shoto has visitors who may know a great deal about Endeavor the professional and very little about life in this house. Fuyumi can acknowledge them, move the conversation onto ordinary work, or listen when one of her family wants to speak. A surviving child can still be angry with their father. No dinner guest can answer for Enji or settle what his absence means to the others.\",\"ms5hbq2ok7\":\"\",\"jcq5n78fd7\":\"\",\"agvzxkxjw6\":\"1\",\"2c63aygb7dq\":\"\",\"ikbt7zoamd\":\"0\",\"2dl4felot9o\":\"*\",\"jxl3yuyxem\":\"*\",\"b9m7ttynu8\":\"*\",\"1nfcp89ul26\":\"\",\"1zegskmuq8i\":\"3\",\"2gfwmkvbbs1\":\"\",\"2gk347n947y\":\"\",\"23t74jbfgef\":\"\",\"2cnfwet7w23\":\"0\",\"5jsc17t2n2\":\"*\",\"godtm2jq3f\":\"*\",\"1g6yao56jeg\":\"*\",\"kka72kbd50\":\"*\",\"24flbij9qc6\":\"\",\"1j1q0frbpa8\":\"\",\"122x0jyu10y\":\"\",\"4q1j6brpqo\":\"\",\"23ltc61uyja\":\"\",\"qbkp6qaquf\":\"\",\"24oa05uix3n\":\"\",\"fk7lvr3f8l\":\"\",\"xzycffp1m6\":\"\",\"1q99wew7uuz\":\"\",\"rh9b882n3g\":\"\",\"637oqndonr\":\"\",\"1iionyj7xuj\":\"\",\"12lxvtouwbx\":\"\",\"jk52gh7yx7\":\"\",\"9fs59feyfa\":\"\",\"2fb0nn8y5ja\":\"\",\"1lb8fmi9f3k\":\"\",\"3m2enzw9gx\":\"\",\"299nlhtl48i\":\"\",\"1ycegb0yncw\":\"\",\"2eyom3fwfnm\":\"\",\"2ghmmxfpti7\":\"0\",\"sn28v1yz46\":\"0\",\"s7m2rejp5c\":\"0\",\"1chffpf6yju\":\"0\",\"1zo27a79ai\":\"0\",\"1lgp3fv3wp4\":\"0\",\"1iuisbqa9at\":\"0\",\"1znu61wuyz2\":\"0\",\"1es2nlwbusk\":\"0\",\"1tkw1cyms8r\":\"0\",\"1q909y2qyh4\":\"0\",\"1131ngzd4jq\":\"0\",\"22rsexyk0n0\":\"\",\"5jx8kwx9sa\":\"\",\"3osuoqg5rd\":\"\",\"1vphnhbfvoz\":\"\",\"wcm1eirsa3\":\"\",\"1n43zroc6vq\":\"\",\"2dqby1il6o9\":\"\",\"1pu8nmrdylq\":\"\",\"1qt16fv5pon\":\"\",\"9nh3jbo3vo\":\"\",\"1tn1xmwg9yv\":\"\",\"136u9awla9w\":\"\",\"4pf1gw668g\":\"\",\"5s16rulz2g\":\"\",\"1k3munl8kq8\":\"\",\"22f9yp8guin\":\"\",\"5mkv1o5prr\":\"\",\"khix1iwmhm\":\"\",\"w1g0idq8aq\":\"\",\"19vaeclhul5\":\"\",\"1ui06u6dyc7\":\"\",\"17qep4itb7h\":\"\",\"1l8zs8917oz\":\"\",\"nimkdd1t1k\":\"\",\"1j2iytfb4oy\":\"\",\"1xzamoq1w0o\":\"\",\"siri7oaa2c\":\"\",\"268aw6he2uu\":\"\",\"1hny89qxhzi\":\"\",\"1hxsh5j2579\":\"\",\"24xr6773s83\":\"\",\"13xrikjze3t\":\"\",\"1mogrjowr9l\":\"\",\"rv7nrzbso1\":\"\",\"1n836876oup\":\"\",\"wj4y3adtin\":\"\",\"ea6vdbl38s\":\"\",\"jev1100tqv\":\"\",\"19aufclfehb\":\"\",\"1roq00dd52q\":\"\",\"q6l57cch4t\":\"\",\"2bakr6c4wjq\":\"0,1,2,4\",\"qxc1tr3asc\":\"*\",\"23wd6u3mabi\":\"*\",\"20u7ab4lwmo\":\"*\",\"1mrup44lz5b\":\"\",\"1u5fd2vzuaf\":\"1\",\"n5tyofioh9\":\"*\",\"268d0c1rn1z\":\"\",\"20n0m2ihg5t\":\"\",\"13eajz8vjnc\":\"1\",\"kn6wubzzvn\":\"\",\"2841ns6y1hr\":\"*\",\"149md6vmt0z\":\"0,1,2,3,8,9\",\"285eg8cvf8a\":\"2,4\",\"87p948qty9\":\"4\",\"1r8cjy36pv\":\"\",\"27iflhbf92q\":\"\",\"1pwt9kkztl4\":\"\",\"mcr1mmqeho\":\"\",\"sfnanxs9hl\":\"\",\"24hmogdcsfy\":\"6\",\"oiyolo8utn\":\"\",\"1ejo5j0afe5\":\"0,1,2,7,8\",\"1gbhfnsmsz0\":\"0,1,2\",\"28wxfu8nut6\":\"0,1,2,5\",\"2ajtnywbh8r\":\"\",\"29zn2l0sej7\":\"\",\"2a41pwz8ken\":\"\",\"vqp3irt8fg\":\"\",\"x2yzzwhvk7\":\"\",\"zi6bjghed\":\"*\",\"r0rplmdssx\":\"\",\"16xydhs0g51\":\"\",\"1248eo4wd2c\":\"\",\"16ewngd5zcl\":\"\",\"lif0kilxxi\":\"\",\"y3d2b3pjv6\":\"1\",\"15ih26rdysv\":\"0,1\",\"28l9jhsskxr\":\"\",\"168cr7o7x54\":\"\",\"27fkgrbzvcv\":\"0\",\"1t0q69gg7jf\":\"\",\"12a7xzrpjjv\":\"\",\"zespxmp4m7\":\"0,1\",\"2b1wf69ldd\":\"\",\"uakrnhk7d0\":\"\",\"82bns5jwdb\":\"\",\"211v7lzsoah\":\"\",\"1a4ao93x3u\":\"\",\"75mp0zl5kc\":\"0\",\"19ob6ylh0hb\":\"\",\"1kkvhf03l2k\":\"\",\"ygd5wmdx16\":\"\",\"li0fw6q9pa\":\"\",\"1mz4y4g5efm\":\"\",\"1fa6byyhdu7\":\"\",\"2bxl24dcyii\":\"\",\"t0e34qrj75\":\"\",\"1l6m0qo13u8\":\"\",\"2aw41nncano\":\"\",\"8mrcus0u3h\":\"\",\"1amuksoserv\":\"\",\"224ixp2m65\":\"\",\"4p9kiv29m3\":\"\",\"13li2l0o6rb\":\"\",\"18jnbl061ma\":\"0,1,5,7\",\"2aazaae1qak\":\"*\",\"8x2bb9hrpn\":\"0\",\"dswhu0nupc\":\"\",\"62idu2qtcp\":\"\",\"1xhfbh8gcdy\":\"\",\"1bqwo2hwnz3\":\"\",\"1lbees4nvp5\":\"\",\"1o4zngaatzk\":\"\",\"dmfdk82b6k\":\"\",\"17jh06gnn8w\":\"\",\"bibc10l1qg\":\"\",\"gsw4ddy3ky\":\"\",\"43zdf8sk0l\":\"\",\"1kung5bsst9\":\"\",\"2fm3jcu2hol\":\"\",\"ikg0eldwjs\":\"\",\"1pr4pp1q1je\":\"\",\"1ja2y2jt0d\":\"\",\"2g3z3gi10oe\":\"\",\"137nid2rzwt\":\"5\",\"v1naof03tq\":\"\",\"1k3n3rw9k4s\":\"\",\"1zw810n8mwg\":\"\",\"1gm7nq3xxp\":\"\",\"27rmmur0a4g\":\"\",\"15c81yuzcm4\":\"\",\"13txyoivmeg\":\"\",\"waa8vrc7bb\":\"\",\"1nf4og8bldt\":\"*\",\"24we41um2tb\":\"0,1,3,5,6\",\"2fthmnf3dou\":\"0,2\",\"1i4xo9o01p0\":\"=Shoto wants to sit with her friends instead of her father, and by friends she means Izuku and Katsuki. Katsuki yells at her for it. Since when is he anybody's friend? Shoto does not take it back. Endeavor does not see why anything has to be changed. In no time at all the three are in the middle of a heated argument and fighting over the tickets, the grown man no less than the two teenagers. Izuku stands beside them and grows more and more flustered. He is back to scribbling the character for person on his palm, one after another. So this, he laments, is the agency of Japan's No. 1 hero.\",\"925924eoil\":\"\",\"1rj2bf79j12\":\"=Endeavor, Shoto and Katsuki are fighting over the tickets, with Izuku next to them, when red feathers shoot in among them and separate them. Hawks is back, and Tokoyami with him. His Quirk, Fierce Wings, lets him detach the feathers of his wings and steer each one by itself, and now they collect the tickets and hand them out again. Katsuki gets the seat next to Endeavor. Shoto sits next to Izuku, in the row behind them. Everyone is satisfied, each for a reason of their own. Shoto is glad that her father will not be able to talk to her from there. Endeavor is glad that his daughter will be looking at his back. Katsuki can ask Endeavor for advice on making his power stronger. Izuku is simply glad that it is quiet. Hawks says goodbye and tells them to get ready for their World Heroes' Mission, and the three interns thank him. Then the mob has caught up with him, and he and Tokoyami are dragged away once more.\",\"1owznx71y1s\":\"\",\"2a3v3dnq43q\":\"\",\"1basqbmcajt\":\"\",\"279biptut15\":\"\",\"f810ouj67n\":\"\",\"2c9ws5emh8n\":\"\",\"1sw8gb4v7r5\":\"1,2\",\"1tokm679k1x\":\"\",\"o0cyffohz4\":\"4,5,6,7\",\"23lezbfn5jf\":\"\",\"ch0qgb6byt\":\"\",\"1jspzmymi04\":\"\",\"zmkpd7rr4q\":\"\",\"osd114xvl2\":\"\",\"1vmes0ivs65\":\"\",\"6u5n0m2kk2\":\"\",\"1taot5ujypz\":\"4,5\",\"lmq47s9nxw\":\"\",\"1h17uh17bz4\":\"1\",\"alnmp4got\":\"7\",\"j7c3thfw8q\":\"\",\"4rkrggeml7\":\"\",\"1qvt9ehibmc\":\"2\",\"bfjknunnva\":\"\",\"1jwu0bm6ldw\":\"\",\"e6vvd9t16d\":\"0,2\",\"6lrj3g9fz9\":\"1\",\"1tc87k40e38\":\"\",\"5zwv8a2bnd\":\"\",\"24sdimdkhey\":\"\",\"1dumrxw66tr\":\"*\",\"1zto41gxcav\":\"3,4\",\"2698xev8udd\":\"\",\"lx6m6vs1n7\":\"\",\"26c64dz8dm2\":\"0,1\",\"233614xmsay\":\"\",\"2co82m06s8n\":\"\",\"2dhe8qybfk1\":\"\",\"25sr5m39khw\":\"\",\"m8oinuheuc\":\"\",\"zujq853xft\":\"\",\"12y89zt6fn3\":\"2,3\",\"yaakze5p7v\":\"\",\"mxddcg5sux\":\"\",\"7f6jvbe5rc\":\"\",\"24iu6agojba\":\"\",\"of7ymv5u5o\":\"\",\"13kw2qbhjwr\":\"\",\"1tny8e7s2bm\":\"\",\"1icw209vrpe\":\"\",\"1edeyhez6z5\":\"\",\"2aq9lqr7t28\":\"\",\"1wkhp6igxzt\":\"\",\"16vu6qmtpcm\":\"\",\"25wehnv125y\":\"\",\"1wi0cd46sg6\":\"2,3\",\"1ipd9vf16bx\":\"\",\"1p3i1vyaw3n\":\"\",\"ocd2kqbe0d\":\"\",\"1uh37yjbihz\":\"\",\"18nxtvmf8u0\":\"\",\"jb11ai2z6i\":\"\",\"x7ur97b6zn\":\"\",\"18jtg4gpnf\":\"\",\"1dtjelajc9o\":\"\",\"1khenq8u0jp\":\"\",\"1dl46v0qp8w\":\"\",\"7byavme9rx\":\"\",\"1dfgmue28r\":\"\",\"123jajh94mw\":\"\",\"1yjdswd2bd9\":\"\",\"arnpjwon3u\":\"\",\"1qic1en3t3v\":\"\",\"1edl6ch777m\":\"\",\"18sm7yb8m30\":\"\",\"19ecf5u5vz4\":\"\",\"1o1umoynlcm\":\"=There are canisters of oil and flammable gas wherever Katsuki and Shoto turn. He has put them there on purpose. One explosion or one flame, and the whole place goes up, so neither of them can use their Quirk, and there is always another robot. This man is an army all by himself, Izuku thinks. He asks him what he wants to achieve. To get rid of all criminals, is the answer. Shoto asks whether he believes that he is doing the right thing. Of course he does, and many people agree with him. They have thanked him for it. It was they who began to call him The Gifted. All three try to make him stop. Why can he not show these people even a shred of mercy, Izuku asks. Not a chance, he yells. One strike and they are done.\",\"wlyqd1ratu\":\"\",\"zs20b5bl0l\":\"\",\"23xvrqx4x6b\":\"\",\"2czqj9419xb\":\"\",\"bu3wcqars6\":\"\",\"bc2ec5fd2h\":\"0\",\"1ai12m5nkyi\":\"*\",\"lil5g2rx3x\":\"\",\"2erh849tukm\":\"\",\"1qtzgfby4b0\":\"\",\"14827vn0jh2\":\"\",\"zr2d361zlv\":\"\",\"2fk0xa33onr\":\"\",\"gs2jl58bgr\":\"\",\"7oy0rrx3xc\":\"\",\"bfav7sxwfp\":\"\",\"1g9vmr2apjr\":\"\",\"1xkgv4r251o\":\"2,3\",\"20oryafxec7\":\"2,3\",\"104wjb3k0tc\":\"*\",\"x9bwj53j3z\":\"=The suits interest all three of them, each in their own way. Shoto wants to try out designs for better arm covers. Izuku would love a cape like All Might's, and in the same breath he worries that he is not worthy of a cape. Katsuki yells at him that nobody wears a cape on a stealth mission. Shoto notices that Katsuki has a very detailed design for his gauntlets himself. The two men from the association listen to this for a while and ask Endeavor whether these three will be able to get along.\",\"1ye9h76w2d0\":\"1\",\"11ae6i8sugo\":\"*\",\"fhpyjsdz3m\":\"\",\"1j351ydd87y\":\"*\",\"d1rs19l7ie\":\"*\",\"1wz4bqit8pt\":\"*\",\"u0udvsrgyt\":\"*\",\"11643vwx4e6\":\"*\",\"1b5qjjv8dbo\":\"*\",\"1ekzkpzmvf6\":\"*\",\"puxfrvpvmy\":\"\",\"2ltfdvtx6o\":\"2\",\"1dbr8aw8e38\":\"\",\"28lgvlzhajb\":\"\",\"1m0i8k62abt\":\"=In the middle of the pit rises a small platform, and on it stands a large cage. Their parents are inside, calling for help. In place of Shoto's parents, her sister Fuyumi has come. While the students are still trying to grasp it, a masked man in a black cape shows himself in the cage, among the prisoners. Aizawa is lying under the earth, he claims.\",\"es032wq4vc\":\"\",\"20lv1gw27rj\":\"\",\"kv9c20bqwj\":\"\",\"144isiy8eie\":\"\",\"1p69z4xrguq\":\"\",\"l43e4e3sa8\":\"\",\"1h12dqjx9ju\":\"2\",\"2cfv2xntwxb\":\"\",\"117rwpmh3h1\":\"\",\"1mtklgcd89u\":\"\",\"20i2jn9qqb2\":\"\",\"1k6z0bpr0a2\":\"1\",\"kkagsms7g1\":\"\",\"1bk6pw5vfbx\":\"\",\"7v5sdhzs2j\":\"2\",\"25gzp3jqcik\":\"\",\"1yisdzo74p7\":\"\",\"1xlvdmf9vj8\":\"\",\"1o96pq6oo7v\":\"\",\"2fp1a9tx7fa\":\"\",\"1c323f05i6t\":\"7\",\"ofrhxjhxgq\":\"\",\"1fd7s5rmksu\":\"1,2,4\",\"da16r0jxdo\":\"=Aoyama is no better. Tenya's injury comes from Hosu, where Endeavor is said to have caught the Hero Killer. That the three of them fought him there they must keep from the rest of the class.\",\"us43hi97bb\":\"=Mina wonders which of the boys would do for Shoto Todoroki, and for a moment everybody has a suggestion. Then Kendo remembers that she is Endeavor's daughter, and that is the end of it. Shiozaki would like to help heal so fierce a temper, which sounds like love until she explains how she means it. Tenya Iida is too stiff and serious. He would not even hold hands before the wedding. Next comes Izuku Midoriya, and Ochaco's heart begins to pound. What is it with him, asks Kendo. At the Sports Festival he was a different person from the one she sees at school. Tsuyu says how hard he works, and Ochaco that he inspires her to do her best. Mina thinks that with such an All Might fan All Might would always come first, and he is struck off too.\",\"whc95zneu8\":\"\",\"j0p4yl9kn\":\"=Tetsutetsu Tetsutetsu is on fire for it. Izuku Midoriya and Shoto Todoroki, who is looking in from the doorway, are merely weary. Tenya is the referee. For 1-A there are Mashirao Ojiro, Mezo Shoji, Koji Koda, Eijiro Kirishima and Katsuki, for 1-B Nirengeki Shoda, Juzo Honenuki, Jurota Shishida, Yosetsu Awase and Tetsutetsu. Katsuki points out that Monoma, of all people, is not taking part. Monoma shrugs it off. Then Tenya reminds everybody of the supplementary lessons, and the boys who failed their practical exam have to go, much to their dismay. Kirishima will try to slip away and be back for his match. Monoma laughs at 1-A for its failures and then sets off for a supplementary lesson himself.\",\"1gku8f0er7q\":\"\",\"24dicu0oc6a\":\"=While the others squabble, Izuku has an idea. With the pillows from the corner they can fight it out on the futons and nobody will get hurt. Everybody likes it, in the end even Tenya, who is the referee again. The rules are those of dodgeball, with a time limit and without Quirks. For 1-A there are Izuku, Katsuki, Tokoyami, Shoji, Yuga Aoyama, Ojiro and Koda, and Shoto, who throws from the doorway. For 1-B there are Tetsutetsu, Honenuki, Awase, Shoda, Shishida, Kosei Tsuburaba, Sen Kaibara and Kojiro Bondo. The pillows fly at tremendous speed, and each of them is dodged or caught. Izuku mutters about tactics and combinations until Shoto and Katsuki make him stop. Time runs out, and it is a draw.\",\"ffvk5g3h78\":\"\",\"mb0tee46pq\":\"=The snorer is Rikido Sato, and he is already at it again. Tenya is reassured and puts his blanket back over him. Now he sees that arms and legs are sticking out everywhere. Nobody is to catch a cold! He will cover them all, find the case, which somebody may have kicked across the room, and then go to the toilet. He tucks in Koji Koda. Izuku Midoriya is smiling and chuckling in a pleasant dream. Through the thin wall comes the voice of Shoto Todoroki, asleep in the girls' room, who growls at somebody in her sleep to choke on his kuzumochi, a sweet made of starch. Somebody is kneeling face down in a heap of pillows. It is Denki Kaminari. The boys from the supplementary lessons had a small pillow fight of their own when they came back.\",\"1danbaigzx\":\"\",\"263osq10tt3\":\"*\",\"2g0c9y5uq5m\":\"0,1,2,5,6,7,8,9,10\",\"274gqcut4iu\":\"*\",\"d9vwom9gcr\":\"*\",\"18bzs3tftgk\":\"\",\"7jq469c1y6\":\"*\",\"fn2oozwacz\":\"0,4\",\"u6wlvqsyg8\":\"0,1\",\"1mxejm5cpmi\":\"0,1,2,4,5\",\"11ocdtp8ato\":\"\",\"27g8k3r7ph6\":\"*\",\"18ht39rvpmi\":\"\",\"1nkw4d0ufb\":\"*\",\"j442b12lfr\":\"*\",\"1n9g887dvqn\":\"0,3,4\",\"1o9nuhb75qx\":\"*\",\"e8nckwv6ph\":\"=The rest of the class has been busy with its own rooms all afternoon and has not heard what she is about to do with hers.\",\"23hvxmm1ewu\":\"\",\"9q5v7jecff\":\"5\",\"18ld414lhtf\":\"\",\"bo1dj653rh\":\"4,5,6\",\"1en52bga23r\":\"\",\"275k9tgaqzz\":\"\",\"dqftfzxznm\":\"2\",\"16u6wdg7li3\":\"\",\"1g4eo198yqd\":\"\",\"omwyvbhij0\":\"\",\"1397jbb0j04\":\"\",\"231g2ifxasv\":\"\",\"29rwem67af2\":\"1\",\"17pjiwuxpg5\":\"\",\"22t6y07j8z3\":\"\",\"dqcx2k2dmh\":\"*\",\"oh0susurkl\":\"0,1,2,6,7\",\"27k5rg13a04\":\"\",\"14l3u0w3qmk\":\"0,1\",\"2373ynx7wz\":\"\",\"19843vsxrhf\":\"\",\"rykt51yooa\":\"\",\"26tvcog83zf\":\"*\",\"1n1vn7i9kzp\":\"3\",\"buziwfevcd\":\"\",\"glul59dwuu\":\"3\",\"18qpbe5qui6\":\"=Shinso means to walk on and stays where he is. He brainwashed Ojiro at the Sports Festival, and that still weighs on him a little. Izuku somehow broke out of his control there and beat him, and has struck him as earnest and good-natured. The five do not know that he is standing outside.\",\"1hdmls5ks7j\":\"=The five compare the two festivals. Tenya points out that all of them reached the last sixteen of the Sports Festival. Ojiro reminds him that he withdrew, because of Shinso. Outside, Shinso starts at his own name. Ojiro bears him no grudge, which makes him feel guiltier still, and teases Izuku, who was warned about Brainwashing and walked straight into it. Izuku defends himself and begins to mutter. What a Quirk that would be for a hero! It could stop a villain in his tracks. It could guide a panicking crowd to safety.\",\"1z1mgrx80zb\":\"4\",\"15u53jwjf80\":\"\",\"22iv9us8u14\":\"\",\"i2cg2zx9aj\":\"\",\"1voi9o6hlc9\":\"\",\"2a0ffyfnevu\":\"\",\"1tmuvl50wi6\":\"\",\"dwkd6rtrmi\":\"\",\"17inx0b8a0\":\"\",\"bgxjimhnid\":\"\",\"knydxskicf\":\"3,4,5\",\"pky2fu9hh8\":\"\",\"1q1cjjnqhvc\":\"0,1,2,3,4,5,6,7,8,9,10,11,12,14,15,16,17\",\"c7sgf02jwg\":\"*\",\"xmyu09uv34\":\"\",\"1hguipppife\":\"\",\"g0x2ey24y9\":\"\",\"1il1oy8uas2\":\"1\",\"10ouu0w1rid\":\"0,3,4,8\",\"2cgnbcy12tg\":\"\",\"21gkld7pei5\":\"\",\"pgzqp9yrna\":\"\",\"2chm03aipmv\":\"=Shoto has come in still sleepy and says that they should have woken her. Both of them want to help in the kitchen, but Fuyumi puts them out of the house to feed the carp, so that they have some time to themselves. Natsuo would like to have a perfectly normal conversation and does not know how to begin. The two have hardly ever talked. Their mother has mentioned Shoto's friends, but how does he bring that up? In the shed he finds the football from his childhood. On an impulse he throws it to surprise Shoto, sure that she will catch it with ease. It hits her square in the body. Shoto is startled, runs to fetch it and falls into the pond. Natsuo laughs, helps her up and slips in as well.\",\"1mrjqylzccl\":\"*\",\"zrf6sljqsr\":\"=Fuyumi has scolded them. Natsuo is sitting in the hot water and Shoto, who has had her turn, outside the closed door, and they are awkward, each apologising to the other. Natsuo cannot recall that they ever did this before. They never did, says Shoto. Natsuo knows how hard Shoto trains and what for: she wants to be a hero who supports people as wounded as their mother. It was Fuyumi who urged her to keep at it. Beside so much determination Natsuo feels small again. They ask each other about school and university. Shoto knows about the girlfriend from Fuyumi, and Natsuo hides his face. Is there anybody Shoto likes? No, she says. She talks about Izuku and Tenya, with whom she eats and studies, and about Katsuki Bakugo, whom she wanted to get to know better during their extra lessons for the licence.\",\"1gmdzg9xdos\":\"2\",\"11iheobehg3\":\"*\",\"1ahem0v5puy\":\"=Shoto explains why she was so startled. She recognised the football. As a small girl she used to watch the others play with it and always wished that she could join in. Tears come to Natsuo's eyes. He should have tried to ask her, back then. They are going to play as soon as he is out of the water, he declares with great energy. Before they have got that far Fuyumi calls that she is going out to buy more mochi.\",\"ibi9f4dzq2\":\"=What Natsuo has carried about with him for years he has still not put into words. For the moment the two have the house to themselves.\",\"8oa4bm9df4\":\"*\",\"7fs9u5lsvs\":\"3\",\"1h8074o1y6g\":\"\",\"1c3lmiphd5w\":\"2\",\"1m8sj4hphgv\":\"\",\"2494nzb5bky\":\"\",\"1ighguvk090\":\"\",\"w1vbjo45i6\":\"*\",\"alu5iv2l9k\":\"*\",\"1n4lggmwi7b\":\"3,4,5,6,7\",\"1fl2xj8u1f0\":\"*\",\"scznapq30w\":\"\",\"29j5j0ct8yn\":\"\",\"uwq6od2z0d\":\"\",\"1yu5j89p8hx\":\"0\",\"6q6tq0hhe6\":\"\",\"1no363yca6d\":\"\",\"2bq3m41qqqx\":\"\",\"wgkn1btd3x\":\"\",\"j8rgzjd10r\":\"0\",\"g2n3v0fxjk\":\"\",\"1d0og4m8e8x\":\"\",\"8jgau35d32\":\"=Then it gets cooler, which is a blessing. Shoto is sitting there unconscious, and cold is pouring out of her. Katsuki and Monoma shout at her, the others beg her to keep it up. She does not stop, and the whole bathroom freezes over. Katsuki stands up to put an end to it, sways and collapses. Kirishima runs to help him and falls as well. One after another they go down. Kaminari, Monoma, Ojiro, Aoyama, Shoda, Kaibara, Tsuburaba, Fukidashi, Shishida, Shihai Kuroiro and Togaru Kamakiri are still on their feet.\",\"13y389oh9oe\":\"\",\"ccg5ndyy6w\":\"\",\"1w3jd7smivj\":\"\",\"qcbq258bk8\":\"\",\"xuz5idcaky\":\"\",\"v7uklkwuou\":\"0,1,2,8,9\",\"22jvxtkx3w0\":\"\",\"1ypa58vwe5f\":\"\",\"16qqacdu4t6\":\"\",\"2bacluvm5gu\":\"\",\"1msnmqf6fzj\":\"\",\"2cgb6mmev6f\":\"\",\"1luh10fnt0\":\"\",\"1po7rgdmfh5\":\"\",\"svvf2brj29\":\"=Mina declares it a sacred mission: this present must reach the right boy. But who is he? It crosses Ochaco's mind that it could be Izuku, and she shakes her head so hard that Tsuyu fears for it. When Mina asks, Ochaco claims that there was a bug. Hagakure and Momo think that he must have the looks for it. Jiro finds that Yuga Aoyama is the one who looks like a prince. The girls agree to ask each of them only whether he has helped a girl with glasses, and to say nothing of the present, so as not to spoil her confession.\",\"1hiw08tbhid\":\"\",\"262ks4m05q1\":\"\",\"ahz5tzpcud\":\"=Mineta is nowhere in sight. The girls meet Sen Kaibara, Kosei Tsuburaba and Shihai Kuroiro of Class 1-B. Is something wrong? Not at all, says Momo, who would rather keep the business with Mineta in the class. Tsuyu asks after the others of 1-A, and Tsuburaba has seen Shoto going into the school. She thanks him, and they move on.\",\"189aecviy7r\":\"\",\"1zxhi1dlgeh\":\"\",\"mkn9ua5pdm\":\"\",\"i3gs82osdq\":\"*\",\"hjegoop8xr\":\"*\",\"1oxf1xhnf7z\":\"=Momo puts the question to her as well. Does she know of a boy who has helped an older girl with glasses? She does not. Only Sato is left, Mina concludes with delight.\",\"sow3pifyft\":\"\",\"2fqgv6kf772\":\"1\",\"f1qd4ql5km\":\"\",\"2es5514qaj\":\"\",\"1kpbszhp3ye\":\"\",\"17pp1lfwo9a\":\"=Their homeroom teacher Aizawa turns up, and the students stiffen and expect a lecture or an essay. He has a schedule in his hand and suggests camping. One of U.A.'s training facilities imitates a mountain in deep winter, with a forest and a lake to fish in. They share some days off soon and could stay there for a night.\",\"1va5hxpi72l\":\"\",\"1hdfn3qztva\":\"\",\"7yw1xqkbae\":\"\",\"2enignbb2ru\":\"\",\"10yh0vp9nkt\":\"\",\"2b39y017zcm\":\"\",\"6er7egd3vx\":\"\",\"u7uqelr6hz\":\"\",\"qplk0h9kxr\":\"=Tenya and Shoto are back with the wood. The others bring spare clothes and a hand warmer. Kaminari tells him to stop fighting it. Kirishima is to be called if he needs to relieve himself, Sero offers fish for later, Shoto offers ice for his forehead, and Tenya apologises for making him lead them while he was ill. Every kindness makes Katsuki angrier. They are only driving his fever up, and he wants them out of his sight.\",\"10p1d7230x8\":\"\",\"22pywf46qwc\":\"*\",\"1qvcglcy9cc\":\"\",\"278v4livfmw\":\"=They all want to be heroes, each in their own way, which rather spoils his round of confessions. They can laugh about it.\",\"anzg99i1rt\":\"\",\"1h4z2v68xaz\":\"\",\"lu6m3yxf9k\":\"\",\"26zyoz4ijro\":\"\",\"1q2ywgr7h46\":\"\",\"1mhb3gkdoyn\":\"0\",\"2epvyhenf1o\":\"\",\"2294xp5bi8d\":\"\",\"278sd4xjp0y\":\"\",\"14uvs1m9uhb\":\"\",\"1tehf86zlhb\":\"\",\"2200nywt5d2\":\"4\",\"14nqmlf3l5h\":\"\",\"20uco858ebz\":\"\",\"226pweoh4ta\":\"\",\"24svlt6oh12\":\"\",\"80tcu0hz23\":\"=With a last roar the yeti has sunk into the lake. Katsuki sends an insult after it. They must run back for the others, says Izuku, and as they turn round the storm is gone and it is bright day. Over loudspeakers in the ceiling Aizawa gives the two of them credit for the victory. The whole trip was a special lesson. And the yeti? A robot by Power Loader, Katsuki assumes. Aizawa had asked Nejire to pass that rumour to Sero, so that the students would believe in the danger. He calls it a rational deception. Katsuki hates being toyed with and keeps his outburst small, because their teacher can hear him.\",\"2fbsjocfnl3\":\"\",\"qfnoi0yw5\":\"\",\"2ee135zluoz\":\"=- Upper body: the school's plain black girls' uniform jacket with yellow buttons.\",\"dh05vie0im\":\"=- Lower body: the plain black uniform skirt.\",\"lnl6wjmzbw\":\"=Hair: Long and straight, down to the middle of her back, the two colours meeting in a line down the middle.\",\"1dg5jy3p1xs\":\"=- Upper body: the jacket of the school's plain black girls' uniform, with yellow buttons.\",\"23ir9i8n2l6\":\"=- Lower body: the uniform's black skirt.\",\"1ca6jn7oehl\":\"=- Izuku Midoriya and Shoto Todoroki: the students who fought the Hero Killer beside Tenya at Hosu.\",\"27ph2jrkgv2\":\"=Engine supplies propulsion while Shoto helps manage airflow and resistance. The supersonic run, at about Mach 3, demands both students’ continued effort and spends the engines Tenya has left.\",\"sz3tsxnkt6\":\"=Family: her parents Enji and Rei; her younger brother Natsuo and her younger sister Shoto. Toya, the eldest, has died. She is the second of the four and the elder daughter.\",\"1zs4m1p32nk\":\"=Family: her husband Enji; her daughters Fuyumi and Shoto; her son Natsuo. Toya, her eldest, has died. The Himuras had become poor by the time she married.\",\"2dob5w3vk1x\":\"=- Izuku Midoriya and Shoto Todoroki: the two who fought the Hero Killer beside Tenya. Masaki was in their hospital room when the police chief decided to keep it quiet. Izuku teaches at U.A., and Shoto is one of the country's top heroes.\",\"2ftzzy933ts\":\"=Toya Todoroki has died. The three trainees of that winter are grown up now: Shoto is one of the leading heroes of the country, and Izuku teaches at U.A. There are fewer villains every year.\",\"37vx9zy6zu\":\"=The three can dispute which performances display the best swimming without changing the heat results. All three still have to line up to settle their proposed final.\",\"vdzsrzsh7q\":\"=The report credits Shoto with bringing down Dabi at Kamino. A coordinator can relay it to bolster other fronts. The fighters who saw the siblings afterward remain the people best placed to describe their condition at that exact moment.\",\"bset6sfd4b\":\"=The shared fact concerns the outcome reported by the Kamino team. Medical details, Toya’s missing years and later changes at Ground Zero are outside that message. Someone cut off or occupied may learn it only when another person passes it on.\",\"1911izn1fi4\":\"=  - Fifth floor. Boys: Sero, Sato. Girls: Yaoyorozu, Asui, Todoroki.\",\"25f3wcvn4up\":\"=- Fuyumi Todoroki cooks a welcome-home meal for her father, Natsuo and Shoto, and Natsuo walks out (MHA-14). She tries again with Shoto's classmates as guests (MHA-17).\",\"2djdnibwcre\":\"=The passage puts them within speaking distance of each other and out of the lunchtime conversation in the stands. A spectator following their names on the tournament board will have an entirely different idea of what the quarterfinal means to the two students.\",\"1ort2rgx8z3\":\"=Nobody is leaving comfortably. Native can see how badly the three are hurt. A student can take stock, ask for help or stay with the prisoner while the others work out how to move.\",\"zatqt3x55l\":\"=Bakugo is close enough to hear the two students without joining them. The two speaking have a different view of the corridor. They cannot see who has stopped within earshot.\",\"coz3zg6emz\":\"=Cold air accumulated over the ring meets Shoto's sudden heat as the two commit to their final exchange. The partitions meant to separate them give way under the pressure and Izuku's released force. Wind and dust sweep all the way into the seats, where people brace themselves and try to see who is still standing.\",\"2arg5clym15\":\"=The broken arena has obscured the very thing Midnight needs to see. Present Mic has the damage, the reaction from the stands and a good deal of noise to talk over. The referee still needs to locate both students in relation to the boundary. The people closest to the ring have to wait for the air to clear, just as the spectators higher up do.\",\"1ofetawsfj9\":\"=Chief Tsuragamae explains what it would mean to write a public account crediting three students with defeating Stain. Japan’s rules permit licensed heroes to use Quirks professionally under particular responsibilities. These students used theirs to injure another person without authorization from the professionals supervising them. Public credit would bring questions about the students’ conduct and the agencies responsible for them.\",\"2etj3tmif6z\":\"=Midoriya, Todoroki and Bakugo have each won a heat. For the first time the students ready to take their positions are the ones they would need to race to settle the competition. Just then they reach the end of the period Aizawa authorized.\",\"26l923ckccu\":\"=A severed appendage on the path gives the two students reason to worry about a classmate. They cannot yet tell whose it was.\",\"mako3ysfou\":\"=Izuku is learning the cause from someone who was there. The two who saw the appendage on the other path did not have this explanation at the time.\",\"9bxof808hj\":\"=Todoroki and Kirishima bring a possibility to the bedside. Yaoyorozu made a transmitter during the attack and has already supplied the authorities with a receiver capable of following it. Police action is one thing. Another receiver listening for the same signal could give the pupils a place to look for themselves, which is why the question has stayed with the two visitors.\",\"28adyul2wbq\":\"=The two go into the next exercise carrying an unresolved grievance. Its history is still Inasa’s.\",\"pot8pywo2b\":\"=The two students' willingness to exchange a few words leaves their ability to work together an open question.\",\"1uoqpuy9794\":\"=Fuyumi has made food and asked her brother and sister to be there. Her desire to have everyone sit down together is real. So is the awkward quiet. Shoto studies the scar and offers a dry opinion about its appearance. Natsuo has had to make an effort simply to come into the room.\",\"1w4v1fy4wi6\":\"=The strain on both students is visible before either goes down. The school monitors still show an active fight.\",\"1it7d0v3aja\":\"=Bakugo calls on All Might to help with the people who need evacuating. Their retired teacher is in reach of those people, and the two themselves are now licensed to respond to the emergency ahead. The witnesses can judge how these two students use that authority. At U.A. their classmates are still waiting to hear how the course went.\",\"1qqabbfrrd5\":\"=The two students have more than the leader’s defeat to account for. Bakugo has the stolen bags. Their owners still need someone to return them.\",\"29kz0se8vdn\":\"=All Might checks on the two students. The local hero recognizes the U.A. students and asks what happened. Shoto explains the robbery and Bakugo produces the recovered wallets and bags. The people who lost them thank the pair. When the leader's gauntlet bursts and crumbles apart, Slidin’ Go puts it down to inferior black-market goods and takes responsibility for the rest of the incident. All Might puts a hand on each student’s head and praises them before they go home.\",\"2dx900esxv5\":\"=People are shouting that their bags have been stolen. The taxi carrying All Might, Bakugo and Shoto brings them within earshot. All Might starts weighing the absence of nearby heroes and what should be checked first. The two students are close enough to hear and to look for themselves. The driver and the bystanders have only just realized what happened.\",\"hvvsuomazi\":\"=MHA-17 · A reporter asks the newly licensed pair about their relationship\",\"27nroli5vca\":\"=[WITH THE REPORTER AND THE NEWLY LICENSED PAIR]\",\"1rubnb30pji\":\"=The interview is still being recorded. The two students are speaking into a reporter’s microphone. The people at home have yet to see what makes the broadcast.\",\"1dzidwaaud9\":\"=MHA-18 · Toya calls an end to the siblings’ show\",\"2duvgux6co5\":\"=MHA-22 · The siblings’ front comes into view at Ground Zero\",\"o6zquwy4tq\":\"=Kido, Onima and Burnin stand with Shoto at Ground Zero. They speak for their own choices. They cannot answer the siblings' questions for either of them.\",\"1iw0qymy53s\":\"=The cool flame, jokes and awkward thanks belong to the evening with Shoto’s classmates in the dorm common room. Class A is spread across the country during the actual fight.\",\"j18hodf7mw\":\"=MHA-22 · All Might reaches the two students with a specific request\",\"lwipycpm1s\":\"=A working connection gives the two students an assignment, not the ability to cross the distance instantly. They still have to decide, start their engines and get through.\",\"2dua607loo1\":\"=At the hotel workstation Katsuki compares the recovered material with what Humarise announced publicly. One location that should matter has been left out. The four take that omission as a lead to the organization’s hidden headquarters. It gives them a destination at last, without making the journey any shorter.\",\"22t62d3zsdg\":\"=Most of the people who saw the show do not know that the explosion was real and what it was for. What their doubles were up to on the stage in the meantime, the three can see in the recording.\",\"1ayuqeb1skn\":\"=MHA-13 · Five members of Class 1-A play the newlywed game\",\"c27avryby5\":\"=MHA-13 · The five come to talk about the Sports Festival\",\"yr71e0x5r0\":\"=Shoto has heard none of it. Fuyumi would be glad if her brother and her sister talked to each other.\",\"4ngo3xc6ed\":\"=MHA-17 · Fuyumi sends Natsuo and Shoto out to feed the koi\",\"12sjn9dnb9g\":\"=MHA-17 · Natsuo and Shoto, both wet, have to warm up\",\"1ltl53e4hyr\":\"=MHA-17 · Natsuo and Shoto want to surprise Fuyumi with soba\",\"1t2wbj97xyk\":\"=MHA-17 · The contestants sweat it out in a makeshift sauna\",\"1265qgod99r\":\"=[THE SHOWER ROOM, EVERYBODY IN GYM CLOTHES]\",\"r6iolam531\":\"=Izuku and Shoto are both grinning. It has been a long time since they last faced each other, and each of them wants this rematch. Tsuyu is still inside the ice with them and would like to get out.\",\"27f84iywwku\":\"=MHA-17 · Aizawa offers seven students a night on a snowy mountain\",\"2fmlxim4lnd\":\"=MHA-17 · The entrance to the mountain is locked behind the seven\",\"1dqv9k0ygzj\":\"=MHA-17 · Six friends eat their own catch by the fire\",\"24g775izdmr\":\"=Fur, claw marks and a rumour are all they have. None of them has seen an animal.\",\"1zfl5gdk7q7\":\"=MHA-17 · Four students plan their next move behind a wall of ice\",\"i9880vp1a3\":\"=Todoroki and Kirishima hear all of it. The device leads to the creature that carries the transmitter. Whether Bakugo is in the same place, it cannot say. The authorities have it now, and what the two of them do with what they have heard is still open.\",\"h5hcd1ha4g\":\"13,15,16,17,18\",\"cpkvwzbvby\":\"\",\"28jkda60se6\":\"=Family: wife Rei; daughter Fuyumi; sons Natsuo and Shoto, the youngest; an eldest son, long believed lost on Sekoto Peak as a boy and known now to be alive.\",\"x9ir3tzw6v\":\"0,1,2,3,4\",\"xv3euyzk6a\":\"\",\"lutfgtxut7\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor, Number Two behind All Might; mother Rei, in a hospital since Shoto was small; an elder brother long mourned as dead and known now to be alive; younger brothers Natsuo and Shoto. Second of the four children, the elder daughter.\",\"1ma2tn22y4h\":\"0\",\"of5w3u5xwt\":\"\",\"1e1aevrxwak\":\"\",\"25tpc2vlr41\":\"\",\"27c1683qi6p\":\"\",\"1ndve8okwy0\":\"\",\"oe00k3qweg\":\"\",\"1s7g39v3io3\":\"=- At Hosu General Hospital (MHA-07): the day after the fight with Stain, Gran Torino and Manual brought him to Izuku Midoriya, Tenya Iida and Shoto Todoroki. He told them that Stain had got away with burns, broken bones, punctured lungs and other grave injuries and was being hunted, and gave them credit for stopping him. He set out how the law on Quirks came about, and told them that all six of them, the three students and their three supervisors, Endeavor among them, faced punishment. When Todoroki asked whether they were meant to let Native and Iida die, he asked in turn whether breaking the law was all right so long as it ended well; when the girl asked whether saving people was not a hero's job, he sighed and asked what U.A. and Endeavor had been teaching them. Todoroki started toward him in anger, and Gran Torino stopped the girl and told her to hear the chief out. Then he said that all this was his view as a policeman: made public, the fight would likely win the students the public's applause and bring the penalties with it. Few people had seen what happened, few heroes had been there, and burns such as Stain's fitted Endeavor's fire; that was what let the victory go down as Endeavor's, and he chose it because he did not want to ruin their futures. The students and their supervisors agreed. Todoroki let her anger go, thanked him, asked him to see to it and told him he could have said so at the start.\",\"zn31lpv7di\":\"\",\"1pj6fd8ai4\":\"=- In the alley (MHA-07): as Stain lifted his sword over him, Native cursed him, and Tenya Iida's attack spared him the blow. Stain brought the boy down and rebuked him for attacking in anger without first trying to save Native. By the time Shoto Todoroki came, Stain had frozen Izuku Midoriya as well, and Shoto moved the three of them away from Stain with her Quirk. When Izuku could move again, Native pointed out that he had been frozen first and still could not stir; Native and the students compared blood types and worked out that how long the hold lasts depends on blood type. Once Tenya was up and fighting again, Native begged the three to stop and run, since Stain was after only him and Tenya; Shoto answered that Stain gave them no opening to run.\",\"rbwvf40f8d\":\"\",\"vr0nexuag9\":\"\",\"27ldrp1wco9\":\"\",\"1h3hh5b8af\":\"\",\"13xnqn9yby4\":\"\",\"16oduzf9oh5\":\"\",\"x4988zl3ui\":\"\",\"19bo9xdva9j\":\"=- The war, if it happens (MHA-18): hearing Dabi tell the whole country who he is, and what he has done, leaves her shocked and devastated.\",\"27031dbea0u\":\"=- Toya (MHA-05): her eldest brother is alive and is the League villain Dabi. The family has known it since soon after the Sports Festival. Shoto hardly knew him as a child. She has not told her classmates.\",\"29gtzno6gn\":\"\",\"1rbhorcc7dd\":\"=- Her eldest brother (MHA-17): Izuku and Bakugo hear of him for the first time at that table, as the brother who was lost.\",\"1mc4r8duki7\":\"=- Toya, if it happens (MHA-18): everyone knows now that her eldest brother is alive, and is Dabi. By his own account he meant for years to kill Shoto once Shoto had made a success of herself as a hero, and he thinks of her as their father's puppet. Shoto has almost nothing of her own to set against that.\",\"1uu104u7bpm\":\"\",\"18njn32comx\":\"\",\"254yznwirpn\":\"\",\"1sxazt8ard6\":\"\",\"c7oxak65hm\":\"\",\"1g1vc3clcb2\":\"\",\"hiya6h3pnz\":\"\",\"2b9vylyspto\":\"\",\"1vfkhzsq9hf\":\"=- Shoto Todoroki (MHA-08): at the camp he addresses the girl by her full name and shows an interest he explains to nobody; Shoto knows the reason.\",\"xbldpcz7og\":\"\",\"25xd496qlsz\":\"0,2,3,4,5\",\"1gv908ajv7v\":\"\",\"rcvgmr2wrp\":\"\",\"1t4q0hwkdi7\":\"\",\"10oz95psj2z\":\"\",\"23dgv2ri9sf\":\"\",\"163t35m84uh\":\"\",\"goitfivdr3\":\"\",\"87ullwc0s3\":\"\",\"epbrage9b9\":\"\",\"c19o9bub7l\":\"\",\"1hl7890ln6m\":\"\",\"wjqjxo9law\":\"\",\"13amdpyyii3\":\"\",\"1mveomvemd5\":\"\",\"1v2ne5l95zb\":\"\",\"1k2pq1rtgcf\":\"\",\"gz9gy6xc4n\":\"\",\"1058a3jsk99\":\"=Family: wife Rei, in a hospital since Shoto was small; son Natsuo; daughters Fuyumi and Shoto, the youngest, of U.A.'s Class 1-A. The eldest son, long mourned as dead, is alive and is the League villain Dabi; the family knows it, and the public does not.\",\"hvu0ylugd1\":\"0,1,2,8,9\",\"1u6sgthepz1\":\"\",\"2057vu4zsd3\":\"\",\"228zuczzilu\":\"\",\"w2h7enc2fj\":\"\",\"1b7lyti0o8x\":\"\",\"1yme0b5wrpk\":\"\",\"udj0vxm4xb\":\"\",\"gd4funugo\":\"=## Shoto — ST07J — Hearing her eldest brother name himself\",\"2fjk3ydcjff\":\"=Shoto hears Dabi say aloud, before everyone on the field, that he is the brother her family once mourned. She hardly knew Toya as a child. Hearing the name in this scarred man's own mouth is a shock she must absorb while she still has injured classmates to protect.\",\"otrfbfe5o1\":\"\",\"1a7av2rfi8y\":\"\",\"25mya9yyd9t\":\"\",\"bpz5pdbe1\":\"\",\"1i5f1jiitf7\":\"=His first year at U.A., in order: the League of Villains' attack on the U.S.J.; the Sports Festival, where he wrecked his right hand making Shoto Todoroki use her fire; Gran Torino's training and the fight with the Hero Killer Stain at Hosu; the forest camp, where he beat Muscular to save Kota and could not stop the League taking Bakugo; Kamino, where he and four classmates got Bakugo out and All Might spent the last of his power on All For One; the licence exam, and the night fight with Bakugo that ended with Bakugo knowing the secret; the work study under Sir Nighteye and the raid that freed Eri and cost Nighteye an arm; the school festival and Gentle Criminal; the joint training where Blackwhip first tore out of him; the winter at Endeavor's agency.\",\"1t8ke6cczpg\":\"\",\"2bl1n5vq0a3\":\"7\",\"1yjz3pmgtt\":\"7\",\"3tbp40kg8g\":\"7\",\"1qgujin5fi8\":\"7\",\"1eqnu5fwilr\":\"7\",\"20s81uh1rw2\":\"7\",\"llecmjms14\":\"7\",\"21lxqbss9mm\":\"7\",\"81y39xvqoq\":\"7\",\"1f005mvvws\":\"7\",\"oxlnbeiyrt\":\"7\",\"1is4hbznfky\":\"7\",\"12i2q0dciwg\":\"7\",\"nemjdl2p4e\":\"7\",\"carpenefsg\":\"7\",\"16kv4egytw2\":\"\",\"qmhwvtjyl8\":\"\",\"y2fg4uszm0\":\"\",\"1rjzo4brct6\":\"\",\"1b2cus8ghve\":\"\",\"xa8z9pzba5\":\"\",\"1lbefbgz4wn\":\"\",\"idu4qkjl39\":\"5,6,7\",\"tm8d9ogjcb\":\"\",\"v591ggchm3\":\"\",\"dkzxz1haof\":\"=- Holding the line (MHA-23): at Jaku word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight fell; as Mina turned, Eijiro, back from the escort, punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line.\",\"ienfj4s6jx\":\"=Shoto Todoroki in hospital: she was among the classmates at Shoto's bedside. She had seen Dabi's broadcast and knew what it meant for Shoto's family. Crying, still shaken over Midnight, she told her it would be all right, and Momo held her while both of them cried. When Fuyumi and Natsuo came in she guessed they were Shoto's sister and brother, greeted them, and told them Shoto's throat was too hurt for her to talk.\",\"7i24yzonbe\":\"\",\"ydbcoqgehn\":\"\",\"29moi9yjr8a\":\"\",\"b9jadhq1py\":\"\",\"arnimwirt0\":\"\",\"1u30plrsvgt\":\"\",\"1n6uwp5c7j1\":\"\",\"1ov2mqtazbr\":\"\",\"1qtq5xlbnfj\":\"\",\"nti5g6rlky\":\"\",\"1b2ffcpa02e\":\"\",\"xrww3wv4h\":\"\",\"1g545raqh6p\":\"\",\"z5d9k2ptly\":\"\",\"14koyqaq3u\":\"\",\"q7wiein8kg\":\"\",\"ask5ch0x9a\":\"\",\"13m9lqcudgg\":\"\",\"1c6sdshqg83\":\"\",\"9h24gw1kb7\":\"\",\"1ylwrljx7l8\":\"\",\"178xpr4x589\":\"\",\"1osl3baf82h\":\"\",\"ddsakc4f8a\":\"=- The visit (MHA-23): recovered, she comes to Central Hospital with Enji to see Toya. Fuyumi and Natsuo tell Shoto she did not have to come, Rei says the same to the two of them, and Enji says it of her. The staff warn them that Toya can speak for only a few minutes a day: his body is ruined, the life-support pod he lies in is all that keeps him alive, and he is dying slowly. Enji tells Toya he is retiring, and that he will come every day so they can talk. When he tells Rei, Fuyumi and Natsuo to use the time Shoto won them, Fuyumi says she wants to talk too, and Rei says there is so much she wants to say. Toya only watches as his heart monitor quickens, and the staff send them away until tomorrow. Before they go Shoto asks Toya his favourite food; soba, Toya says, and Shoto tells him it is hers too.\",\"3rvqr66ujg\":\"\",\"q8u9jhclyg\":\"\",\"wf61cisuyr\":\"\",\"1gnjrt7xdyu\":\"\",\"2dkbtwjjy95\":\"\",\"e1qosecwra\":\"\",\"1kngkyv60g8\":\"\",\"1aj6iuv930j\":\"\",\"9gsg8xl0l2\":\"\",\"xbid5s5804\":\"\",\"22xg06fkoqn\":\"\",\"yqtmn4mqpk\":\"\",\"24y0d0pms0u\":\"\",\"11lbg3ncng0\":\"\",\"21pvl80271x\":\"\",\"1fe4iwcgnd8\":\"\",\"dfpsypi6e7\":\"\",\"rga45h4k8u\":\"\",\"2c6pe5dkf8u\":\"\",\"xvosctu5ts\":\"\",\"r2ac5lvvoa\":\"\",\"2cnpfgfxiwe\":\"\",\"17i21vtrgvc\":\"\",\"1zkqlb3tero\":\"\",\"2c62uy7qdih\":\"\",\"15epyveu73r\":\"\",\"ypbhs5tzx7\":\"\",\"1hmsetcfjho\":\"\",\"n0pvs8qrvc\":\"\",\"2c7elnr3vfi\":\"\",\"24wdig4j7o7\":\"\",\"20sl749tn9o\":\"\",\"1ownrkpeetz\":\"\",\"1cian2rcinh\":\"\",\"12cwncdbuvx\":\"\",\"1ed43xe9wo8\":\"\",\"2fz7jeqn0vz\":\"\",\"17t7ihyluen\":\"\",\"1wzjcvm5vi0\":\"\",\"1264bub4utn\":\"\",\"2ftev49uk98\":\"\",\"y4wzwxn1ih\":\"\",\"14b9ciykt9z\":\"\",\"wvf4ni88ln\":\"\",\"18b31bas0d3\":\"\",\"g30s9604cg\":\"\",\"25p9xsja4hg\":\"\",\"14wihr0myiz\":\"\",\"18ngpq58m13\":\"\",\"2be68aqs5mq\":\"\",\"ruj3725dvp\":\"\",\"yxf51m9jul\":\"\",\"1qx3fymemyk\":\"\",\"2g3bb3ivgzi\":\"\",\"826uzbzo1v\":\"\",\"1jhp638cegd\":\"\",\"ka2zakv1c7\":\"\",\"1fogi2pzv3g\":\"\",\"1engtq0wshl\":\"\",\"2gdy4fv0fks\":\"\",\"2471mnn3s06\":\"\",\"nj441uolp\":\"\",\"lra0tzfhcq\":\"\",\"1mp7wx3j8e5\":\"\",\"2935wz3esoa\":\"\",\"24gc4vy02vs\":\"\",\"nybwpr6h1y\":\"\",\"gnz8iaxf9g\":\"\",\"1sq9kxxl04t\":\"0\",\"g9ajuoy696\":\"0\",\"mb8qs8pzoi\":\"\",\"xlf9xswou9\":\"\",\"24ulxdvg1ld\":\"\",\"1manldsobx8\":\"\",\"wj4lhm9z5g\":\"\",\"27amh9t1ggi\":\"\",\"205zlzvzfgz\":\"\",\"1efw0n0gux7\":\"\",\"1763vt8d6mf\":\"\",\"syu7v6nxdo\":\"\",\"bn1siahzfq\":\"\",\"zlpv3in0fn\":\"\",\"otna8kxp7d\":\"\",\"1vgazq5g9cg\":\"\",\"zmvadme5im\":\"\",\"1fzidrs88eb\":\"\",\"1cldhu155mx\":\"\",\"15p8k723jvp\":\"*\",\"k8dgd5vh7e\":\"\",\"1rzgb2squr0\":\"\",\"1svkwlzhupc\":\"\",\"238qx9pkyut\":\"\",\"8idbk2iuzf\":\"\",\"23uffrrdrus\":\"\",\"o25mdh2mji\":\"\",\"1sie2onmxwg\":\"\",\"urz2wnwwf7\":\"\",\"22qtjjx3wvg\":\"\",\"1vldoe0b326\":\"\",\"5p90e2craa\":\"\",\"1kz734ipy2w\":\"\",\"19o30t16v7p\":\"\",\"1nyu1q9satz\":\"2\",\"4fmjkn3clp\":\"2\",\"2ajwwdr00bq\":\"2\",\"e3jo211ejr\":\"0\",\"dwmc41wpd5\":\"0\",\"ddwecsftcc\":\"0\",\"2f3wudwf4uz\":\"\",\"1vjy06f7gks\":\"\",\"1jvj6i1w42f\":\"\",\"3gkfsx5yja\":\"0,1\",\"njcft2suzy\":\"2\",\"26ap5pvlyre\":\"\",\"2bfg0snfd57\":\"\",\"vu8xvvzl98\":\"\",\"1325yup3mz8\":\"\",\"lnms9n6i2i\":\"\",\"1n5tnou5ysd\":\"\",\"1ird92azwqd\":\"\",\"2g0vjvpthq5\":\"\",\"2egt77jn8l1\":\"\",\"25jwo1rfo7w\":\"\",\"1v9wdkofyjq\":\"\",\"16suajf4z3n\":\"=Shoto is starting in U.A.'s Hero Course, as their father always meant her to. Natsuo hardly knows her: as children they were kept apart, and he could not say what Shoto likes to eat. Shoto has not visited their mother for about ten years. The eldest brother was lost in a fire as a boy, and Natsuo holds their father to blame. Soon after the Sports Festival he learns with the family that Toya is alive and is the villain Dabi.\",\"23kbv93nfnw\":\"\",\"2fo34f178sc\":\"=- Izuku Midoriya: Shoto's friend, who helped to save her that night. He is a pro hero, and now and then a guest teacher at U.A.\",\"1bwx33g2ofl\":\"\",\"17hcvudjl5w\":\"\",\"2d531mb8ght\":\"\",\"262v4933l7x\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to guard Gigantomachia in the ruins of Jaku General Hospital. He came there through the warp gates Neito Monoma opened, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight died; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"zrc56bcixt\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to guard Gigantomachia in the ruins of Jaku General Hospital. He came there through the warp gates Neito Monoma had copied from Kurogiri, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight fell; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"clsglbf28b\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to the ruins of Jaku General Hospital, the place the heroes had chosen for Gigantomachia. He came there through the warp gates Neito Monoma had copied from Kurogiri, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight died; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"13icqwt6yry\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to guard Gigantomachia in the ruins of Jaku General Hospital. He came there through the warp gates Neito Monoma opened, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight fell; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"2ald06p3214\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to the ruins of Jaku General Hospital, the place the heroes had chosen for Gigantomachia. He came there through the warp gates Neito Monoma opened, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight died; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"1iqf4eg41zm\":\"=The final war, Jaku: he was posted with Mt. Lady's team, with Mina, Mineta and Class 1-B's Juzo Honenuki, Yui Kodai and Reiko Yanagi, to the ruins of Jaku General Hospital, the place the heroes had chosen for Gigantomachia. He came there through the warp gates Neito Monoma had copied from Kurogiri, and escorted Shinso, warped in as a backup, to a hiding place. Word came that Shoto had beaten Dabi. A masked adviser of the Front's guerrilla regiment taunted the heroes with how Midnight fell; as Mina turned, Eijiro punched the hammer villain about to strike her and told her that after Shoto had proved what she was made of, they had to hold the line. The adviser's ultrahigh-frequency emitter then played All For One's voice, and Gigantomachia broke out, ramming Mt. Lady. Eijiro raced to Shinso for their backup plan and found him being swallowed by the Sludge Villain, the one who once hid inside a middle-schooler; he tore at the sludge and could not pull him free. Mina's Acidman: Alma saved Mt. Lady from the giant's claws and then freed Shinso.\",\"5b15jchbzm\":\"=The raids in March: after the giant had gone on at Gunga, she helped tend the wounded heroes and told Mirio Togata about the sedative. When the fighting was over she, Kirishima, Momo Yaoyorozu and Rikido Sato went looking for Midnight, their teacher. Later she was among the classmates at Shoto Todoroki's bedside in hospital. She had seen Dabi's broadcast and knew what it meant for Shoto's family. Crying, still shaken over Midnight, she told him it would be all right, and Momo held her while both of them cried. When Fuyumi and Natsuo came in she guessed they were Shoto's sister and brother, greeted them, and told them Shoto's throat was too hurt for her to talk.\",\"1205kxecw8y\":\"\",\"27tcpph29a7\":\"\",\"dlj66omv90\":\"\",\"ae7hm0cyil\":\"\",\"2fspmg7tqa9\":\"\",\"a6za1ybns9\":\"\",\"y3awlvqliv\":\"\",\"2bkl3rm7q94\":\"\",\"k6vc9w4g99\":\"\",\"1a3jb8mhxgy\":\"0\",\"bfi65e77jo\":\"0\",\"aiawam0sm7\":\"\",\"y78ameza9k\":\"\",\"9q38115sb5\":\"\",\"20i5kw93hda\":\"\",\"1yco1p8parm\":\"\",\"2a5f4xzpcub\":\"\",\"ol1xyp1dpw\":\"=- The visit: recovered, she comes to Central Hospital with Enji to see Toya. Fuyumi and Natsuo tell Shoto she did not have to come, Rei says the same to the two of them, and Enji says it of her. The staff warn them that Toya can speak for only a few minutes a day: his body is ruined, the life-support pod he lies in is all that keeps him alive, and he is dying slowly. Enji tells Toya he is retiring, and that he will come every day so they can talk. When he tells Rei, Fuyumi and Natsuo to use the time Shoto won them, Fuyumi says she wants to talk too, and Rei says there is so much she wants to say. Toya only watches as his heart monitor quickens, and the staff send them away until tomorrow. Before they go Shoto asks Toya his favourite food; soba, Toya says, and Shoto tells him it is hers too.\",\"gepbfmy9a3\":\"\",\"1fp5go3klu6\":\"\",\"firwfyuqp7\":\"\",\"fgc03ggoed\":\"\",\"1mr4midbsak\":\"\",\"1yi08a6soxy\":\"\",\"11tx6vk6ppz\":\"\",\"20wy4aaba1g\":\"\",\"1r3ra9ylu4a\":\"\",\"23tduw6ggej\":\"\",\"1puf3q9jhvn\":\"\",\"2b1oj63bxz3\":\"6\",\"1pb2alnvtkv\":\"\",\"2r2itm1xa6\":\"\",\"2c9aclkqw3r\":\"\",\"7fcha5m7kt\":\"\",\"1vl14aps5ek\":\"\",\"rvlwru2v0s\":\"\",\"ynvj0rshv3\":\"\",\"a3inh9y1rr\":\"\",\"4z1566jm9r\":\"\",\"2416hcayxhg\":\"\",\"25vttbfdo3j\":\"\",\"4oh9ouglu6\":\"\",\"nl50pomdc1\":\"\",\"263t63fmp4s\":\"\",\"11m97h5yazp\":\"\",\"1dqx3bgq2mi\":\"\",\"tl5q6uip9g\":\"\",\"1t31ird5vxq\":\"\",\"bfoiztr483\":\"\",\"15xsmvz0sbx\":\"\",\"29761xg9zdi\":\"\",\"o0rimyskdn\":\"\",\"4lcd897h0h\":\"\",\"1a6lax1pqdx\":\"\",\"2az0tzwvidl\":\"\",\"1qgj6ipbsg3\":\"\",\"cfx5qlifti\":\"\",\"26wkmi40joq\":\"\",\"zl69xg2qpc\":\"\",\"23fsjg3vd8\":\"\",\"1oc0ml9o119\":\"\",\"bvwbh04jt0\":\"\",\"eyn99p0u8\":\"\",\"1686vrpwiy\":\"\",\"211zvh2h94t\":\"\",\"dnbshgsb7w\":\"\",\"997vgjfuz4\":\"\",\"1wmmp12ln7w\":\"\",\"2dd95q2hu6c\":\"\",\"qmtnoe74bl\":\"\",\"wbprflvanr\":\"\",\"25usrbrjlwv\":\"\",\"xwfnc50if4\":\"\",\"265rhufyem5\":\"\",\"263zhoazibp\":\"\",\"10ndj4ubtod\":\"\",\"2bwy782559w\":\"\",\"q61pvzljvy\":\"\",\"1exo3ci49de\":\"\",\"xwctsvxqj9\":\"\",\"11018n3qfx0\":\"\",\"2g65mdm2l8d\":\"\",\"2erw2qmmit\":\"\",\"1sh30rmr9ip\":\"\",\"1fx7mrgoq9m\":\"\",\"2b1xhrlxc98\":\"\",\"29byw0n654s\":\"\",\"1h2b6ynp5ru\":\"\",\"28wmbggoebn\":\"0\",\"2rckhzug89\":\"2,3,4,5\",\"11itdgg5do9\":\"\",\"2du668463ii\":\"\",\"184eba9sm5n\":\"\",\"28sqrs1h57v\":\"\",\"15npsq1fxbq\":\"\",\"1lb4oaqaqzk\":\"3,4,5\",\"94e982nej2\":\"\",\"ghjeb0d1ny\":\"\",\"rwvze0okou\":\"0\",\"a7zy3e9urr\":\"\",\"1glt98zkbqw\":\"=Aoyama is no better. Tenya's injury comes from Hosu, where Endeavor is said to have beaten the Hero Killer. That the three of them fought him there they must keep from the rest of the class.\",\"10rz5p12ahi\":\"\",\"4nhqvdl1ge\":\"\",\"1zlhj2t5h42\":\"\",\"23q809aht8h\":\"\",\"1kkbnqyl8qu\":\"\",\"1jxw94tfx7d\":\"\",\"1el3n13320a\":\"\",\"23oy1xirhwo\":\"\",\"231rpt5lo3x\":\"\",\"1f94x3zczss\":\"\",\"1knqb3ws9f7\":\"=Shoto Todoroki: A daughter of Endeavor and a trainee with the capacity to stop the attacker (MHA-17).\",\"28rd68qr5ww\":\"\",\"28x93mg1j71\":\"\",\"45td41c1gb\":\"=Hero name: Endeavor, the Flame Hero. A man in his thirties while Shoto is a small girl, in his forties by the time Shoto goes to U.A.\",\"geh4sk09sj\":\"=- Unanswered (MHA-15): the messages he sends Shoto are marked read and never answered. Once, in front of his sidekicks, he shouted his daughter's name with his whole body alight (MHA-16).\",\"1lvouhme77k\":\"=With Shoto at home: training, orders, and no interest in what the girl wants. He keeps a close eye on what his daughter eats. Shoto now lives in the dormitory at U.A. and comes home only on visits; Enji grumbled about the dormitories but was in no mood to argue (MHA-10).\",\"15pvsv7igby\":\"=- Hosu (MHA-07): when Shoto came for the internship she said she would make her own path. In Hosu, hunting the Hero Killer, Shoto broke away when a message came to her phone, and asked her father to send heroes to an address. Enji saw that the first Nomu absorbed attacks and threw them back, and that it kept the damage from his lower-heat flame; Gran Torino then beat it by slamming it into the road. Enji asked him to go on to Shoto's address, saying he would deal with the other Nomu alone. He broke a second Nomu's arm before it could crush a hero and, seeing it regrow, burned its head away, since burned cells do not grow back. He chased a third, which had seized a hero, up a wall and pierced its head with a spear of fire; it dropped the hero but flew on, and he found Stain standing over it, holding Izuku. Stain called him a false hero, and the force of the man's will made Enji step back before Stain lost consciousness on his feet.\",\"24hwi8kz2np\":\"=- Hosu (MHA-07): when Shoto came for the internship she said she would make her own path. In Hosu, hunting the Hero Killer, Shoto broke away when a message came to her phone, and asked her father to send heroes to an address. Enji saw that the first Nomu absorbed attacks and threw them back, and that it kept the damage from his lower-heat flame; Gran Torino then beat it by slamming it into the road. Enji asked him to go on to Shoto's address, saying he would deal with the other Nomu alone. He broke a second Nomu's arm before it could crush a hero and, seeing it regrow, burned its head away, since burned cells do not grow back. He chased a third, which had seized a hero, up a wall and pierced its head with a spear of fire; it dropped the hero but flew on, and he found Stain standing over it, holding Izuku. Stain called him a false hero, and the force of the man's will made Enji step back before Stain lost consciousness on his feet; he was gone before anyone could lock him up.\",\"112ygxvol90\":\"\",\"1rh4ozlt41p\":\"=The goal he starts with: Shoto, fire and ice together, as the hero who passes All Might, and an end to what he takes for the girl's rebellious phase.\",\"29y2hbzr6mu\":\"=- Izuku Midoriya (MHA-06): Shoto's classmate, whose power resembles All Might's. At the Sports Festival Enji told him Shoto exists to surpass All Might; in their match Shoto fought with her fire, which she had sworn never to do, to a roar of approval from Enji.\",\"13u6i9fiyuw\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor, for many years Number Two behind All Might; mother Rei, in a hospital since Shoto was small; an elder brother mourned as dead; younger brother Natsuo and younger sister Shoto. Second of the four children, the elder daughter.\",\"o988oohc9v\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor, for many years Number Two behind All Might; mother Rei, in a hospital since Shoto was small; an elder brother long mourned as dead and known now to be alive; younger brother Natsuo and younger sister Shoto. Second of the four children, the elder daughter.\",\"1054xwn9ios\":\"=Guilt: the feeling that she could do nothing for Shoto when she was small has never left her. It is why she became a teacher (MHA-01).\",\"u6rl55zkvm\":\"=- Enji Todoroki (Endeavor): her father. She is readier than her brother and sister to give him a chance.\",\"25zhrocbjda\":\"\",\"22n5aqb1svo\":\"\",\"22b4uvqdfjg\":\"\",\"1kncofgfcy6\":\"\",\"16dqwim4d4s\":\"\",\"wtzd2n8bj4\":\"\",\"9fweptaqmz\":\"\",\"14bj9ieq9u4\":\"\",\"1xqjbyj0kpe\":\"\",\"rlga1fvji9\":\"\",\"g0o6kuppe\":\"\",\"17gndq8tj3e\":\"\",\"11vcz2xf1ds\":\"\",\"kn5hsakzc\":\"\",\"26ogunpquy5\":\"\",\"1c9xs8da3gw\":\"\",\"1z1rsxhtrm\":\"\",\"2eyuw60jqik\":\"\",\"y4sdgpo3y7\":\"\",\"21qdvgohga\":\"\",\"4gnozran8n\":\"\",\"18wg15vxb7t\":\"\",\"1g5hoh2d926\":\"\",\"1efd7yfl1gn\":\"=- Shoto Todoroki (MHA-02): in U.A.'s hero course. She left school years ago and is one of the leading pro heroes of the country (MHA-24).\",\"wajfq57tfz\":\"=- Shoto Todoroki (MHA-06): her first internship is at the agency. For the winter work study she comes back to it (MHA-17).\",\"2by46sn52f1\":\"\",\"2b5rq11oe1p\":\"=- Todoroki and Yoarashi (MHA-11): he breaks Shoto Todoroki's wave of ice with his own waves and calls the power nothing. Inasa Yoarashi blows the villains back with a whirlwind, but the two will not agree on a plan, miss the villains completely and start arguing in front of him. He watches in disgust, his sidekicks stun Todoroki with a cement gun, and he scolds the two for letting themselves be distracted in a fight. Tired of the games, he sends a wave at Yoarashi in the air, and the boy dodges it straight into a cement shot. Then he takes Todoroki by the neck, paralyses her at point-blank and tells her she is reaping what she sowed. Seeing that Yoarashi, further off, can still move, he sends his sidekicks on to wreck the first-aid station, drops Todoroki and goes to finish Yoarashi.\",\"176r7ep0m5j\":\"\",\"935eq42kjn\":\"\",\"1yox8ru4am5\":\"\",\"1mt2vqt8ggl\":\"\",\"1lh9t7txivn\":\"\",\"qn7hgar1ym\":\"\",\"xv4jla31pe\":\"=- Back from the Lurkers (MHA-18): at Ground Alpha he, Kaminari and Sero show the class their teamwork and team moves against villain robots, and he and Sero congratulate Izuku on Blackwhip. When Izuku and Ochaco bump fists he is jealous. At the class's hot pot party he complains that Iida's reminders about the end-of-year exams spoil the taste, and when Todoroki says it tastes the same to her, Mineta tells her to drop the literal-airhead act. Jiro asks him whether he is worried about failing the exams, and the class laughs.\",\"18ekhp7469w\":\"=- The work-study (MHA-18): in the winter three U.A. first-years, Shoto Todoroki, Izuku Midoriya and Katsuki Bakugo, came to the agency for their work-study and lived there with the Flaming Sidekickers. She gave them the sidekicks' loud welcome and told them how much work the sidekicks get through and that they would have to work hard to stand out. Izuku recognized her; she clashed with Bakugo at once, told Shoto not to make herself comfortable just because she was the boss's daughter, and expected her two classmates to work under the sidekicks. Endeavor trained all three himself instead. When Izuku explained his Air Force technique to Endeavor she could barely follow it, and was surprised that Endeavor could. Their costumes were soon in tatters, and she decided they needed no pushing from her.\",\"7yacd4ilsh\":\"\",\"29c63ux38r3\":\"\",\"8d0hi94dmb\":\"\",\"1gq1jlajg6p\":\"\",\"o1h9yjeqec\":\"=- Shoto Todoroki (MHA-17): she and Iida congratulated her on finishing the remedial course, and she thanked them with a small smile.\",\"4nxp6gnywz\":\"\",\"ltya8oop54\":\"\",\"bv8hckrijd\":\"\",\"2c6ktohy32y\":\"\",\"22kl97xxbz5\":\"=- Shoto: a student in U.A.'s Hero Course from MHA-02 on. Eight years after the final war she is a pro hero (MHA-24).\",\"1ar0f3lo48a\":\"\",\"h9njmfffol\":\"=- After the final war (MHA-23): the war is won, and All For One and Shigaraki are dead. Dabi's fire at Kamino hurt Onima badly, and he has recovered. When Endeavor and his family go to see Toya at Central Hospital, he helps to take them there and waits outside with the other Flaming Sidekickers. That was eight years ago: Toya has died since, and villains have become rare (MHA-24). The three trainees from U.A. are grown up now, Shoto and Bakugo are pro heroes, and Izuku teaches at U.A. (MHA-24).\",\"1hkdqe3311c\":\"=- After the final war (MHA-23): the war is won; All For One is dead, and Shigaraki is a prisoner. Dabi's fire at Kamino hurt Onima badly, and he has recovered. When Endeavor and his family go to see Toya at Central Hospital, he helps to take them there and waits outside with the other Flaming Sidekickers. That was eight years ago: Toya has died since, and villains have become rare (MHA-24). The three trainees from U.A. are grown up now, Shoto and Bakugo are pro heroes, and Izuku teaches at U.A. (MHA-24).\",\"1gf9mk1pr0l\":\"=- To Endeavor, when Shoto does not answer (MHA-16): “She's probably just in class right now.”\",\"7esixpjbgn\":\"=- Team-up requests (MHA-16): after Endeavor had brought down a villain and saved a group of children, Onima told him that more requests for team-ups and interviews had come in. Endeavor, more interested in his phone and an answer from Shoto, told him to draw up a list of the team-up offers. His messages had been read but not answered, and when Endeavor shouted his daughter's name with his whole body alight, Onima offered a plain reason; Kido worried about the boss's state of mind.\",\"14iy5kv7bda\":\"\",\"o6cywzp1fy\":\"\",\"15h6dj35kua\":\"\",\"1f5sm7xwftv\":\"=Their eldest son had his father's fire, but his body could not bear its heat. Fuyumi was born while Enji was still training him, with her ice alone; after he gave up training the boy, Natsuo followed, also with her ice. Shoto was born with ice and fire together; Enji put her through harsh training and kept her apart from her brothers and sister.\",\"1f4fekyrmk\":\"=Young Shoto remembers a mother who could sit beside her watching a hero on the screen and give her permission to think about what she wanted to become.\",\"1uyteti16qr\":\"\",\"pmdbuhg44g\":\"\",\"18gujrrzuj9\":\"\",\"f7h69u8iiw\":\"\",\"d0izwh41kq\":\"2\",\"248xw6kxdd6\":\"2\",\"86yh53acfo\":\"*\",\"zwm3dhf859\":\"*\",\"1epif6wp2cd\":\"*\",\"1i0wqktsdwp\":\"*\",\"1z4rc79k908\":\"*\",\"1m3opbqdzcx\":\"*\",\"ri63kav856\":\"=- Kamino (MHA-10): she and Kirishima settled on going after Bakugo, rules or no rules. She asked Izuku whether he wanted to join, and asked Yaoyorozu to help them do it without a fight. She went to Kamino with Izuku, Iida, Kirishima and Yaoyorozu, and they got Bakugo away. Afterwards she apologised to Tsuyu Asui for the fear they had put her through (MHA-11).\",\"17bjus231gm\":\"*\",\"1kavbj7b37f\":\"=- The dinner (MHA-17): one evening in the course of the winter work study Izuku and Bakugo are guests at her home, and her sister asks how she feels about their father now. She says she cannot simply forgive him: their mother bore it until she could bear no more, and the scar she gave her she counts as her father's doing.\",\"1nbj211jyhb\":\"*\",\"1j5ao4xwv72\":\"=The scar: Rei's resentment of her husband had begun to fasten on her daughter's left side, which looks like him. After that day Shoto told her father that she hated him, and she has blamed him for all of it ever since.\",\"fj51eyah0o\":\"*\",\"jkusy1kbfv\":\"*\",\"fo1fshq99p\":\"*\",\"2dn03072woi\":\"=Endeavor is her father. In the first days at U.A. a recommendation pupil with an impressive record is still meeting her classmates for the first time. Watching where All Might directs his attention can give Shoto a question without supplying its answer.\",\"25rkzgq1oo5\":\"=- Fuyumi and Natsuo (MHA-00): her sister, who keeps the house, and her brother, who does not forgive their father. As a small child she was kept from both. Fuyumi comes to look after her as she grows up, and the two grow closer; Natsuo she hardly knows. Fuyumi teaches at a primary school (MHA-01). Natsuo goes to university and lives away from home (MHA-02).\",\"j69b4wyctk\":\"=  - Since Kamino his power is spent; he is retired from hero work and teaches at U.A. (MHA-10).\",\"2f9soqgqee5\":\"*\",\"ifjcuflis9\":\"*\",\"1map0qsft02\":\"=- Katsuki Bakugo (MHA-08): the two are on neutral terms. Shoto is not in the least afraid of him and says, quite calmly, things likely to set him off. At the forest camp she watched the boy Kota snap at Izuku and called him a small Bakugo (MHA-09).\",\"2ar357e5biz\":\"=- Momo Yaoyorozu and Tenya Iida (MHA-17): the two who congratulated her on finishing the remedial course. She thanked them with a small smile.\",\"qdga0wfgj9\":\"=- Katsuki Bakugo (MHA-17): helping Bakugo bring down the villain gang Cider House won Shoto some popularity. In a television interview the two gave, Shoto called him a friend, and Bakugo denied it at the top of his voice (MHA-18).\",\"29ids4kcbiz\":\"=- Fuyumi (MHA-17): she wants to meet her sister's friends and in the course of the winter has her bring them home to dinner. As the interns leave that evening she takes Izuku's hand and thanks him for being her sister's friend.\",\"2cmmks921xl\":\"*\",\"2egild18cu4\":\"\",\"sjbodi6tbc\":\"\",\"1w23hz3oeif\":\"=Shoto Todoroki: The third intern accompanying the pursuit (MHA-17). The family connection to Endeavor does not supply Starservant with private conversations or the complete meaning of Shoto's relationship with her father (MHA-17). What he recognizes must follow actual observation or disclosure (MHA-17).\",\"13yys86j4yt\":\"\",\"1epxqy7qgj\":\"\",\"1sb1k5hy9dn\":\"\",\"yq7v0pt5pn\":\"=- Moving in (MHA-10): she has talked her parents into letting her live at U.A. Aizawa told the class that but for All Might's retirement he would have expelled every one of them except Bakugo, whom the villains had carried off, and Jiro and her, who had lain unconscious in hospital while the plan to go to Kamino was made (MHA-11). In the contest for the best room she and Mina were the keenest of all: they shoved Tokoyami aside to get into his, and at Todoroki's tatami room she said Todoroki would grow up to be a big shot (MHA-11). Her own room, girly and full of cute things, everyone called ladylike; when Mineta used the visit to go through her drawers she let him have it (MHA-11). She voted for Sato, for his cake (MHA-11).\",\"7808am74i2\":\"\",\"7zyp0ryilw\":\"\",\"eu56nf95b8\":\"\",\"27lrnh8gk01\":\"\",\"fyybkns635\":\"\",\"1x5mywxi558\":\"\",\"238rgse644w\":\"\",\"snssgthyml\":\"\",\"1mi0ahes63i\":\"\",\"22djgl3b2n7\":\"\",\"1fmu5al8jfo\":\"\",\"1pk8q462riq\":\"\",\"1i39g7rhz31\":\"=- After the U.S.J. (MHA-05): the attack failed. Todoroki froze the whole group in place at once, then pressed one of the frozen men to tell her the plan for killing All Might. All Might arrived and beat the Nomu, and Shigaraki and Kurogiri escaped through a warp gate. Dragon was arrested by the police with the other recruited villains.\",\"13kznxr1hvf\":\"\",\"1o4v3nfo5t8\":\"=- Shoto Todoroki (MHA-04): a Class 1-A student at the time of the attack, daughter of Endeavor, who was the No. 2 hero then. Her Quirk, Half-Cold Half-Hot, makes ice from her right side and fire from her left.\",\"egeb41rmqo\":\"\",\"2cnoi3nqo02\":\"\",\"1lwvadrk8wb\":\"\",\"pmgrfvujs3\":\"\",\"2g9vhrz3arb\":\"\",\"2ds0v6en4me\":\"\",\"17eiw9dryqk\":\"\",\"gt68t7fpni\":\"\",\"110tqsao96u\":\"\",\"h6ey9123cp\":\"\",\"29pkxh5ljcc\":\"=- Winter work-study (MHA-18): after a dinner at the Todoroki home he drives Endeavor and the three U.A. students training at the Endeavor agency, Izuku Midoriya, Katsuki Bakugo and Shoto Todoroki, Endeavor's youngest daughter. On the road the villain Ending bars their way with Endeavor's son Natsuo as his hostage, and hangs cars with people in them in the air; Untenmaru deals with the danger on the road and gets the students their gear from the car, and they bring Ending down.\",\"1xyez32juf1\":\"\",\"27wls9tr8n\":\"\",\"1del6fa6e58\":\"\",\"1os23tbt75a\":\"\",\"18q9kex6waa\":\"\",\"114hj9uxvja\":\"\",\"1m7btwv8z5w\":\"\",\"s3qpr31t5\":\"=From the day All Might offers him the power, All Might is his secret mentor, and Izuku knows the inheritance basics and the weakened form he has seen. Before their first meeting he knows the hero only from recordings and the news. Early classmates become friends through shared experience. Shoto's account of her home belongs to Shoto to tell. An unfamiliar opponent's identity and motives remain open questions. When Katsuki first sees the power, he does not know where it comes from. After the battle trial Izuku has told him that he got it from somebody else, without saying from whom, and Katsuki did not believe him (MHA-04).\",\"1ssatf7mw20\":\"\",\"1weppmiglzn\":\"\",\"qexbeckato\":\"*\",\"u6nmja2m2i\":\"*\",\"13h57ykrnwv\":\"*\",\"1oxqu7is717\":\"*\",\"2ajpf2ikd4t\":\"=The scar and the sight of ice alone tell her classmates little about her household. In MHA-05 she overhears Iida and Uraraka talking about how much Izuku's power resembles All Might's and how much All Might seems to like him, and she begins to suspect a connection between the two. A family theory is just a question until someone answers it. At the festival, what she has actually chosen to tell Izuku at the student entrance governs what Izuku can recall.\",\"wahhd2ep1x\":\"*\",\"159kihgmup2\":\"*\",\"hwzb1fcm3o\":\"=Her father can greet a display of fire as proof that his plans worked. Shoto is capable of stopping in the corridor and telling him that she has taken nothing back, and that in the ring she had simply forgotten about him for a moment. A subsequent opponent is dealing with a girl still deciding what to do with the part of herself her father celebrates. The crowd saw the flames and has no access to either conversation.\",\"q5wykbcc2r\":\"=Izuku knows what Shoto has actually chosen to share with him. Bakugo secretly overheard that talk at the festival and has told neither of them. The other classmates and the spectators have had a very different view. Her father can interpret the sight of fire as validation of his plans. Shoto is the person who knows what using it meant to her.\",\"180jyje11to\":\"=Window: After failure at the provisional examination, through remedial work and the remaining school development before the license is actually awarded. This can include the school festival, public changes around Endeavor and Joint Training at their own dates. The remedial course ends with the opening of MHA-16: Shoto passes, and from then on she holds a provisional licence.\",\"296bt5f4ib6\":\"*\",\"ic5h7dn9rs\":\"*\",\"28tuwptx4qs\":\"=Endeavor's stated change and family arrangements are known only through the conversations reached. Shoto believes her eldest brother died in childhood. Hawks's coded warning and operational plans are available only as actually shared. OFA is not yet generally known to her. During the raid on Jaku in MHA-18 she has friends whose location and condition she needs to establish.\",\"1b7j12asy1q\":\"0,2,3,4,5\",\"29hgpqfzgu3\":\"\",\"22472ov31tz\":\"\",\"18mvc8bj74b\":\"\",\"1051ihz53vy\":\"\",\"12r7fa38on0\":\"\",\"1awrjb1iko9\":\"\",\"16i2u9k6m0t\":\"*\",\"2v1g0n35n2\":\"\",\"1oxdeua7vd5\":\"\",\"1acxpz3abav\":\"\",\"1a64ln32lrn\":\"\",\"ld2abvsymv\":\"\",\"2chj50hj0nn\":\"\",\"174fgr5c7ti\":\"\",\"27hlh7n2m2p\":\"\",\"1a9d7ese6w\":\"\",\"1uav70s3sz0\":\"\",\"x9i8v0eu2f\":\"\",\"loo0q9n93\":\"\",\"1mpfbkqiyxh\":\"\",\"24qlenfyw60\":\"\",\"aiq95j8udg\":\"\",\"1igruwnb90u\":\"\",\"1vl155uhn42\":\"=During the Otheon operation Shoto is an intern attached to the visiting Endeavor agency. A careful question usually gets more from her than pulling rank.\",\"10amnhtmwnt\":\"=- Shoto Todoroki, Katsuki Bakugo, Izuku Midoriya (MHA-18): the three who trained under Endeavor as U.A. first-years in the winter of Humarise's attack. Shoto is his youngest daughter. All three are grown men now: Shoto and Bakugo are pro heroes, and Izuku teaches at U.A. (MHA-24).\",\"157y6gbexwp\":\"=- Shoto Todoroki (MHA-18): Endeavor's youngest daughter, at the time of the robbery a U.A. first-year from Japan, training under him. Her Quirk, Half-Cold Half-Hot, makes ice from her right side and fire from her left.\",\"81n5jw93px\":\"=- Endeavor (MHA-18): the Flame Hero, No. 1 in Japan at the time, who led the international team in Otheon with three U.A. first-years training under him: Izuku Midoriya, Katsuki Bakugo and his youngest daughter, Shoto Todoroki.\",\"15ge4chlaow\":\"\",\"1n899i5qwfs\":\"\",\"hcfk9ux0f8\":\"\",\"1brqt9vxacw\":\"\",\"27przi7r8fo\":\"\",\"1m0pyg4jgep\":\"\",\"1x5ht6wlxpf\":\"=On the call Rei said that Shoto's left side, her father's side, had become unbearable to her, and that she could not raise her any more. Shoto, a small girl, overheard her. She then poured boiling water over the left side of her face, which left the scar around her left eye, and Enji had her put in a hospital (MHA-VIG-00).\",\"9jlvbqmvos\":\"\",\"pxo2k13rvn\":\"\",\"297fbai9k86\":\"=- Sports Festival (MHA-06): she watched the broadcast at home, in tears much of the time. Against Shoto Todoroki he broke his own fingers and both arms, and lost.\",\"ejkp7spd5c\":\"\",\"26vq1cv2kpn\":\"\",\"1gnvedm0eqz\":\"\",\"sm9k9qgkoe\":\"\",\"1pdq0m7urpb\":\"\",\"1s71q1d7pu7\":\"\",\"pl81qablp9\":\"*\",\"1g2cez9rhlk\":\"=- Toya, in memory: he died some time in these eight years, on life support, with the family still coming to see him. At his bedside, days after the war, the two of them found that they had the same favourite food. When the family had gone Toya wept and was sorry for what he had done to Shoto, but Shoto never heard it. Shoto still goes to his altar to pray.\",\"1826ok1lu0n\":\"*\",\"1gqw0kdmn8r\":\"\",\"29zc5z2ep4l\":\"\",\"14wmf7a03op\":\"\",\"1px4hae6qbk\":\"\",\"20ohm5xbl5w\":\"\",\"1d8o2y8pwte\":\"\",\"859hiwlhbq\":\"\",\"bt07z2aam6\":\"\",\"4cf5rlfqrz\":\"\",\"rfg0h96795\":\"\",\"hqrqkcl1bb\":\"\",\"22r08ptjpng\":\"=- In the office: he shows Izuku a video of Katsuki Bakugo yelling at a bystander who tried to film him on duty. It will drop Katsuki in the rankings again, and Aizawa regrets never having got him to watch his mouth in public. It will hand Shoto Todoroki a big lead, since Shoto works constantly and gets on well with her fans; Izuku adds that Mirio Togata has reached the top of the chart, and that Neito Monoma and Juzo Honenuki are coming up fast.\",\"mqcvt1w7o6\":\"\",\"1ts8p8ti031\":\"\",\"a4ffw6x86q\":\"=Shoto Todoroki: Another powerful student whose Festival clash prompts an attempt to stop the exchange (MHA-06). Ken can appreciate her ability while remaining responsible for the consequences around it (MHA-06). The Todoroki family's hidden history reaches him through actual disclosure, not through shaping the tournament floor (MHA-06).\",\"5lde4b926n\":\"\",\"1dufbabk775\":\"\",\"33yjt9vlrx\":\"=- The dinner for Shoto's friends (MHA-18): her invitation to them was a development in the household's openness. People who know her through school entered a place shaped by a very different version of her life. Fuyumi's warmth made the encounter possible, while the dinner also revealed what hospitality cannot resolve by itself.\",\"1h9p251q72m\":\"\",\"1ykt7f5c4yc\":\"\",\"2eu5c3hd7dl\":\"\",\"1tul3a5l7g0\":\"\",\"fyod6r6yas\":\"\",\"1oa4i1mwcnr\":\"=Her ice ability can form protective ice around her and cool what is close to her. At Gunga it helped to cool Toya and to create the conditions for Shoto's decisive technique (MHA-23). That was substantial civilian action under extraordinary pressure, not a demonstration of equal combat ability to her (MHA-23).\",\"2bon7myzlda\":\"\",\"1wyfhri4d06\":\"\",\"v9u35cp1a8\":\"\",\"bbqd2eholr\":\"\",\"2cwie34iil8\":\"\",\"1fq39oyahkq\":\"\",\"1qnj4aavy8a\":\"\",\"5cfrvlgysy\":\"\",\"2cmx80edxhe\":\"=Shoto Todoroki: An intern at the agency in the week of Hosu, a trainee there again in the winter, and later the hero Onima supports against Dabi. He can welcome and assist Shoto while treating her family boundaries seriously. The student's capacity to fight does not make the emotional burden easy, and Onima's care does not decide what Shoto must disclose or forgive.\",\"1eckte8p45j\":\"\",\"1pkx1bclma8\":\"\",\"s4df8f0vnm\":\"\",\"8xr107bwak\":\"\",\"1892mf10tfz\":\"\",\"8c3cwa8jvc\":\"\",\"22gzlrqy2wc\":\"\",\"9n62exeo7w\":\"\",\"26u3k7wpb3r\":\"=Shoto Todoroki: Youngest sister assigned the role of successful replacement in Toya's thinking. Shoto's own abuse, isolation and choices remain distinct. Dabi can understand some of what was done to her while still targeting her as a means to hurt Endeavor. Shoto's determination to stop and address him is not automatic forgiveness. Their later shared taste in food offers a particular connection, not proof that the violence was necessary to make them brother and sister. The brief apology that follows is one Toya makes only in his thoughts, after the visitors have left.\",\"1jcsp7g573s\":\"\",\"1ecqom6em34\":\"\",\"ckylz8ax4t\":\"\",\"1fqx6ujvssj\":\"\",\"d6trhgoa1f\":\"\",\"j9q0t6j7ox\":\"\",\"t2uugz1b6r\":\"=The glare: when Shoto Todoroki is in the room the grin goes, and he fixes her with a cold, angry stare, the very look he hates in Endeavor (MHA-02).\",\"ln6tysi3xn\":\"=The grudge: people full of hatred, he holds, are unfit to be heroes. He refuses to count Endeavor as one, because Endeavor met his warm greeting with cold, angry eyes. Since U.A.'s exam for recommended students he refuses Endeavor's daughter Shoto too, who met him in the same way (MHA-02). Toward Shoto his own eyes go just as cold, and he does not see it (MHA-02).\",\"24xj1w9zzlm\":\"=- Remedial course (MHA-13): he greeted the two from U.A.; Bakugo asked whether Camie had been at the exam, and Inasa told him that it had not really been Camie. Set on becoming best friends with Shoto, he asked her favourite food, cold zaru soba; they disagreed on their tastes, and Shoto suggested they not force a friendship. Endeavor sat in the stands cheering loudly for his daughter, and Inasa glared at him and promised himself never to become like him. Gang Orca told the three boys they needed extra guidance and lacked heart, and set the four to win over an unruly class from Masegaki Primary School, who dragged Inasa down and beat him. He asked which of them wanted to be heroes and scooped some of them up, telling them they could not be heroes while they made trouble for their teachers; a child shot back that he was the one making trouble, since he had failed and grown-ups had to hold a remedial course for him. He apologised for talking down from his high horse, forehead to the floor, and later praised Shoto for doing her best when Shoto failed with them too. On Camie's idea the four let the children attack without hitting back, then played with them: he spun children through the air on his wind, and he and Shoto built them a playground of ice. Beating the children, he thought, would only have filled them with hatred, as he had been filled. The four passed. Outside he saw Endeavor talking to Shoto and found no hatred left in his eyes. He punched himself in the face for nerve, went up to the new Number One and told him he would be cheering him on, and Endeavor thanked him.\",\"8zqf55ao2z\":\"=He grew into a candidate for U.A., recommended for it in the same year as Shoto Todoroki, whom he knew for Endeavor's daughter. Walking in to the exam for recommended students, he saw the father's cold eyes in the daughter, and his first attempt to talk to her was ignored (MHA-02). He won the practical exam's marathon by a hair (MHA-02). Impressed by Shoto's power, he tried again to make friends, hoping that it would stop the eyes bothering him, and Shoto brushed him off as her father had (MHA-02). Inasa came out with the top score among the recommended candidates and refused the place (MHA-02).\",\"2duocpw6v5h\":\"=- Shoto Todoroki: Endeavor's youngest daughter. She is at U.A. on a recommendation (MHA-02).\",\"1acffe9q6s1\":\"*\",\"1wodvtvqnt8\":\"=- Katsuki Bakugo, Shoto Todoroki (MHA-11): U.A. examinees who failed the rescue stage, Bakugo for how he treated the people he rescued, Todoroki for her clash with Inasa. Both were sent to the remedial course.\",\"2d4o2sajuwk\":\"\",\"1400q1ixgar\":\"*\",\"gzlzvn046m\":\"=She knows the parts of Inasa’s grievance that Inasa has voiced to her. She is capable of hearing a criticism of her own attitude without treating her family history as public property. As soon as the exam results were out, Inasa bowed his head to the ground and apologized to her. Shoto told him that there was no need, and thanked him for pointing out what she had been missing.\",\"1mut1r4aot7\":\"\",\"1at7jvcv8x9\":\"=- Endeavor's agency (MHA-18): reading Destro's book on top of a skyscraper, he spotted Endeavor chasing Starservant, dropped on the three men lying in wait for Endeavor in an alley and took them all out, so fast that Izuku Midoriya and Katsuki Bakugo, who were already charging at them, came too late. He chatted with the two boys, agreed serenely when Bakugo claimed to have been faster, and asked Shoto whether she agreed that her father looked as though he needed help. To Endeavor he spoke warmly of the Liberation Army and of Destro's book, the opposite of what he had said in Kyushu, then gave the three trainees a copy each and flew off.\",\"2f6hfo1cp6x\":\"\",\"4k26b9pabh\":\"=- Shoto Todoroki (MHA-06): Endeavor's youngest daughter, of U.A.'s Class 1-A. Hawks sent her an internship offer after the Sports Festival, partly for the name it would bring the agency. Shoto went to her father's agency (MHA-07).\",\"8cd0906b79\":\"\",\"1lh5j2nf71j\":\"\",\"1tjh6xcbij8\":\"=- Shoto Todoroki: his younger sister, a first-year in U.A.'s Hero Course who lives in the school dormitories. Their father kept them apart as children, and they grew up hardly knowing each other. Since the U.A. Sports Festival Shoto has been visiting their mother.\",\"2fsygka85f2\":\"\",\"f5io0l3m4l\":\"\",\"1n7tdc7jf0c\":\"\",\"hcge1d3to9\":\"=Shoto has told her father she wants to see what he will do as a parent. Having seen him under pressure in Fukuoka gives her a real basis for evaluating the hero. Her memories at home give her a different basis for evaluating the man. Carry Shoto Todoroki=ST05T.\",\"k3lljge9ib\":\"\",\"276zzsdbzyd\":\"=- Shoto Todoroki (MHA-06): Endeavor's youngest daughter, a U.A. first-year. Her first internship, which lasts one week, is at her father's agency.\",\"ha2xhbh5sm\":\"\",\"1m40l37lhe5\":\"\",\"16r0w87qv65\":\"\",\"1plsvxbei07\":\"\",\"couye478hr\":\"\",\"825y0dbzz2\":\"\",\"16n4p0j29sz\":\"\",\"1fosdk3ng82\":\"\",\"24glth4bkoq\":\"\",\"1jgq36f4wt9\":\"\",\"22efyx28zfd\":\"=His messages to Shoto went unanswered. Then Shoto got back to him at last, asking to learn Flashfire Fist, the technique Enji had tried to teach her years ago, and Enji was delighted.\",\"hf6uqc7rf8\":\"\",\"heziccby4s\":\"\",\"1f5gs8h9kti\":\"\",\"f56ycgzy9g\":\"\",\"1l5jnffudu5\":\"\",\"vhqmdverwq\":\"\",\"5t4dmr5wso\":\"\",\"2favq03hlcd\":\"=Rei has written to her daughter about her improving health and what she hopes to do if she can come home. Carry Rei Todoroki=RT02W.\",\"bz8m8x2lqa\":\"\",\"1gi49pcq5wt\":\"\",\"2dv2swjuyiu\":\"\",\"1ar2h4r010n\":\"\",\"1lvhqrnx4nm\":\"\",\"1t5mqvua3vw\":\"\",\"bthfrplimp\":\"\",\"11xcjoo814p\":\"=Family: wife Rei; daughters Fuyumi and Shoto, the youngest; son Natsuo. Toya, the eldest, was lost as a boy in a fire on Sekoto Peak, and the family mourned him. Rei was put in a hospital when Shoto was small, and as the raids open she still lives there. After Jaku she left it and is with her family again (MHA-19). Toya turned out to be alive, as the villain Dabi (MHA-19).\",\"15r9zzzc2tt\":\"=Family: wife Rei; daughters Fuyumi and Shoto, the youngest; son Natsuo. Toya, the eldest, was lost as a boy in a fire on Sekoto Peak, was long mourned as dead, and is the League villain Dabi. Rei was put in a hospital when Shoto was small, and as the raids open she still lives there. After Jaku she left it and is with her family again (MHA-19). Toya turned out to be alive, as the villain Dabi (MHA-19).\",\"zbktpkvdb2\":\"=He expects the practical conclusion to be obvious and can sound impatient when asked to explain it. A useful correction can come in a few clipped words. For years his praise of Shoto carried a painful extra meaning about what Enji thought the girl's success proved.\",\"1cz7ycas789\":\"\",\"1enqtyya8fd\":\"\",\"v6ukf6nt15\":\"\",\"1rc7uwbce1y\":\"\",\"1ovstbhct6v\":\"*\",\"1mqdjw04kua\":\"=He admires that Shoto did not turn her back on her parents, and above all that she stands by the mother who gave her her scar. He is conscious of his own difficult family history and sees the effort Endeavor can still make.\",\"1xh3ewrciwb\":\"=- Regret (MHA-19): seeing Shoto stand by both the parents who hurt her, he thought of how he had left his own behind, and began to regret it.\",\"2dz7xnytax7\":\"=- Endeavor's room (MHA-19): when Rei Todoroki went down on the floor to apologise to him for her son, he told her there was no need. He leaned an elbow on Shoto's shoulder and asked whether Endeavor had given her her scar, and when Rei said she had done it, he called Shoto a class act. He told Endeavor how bad things were, from the Front's remnants to the prison breaks, said fighting was his only choice, and proposed that the top three team up; Endeavor accepted in tears. Then Hawks asked him about One For All.\",\"2l9nlkjjxx\":\"\",\"11l8gujgoc5\":\"\",\"lioe65yjo3\":\"\",\"2ad86y4825l\":\"\",\"2c6crdza448\":\"\",\"agigi5mp5h\":\"\",\"2432c52m9ae\":\"=She knows what leaning on another person can cost someone who was taught to be self-sufficient. When her father fails to answer her, silence is all Shoto can establish for herself. As a child she began with a form of resistance she could measure and refused to fight with her father's fire. The restriction gave a girl who had been denied many choices something that felt entirely hers. She gave that vow up at the Sports Festival and fights with both sides now.\",\"1z7h34fsvsf\":\"*\",\"26xuo1libc2\":\"\",\"1sc3rmid8aj\":\"*\",\"dmo4b0dvct\":\"=- Endeavor (MHA-20): he admitted before the cameras that what Toya said about the family was true, and went on working as a hero. With Hawks and Best Jeanist he backed Izuku's search from a distance and left Shoto's messages unanswered. When Class A faced him in the principal's office, Shoto asked him why he had ignored her, whether he had forgotten their promise to stop Toya together, and whether he was letting Izuku and All Might work by themselves. It was Bakugo who told him that those two must not be left alone together.\",\"1u1oynux6l4\":\"=- Yuga Aoyama (MHA-22): a classmate, found out as the one All For One made to pass him word from inside U.A. Shoto was as shocked as the rest of the class, and it was she who told the principal that they were not leaving until they had answers. She stands with the class in holding that Aoyama can make up for it by helping them against All For One.\",\"13axc6bjcff\":\"=- Toya (MHA-22): in the last days before the final war Shoto admitted to Bakugo and Iida that she knew nothing about her brother, neither what he liked nor what he disliked, not even his favourite food. Bakugo offered piping hot udon as a guess. If so, Shoto answered, she would not mind taking Toya out to eat some time and talking.\",\"khuj6tn743\":\"=- Endeavor (MHA-22): the two of them were to stop Toya together. Shortly before the final war Shoto changed the plan. She is to face Toya herself, so that their father, the one hero strong enough to meet All For One head on, is not drawn off by his son.\",\"19tw8kvgns7\":\"\",\"1qpjyghfs1j\":\"=- At Toya's bedside (MHA-23): days after the war she goes with the family to Central Hospital, where Toya lies sealed in a life-support unit, dying slowly and able to speak for a few minutes a day. Toya mocks them and himself, calls their father a coward and tells him that it is too late to play nice; told that they will keep coming all the same, he goes quiet. Before they leave Shoto asks him what his favourite food is. Soba, Toya says, and Shoto tells him that it is her own favourite too. Only when they have gone does Toya weep. He thinks of their fight and is sorry for what he did to Shoto, but he does not say it aloud, and nobody hears it.\",\"22738jrsets\":\"=At Central Hospital she thought over how strong Toya's fire was and what fed it, and knew it for her own old hatred of their father. She decided that stopping Toya was hers to do and not Endeavor's. Then her mother, Fuyumi and Natsuo came. Shoto opened Endeavor's door, saw her father in tears and, shaken at the sight, shut it again; then she went in with Fuyumi and Natsuo, and their mother came in after them. When her parents had gone back over everything that made Dabi, she told her father that she had understood she could not do it alone, and offered him her hand.\",\"2f96eouhu9m\":\"=- Before the battle (MHA-22): to face Toya herself and leave their father free for All For One. And, some day, to sit down to a meal with her brother and talk.\",\"rmsw8cu2jr\":\"\",\"12a9aol3sk3\":\"\",\"jubfmm1ymx\":\"\",\"xr63qi4b8x\":\"\",\"1pf09i2bqz\":\"=On the first day she came first in Aizawa's Quirk test. In the vote for class representative she came second to Izuku, who then handed the post to Iida, and she became vice-representative. At the U.S.J. she sheltered herself and Jiro under an insulating sheet while Kaminari's discharge felled the villains round them. At the Sports Festival she won the cavalry battle on Shoto's team, feeling she had only followed her orders; Tokoyami put her out of the ring in the first round of the tournament, and an internship with Uwabami spent on photo shoots and a hairspray commercial deepened her doubt. In the final exam, paired with Shoto, she ran when her plan failed and then turned back, and her own plan beat Aizawa. At the forest camp a Nomu wounded her head, and the tracker she made, which Yosetsu Awase welded to it, led the heroes to the League's Nomu warehouse. She went to Kamino with Kirishima, Shoto, Izuku and Iida to bring Bakugo back without a fight. In the licence exam the huge amplifier she made for Jiro's jacks knocked out Seiai Academy's examinees, she held their strategist Saiko Intelli handcuffed to her until her friends broke in, and passed with 94 points. She played keyboard in Jiro's band at the school festival, and lost to Kendo's team in the joint training with Class 1-B after firing the Lucky Bag over a wall of letters to her own.\",\"21gnj0rvbei\":\"\",\"28jwv95mw51\":\"\",\"z04kg4s1vb\":\"\",\"1ibk8u999xg\":\"\",\"nxix30rp36\":\"\",\"ur54zfuhsr\":\"\",\"1oi4zuica7b\":\"\",\"26rhbr8eakz\":\"\",\"28kqsvk2rpj\":\"\",\"8poc04x2a7\":\"\",\"u7ngspy8vg\":\"\",\"22e9jx5rifz\":\"=Shoto has asked why he never came home if he was alive all this time. Toya has agreed to tell her how he survived and how he became Dabi. His sister’s decision to face him gives him an audience for an account he insists on telling himself.\",\"1gtsjiw1vax\":\"\",\"wadjbhw5cw\":\"\",\"1ukkjzm1nhe\":\"\",\"1wvx0ytxm4y\":\"\",\"27fonie5hh6\":\"\",\"1me454h0rg9\":\"\",\"1xv9j9of9f9\":\"\",\"2evtfz2xh31\":\"\",\"28ddhymg1n6\":\"\",\"bz26hra2c4\":\"*\",\"1aewcoonaik\":\"\",\"97wubljhsu\":\"\",\"107lvyvofhe\":\"\",\"1wi3yeeobaj\":\"\",\"1o5ulc2ty1w\":\"\",\"cw8wlntsok\":\"\",\"1szdg7gp0sv\":\"\",\"ts84xuukoi\":\"\",\"1r5ny8amzux\":\"\",\"7xcvjf3n67\":\"\",\"hbaolu8ibp\":\"=- Shiketsu and the Todorokis (MHA-14): Seiji takes school decorum seriously. Inasa takes giving a person his full attention just as seriously, which can make an apology painfully conspicuous. With Camie he is much more likely to engage with what she means than to stop and correct how she phrased it. Shoto and Endeavor are two different people whose expressions Inasa once struggled to distinguish. What he says to one should follow the last encounter he actually had with them.\",\"1z3aeeu7xlh\":\"\",\"l1baq8w6zr\":\"\",\"ru0aye5h4q\":\"=- Remedial course (MHA-14): Gang Orca set Inasa, Shoto, Katsuki Bakugo and Camie to win over an unruly class from Masegaki Primary School. The children dragged Inasa down and beat him. When he told them that heroes do not make trouble for their teachers, one of them answered that he was the one making trouble, because grown-ups had to hold a remedial course for him; he apologised to them for talking down from his high horse. On Camie's idea the four let the children attack without hitting back, then played with them: he spun children through the air on his wind, and he and Shoto built them a playground of ice. Afterwards, seeing no hatred left in Endeavor's eyes as he talked to his daughter, Inasa punched himself in the face for nerve, went up to the new Number One and told him he would be cheering him on.\",\"15622h52jmr\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor; mother Rei; an elder brother, set aside when his own fire proved too much for his body; younger brother Natsuo and younger sister Shoto. The elder brother was lost as a boy in a fire on Sekoto Peak, and the family put up an altar for him (MHA-VIG-FB-02).\",\"2bygu1mpicu\":\"=Family: father Enji Todoroki, the Flame Hero Endeavor; mother Rei; an elder brother, set aside when his own fire proved too much for his body; younger brother Natsuo and younger sister Shoto. The elder brother was lost as a boy in a fire on Sekoto Peak and long mourned as dead (MHA-VIG-FB-02). The family has since learned that he survived and is the League villain Dabi (MHA-05).\",\"1ozzlu0dhrl\":\"\",\"52282mhy4c\":\"=- Guilt (MHA-VIG-FB-02): the feeling that she could do nothing for Shoto when she was small has never left her.\",\"1n4ma6k8dq9\":\"\",\"qpha6kpkcv\":\"=- Rei Todoroki (MHA-VIG-FB-02): her mother, sent to a hospital after she scalded Shoto's face when she was small. Fuyumi has visited her there ever since.\",\"137wuf28vii\":\"\",\"nc8aut4iki\":\"\",\"2yq9fev3ft\":\"=- Shoto Todoroki (MHA-VIG-FB-02): kept from her as a child; she saw what their father did to her and could not make herself step in.\",\"1fxrnc4gm15\":\"=- After Kamino (MHA-10): Shoto, gone to see their mother again as far as she knew, left her messages unanswered and came home late. In truth she had been at Kamino with the classmates who went for Bakugo. She told her she had been worried and scolded her for going out when things were so dangerous, then told her nervously that the crashes from the training room were their father, at it since he got home.\",\"1ge5uuepgiq\":\"=Once Shoto was born with both powers, their father kept the other children away from her and left them to their mother and hired carers. From the time her training began their mother had to spend her time shielding her, and less of it with the rest (MHA-VIG-FB-02).\",\"2gqa6x57r\":\"\",\"2eem9sssaoi\":\"\",\"n7u711e7wv\":\"\",\"fhemso4e3n\":\"\",\"1uz95mqt0p\":\"\",\"1nfj8qpg7p1\":\"=- Shoto Todoroki: his younger sister, born with both fire and ice, trained from early childhood and kept apart from the other three. Natsuo grew up hardly knowing her.\",\"xkw4mg4b4x\":\"\",\"8idv6iyfdt\":\"\",\"15esb1c6b11\":\"\",\"1lxyweqd7hq\":\"\",\"1x4zxcev69\":\"\",\"1ngywzdy54q\":\"\",\"w1r7nd8ck7\":\"=She went into hospital when Shoto was small, after scalding her in a breakdown, and has spent years there in treatment.\",\"24azbjo1snm\":\"\",\"29i48nk8ssx\":\"\",\"257bm061hdm\":\"\",\"1ayeq9rn61p\":\"*\",\"1r72lik53s\":\"=- Central Hospital (MHA-19): with Fuyumi and Natsuo she went to Central Hospital, where Enji and Shoto were being treated. Reporters crowded them at the door with questions about Endeavor and Dabi, and they walked past without a word. They found Shoto among classmates, unable to speak for her burns, and she was surprised to see her at the back. Shoto, Fuyumi and Natsuo went in to Enji first and found him in tears, and he began to apologise to them. When he spoke of the pain in his heart she came in and cut him short to ask what pain he meant, and told him the rest of them had carried those regrets far longer than he had. Startled, he asked why she was there. She said she had come to talk about their family and about Toya, the flower he had once given her in her hand, held upside down. As they went back over how Toya was lost, she told Enji he could not claim to hurt more than anyone, and that he was not the only one who had failed to see their son. She asked him why he never went to Sekoto Peak; he said he had not known what to say to the boy, and she said that she had not known either. She told him the burden was not his alone, that even with his heart breaking they would make him stand, and that he had no choice but to fight Toya. Stunned, he asked whether she was truly his wife. She said Shoto had suffered more than any of them and had every right to hate her, yet still called her Mom, had made friends at U.A. and was doing all she could to save them: she was the family's hero.\",\"1haup2e6ds0\":\"\",\"10dj9fh5sh0\":\"\",\"25mdj7lgzlr\":\"\",\"1sit47dyhu\":\"\",\"oupswr7hgi\":\"\",\"125z3hw2v76\":\"\",\"wy68l1g4ka\":\"\",\"69z5s7jasy\":\"\",\"1lnc8zsyzjp\":\"\",\"1lvmpzbo5dw\":\"\",\"1lv4zehp61d\":\"\",\"a0dizaozda\":\"\",\"1syq3owgwiy\":\"=Remorse: it is there, and it is for Shoto. He sees now that the two of them were alike, and that he drove his sister off when he might have had her at his side. He is sorry, and tells Shoto so only in his thoughts and in tears, when the family has left the room. To his father he has not said it.\",\"110zofn0a3u\":\"\",\"1y779j4fiue\":\"\",\"sr668cgxiy\":\"\",\"oby7ckwhbp\":\"\",\"vzl6cil257\":\"=- Shoto Todoroki: at Kamino Toya told her the two of them would never stand together, and Shoto refused to accept it. Shoto stopped him at Gunga and comes to see him. She is the one person Toya is sorry for having hurt, but Toya tells her so only in his thoughts, in tears, once the family has left the room, and Shoto does not hear it.\",\"15283klggfv\":\"\",\"ap6ftwvgyv\":\"\",\"27snuex47qj\":\"\",\"2dsibpyxkus\":\"\",\"lcokmd4slu\":\"=Family: Youngest child of Enji and Rei Todoroki; younger sister of Toya, Fuyumi and Natsuo. Enji was the Flame Hero Endeavor and has been retired since the final war, in which he lost his right arm. Toya, who had become the villain Dabi, died in the years after that war. The family's history has been publicly known since Toya's broadcast.\",\"78l14bckr1\":\"=Family: Youngest child of Enji and Rei Todoroki; younger sister of Toya, Fuyumi and Natsuo. Enji was the Flame Hero Endeavor and has been retired since the final war. Toya, who had become the villain Dabi, died in the years after that war. The family's history has been publicly known since Toya's broadcast.\",\"2ao91jt84eo\":\"=Responsibility without inherited guilt: She was able to care about Toya and still oppose Dabi's lethal actions. Being the favored Quirk combination does not make her the cause of her brother's upbringing or crimes. Her task was to protect people and choose how she would meet her brother, not submit to punishment for having existed. Toya has died since, and Shoto prays at his altar.\",\"s3igiwbgvj\":\"=Later losses: Toya lived on for a time after the final war in a life-support unit, able to speak for only a few minutes a day, and Shoto visited him there with the family. He has died since, before MHA-24, and Shoto goes to his altar to pray. This does not make the postwar hospital visits conversations with someone already dead, nor did a terminal prognosis supply an exact date Shoto could have predicted.\",\"kdrcxkywo7\":\"*\",\"1xfj1qe3r6h\":\"*\",\"13t1f3ic3un\":\"*\",\"2e7txq4qcew\":\"\",\"2c22xukpibq\":\"\",\"1lw2o6ux0r7\":\"0\",\"71vaqnkcyy\":\"=The maximum-speed Final War transport is exceptional. Shoto's ice, which cuts the drag of the air, and her fire, which lessens the friction, help make the route possible, and the cost to Tenya's engines and equipment is part of the feat. It is not his effortless school commute or proof that he can reproduce the same result alone in every later scene. Actual assistance, preparation, distance and bodily condition must be present.\",\"10xdxdirnzr\":\"\",\"wkin7cjqka\":\"\",\"1i7flty3zgw\":\"\",\"1amrmine29i\":\"\",\"23fxhi7v4c8\":\"\",\"1tqr7pkl1q4\":\"\",\"250xvrf2bsa\":\"\",\"2fl9hd069nw\":\"\",\"1bxsk4vahq7\":\"\",\"14q0y0u0r4m\":\"\",\"26pzdtowsa1\":\"\",\"19502rmnoet\":\"\",\"tw1gzhtmoj\":\"\",\"dfbq706j61\":\"\",\"1p1zz1przqa\":\"\",\"1j7bm3egils\":\"\",\"1pfb6vfuuwn\":\"\",\"ebvhus43z8\":\"=Shoto Todoroki: Connected to Inasa's conflict and later cooperation. Nagamasa can see the consequences of their behavior while remaining outside private family knowledge. After Dabi's broadcast the whole country knows that Dabi is Toya, Endeavor's eldest son, and how Endeavor treated his family, so Nagamasa can know that much too (MHA-19). He does not need to choose one student as entirely right in order to want both to act usefully.\",\"2gc1mg2lcjb\":\"\",\"yf9seo4on6\":\"\",\"1pzyqkewaar\":\"\",\"1o2mpbo9nlq\":\"\",\"1ekllbphz4j\":\"\",\"lsuctu57o3\":\"\",\"22kbpmcungq\":\"\",\"1akcc0pwdld\":\"\",\"1j9r6xhrvv6\":\"\",\"2cfk3vtcg2k\":\"\",\"bb6vzshbyk\":\"\",\"1o878engb5l\":\"\",\"1lhqezjpf67\":\"\",\"14p3mpsbm53\":\"\",\"25g7jut0j8m\":\"\",\"1mfcqbnhqcc\":\"\",\"bdpt9p7als\":\"\",\"fa8msxb2qh\":\"=She lived in a hospital for about ten years and has long since left it. When Shoto came to see her there after years apart, one glance at the older girl brought the past into the room, and it was for her to decide what to say. What she answered her then stays between the two of them unless she chooses to share it.\",\"1ftlvp6ua96\":\"=Shoto remembers from her childhood a mother who could sit beside her watching a hero on the screen and give her permission to think about what she wanted to become. The memory can mean more to her than any spectator could gather from a burst of flame. It is no evidence for where Rei is today or what she has heard.\",\"2ts4d959du\":\"\",\"1hwsrspdkcv\":\"\",\"12kcptcjsrv\":\"\",\"zi6pyzuqq1\":\"\",\"kglepdnh47\":\"\",\"34vci11b87\":\"\",\"s8js2t0pwq\":\"*\",\"16bc4mpzmht\":\"*\",\"1at3iblno3m\":\"0,1,2,4\",\"16dvcfsrsc6\":\"*\",\"2br0i3p4seu\":\"=As a small girl, before her mother is put in the hospital, she watches All Might on television with her and wants to be a hero like that. She tells her she is free to become who she wants to be.\",\"1yqtinpgg2s\":\"=- Fuyumi and Natsuo: as a small girl she sees them playing in the garden and is not allowed to join them.\",\"i3tzfbqpob\":\"\",\"1gwio5t6rla\":\"\",\"1r061kogewx\":\"\",\"c9dpjmx0vh\":\"\",\"325xj9dhkh\":\"\",\"hdd7lxhmgn\":\"\",\"2abpcv9udg4\":\"=- Shoto: the youngest, born a few years after Natsuo. Soon after her birth their father forbids her to go near her.\",\"dwj0yhfkbv\":\"\",\"1cek92xdstg\":\"*\",\"8etkejc08y\":\"=- Toya, Fuyumi, Natsuo: she sees them play from a window. She would like to join in. Not long after the day in the kitchen Toya is lost in a fire on Sekoto Peak, and the family mourns him as dead.\",\"18vx3hsguzk\":\"\",\"n9z3fm7jvw\":\"\",\"1s0ds621i3p\":\"\",\"1e0qtl7rfri\":\"\",\"1xqrmtwqu8d\":\"\",\"l4v4cfql1p\":\"\",\"foe2te9em4\":\"=Pleased with his new speed and strict about what it did not do. He thinks he was too slow for someone as flexible as Honenuki. Todoroki answered that the slow one had been Todoroki, not Tenya, and from her that means a great deal.\",\"5dzwtw8l85\":\"\",\"27i9pd77p21\":\"\",\"ewqjlkr57m\":\"\",\"skikz7azr7\":\"\",\"88wjp9p70j\":\"\",\"qyhzo7mo7s\":\"\",\"g2rjb6ix96\":\"\",\"tt12rqc032\":\"\",\"1m1ph75cmps\":\"\",\"4zqgth8svc\":\"\",\"19jiv5vw1r\":\"\",\"6oy054wa59\":\"\",\"k71e0ttyi8\":\"\",\"vhzlrfxjzo\":\"\",\"1oulk2v8o8b\":\"\",\"coqyumchr6\":\"\",\"l1eve090z2\":\"\",\"22qoggw7dvy\":\"\",\"2bmyezjhda3\":\"\",\"1bwhwtl9c96\":\"\",\"12wgeijzr7k\":\"\",\"4thn8vwrzp\":\"=The class has paid for an armoured suit for Izuku together. He is not to hear of it before All Might hands it to him; by the evening when the old class celebrates Todoroki he has it, and he uses it on his days off from teaching. Eri's band plays in the street. Gang Orca, who taught her to search, is number twenty-one now.\",\"1hanto9ssat\":\"\",\"26bd7hgnyp2\":\"\",\"21jxh1yra5\":\"\",\"t6hwa73dck\":\"\",\"bks9inyxvr\":\"\",\"g3jejor6lz\":\"\",\"pk1ofjqzok\":\"\",\"28j92rqhfyz\":\"\",\"17hapjsljef\":\"\",\"2gbus7xgzml\":\"\",\"2d8n1t6qgj8\":\"\",\"18rz5769462\":\"\",\"1y8x3v7dw5h\":\"\",\"g1hrthfj7w\":\"\",\"108nm4cyy8q\":\"=Fuyumi teaches at an elementary school and lives in the big family house with her father and Shoto. All the cooking is hers, ever since the housekeeper hurt her back and retired. Shoto starts in U.A.'s Hero Course this spring; the parents' meetings and the rest of what a parent does for her fall to her, because their father thinks such things beneath him. Natsuo leaves for university this same spring, and from then on he seldom comes. She visits their mother in hospital by herself or with Natsuo and brings her clean clothes.\",\"uym0lz1w0x\":\"=Shoto has not seen their mother since she was small. How she came by the scar, and why their mother is in hospital, stays inside the family. The family believes the eldest brother dead, and she prays at his altar. She has met nobody from Shoto's class.\",\"1nyhqj17z86\":\"=From their mother and from Shoto she knows that the two talk. Shoto has not forgiven their father; she chose his agency to learn. If there is a fight in Hosu, what she knows of it, that week and afterwards, is what the news tells.\",\"26vuwj4my6k\":\"=## Fuyumi Todoroki — FU09 — She does not answer her messages\",\"15gjl9ll8nz\":\"\",\"fvxm56nzp0\":\"\",\"gs13ln10l5\":\"0,1\",\"14g634x1vok\":\"=Her father plans a new house in a better place, where she and Natsuo can welcome their mother home; he means to stay in the old one by himself. Her mother's discharge is close. Natsuo was seized by a villain this winter, and Shoto and her friends got him back. That there is a raid today, and that Shoto is near it, she has not been told. Her eldest brother she has believed dead for years, and she has no reason to think otherwise.\",\"226liwo80sh\":\"=Shoto is a pro hero, and people think of her less and less as Endeavor's daughter. Natsuo lives his life away from their father. Their father walks with a stick and has long retired from hero work.\",\"22yiiqkirov\":\"=Fuyumi teaches at an elementary school and looks after Shoto and the house. Shoto is starting at U.A., her father's old wish for her. Her eldest son she believes dead; the news of it, soon after she came here, set her back badly. She has not seen Enji since she was brought in and is afraid to.\",\"1x7s2bqjy3f\":\"=Rei's days on the ward go on as always while U.A. gets ready for its Sports Festival and holds it. On the day after the festival, an ordinary day off for everybody else, she is at her window, looking out. If the door opens and Shoto comes in, nobody has told her that she would: she was a small child when she last saw her, and she comes by herself.\",\"1ma85d2etoh\":\"=If it is New Year's Eve, Shoto comes to see her, and there is time for the two of them to eat together in the hospital cafeteria, which they have not done for a very long time. From January on that lunch lies behind them, and both were glad of it. For the winter she works at her father's agency, and she writes to her.\",\"wbr4zrhvva\":\"\",\"17flomry7ep\":\"0,1\",\"13qdlujuxms\":\"\",\"1ng3bnprjzm\":\"\",\"93uer2uu6\":\"=Everyone has heard Dabi's broadcast, and Dabi is the brother of the Todoroki who carried Kosei on her back during the attack on the camp. What Midoriya wrote to his own class, and what Class 1-A keeps to itself in these weeks, Class 1-B has not been told. If Star and Stripe has fought Shigaraki, he knows that it cost her life and has won them about a week. When the postings are given out, his is the stadium at Takoba.\",\"yclsiropj6\":\"\",\"1t2v595b000\":\"\",\"116rjc7j2ks\":\"\",\"ik0xd268yg\":\"\",\"iqsamcl1d4\":\"=In the week of the internships after the Sports Festival Endeavor has his daughter Shoto with him and takes her to Hosu to look for the Hero Killer. Sidekicks go along, Kido and Onima among them. The other calls do not stop for that. When the week is over the girl goes back to school, and it is an ordinary summer at the office.\",\"184v4vhwa9b\":\"=The chief has a long scar down the left side of his face. At first he keeps looking at his telephone, because his daughter reads his messages and does not answer, and Kido has begun to worry about him. Once the two first-year hero classes have held their joint training, Shoto writes back and asks to be taught Flashfire Fist, and the chief is delighted. Where the League is nobody knows. If a town called Deika is wrecked in December, she knows what is broadcast about it.\",\"2gjbeknyi2i\":\"\",\"1d1ldhkbau8\":\"=The American hero is dead, no other country will send anyone, and Shigaraki needs about a week to recover. Moe goes on catching escaped prisoners with those who are left. Then Hawks and Ragdoll bring Endeavor and Best Jeanist the plan, and she learns her part in it: the villains are to be lured out, split up and fought far from one another. She, Kido and Onima are to stand by Shoto against her brother Dabi.\",\"1njxtjzxxhe\":\"=Toya Todoroki has died; his father went to see him every day until then. Enji walks with a stick. The three students of that winter are grown up: Shoto and Bakugo are pro heroes, and Izuku teaches at U.A.\",\"1ftqzng61op\":\"=Toya Todoroki has died; his father went to see him every day until then. Enji walks with a stick. The three students of that winter are grown up, and all three are pro heroes.\",\"1fuckhzoinx\":\"\",\"240zecv4n3w\":\"\",\"28n7xavaoee\":\"=Their father has always meant Shoto for U.A.'s Hero Course. Natsuo hardly knows Shoto: as children they were kept apart, and he could not say what Shoto likes to eat. Shoto has not visited their mother for about ten years. The family believes the eldest brother dead, and Natsuo holds their father to blame. Shoto is a first-year at U.A. now (MHA-02).\",\"25y00rcaioe\":\"=Their father has always meant Shoto for U.A.'s Hero Course. Natsuo hardly knows Shoto: as children they were kept apart, and he could not say what Shoto likes to eat. Shoto has not visited their mother for about ten years. The family has long believed the eldest brother dead, and Natsuo holds their father to blame. Soon after the Sports Festival he learns with them that Toya is alive and is the villain Dabi (MHA-05). Shoto is a first-year at U.A. now (MHA-02).\",\"l948p6guxz\":\"=For her internship week (MHA-06) Shoto goes to their father's agency. What happens to her in Hosu or at the camp Natsuo knows from the news and from Fuyumi. If All Might fights his last fight at Kamino, their father comes after him, and nobody in the family needs to be told what he has given for that place.\",\"1ijzcrnfgly\":\"\",\"zwvhgqnjuu\":\"\",\"rjc9q0i2e1\":\"\",\"2az8lb9ychw\":\"\",\"1hlfatroddx\":\"\",\"23kqkuy0ssm\":\"\",\"630ghs6g75\":\"\",\"2ejsubvtaie\":\"\",\"29yo0vyriky\":\"\",\"7thh4mjchf\":\"\",\"14zfljyqjjl\":\"\",\"1thuoclf77o\":\"\",\"1qzinowzhtw\":\"\",\"1vxxiu50t5q\":\"\",\"2bv4eqzuj8v\":\"\",\"iharjanbqm\":\"\",\"288e973s64b\":\"=- Shoto Todoroki: she met her as an intern and told her that being the boss's daughter would buy her nothing. In the final war she, Kido and Onima shielded her from Dabi's fire with their own bodies while she got her attack ready. She said she was sorry; she told her not to waste her energy. Now she is a pro hero who has gone independent, and she has an agency of her own.\",\"1qacvsnsub1\":\"\",\"uursg2y260\":\"=Shoto is Endeavor’s youngest daughter and a student of U.A. in Class 1-A, from June on Class 2-A. The family’s own conversations stay with those who heard them.\",\"1ndw489fr6l\":\"=- Endeavor: he admitted before the cameras that what Toya said about the family was true, and went on working as a hero. With Hawks and Best Jeanist he backed Izuku's search from a distance and left Shoto's messages unanswered. When Class A faced him in the principal's office, Shoto asked him why he had ignored her, whether he had forgotten their promise to stop Toya together, and whether he was letting Izuku and All Might work by themselves. It was Bakugo who told him that those two must not be left alone together.\",\"29k6w9e8lsv\":\"=- At Toya's bedside: she goes with the family to Central Hospital, where Toya lies sealed in a life-support unit, dying slowly and able to speak for a few minutes a day. Toya mocks them and himself, calls their father a coward and tells him that it is too late to play nice; told that they will keep coming all the same, he goes quiet. Before they leave Shoto asks him what his favourite food is. Soba, Toya says, and Shoto tells him that it is her own favourite too. Only when they have gone does Toya weep. He thinks of their fight and is sorry for what he did to Shoto, but he does not say it aloud, and nobody hears it.\",\"23hdqlft0l4\":\"=Rei, Fuyumi, Natsuo and Toya were then taken away to be treated. Shoto and her father went on through warp gates to the last battle and struck All For One, who had taken over Shigaraki's body, together with Flashfire Fist. Sero pulled them clear with his tape.\",\"ent90r3j59\":\"\",\"156d0tegzjk\":\"\",\"2a8cuy7sgv\":\"\",\"81g2v7iqa8\":\"\",\"bdnu5nmr2c\":\"\",\"22t00bu1tn8\":\"\",\"e21f0nprvn\":\"\",\"ow5d3443tc\":\"\",\"t0t310u15r\":\"\",\"9oybey7vaf\":\"\",\"ggp9by6x3a\":\"=The final war: he was sent to Takoba National Stadium with Sero and Ojiro, where Thirteen, Ryukyu and Kosei Tsuburaba of Class 1-B fought beside them. When word came that Shoto had beaten Dabi, Rikido told Ojiro they would have to throw her a celebration afterwards, and Ojiro said he was not surprised. The stadium's other villains went down, but the Tartarus escapee Gashly Eijiju, reading a book under an umbrella, swamped the heroes with hordes of puppets shaped like infants, until reinforcements gathered by Aizawa came through the warp gate of Kurogiri, whom he had won over, and finished Gashly. Aizawa took Rikido, Sero and Ojiro on to Mount Fuji. There Izuku had lost both arms, and All For One, in Shigaraki's body, stood over him. As Sero's tape held the villain back from behind, Rikido and Ojiro smashed him away from Izuku with Sugar Knuckle and Tornado Tail Dance together. When All For One then sent spikes and black lightning at Izuku, Rikido and other students of both classes threw themselves in the way. Ojiro told Izuku to save his strength, and Rikido told him that only his strength could deal with the villain, so to let them take the hits. They held until Izuku got to him and struck him through the chest.\",\"n6lwtgsqvp\":\"\",\"1x15jvf4o63\":\"\",\"23x13gxqn5\":\"\",\"eutwcxghno\":\"\",\"dg0jxm1rfj\":\"\",\"ugfwb9wx6v\":\"\",\"u32ekimhjs\":\"=- After Kamino: Shoto, gone to see their mother again as far as she knew, left her messages unanswered and came home late. In truth she had been at Kamino with the classmates who went for Bakugo. She told her she had been worried and scolded her for going out when things were so dangerous, then told her nervously that the crashes from the training room were their father, at it since he got home.\",\"yvibee12zd\":\"\",\"1jysdv7j8lo\":\"\",\"12m7twsj37j\":\"\",\"20dirarqpkg\":\"\",\"5gc8gr2gj6\":\"\",\"qakdao5rhp\":\"\",\"16jpkk6dcsw\":\"=- Shoto Todoroki: her youngest, a U.A. student, in Class 1-A until June and in Class 2-A from then on, hero name Shoto. After the Sports Festival she began to visit her in hospital. The burn scar around her left eye is from her.\",\"gctunoppf3\":\"=- Central Hospital after the raids: with Fuyumi and Natsuo she went there to Enji and Shoto, who were being treated. Reporters crowded them at the door with questions about Endeavor and Dabi, and they walked past without a word. They found Shoto among classmates, unable to speak for her burns, and she was surprised to see her at the back. Shoto, Fuyumi and Natsuo went in to Enji first and found him in tears, and he began to apologise to them. When he spoke of the pain in his heart she came in and cut him short to ask what pain he meant, and told him the rest of them had carried those regrets far longer than he had. Startled, he asked why she was there. She said she had come to talk about their family and about Toya, the flower he had once given her in her hand, held upside down. As they went back over how Toya was lost, she told Enji he could not claim to hurt more than anyone, and that he was not the only one who had failed to see their son. She asked him why he never went to Sekoto Peak; he said he had not known what to say to the boy, and she said that she had not known either. She told him the burden was not his alone, that even with his heart breaking they would make him stand, and that he had no choice but to fight Toya. Stunned, he asked whether she was truly his wife. She said Shoto had suffered more than any of them and had every right to hate her, yet still called her Mom, had made friends at U.A. and was doing all she could to save them: she was the family's hero.\",\"1qyy634l340\":\"\",\"15i0jnynjp1\":\"\",\"1a97c9ckxv7\":\"\",\"kwfq93glf2\":\"\",\"26qlo0yctfg\":\"\",\"1og5uc9mk4w\":\"\",\"1wfxx8g1c69\":\"\",\"fw7u5ql76a\":\"=- Remedial course: Gang Orca set Inasa, Shoto, Katsuki Bakugo and Camie to win over an unruly class from Masegaki Primary School. The children dragged Inasa down and beat him. When he told them that heroes do not make trouble for their teachers, one of them answered that he was the one making trouble, because grown-ups had to hold a remedial course for him; he apologised to them for talking down from his high horse. On Camie's idea the four let the children attack without hitting back, then played with them: he spun children through the air on his wind, and he and Shoto built them a playground of ice. Afterwards, seeing no hatred left in Endeavor's eyes as he talked to his daughter, Inasa punched himself in the face for nerve, went up to the new Number One and told him he would be cheering him on.\",\"8hiqfx6jg3\":\"=In the week of the internships after the Sports Festival Endeavor has his daughter Shoto with him and takes her to Hosu to look for the Hero Killer. Kido and Onima are there. If Nomu break loose in the city and one of them is beaten, Endeavor leaves it to the two of them: they stay with it until the police take it away. After that week Shoto is back at school, and the ordinary calls fill the summer.\",\"10qkx9ra2o7\":\"\",\"lge1o2bso5\":\"\",\"for04gvytn\":\"\",\"1m0k9mtkn6b\":\"=First comes Aizawa's special class: she and five others have to capture the villain in a jewellery shop with hostages inside, and she calls in to the man to draw his attention. After it comes I-Island. Endeavor was invited to the I-Expo, and Shoto is there to represent him. In the evening there is a reception in the central tower.\",\"jg6q11ksqq\":\"=Her father sends her many messages, and she mostly reads them without answering. To learn Flashfire Fist she wrote back to him herself. About Izuku's black tendrils she asked Izuku whether he too has two powers in one; Izuku told her they are only an extension of his one Quirk, and Shoto believed him. More she does not know.\",\"1tdyu5z8dsk\":\"\",\"qo1l8s6orf\":\"=What the cargo is he has not been told, nor who gave the tip. He knows Dabi as a League villain with blue fire who mocked him in Kyushu. Shoto is on the island with her class. She reads her father's messages and mostly leaves them unanswered; she did write back to ask about Flashfire Fist.\",\"2ah212az5x1\":\"=At home he trains his youngest daughter Shoto for the day she will pass All Might. His wife is in hospital, his eldest son he believes dead. Who is spreading the drug he does not know. If All Might sends a message instead of coming himself, he takes it as a slight.\",\"1l8a105h4ia\":\"\",\"23k9cgjv4di\":\"\",\"184yk6cakgh\":\"\",\"zn0ukfolgv\":\"\",\"1kazdbguald\":\"\",\"tv27rfznb\":\"\",\"24h8ulrunki\":\"\",\"nud8ff9h57\":\"=- **Burns:** fire Quirks burn victims and sometimes their users. Dabi's body is covered in scarred, stapled skin, and his flames keep damaging him. Endeavor's heat builds up inside him and limits how long he can fight. Shoto's facial scar is a scald from boiling water, not her Quirk. Smoke and heat injure people who never touch a flame.\",\"14f8qotpphr\":\"\",\"jcquzxlf1i\":\"0\",\"1ckrqvx35lm\":\"=- **Domestic abuse:** Endeavor's household: Rei's breakdown, Shoto's years of rejecting her left side (MHA-VIG-00).\",\"7uoadln0so\":\"\",\"1pkgn2fw84m\":\"\",\"1mqqao7hc5b\":\"=- Todoroki has so far used her left at the festival only to thaw Sero, apart from flames that flared up on her left arm against her will when Midoriya charged at her in the cavalry battle. Using it to fight is a choice she has not made yet.\",\"o99534zbgc\":\"=- Shoto Todoroki has fought the whole tournament with ice alone. Midoriya, breaking one finger after another to shatter it, shouts at her that the fire is her own power and not her father's.\",\"14ic35ahun6\":\"=- Flame bursts from Todoroki's left side, and the heat reaches the front rows. In the cavalry battle her left arm had flared up for a moment against her will. This is the first time the stadium sees her fight with the fire on purpose.\",\"1m52vq7mel7\":\"\",\"28ln4j26p8o\":\"\",\"28ez2mwbi83\":\"\",\"11js9z18pjh\":\"=Pony can keep three people suspended while watching the students still on the ground herself. Two of them are her own teammates. Shoto is the only opponent among them, and she has not reached a team prison.\",\"1hwurb21vgr\":\"\",\"1q5gpufnh0l\":\"=Burnin is especially easy to identify by her hair, voice and direct manner. She and the other Flaming Sidekickers already have jobs of their own. One can welcome an intern, find out what the pupil needs today and still have a district to cover while Endeavor is occupied. Shoto has interned here once before, after the Sports Festival. Her father took her straight out to Hosu that time, so she still has much to learn about the agency’s day-to-day organization. Being the chief’s daughter has taught her very different things from knowing every coworker’s current assignment.\",\"phijbjhdoq\":\"=The broadcast presents Shoto's contribution. Classmates who waited to see both students can laugh that everything with Bakugo in it has been cut. He knows he was interviewed and has his own perfectly audible opinion about the edit. The people who watched the original intervention can still credit both students.\",\"1tuh2dd7a61\":\"=Fuyumi reaches her father at work to ask him to bring Shoto and her two friends home for dinner the following night, before school starts again. Her wish to meet her sister's friends gives the invitation a personal purpose. The call gives Endeavor a request to pass on. There is still room for a boy to have other plans.\",\"2fcju2g722n\":\"\",\"26i4ty7vo91\":\"\",\"2g8wzt54m1k\":\"\",\"me9tgqex3d\":\"\",\"12viebysja9\":\"\",\"jozmswsi2x\":\"\",\"zi9x85rsgf\":\"=Phosphor requires Shoto to coordinate the inherited halves of her body and keep the circulation balanced while she is moving and speaking. It is a practiced personal skill that took her months of training. A photograph of the luminous pattern does not teach it to an ordinary onlooker. Toya is the one exception in the family: he can copy a move from watching it. In the battle at Kamino, just before Shoto's ice closes over him, he takes over Phosphor in his own way, later revives himself and his flames with it and carries the pattern on his chest to Gunga.\",\"izp46ndt3p\":\"=At Takoba National Stadium, Sero, Ojiro and Sato still have a battle of their own to finish when word arrives about Shoto. They can recognize their classmate’s accomplishment and look forward to congratulating her later.\",\"qdyph48jjr\":\"\",\"1s843adfsyl\":\"=Togata sits at the top, having passed Kamui Woods and Mt. Lady. Izuku has no doubt that Shoto will overtake the heroes still placed above her. Shoto's hard work and even treatment of fans earn praise. Aizawa expects Bakugo’s filmed outburst to hurt his standing. Monoma and Honenuki are attracting notice in their own right.\",\"19z8kd83lyj\":\"\",\"150g9lg5uov\":\"\",\"21tduhkk4h6\":\"\",\"1kmvb567xct\":\"\",\"1vpvi9tee8f\":\"=- **Fire and ice users:** Endeavor overheats, Shoto Todoroki overheats or frosts over if she does not balance her two sides, and Dabi, now dead, was burned by his own flames.\",\"19qx4cxqtcc\":\"\",\"1v9ia85mw6b\":\"=  - Since that day the class looks up to the four older students, to Bakugo and Shoto most of all (MHA-13). The school now holds a yearly summer festival in Shoto's honour, and she makes ice castles and slides there for the pupils (MHA-24).\",\"klk834k84h\":\"=- In the internship week he takes Shoto to Hosu to hunt the Hero Killer (MHA-06). Three Nomu attacked the city that night. Endeavor beat one together with Gran Torino and burned another. The Hero Killer killed the third, and his arrest was credited to Endeavor (MHA-07).\",\"21w4jh6uh0y\":\"\",\"1a6n5km7mw0\":\"=- After the final war the family visits the eldest son, who lies in a life support machine under guard (MHA-23). The father has lost his right arm and given up hero work (MHA-23). Natsuo is marrying his girlfriend and wants nothing more to do with his father (MHA-23). Toya has died since, and Shoto prays at the altar she set up for him (MHA-24).\",\"ri5nrf4ms4\":\"\",\"cjb83iagbw\":\"\",\"1fcqmayknum\":\"\",\"1gpaadi93xe\":\"\",\"23ep1zkiy4x\":\"\",\"204fjc8dwjn\":\"=A hospital in Tokyo with long-stay patients. Shoto Todoroki's mother was sent here when she was a small child. She is no longer a patient here (MHA-19).\",\"29g7id6s72k\":\"\",\"phfnm50gi\":\"1\",\"zhegjmaqfi\":\"\",\"ezyado8gns\":\"\",\"119b5mtsj4v\":\"\",\"1lle3heddzi\":\"\",\"h0nrvbom6d\":\"\",\"o94oue05ud\":\"\",\"2gbtner0xd\":\"\",\"d5jon3vfxr\":\"\",\"2atjwf19s6n\":\"\",\"33nz4zcjn4\":\"\",\"1dc1nu5dosy\":\"\",\"17s2hn8nlmz\":\"=The public knows the results. His fans count his rudeness in his favour; others are frightened of him. What he did to his wife and children to breed a successor is known only inside the family. Izuku Midoriya has heard it from Shoto herself, and Katsuki Bakugo by accident (MHA-06).\",\"13fct3n0wt1\":\"\",\"2brlptsdprv\":\"=  - Todoroki froze him and his tape together at the Sports Festival, and the frozen tape cracked to pieces (MHA-06).\",\"1zoks1u98r7\":\"\",\"236p04ev83n\":\"=- In the joint training he took Todoroki's ice and then her fire, glowing red, and kept at her until the heat came close to melting him. At the end he pushed over a building Honenuki had softened, then dropped unconscious himself, and the round was a draw (MHA-16).\",\"15w2f1iaypv\":\"\",\"1s1pfojs9ae\":\"\",\"hhtr61wvyg\":\"\",\"1zismam3q15\":\"\",\"5hjj3djfm1\":\"\",\"1e5s7zsnpsk\":\"\",\"12z8mdegpfz\":\"=  - Geten only moves ice that already exists, and Shoto's two-sided Quirk and trained techniques are her own. None of the three can use her named techniques (after MHA-VIG-09).\",\"2fo9o9nn6w\":\"\",\"c1tolrimay\":\"\",\"1w2yayk3s68\":\"\",\"n4vp4blppv\":\"\",\"opi8he5eav\":\"\",\"2dmehny359s\":\"\",\"1cxx6a0lbq9\":\"=- In the Final War he carried Shoto from Kamino to Gunga in time to stop Dabi (MHA-22). He gave Shoto part of his armor for the run, and at the end of it his mufflers burst.\",\"qtsunnhmd8\":\"\",\"j430c001mo\":\"\",\"1j6tmdxbd2p\":\"\",\"143h736t050\":\"\",\"i3luyisrpb\":\"\",\"2414m3jyq1r\":\"=  - Momo Yaoyorozu's leaves skin bare for Creation. Tenya Iida's armour cuts air resistance. Shoto Todoroki's covered her left side with a detachable piece that looks like ice, because she refused to use fire (MHA-03).\",\"1nmcxq2gna0\":\"*\",\"11vtrrd4dsp\":\"0\",\"1mb78l4sygu\":\"\",\"26n9ehotlaa\":\"=- Shoto Todoroki changes her gear after the winter at her father's agency: metal gauntlets like Endeavor's that store heat and cold and help her compress her attacks, a more heat-resistant jacket and more first-aid capsules (MHA-18).\",\"21bi90p5l12\":\"=- Quarter-finals: Todoroki beats Midoriya and fights with her fire, which she had sworn not to use, Iida beats Shiozaki, Tokoyami beats Ashido, Bakugo beats Kirishima.\",\"1j7x2mak370\":\"=- The whole country saw it. What Endeavor said to Midoriya in a corridor, only those two heard. What Todoroki told Midoriya about her family was overheard by Katsuki Bakugo, and neither of them knows it.\",\"1fjureqiy3e\":\"=- Midoriya went out in the quarter-finals against Todoroki, with broken fingers and both arms broken, after making Todoroki use her fire.\",\"uu7hqa6b3w\":\"\",\"245gxf6klvw\":\"\",\"88ac7czq3a\":\"\",\"frc9el0dfy\":\"=  - Shoto told Izuku that Endeavor married to get a child with fire and ice, and trained her apart from her brothers and sister (MHA-06).\",\"bagev2489y\":\"=- Outside U.A.'s gate Shoto offered to face Toya together with her father, and Endeavor accepted (MHA-20).\",\"2fdfi2xe53w\":\"\",\"7hk80j8uyd\":\"=- Shoto is climbing fast. She placed eighth right after going independent, and colleagues think she can overtake Mt. Lady and Kamui Woods. In the new chart that comes out in this period she passes them both and is No. 2, and her old class meets for a dinner to celebrate.\",\"1yvv59oj1d8\":\"\",\"kq2quzxr1k\":\"\",\"2fqovbmw2l\":\"\",\"p3cgsa0eme\":\"\",\"nj2sy8m4lk\":\"\",\"1bdigs5pnw0\":\"\",\"15tqohyxeg2\":\"*\",\"5wssks4q38\":\"=- Tenya Iida gave part of his armour to Shoto Todoroki, and the mufflers on his legs burst as he carried her from Kamino to Gunga (MHA-22). The mufflers grow back in their old form.\",\"1bqdwdnbv21\":\"\",\"1rr8pkugy88\":\"\",\"2a9jns802af\":\"\",\"12j86qqm8i1\":\"=Shoto Todoroki is still a child in these years. Her Quirk is Half-Cold Half-Hot: her right side makes ice and her left side makes fire. In MHA-VIG-FB-01 she is hardly more than a baby and shows only the first signs of it. Ice spreads from her right foot or hand across whatever it touches. The left side can produce flame and heat. The two sides are meant to balance each other: heat from the left undoes the chill the right builds up in her. From MHA-VIG-00 on she refuses to fight with the left, because the fire is her father's, and relies on the ice; at most she uses the heat to thaw what she has frozen. Ice alone chills her, so that frost creeps over her right side and she shivers and slows.\",\"1c9ykyn7d3l\":\"\",\"292pulwpcr\":\"=The fingers Midoriya broke against Shinso have been treated, but he knows that every strong blast will break another one. He has a reason to take seriously what Todoroki wants out of this match. Todoroki has every intention of beating the student All Might favors while winning on terms she believes she can call her own. Neither of them has entered the ring to give the other an easy victory.\",\"1z1ozjaxhz8\":\"\",\"1urtowm4rk7\":\"=Shoto and Bakugo put their equipment together for a lesson outside school. They already have weeks of the course behind them, with training rough enough to leave cuts and bruises, and they have sat through a remedial lecture as well. This trip will put them on the practical floor again, under an instructor who has to judge more than the strength of either student's Quirk. They travel with U.A. staff. It is the weekend, so a teammate watching them go can wish them luck and has a day without lessons ahead.\",\"1bfqe4knuq9\":\"\",\"1vfpntuq6tt\":\"\",\"107n9ng84w5\":\"=Rei pushes Enji's wheelchair up to the glass, and Fuyumi, Natsuo and Shoto stand beside them. An officer tells them Toya can speak for only a few minutes per day and faces a slow decline. Fuyumi and Natsuo have told Shoto that she did not have to come, Rei has said the same to the two of them, and Enji says it of her. They have all come by choice. Toya answers the sight of the whole family with a bitter joke about visitors. They have an interval in which to speak, not a cure.\",\"hy9m19aau\":\"=Enji and Rei come up to the glass, and Fuyumi, Natsuo and Shoto stand beside them. An officer tells them Toya can speak for only a few minutes per day and faces a slow decline. Fuyumi and Natsuo have told Shoto that she did not have to come, Rei has said the same to the two of them, and Enji says it of her. They have all come by choice. Toya answers the sight of the whole family with a bitter joke about visitors. They have an interval in which to speak, not a cure.\",\"1rdq8z3ol7x\":\"=At the departure gate Izuku tries a familiar palm-writing ritual to settle his nerves. Shoto offers a literal correction and reminds him that he only has to remember his English. Bakugo can find a reason to quarrel about either subject. When seating becomes the issue, Shoto, her father and Bakugo each have a preference. Hawks steps in and hands the tickets out again, so that Shoto sits beside Izuku and Bakugo beside Endeavor.\",\"1rl49fbefa7\":\"\",\"tkdvqwh3o4\":\"\",\"1bc84ii7i4d\":\"\",\"1okjtyr2959\":\"=The brief flare leaves Todoroki shaken by her own reaction. A witness can describe a flash of fire or a hand pushing past it. Izuku is still reaching for a band. Apart from Endeavor, who knows that his daughter refuses to use her fire, nobody in the stands can know the private meaning of the gesture just from seeing it.\",\"17cxvwdc2d7\":\"\",\"rqr5tcufih\":\"=Endeavor’s ranking is public. The ice Shoto used in the cavalry battle was visible to every camera in the stadium. Why her parents came together and what it felt like to grow up as the child her father had wanted were never on any scoreboard. Shoto has chosen to tell her rival those things herself.\",\"13hk87r8cwh\":\"\",\"64nyq9xwol\":\"=In all the years their mother has been in hospital, Shoto has never visited her. An ordinary question from her sister momentarily catches the weight of what she has decided to do. Fuyumi knows she is going. She need not know everything that passed through her mind in the ring.\",\"273uux6sso7\":\"=With three people unable to flee, Shoto cannot simply keep retreating down the street. She uses her range and changes the shape of the alley to keep Stain away from those behind her. Each moment spent defending is time for a classmate's movement to return.\",\"m5i0jopsd3\":\"\",\"2cvvsub1f0c\":\"\",\"1doacxmc4nz\":\"=Inasa is talking cheerfully with another successful candidate about the hero Stamp Man when Shoto comes in and looks for a place to sit. Inasa notices her, breaks off and gives her a cold stare without a word. Then he turns back and goes on with his conversation. Shoto has just seen how easily the boy can get on with another qualifier and doesn't expect such a look.\",\"18i6aleaty\":\"=The two have not spoken to each other here, which makes the look even harder to read. Shoto sits down and wonders why she does not remember Inasa, although both of them took the entrance exam for recommended students. She knows that the warm manner ended the instant Inasa saw her. She still lacks the part of their history that makes the stare intelligible to the boy giving it. The qualifiers around them can notice the sudden silence without acquiring that explanation either.\",\"105m4a3wuz\":\"\",\"24wvchuz0tn\":\"=Class A is moving to the start-of-term assembly when Monoma takes the opportunity to ask about their failures. Kirishima tries a comeback, only to learn that all of Class B passed. Shoto apologizes to her classmates. Bakugo and Izuku are absent on house arrest, so Bakugo cannot be made to answer the taunt here.\",\"br3p44ujxo\":\"\",\"o3uslecg1y\":\"=Takuto tells Bakugo his grenades are lame and runs off crying when Bakugo yells, and a child protests that Bomb is picking on someone smaller. Another exploits the inevitable loud response. The children take one of Shoto's five supply cylinders, mock its shape and turn the number into a nickname. Her serious explanation of first aid is wasted on them. Inasa gets competitive challenges. Camie smothers a boy, Sho, in a hug, and he blushes. Sho is popular with the girls of the class, and one of them, jealous, pinches Camie and tells her to stop. The teacher cannot get the room back with an apology.\",\"lpvbgr7hnw\":\"\",\"es7o7mru05\":\"\",\"2bscux45gvj\":\"\",\"15hpytt946p\":\"=The change from flame to a solid mass of ice is conspicuous enough for the students beside the structure to judge the immediate danger differently. Iida's call gave Shoto a practical problem she could act on. The memory of Endeavor forcing himself to go on at Hakata remains a much more personal matter for the girl who made the ice.\",\"zv96v1q92e\":\"\",\"1pcz5qlpznl\":\"\",\"u8ugo4xrn5\":\"1\",\"ie3041oyvt\":\"1\",\"a0hib1xstw\":\"\",\"2gfkjrpsdml\":\"\",\"198140bi9rv\":\"\",\"1rnhcfu49cs\":\"=Shoto gets an earnest answer into the broadcast. Everything her partner said and did for the camera has been cut. The students compare the clip with the loud exchange they know happened, and Bakugo has to hear their running commentary.\",\"3rsn691h7z\":\"=Endeavor rings his daughter from the agency, and they talk about Shoto’s work there. She has heard that Shoto is working alongside friends and is surprised she didn't tell her. School will soon start again. She proposes the following evening and volunteers to cook. The request reaches Endeavor while the three trainees are elsewhere.\",\"2g6m461muoi\":\"\",\"tt2jvm2e62\":\"\",\"shad0k9ca9\":\"=Endeavor has dropped the trainees off at school, with his chauffeur at the wheel, and has come home with Natsuo. In the family conversation that follows, Fuyumi checks on Natsuo. He tells her he was saved and credits Shoto and the boys. His sister can react as somebody receiving frightening news at home, after he has survived the incident.\",\"fssmz91gge\":\"=Fuyumi can consider what he has proposed and ask who would be living where. The family has a proposed place to go. Moving there will take arrangements of its own. Shoto is away at school and does not hear it in the room. She, Izuku and Bakugo can hear about it later.\",\"8jy3xvjmgt\":\"=Katsuki checks whether Shoto has finished giving first aid and calls her over. Rock Lock frets until Shoto asks him to look after their teacher, and he stays on the ground with Manual and the wounded. Katsuki uses Explosion to lift Endeavor and Shoto with him, while Shoto continues to cool her father. The adult understands exactly what the boy is proposing. He will have one opening for his hottest attack, and the students must let go as soon as he commits.\",\"996o4lfx1a\":\"0,1\",\"rqdhiuq6fi\":\"\",\"18ikakuuc2p\":\"=Nezu makes room for the students to question Endeavor. Shoto asks what became of facing Toya as a family. Her father says their offer helped him, while Shoto points out it did little for the person left waiting. Bakugo recognizes why leaving Izuku with All Might looked sensible to adults. He also recognizes that both will call themselves fine long after they should have stopped. Endeavor gives no answer when he is asked whether Izuku and All Might are working together, and the class takes his silence as a yes. He keeps to himself that Izuku has already shaken off his mentor and that he does not know how else to support him.\",\"19ut5buggaf\":\"=Classmates notice that Shoto looks different. She says her control of her left side has caught up with her right and thinks of facing Dabi without being burned alive. Bringing both halves into a single body is a problem she is still working on. Shoto can explain why the two halves strain against one another more readily than she can make them work together.\",\"18s2amhz1k8\":\"\",\"lsvsnv2epf\":\"=Dabi's Hell Spider throws blue strands across a huge area. The heroes recognize Endeavor's move in it, and Iida, outside the fire, sees that Dabi's version is rough and much broader. The spectacle gives him cover to close with Shoto. His Jetburn blasts his younger sister into a building, though Shoto manages to neutralize the heat. Through it he keeps talking, treating the girl sent in his father's place as the fortunate daughter who still couldn't make up her mind.\",\"zblzt6uvim\":\"=In the immediate aftermath Iida checks on Shoto, who apologizes for making Iida's engines stall. Iida tells her there is nothing to apologize for. The heat really did keep Iida out of the hottest part of the fight. Around them the sidekicks and injured heroes are taking stock of one another. The quiet lasts only as long as conditions allow.\",\"1fbost0bkcr\":\"\",\"5okqurev0o\":\"=Toya knows his father is at Gunga and judges that the distance is too great for his failing body, especially if he stays to finish the fight with Shoto. He rises on his flames anyway. Iida warns Shoto what another attempt will cost. Shoto calls after her brother, still willing to fight, while Burnin struggles to understand how Toya's body is holding together.\",\"1kzlmyamen1\":\"\",\"11h2bbpokgo\":\"=Endeavor recognizes the pattern on Toya's chest as Shoto's own technique. His first question is about his younger daughter. Toya admits that Shoto's resistance kept him from bringing her here. He turns that frustration on his father and the people his father is trying to protect. His answer lets Enji understand something of the fight without seeing it.\",\"2e2t4bpenfc\":\"\",\"61d0imhrd\":\"=Iida's engines and Shoto's continuous use of both halves of her Quirk are working together. Ice shapes their passage and heat sustains a layer of air that reduces friction as they reach the speed of a fighter jet. Neither of them could have crossed the distance like this alone. It is still taking a toll on the runner.\",\"2abkujdzk1c\":\"=Shoto wants to do whatever she can about the enemy moving toward Midoriya. She has barely recovered from Phosphor or from the sight of her brother, whose challenge still echoes in her mind. Iida remembers the friend who once told him to stand up and never forget who he wanted to become. He can offer concern without choosing for her.\",\"26ln4lnimse\":\"\",\"23o1tqcv6di\":\"\",\"1nkb8y39uhl\":\"\",\"r23jaw60vc\":\"\",\"1xaaesobt7w\":\"=After Shoto's question and answer the visit is over and the family leaves. Alone again, Toya thinks about the sister who had insisted they could find a way to connect. Tears come, and in his thoughts he tells Shoto he is sorry. He does not say it aloud. Years of harm and an irreversible medical condition are still part of the room, even when a few words have changed what the siblings have been able to say.\",\"e180mknsbv\":\"=Shoto responds day and night and treats admirers alike despite sometimes being awkward. Fewer people introduce her through her father's name. Her colleagues think she could overtake Kamui Woods and Mt. Lady and give top-ranked Togata competition. Monoma and Honenuki are also coming up fast. Togata himself has joked about everyone catching up.\",\"1cl0sjvp47c\":\"=Ice covers the rock ledges and catches both boys above the drop. Shoto stands with them in the gorge. Bakugo comes in high against Beros in the helicopter. These are the classmates who followed the difficult message about Klayd. Shoto can complain about having to decipher another of Izuku's clues even as she helps. They had come by train and were already at the border when they saw the conspicuous fight break out, rather than knowing the boys' location all along.\",\"19ic8kc23qs\":\"\",\"4gw417j0m2\":\"\",\"po0jpujc8a\":\"1\",\"1szpav1i67d\":\"\",\"6axwvjvaui\":\"=Getting Shoto close enough has taken four students and much of the strength they brought to the falls. Kirishima bears the brunt of Chimera’s breath and falls away. Shoto remembers her father's advice to drive the heat of her body to its limit so that her fire grows stronger. She now does the same with cold. Working at Chimera's mouth gives the freezing effect a way through the larger body.\",\"1s1trksrwy\":\"\",\"177pdxfvjer\":\"\",\"abqo0pna3c\":\"\",\"1ssxc7dnv43\":\"\",\"2cyt11pqzjv\":\"\",\"1bfnied3r12\":\"=Rody gets his bearings and asks for the case. Shoto has it. She explains that she and Katsuki were already at the border when they saw the fight. Izuku introduces the courier as somebody being treated as a criminal like him. Rody thanks the students instead of taking the chance to run.\",\"2x5w4ql9tm\":\"=News that Shoto is on the way to the central facility prompts an immediate wish to help her. Endeavor keeps his team with the people who need them here. Clair reports a positive sighting at the north gate of Otheon Tower. The response near the tower now has an address and local opposition. People on the street can point out the responder in trouble and get a warning to those beside them. They do not see the fate of Endeavor’s daughter at the hidden base.\",\"1jcjx08eik\":\"=From within the underground river Shoto can see the source of the current. Leviathan’s limbs turn the water around him into part of the fight. A ledge of ice may give Shoto a moment above the surface. It does not carry her back to her friends. Wet clothing, the distance to air and the weight of the current become pressing concerns for someone staying at her side. The force keeping Shoto under and the result she eventually obtains are separate moments.\",\"1whw9gzo8yn\":\"\",\"5yvii5phl0\":\"\",\"l0qss0qzq2\":\"\",\"25lp8l63cpl\":\"\",\"1d1bp7s7m2\":\"=The three interns are back at the agency, and Burnin sends them to eat with the Flaming Sidekickers. She recommends the dish of the day, curry with a pork cutlet. All three take it, and Shoto has soba, buckwheat noodles, on the side. She asks whether the others have looked at the book that Hawks gave them the other day, the one about the Meta Liberation War. She and Izuku keep falling asleep over it after work. Katsuki has not even tried. Izuku notices how fond Shoto is of soba, and also that on this menu soba comes as a side dish with everything. The sidekicks Kido and Onima can explain that. Endeavor has asked for it, ever since Shoto was here for her last internship.\",\"2ehbabccu7w\":\"\",\"o88pqcx9vg\":\"=What he wants of Shoto at first: to make her, fire and ice together, the hero who passes All Might, and to see an end to what he takes for the girl's rebellious phase.\",\"ktdgxaqm3b\":\"\",\"293fwslp6rf\":\"\",\"1y9hwi1uhap\":\"\",\"v49g5pft90\":\"\",\"1xngqfkwqxj\":\"\",\"1k32qusxd2z\":\"\",\"hfk6kyw3cg\":\"\",\"hxmy0unzdt\":\"*\",\"fg48ec971q\":\"*\",\"1bt4zqalag7\":\"=- Endeavor (MHA-19): he admitted before the cameras that what Toya said about the family was true, and went on working as a hero. With Hawks and Best Jeanist he backed Izuku's search from a distance and left Shoto's messages unanswered (MHA-20). When Class A faced him in the principal's office, Shoto asked him why he had ignored her, whether he had forgotten their promise to stop Toya together, and whether he was letting Izuku and All Might work by themselves (MHA-20). It was Bakugo who told her that those two must not be left alone together (MHA-20).\",\"2ftbfn0wy9k\":\"\",\"1qkq7nwew02\":\"\",\"6o3aqtb4yx\":\"\",\"1h8juxtjsax\":\"\",\"ly9yjvkb10\":\"\",\"6b18nu8c53\":\"\",\"25kpto48rlt\":\"\",\"dm0dz85rtz\":\"\",\"m2otosvrus\":\"\",\"26ild9s5lai\":\"\",\"13vjyke69qm\":\"\",\"s0ma5tzq0t\":\"=Their father has always meant Shoto for U.A.'s Hero Course. Natsuo hardly knows Shoto: as children they were kept apart, and he could not say what Shoto likes to eat. In the ten years or so that their mother has been in hospital, Shoto has never visited her. The family believes the eldest brother dead, and Natsuo holds their father to blame. Shoto is a first-year at U.A. now (MHA-02).\",\"jxn5cmq5tw\":\"=Their father has always meant Shoto for U.A.'s Hero Course. Natsuo hardly knows Shoto: as children they were kept apart, and he could not say what Shoto likes to eat. In the ten years or so that their mother has been in hospital, Shoto has never visited her. The family has long believed the eldest brother dead, and Natsuo holds their father to blame. Soon after the Sports Festival he learns with them that Toya is alive and is the villain Dabi (MHA-05). Shoto is a first-year at U.A. now (MHA-02).\",\"1rvo5b1ppz\":\"\",\"1wk2gxpg10d\":\"\",\"nninh3ij7m\":\"\",\"bjx2cubwo3\":\"=Shoto comes to see her mother, whom she has never visited in all her years in hospital. The route takes her away from the public stadium to the relative quiet of a patient room. Approaching the door, entering and finding the words to speak are separate choices. There is room for Rei to be surprised and for her to wait for her mother’s reply.\",\"1jwvnn1phfx\":\"\"}}");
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
 * Whom the player plays and what the card is about are read through Lumiverse's own macros ({{persona}}, {{description}}
 * and so on), which needs no permission.
 *
 * Lumiverse keeps a lorebook entry's text and its extensions when it imports a SillyTavern book, but not its
 * number (uid) or its insertion order, which the rules use to break ties. A book whose entries carry
 * extensions.mha_st = { uid, order } gives both back exactly; without it the import's display order stands in.
 */







// What was worked out line by line for people whose pages are often read in the other sex (see recastText in lib/recast.js).


const MODULE = 'mha_story_router';
/** The router logic this port carries (the SillyTavern extension's version). */
const ROUTER_VERSION = '1.34.1';
/** The version of this port, the same as in spindle.json. */
const PORT_VERSION = '0.5.4';
const SCENE_BASE_ORDER = 210;
/** A decision older than this is not used for the scene menu of a generation. */
const FRESH_MS = 120000;
const SITUATION_ERA = 'WORLD';
const SITUATION_MIN_SCORE = 35;
const ALL_DEFAULTS = Object.freeze({ ...DEFAULT_SETTINGS, ...CHARACTER_DEFAULTS, ...WORLD_DEFAULTS, ...FRONTS_DEFAULTS, ...WHATIF_DEFAULTS,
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
    leadOnMatch: 'bool', guardFromMatch: 'bool', moveOnStall: 'bool', markElsewhere: 'bool', otherFronts: 'bool', disclosures: 'bool',
    trackerPresence: 'bool', creaturesPresent: 'bool', contactsPresent: 'bool', notify: 'bool', routeCharacters: 'bool', mentionEntries: 'bool',
    mentionCards: 'bool', stateMenu: 'bool', menuNeedFirst: 'bool', standInStates: 'bool', bookStarts: 'bool',
    storyChanges: 'bool', playerCharacter: 'bool', autoWhatIfs: 'bool',
    backstory: 'bool', mannerWhenThin: 'bool', namedCountsAsPresent: 'bool', routeWorld: 'bool', ownOrganisation: 'bool',
    hideLater: 'bool',
    maxScenes: [0, 12], readDepth: [1, 10], lookahead: [0, 3], menuNext: [0, 8], menuOthers: [0, 12], chosenLookahead: [0, 3],
    menuDepth: [0, 6], aheadChapters: [0, 20], maxPeople: [0, 60], maxMentions: [0, 60], maxQuirks: [0, 60], maxWorld: [0, 30],
    maxSituations: [0, 6], maxRules: [0, 6], maxTheory: [0, 6], frontsEvery: [0, 20], frontsAhead: [0, 20],
    sensitivity: ['strict', 'balanced', 'high', 'loose'], dossiers: ['off', 'request', 'always'],
};

const log = {
    info: msg => { try { spindle.log.info(String(msg)); } catch { /* no log */ } },
    warn: msg => { try { spindle.log.warn(String(msg)); } catch { /* no log */ } },
    error: (msg, error) => { try { spindle.log.error(`${msg}${error ? `: ${error?.stack ?? error}` : ''}`); } catch { /* no log */ } },
};
const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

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

async function settingsFor(rawUserId) {
    const userId = userOf(rawUserId);
    const key = userId ?? '';
    if (settingsByUser.has(key)) return settingsByUser.get(key);
    let saved = {};
    try {
        saved = (await spindle.userStorage.getJson('settings.json', { fallback: {}, ...(userId ? { userId } : {}) })) ?? {};
    } catch (error) {
        log.warn(`could not read the saved settings, using the defaults (${error?.message ?? error})`);
    }
    const cfg = { ...ALL_DEFAULTS };
    for (const [k, v] of Object.entries(saved)) if (k in ALL_DEFAULTS || k === 'version') cfg[k] = v;
    if (!SENSITIVITY[cfg.sensitivity]) cfg.sensitivity = DEFAULT_SETTINGS.sensitivity;
    settingsByUser.set(key, cfg);
    return cfg;
}

async function saveSettings(rawUserId, cfg) {
    const userId = userOf(rawUserId);
    await spindle.userStorage.setJson('settings.json', cfg, { indent: 2, ...(userId ? { userId } : {}) });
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

async function readPrefs(chatId, userId) {
    const chat = await spindle.chats.get(chatId, userId);
    return prefsFrom(chat?.metadata);
}

/** Applies a change to the newest settings of the chat at once, then stores them: a second request may come while the first is being stored. */
async function savePrefs(chatId, userId, change) {
    const state = chatState(chatId);
    const before = state.prefs;
    const next = state.prefs = { ...before, ...change(before) };
    state.savedAt = Date.now();
    try {
        const chat = await spindle.chats.get(chatId, userId);
        if (!chat) throw new Error('the chat is gone');
        await spindle.chats.update(chatId, { metadata: { ...(chat.metadata ?? {}), [MODULE]: state.prefs } }, userId);
        state.savedAt = Date.now();
    } catch (error) {
        if (state.prefs === next) state.prefs = before;
        throw error;
    }
}

// ---------------------------------------------------------------------------------------------------------------
// The lorebooks: what each one is, and its indexes
// ---------------------------------------------------------------------------------------------------------------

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

/** Lumiverse's entries of one book in the shape the rules were written for (SillyTavern's). */
function normalizeBook(list) {
    const stOf = e => e.extensions?.mha_st;
    const exact = list.length > 0 && list.every(e => Number.isFinite(Number(stOf(e)?.uid)));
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
        entries: list.map(e => ({
            id: e.id,
            uid: uidOf(e),
            order: orderOf(e),
            comment: String(e.comment ?? ''),
            content: String(e.content ?? ''),
            extensions: e.extensions ?? {},
            key: Array.isArray(e.key) ? e.key.map(String) : [],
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
    const { exact, entries } = normalizeBook(list);
    const info = { user: userId ?? '', name: bookNames.get(bookId) ?? '', kind: 'other', source: '', entries, byId: new Map(entries.map(e => [e.id, e])), rules: null, story: null, timetables: null, situations: null, places: null, dated: new Map(), exact };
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
    if (info.kind !== 'other') log.info(`"${info.name || bookId}" is the ${info.kind} book (${entries.length} entries${exact ? '' : ', no stored entry numbers'}), read in ${Math.round(now() - started)} ms`);
    return info;
}

async function nameOf(bookId) {
    if (bookNames.has(bookId)) return bookNames.get(bookId);
    try {
        const book = await spindle.world_books.get(bookId);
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

function chatState(chatId) {
    if (!chats.has(chatId)) chats.set(chatId, { messages: null, worlds: null, decision: null, decidedAt: 0, dossierAsk: [], prefs: null, note: '', who: null });
    return chats.get(chatId);
}

/** The chat the user has open, as the frontend last told Lumiverse. */
async function activeChatId(userId) {
    try {
        const chat = await spindle.chats.getActive(userOf(userId));
        if (chat?.id) return chat.id;
    } catch (error) {
        log.warn(`could not tell which chat is open (${error?.message ?? error})`);
    }
    return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Routing (decide is index.js's decide with the messages passed in)
// ---------------------------------------------------------------------------------------------------------------

/** How long to wait for Lumiverse to fill in the macros; a reply is never held up for them. */
const WHO_MS = 1500;
const WHO_FIELDS = ['user', 'persona', 'isGroupChat', 'char', 'description', 'personality', 'scenario', 'system', 'mesExamples', 'charPostHistoryInstructions'];
const WHO_SPLIT = '\n@@mha-story-router@@\n';

/**
 * The player's persona and the card's text, through Lumiverse's macros. `card` is null when it cannot be read in full
 * (no answer in time, or a group, where the macros give one member only): the chat then counts as one of this world.
 */
async function whoIsHere(ctx) {
    const nobody = { name: '', text: '', card: null };
    let timer;
    try {
        const late = new Promise(resolve => { timer = setTimeout(() => resolve(null), WHO_MS); });
        // The macros answer for the persona marked as default. The one in use is asked for apart: {} when there is none
        // (Lumiverse then takes the default one too), null when it cannot be read.
        const inUse = spindle.personas?.getActive ? spindle.personas.getActive(userOf(ctx.userId)).then(p => p ?? {}, () => null) : Promise.resolve(null);
        const asked = spindle.macros.resolve(WHO_FIELDS.map(f => `{{${f}}}`).join(WHO_SPLIT), {
            chatId: ctx.chatId, characterId: ctx.characterId, commit: false,
            // An extension installed by the owner acts for everyone, and has to say for whom it asks.
            ...(userOf(ctx.userId) ? { userId: userOf(ctx.userId) } : {}),
        });
        const [answer, persona] = await Promise.all([Promise.race([asked, late]), Promise.race([inUse, late])]);
        const parts = String(answer?.text ?? '').split(WHO_SPLIT.trim()).map(s => s.trim());
        if (parts.length !== WHO_FIELDS.length) return nobody;
        // A macro this Lumiverse does not know stays as it was written.
        const got = Object.fromEntries(WHO_FIELDS.map((f, i) => [f, parts[i] === `{{${f}}}` ? null : parts[i]]));
        const readable = got.isGroupChat !== null && !/^(?:yes|true|1)$/i.test(got.isGroupChat) && got.description !== null;
        return {
            name: persona ? persona.name ?? got.user ?? '' : '',
            text: !persona ? '' : persona.name === undefined || persona.is_default ? got.persona ?? '' : String(persona.description ?? ''),
            // Without the persona nobody can say that nothing points to this world.
            card: readable && persona ? [got.char, got.description, got.personality, got.scenario, got.system, got.mesExamples, got.charPostHistoryInstructions].filter(Boolean).join('\n') : null,
            char: got.char ?? '',
            // The author's note of this chat.
            note: typeof ctx.chatMetadata?.authors_note?.content === 'string' ? ctx.chatMetadata.authors_note.content : '',
        };
    } catch (error) {
        log.info(`the persona and the card could not be read (${error?.message ?? error})`);
        return nobody;
    } finally {
        clearTimeout(timer);
    }
}

/** How many messages at the start and at the end of a chat are looked at for any sign of this world. */
const SIGN_FIRST = 6;
const SIGN_LAST = 12;
/** In so many messages of the rest any sign will do: one "Hawks" in a long chat says nothing, a story full of first names does. */
const SIGN_MIDDLE = 3;

/** Whether the chat is a story of this world (index.js's isThisWorld). Anything that cannot be read counts as yes, and 'unsure' is said when too little is there to tell. */
function isThisWorld(worlds, era, prefs, dossiers, messages, who) {
    if (era || worlds.attached || prefs.facts.length || prefs.pins.length || prefs.branches.length || dossiers.length) return true;
    if (!who || who.card === null) return true;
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
    // Without the characters book in this chat, any one read before knows the names; with none, nobody can tell.
    const rules = books.get(worlds.characters[0])?.rules ?? [...books.values()].find(b => b.kind === 'characters')?.rules;
    if (!rules || texts.some(x => namesSomeone(rules, x))) return true;
    // A card that is one of these people: "Toga", or a name of the book on a card that speaks of heroes or villains.
    const name = String(who.char ?? '').trim();
    if (/^(?:Toga|Twice|Stain|Overhaul|Eri)\b/.test(name) || (name && !name.includes(' ') && rules.byName?.has(normalizeName(name)) && /\b(?:hero(?:es)?|villains?)\b/i.test(who.card))) return true;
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
    return [...findMentions(people, asked).map(n => withNames(n, 2)), ...(played?.name ? [withNames(played.name, 1)] : [])];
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
        const swaps = swapsNow(people, { set: parseSwaps(swapLines(cfg, prefs)), off: prefs.swapsOff, facts: prefs.facts, persona, setup, played, notes: [...raw.players, ...raw.notes] });
        if (!swaps.length) return none;
        const table = peopleTable(people);
        return { swaps, names: canonNames(swaps, table), say: (text, owner) => recastText(text, swaps, table, { kind: owner ? 'characters' : 'story', owners: owner ? pageOwners(table, [owner]) : undefined }, WORD_TABLES) };
    } catch (error) {
        log.error('could not work out who is of the other sex here', error);
        return none;
    }
}

function decide(worlds, messages, cfg, prefs, dossierAsk, who) {
    const started = now();
    // Who is of the other sex here, or goes by another name. The chat calls them by that name and the books do not, so
    // everything below reads it with the name of the books.
    const people = books.get(worlds.characters[0])?.rules ?? null;
    const recast = whoIsRecast(people, cfg, prefs, messages, { name: who?.name ?? '', text: who?.text ?? '' });
    const chat = recast.names ? messages.map(m => ({ ...m, mes: recast.names(m.mes) })) : messages;
    const me = recast.names ? { name: recast.names(who?.name ?? ''), text: recast.names(who?.text ?? '') } : { name: who?.name ?? '', text: who?.text ?? '' };
    const current = chat.map(m => ({ mes: m.mes, is_user: m.is_user }));
    // The reply that ends a flashback is written in the present again: read the chat as it stood before it.
    const backNow = cfg.enabled && cfg.sceneMenu && !normalizeEra(prefs.eraOverride) ? afterFlashback(current) : null;
    const read = backNow ?? current;
    const state = readState(read, { readDepth: cfg.readDepth });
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
    const here = isThisWorld(worlds, settled, prefs, dossierAsk, messages, who);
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
        duplicateBooks: false,
    };
    const tracker = readTracker(backNow ?? chat);
    const chatTexts = () => chat.map(m => String(m.mes ?? ''));
    const changes = cfg.storyChanges || cfg.playerCharacter || cfg.autoWhatIfs ? readChanges(chat) : null;
    if (changes) changes.struck = prefs.struck;
    const routed = { ...state, era, changes, persona: me, setup: firstWords(chat), askedBefore: prefs.asked, dossierRequests: dossierAsk, trackerPresent: cfg.trackerPresence ? tracker.present : [], trackerSeen: tracker.present, chatTexts, facts: prefs.facts ?? [] };
    const rulesOf = id => books.get(id)?.rules ?? null;
    // What-ifs: where this story has left canon for good, from the player's choices and from what the chat shows.
    const whatIfs = cfg.autoWhatIfs ? whatIfsNow(people, routed, prefs)
        : new Map([...prefs.branches.map(id => [id, 'you']), ...(state.branches ?? []).filter(id => !prefs.off.includes(id) && !prefs.branches.includes(id)).map(id => [id, 'the bot'])]);
    routed.whatIfs = whatIfs;
    const on = new Set(whatIfs.keys());

    const out = [];
    if (cfg.enabled) {
        const seenIds = new Set();
        for (const id of worlds.story) {
            const index = books.get(id)?.story;
            if (!index) continue;
            const progress = cfg.sceneMenu ? readProgress(chat, era) : null;
            const companyFor = kin => sideCompany(people, state.userText, kin, cfg.playerCharacter ? whoIsPlayed(people, changes?.players, me, routed.setup) : null);
            const result = select(storyView(index, on), state, cfg, { ...prefs, active: [...on], progress, companyFor });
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

    const castRules = rulesOf(worlds.characters[0]);
    const cast = castRules ? selectCharacters(castRules, routed, cfg) : null;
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
                const matching = rankScenes(situations, SITUATION_ERA, state, { ...cfg, neighbourEras: false })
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
    const timetables = cfg.enabled && cfg.otherFronts ? books.get(worlds.story[0])?.timetables : null;
    const fronts = timetables?.size ? frontsNow(timetables, sceneTrail(chat), era, new Set(cast?.physical ?? []), cfg, on) : null;
    if (fronts?.text) fronts.text = recast.say(fronts.text);
    // The note on who is of the other sex goes into detail for people who are in the scene or spoken of.
    const about = new Set(cast?.around ?? []), lately = `${state.userText ?? ''}\n${state.botText ?? ''}`;
    const isHere = s => s.names.some(n => about.has(normalizeName(n)) || lately.includes(n));

    return {
        unsure: here === 'unsure',
        at: Date.now(),
        ms: now() - started,
        fronts,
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
        state: { era: state.era, eraSource: state.eraSource, sceneTitle: state.sceneTitle, beat: state.beat, location: state.location, cast: state.cast },
        duplicateBooks: worlds.story.length > 1 || worlds.characters.length > 1 || worlds.world.length > 1,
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
    // What the story has changed about people, whether or not character routing is on.
    const changed = cfg.enabled && cfg.storyChanges ? decision?.changed?.text : '';
    // Whom the player plays: the question, or their own version of a canon person.
    const played = cfg.enabled && cfg.playerCharacter ? decision?.player?.note : '';
    // Who is of the other sex here goes with every reply, right after the player's facts. The other notes call them by their
    // new name; the facts are the player's own words and stay as they are.
    const pairs = (decision?.swaps ?? []).flatMap(s => s.rename);
    const named = [played, changed, fronts, earlier, back, menu?.text, states].map(x => (x && pairs.length ? renameIn(x, pairs) : x));
    const parts = [facts, decision?.swapNote, ...named].filter(Boolean);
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
    return { disabled, forced: [], mutated: [], sent: [], removed };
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
        const out = edited ? text : applyEdits(text, (e.extensions?.mha_story || e.extensions?.mha_router)?.edits, decision.on);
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
    return { disabled, forced, mutated, sent, removed };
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

/** Works out everything for one chat from its messages and the books in play. */
async function route(chatId, userId, worlds, messages, metadata, who) {
    const cfg = await settingsFor(userId);
    const state = chatState(chatId);
    const prefs = metadata ? prefsFrom(metadata) : (state.prefs ?? prefsFrom(null));
    state.prefs = prefs;
    state.userId = userId;
    state.worlds = worlds;
    state.messages = messages;
    // The card could not be read this time: the persona of this chat stays known, the card counts as unread.
    if (who) state.who = who.card === null && !who.name && state.who ? { ...state.who, card: null } : who;
    const decision = decide(worlds, messages, cfg, prefs, state.dossierAsk, state.who);
    notePeople(decision, cfg);
    markElsewhere(decision, cfg);
    const answer = decision.otherWorld ? takeOut(decision, cfg) : answerFor(decision, cfg, messages, state.who);
    decision.removed = answer.removed;
    decision.sent = answer.sent;
    decision.later = countLater(decision, cfg);
    state.note = noteOf(decision, cfg, prefs);
    decision.menuShown = !!state.note;
    state.decision = decision;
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
    const where = p.moved ? `the bot named no scene after one near the end of its chapter, and the best matches agree that the story has moved on to chapter ${p.chapter}`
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
    const by = f.moved ? `, ${f.moved} ${f.moved === 1 ? 'step' : 'steps'} on by itself${f.held ? ', as far as it goes until the bot names a later scene' : ''}` : '';
    return `Other fronts: ${f.title}, step ${f.step + 1} of ${f.steps}${by}: ${f.label}`;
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

function statusHtml(state, cfg) {
    const d = state?.decision;
    const worlds = d?.worlds ?? state?.worlds;
    if (!worlds) return '<div>Open an MHA chat and send a message, or press Check now, to see what the router picks.</div>';
    if (!d || !(worlds.story.length + worlds.characters.length + worlds.world.length)) {
        return '<div>No MHA story, characters or world lorebook is attached to this chat, so there is nothing to route. Attach the three books to the character, the chat or globally.</div>';
    }
    if (d.otherWorld) return otherWorldLines(d).map(line => `<div>${escapeHtml(line)}</div>`).join('');
    const lines = d.unsure ? [`<div class="mha-dim">${UNSURE}</div>`] : [];
    const off = (ids, kind, what) => `<div class="mha-book">${escapeHtml(ids.map(id => bookLabel(id, kind)).join(', '))}</div><div class="mha-dim">${what} routing is off. The book is using its own keys.</div>`;
    const inexact = [...d.worlds.story, ...d.worlds.characters, ...d.worlds.world].filter(id => books.get(id) && !books.get(id).exact);
    if (inexact.length) lines.push(`<div class="mha-warn">${escapeHtml(inexact.map(id => bookLabel(id, books.get(id).kind)).join(', '))}: ${inexact.length === 1 ? 'this book has' : 'these books have'} no stored entry numbers, so ties are broken by the import's display order. Use the books made for Lumiverse for the exact behaviour.</div>`);

    if (d.player && d.storyOn) lines.push(`<div class="mha-pick">${escapeHtml(playedLine(d.player))}</div>`);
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
        if (f.text && d.menuShown) lines.push(`<details><summary>Sent to the bot (${f.shown.length} ${f.shown.length === 1 ? 'front' : 'fronts'})</summary><div class="mha-menu">${escapeHtml(f.text)}</div></details>`);
        else if (!f.text) lines.push('<div class="mha-dim">Every front with a line at this step is one the player is on: nothing to send.</div>');
    }
    if (d.duplicateBooks) lines.push('<div class="mha-warn">Two copies of the same MHA lorebook are attached. Only the first is used; detach the other.</div>');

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
    let prefs = state?.prefs;
    if (id && !prefs) {
        try {
            prefs = await readPrefs(id, userId);
            state.prefs = prefs;
        } catch {
            prefs = prefsFrom(null);
        }
    }
    prefs ??= prefsFrom(null);
    const index = storyIndexOf(state, userId);
    const pins = prefs.pins.map(uid => {
        const doc = index?.docs.get(Number(uid));
        return { uid: Number(uid), label: doc ? `${doc.era ?? ''} ${doc.title}`.trim() : `entry ${uid}` };
    });
    const people = charactersRulesOf(state, userId);
    const factsNote = formatFacts(prefs.facts);
    for (const w of [...(state?.worlds?.story ?? []), ...(state?.worlds?.characters ?? []), ...(state?.worlds?.world ?? [])]) await nameOf(w);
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
        statusHtml: id ? statusHtml(state, cfg) : '<div>Open a chat to see what the router picks.</div>',
    }, userId);
}

function notice(userId, text, level = 'info') {
    spindle.sendToFrontend({ type: 'notice', text, level }, userId);
}

/**
 * Recomputes the status from what the interceptor saw last, with the current settings and facts. When the chat
 * has not been seen yet, asks Lumiverse for a dry run, which goes through the interceptor without calling the model.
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
    try {
        await spindle.generate.dryRun({ chatId }, userId);
    } catch (error) {
        notice(userId, `Could not check this chat now (${error?.message ?? error}). The status updates with the next reply.`, 'warning');
        if (look && state.messages) await refresh(userId, chatId);
    }
}

async function onFrontend(payload, userId) {
    const type = payload?.type;
    if (type === 'hello') {
        prepare(userOf(userId));
        return sendState(userId);
    }
    const chatId = await activeChatId(userId);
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
    if (!chatId) return notice(userId, 'Open a chat first.', 'warning');
    // The tab still showed another chat when this was pressed: nothing of that belongs in the one now open.
    if (payload.chatId && payload.chatId !== chatId) {
        notice(userId, 'Another chat was opened in the meantime, so nothing was changed. The tab now shows this one.', 'warning');
        return sendState(userId, chatId);
    }
    const state = chatState(chatId);
    if (!state.prefs) {
        const read = await readPrefs(chatId, userId);
        state.prefs ??= read;
    }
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
            const auto = !raw || /^auto(matic)?$/i.test(raw);
            const era = auto ? '' : normalizeEra(raw);
            if (!auto && !era) {
                notice(userId, 'Use an era code such as MHA-09, MHA-FILM-02 or MHA-VIG-03, or leave the box empty.', 'warning');
                break;
            }
            await save(() => ({ eraOverride: era ?? '' }));
            break;
        }
        case 'facts': {
            await save(() => ({ facts: cleanFacts(String(payload.text ?? '')) }));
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
            notice(userId, `${dossier.person}: the dossier goes out with your next message (about ${Math.round(dossier.chars / 4).toLocaleString('en-US')} tokens). It tells this person's whole story, later events included.`);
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
// Hooks
// ---------------------------------------------------------------------------------------------------------------

const SAVED_JUST_NOW_MS = 60000;

/** Sends the tab what was picked for a chat, unless another one has been opened since. */
async function showIfOpen(userId, chatId) {
    const open = await activeChatId(userId);
    if (!open || open === chatId) await sendState(userId, chatId);
}

/** Runs before Lumiverse activates its lorebooks, with every candidate entry and the chat's messages. */
async function onWorldInfo(ctx) {
    try {
        const worlds = worldsOf(ctx.entries ?? [], userOf(ctx.userId));
        if (!(worlds.story.length + worlds.characters.length + worlds.world.length)) {
            const state = chats.get(ctx.chatId);
            if (state) { state.decision = null; state.note = ''; state.worlds = worlds; }
            return undefined;
        }
        const messages = (ctx.messages ?? []).map(m => ({ mes: String(m.content ?? ''), is_user: !!m.is_user }));
        // The chat's settings as handed over are older than whatever is changed in the tab from here on, and than what was
        // saved a moment ago; so they are taken over before waiting for anything, and not after a fresh save.
        const state = chatState(ctx.chatId);
        if (Date.now() - (state.savedAt ?? 0) > SAVED_JUST_NOW_MS) state.prefs = prefsFrom(ctx.chatMetadata ?? {});
        state.prefs ??= prefsFrom(ctx.chatMetadata ?? {});
        const { answer } = await route(ctx.chatId, ctx.userId, worlds, messages, null, await whoIsHere(ctx));
        setTimeout(() => { showIfOpen(ctx.userId, ctx.chatId).catch(() => {}); }, 0);
        return { disabled: answer.disabled, forced: answer.forced, mutated: answer.mutated };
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

/** Runs after the prompt is assembled: adds the note with the menus and the facts inside the chat history. */
async function onPrompt(messages, context) {
    try {
        const state = chats.get(context?.chatId);
        if (!state?.decision || Date.now() - state.decidedAt > FRESH_MS) return messages;
        const cfg = await settingsFor(context.userId);
        const real = !(context.isDryRun ?? context.dryRun) && context.generationType !== 'quiet';
        if (cfg.notify && real) notify(state.decision, context.userId);
        // A turning point this chat had long behind it is asked about a few times and no more, so that is counted.
        const late = (state.decision.asked ?? []).filter(x => x.late);
        if (real && state.note && late.length && !state.decision.counted) {
            state.decision.counted = true;
            setTimeout(() => {
                savePrefs(context.chatId, userOf(context.userId), prefs => ({ asked: { ...prefs.asked, ...Object.fromEntries(late.map(x => [x.key, (prefs.asked[x.key] ?? 0) + 1])) } }))
                    .catch(error => log.warn(`could not count a question to the bot (${error?.message ?? error})`));
            }, 0);
        }
        if (!state.note) return messages;
        const at = noteIndex(messages, Math.max(0, Math.round(Number(cfg.menuDepth)) || 0));
        const out = [...messages.slice(0, at), { role: 'system', content: state.note }, ...messages.slice(at)];
        return { messages: out, breakdown: [{ messageIndex: at, name: 'MHA scene menu and facts' }] };
    } catch (error) {
        log.error('could not add the scene menu', error);
        return messages;
    }
}

/** Books found not to be MHA books, so they are not read again. */
const otherBooks = new Set();
let preparing = Promise.resolve();
/** Users whose books are being read ahead or wait for it. */
const waiting = new Set();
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
                const page = await spindle.world_books.list({ limit: 200, offset, ...(userId ? { userId } : {}) });
                for (const book of page.data ?? []) {
                    bookNames.set(book.id, book.name);
                    if (books.has(book.id)) books.get(book.id).name = book.name;
                    found.push(book);
                }
                if (!page.data?.length || offset + 200 >= (page.total ?? 0)) break;
            }
            for (const book of found) {
                if (books.has(book.id) || otherBooks.has(book.id)) continue;
                const first = await spindle.world_books.entries.list(book.id, { limit: 200, offset: 0, ...(userId ? { userId } : {}) });
                const looksMha = (first.data ?? []).some(e => isStoryEntry(e) || ['characters', 'world'].includes(e.extensions?.mha_router?.book));
                if (!looksMha) {
                    otherBooks.add(book.id);
                    continue;
                }
                const all = [...(first.data ?? [])];
                for (let offset = 200; offset < (first.total ?? 0); offset += 200) {
                    const page = await spindle.world_books.entries.list(book.id, { limit: 200, offset, ...(userId ? { userId } : {}) });
                    all.push(...(page.data ?? []));
                    if (!page.data?.length) break;
                }
                await pause();
                // A reply may have read the book in the meantime.
                if (!books.has(book.id)) bookFor(book.id, all, userId);
            }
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
let offEnded = null;
const signUp = {
    generation() {
        spindle.registerWorldInfoInterceptor(onWorldInfo, 100);
        offEnded?.();
        offEnded = spindle.on('GENERATION_ENDED', onEnded);
    },
    interceptor() { spindle.registerInterceptor(onPrompt, 100); },
    world_books() { prepare(userOf()); },
};
function onEnded(payload) {
    // A dossier asked for in the tab goes out with one real reply. Dry runs do not end in this event.
    const state = chats.get(payload?.chatId);
    if (state && state.dossierAsk.length) state.dossierAsk = [];
}
signUp.generation();
signUp.interceptor();
spindle.permissions?.onChanged?.(({ permission, granted }) => { if (granted && Object.hasOwn(signUp, permission)) signUp[permission](); });
/** What the tab asks for, one after another: of two quick changes to the same field the last one stays. */
const inLine = new Map();
const IN_LINE_MS = 15000;
spindle.onFrontendMessage((payload, userId) => {
    const before = inLine.get(userId);
    const turn = (async () => {
        if (before) {
            // One that never comes back does not hold up the others for good.
            let timer;
            await Promise.race([before, new Promise(resolve => { timer = setTimeout(resolve, IN_LINE_MS); })]);
            clearTimeout(timer);
        }
        await onFrontend(payload, userId);
    })().catch(error => {
        log.error('could not handle a request from the tab', error);
        notice(userId, `Something went wrong: ${error?.message ?? error}`, 'error');
    }).finally(() => { if (inLine.get(userId) === turn) inLine.delete(userId); });
    inLine.set(userId, turn);
});
spindle.on('CHAT_SWITCHED', (payload, userId) => {
    sendState(userOf(userId), payload?.chatId ?? null).catch(() => {});
    if (payload?.chatId) prepare(userOf(userId));
});
setTimeout(() => { prepare(); }, 2000);
log.info(`ready, router ${ROUTER_VERSION}, Lumiverse port ${PORT_VERSION}`);

return {  };
})();
