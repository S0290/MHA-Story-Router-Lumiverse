// MHA - Helper Bot Extension, Lumiverse port 0.4.1. Built by tools/bundle.mjs from lib/ and src/; edit those, not this file.
'use strict';
// ---- lib/core.js ----
const __mha_core = (() => {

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
    const notes = [], codes = [], seen = new Map(), answers = [], replies = [], players = [];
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
        replies.push({ era, names: [...cast.flatMap(x => [x, x.replace(/\s*\([^)]*\)/g, '')]), ...given.flatMap(g => g.names)] });
    });
    return { notes, codes, answers, replies, players };
}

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
const FILM_PERIOD = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 15, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });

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
    return { docs, eras, eraOrder, special, branches, proper, labels, size: docs.size };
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
/**
 * The side stories to offer: those the player's message asks for, and those whose place in the period the story has
 * just reached. One that has been begun in this chat is not offered again. While one is being played no other is
 * offered; after its last scene one can be asked for.
 * @param {object|null} from The scene the story stands at, none in a story that has named none
 * @returns {{doc: object, asked: boolean, byName: boolean}[]}
 */
function sidesOnOffer(eraIndex, from, progress, text) {
    if (from && isSide(from) && eraIndex.sides.some(d => d.chapter === from.chapter && d.position > from.position)) return [];
    const begun = new Set([...(progress?.played ?? []).map(code => Number(code.split('.')[0])), ...(progress?.shared ?? [])]);
    const at = from ? eraIndex.ordered.indexOf(from) : -1;
    const stand = sideStand(eraIndex, from, progress)?.at ?? at;
    const offer = [], kin = [];
    for (const doc of eraIndex.sides) {
        if (doc.position !== 1 || begun.has(doc.chapter)) continue;
        const byName = saysAny(text, doc.asks).length > 0;
        const asked = byName || (!doc.visiting && saysAny(text, doc.hints).length > 0);
        const place = doc.visiting ? -1 : doc.after ? eraIndex.ordered.indexOf(eraIndex.byCode.get(doc.after)) : 0;
        const near = at >= 0 && place >= 0 && at >= place && at - place < (doc.until ? 1 : SIDE_NEAR);
        const anyOfThem = saysAny(text, doc.kin).length > 0;
        if (asked || near) offer.push({ doc, asked: asked || anyOfThem, meant: asked, byName });
        else if (anyOfThem) kin.push({ doc, asked: true, meant: false, byName, far: Math.abs(place - stand) });
    }
    // Those at home in this period first, and of these the nearest to where the story stands: one winter holds a dozen
    // stories, from Christmas to March. Who names one mission means that one, whatever else is on offer.
    if (!offer.some(x => x.meant)) offer.push(...kin.sort((a, b) => !!a.doc.visiting - !!b.doc.visiting || a.far - b.far).slice(0, Math.max(0, SIDE_KIN - offer.filter(x => x.asked).length)));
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
    const first = menu.current ?? menu.next[0] ?? menu.opening[0] ?? menu.others[0];
    if (!first) return '';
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
        `In the MHA_CURRENT comment that ends your reply, write Scene={code} as the first item after the bar, for example: <!-- MHA_CURRENT ${menu.era} | Scene=${first.code}; {assignments}; Cast: {names} -->`,
        'The code belongs in that comment only: keep it out of the HUD\'s Scene line and out of the story.',
        // Someone at the other end of a phone, or who appears only as a vision, hallucination or echo, is left out of
        // Cast, and then counts as merely talked about: a few lines of basic information instead of the portrait
        // that says how they speak.
        'Cast also names anyone who takes part by phone, text, chat or radio, and anyone who appears in the scene only as a vision, hallucination, dream or echo; a short note in brackets after the name may say so, for example Cast: {names}, {name} (on the phone), {name} (hallucination).',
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
            const formOf = w => { const forms = SAME_WORD.get(w) ?? [w]; return forms.find(f => doc.tf.has(f)) ?? forms.find(f => doc.cues?.has(f)); };
            const shared = [...new Set([...words].filter(w => !names.has(w)).map(formOf).filter(Boolean))];
            const rarity = w => (doc.tf.has(w) ? eraIndex.rarity(w) : Math.min(CUE_WEIGHT, eraIndex.rarity(w)));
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
    const sides = cfg.sceneMenu && eraIndex ? sidesOnOffer(eraIndex, lastDoc, prefs.progress, String(state.userText ?? '')) : [];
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
    const activeBranches = new Set([...(prefs.branches ?? []), ...(state.branches ?? [])]);
    for (const code of activeBranches) {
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

return { DEFAULT_SETTINGS, SENSITIVITY, tokenize, plainLetters, analyse, showsThisWorld, isNotEnglish, isFewWords, isTooLittle, NOT_SURE_NOTE, stripMarkup, normalizeEra, parseHud, parseSceneChoice, SIDE_FROM, SHARED_FROM, readProgress, CHANGES_LIMIT, parseChanged, parseHappened, parsePlayer, readChanges, sceneTrail, readState, buildQuery, FACTS_LIMIT, cleanFacts, formatFacts, readTracker, dayOfYear, readSkip, disclosureText, disclosureCall, MEMORY_NOTE, ELSEWHERE_NOTE, sceneIsElsewhere, scenesElsewhere, isPastPeriod, compareEras, buildIndex, rankScenes, followingEra, formatMenu, memoryScene, afterFlashback, earlierYears, select, searchTitles };
})();

// ---- lib/embedded.js ----
const __mha_embedded = (() => {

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
        if (r?.book !== 'characters') continue;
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
        const turns = (Array.isArray(r.turns) ? r.turns : []).map(x => ({ e: String(x?.era ?? ''), w: String(x?.what ?? '').trim(), c: list(x?.codes), ...(/^MHA-\d\d$/.test(String(x?.as ?? '')) ? { a: x.as } : {}) })).filter(x => /^MHA-\d\d$/.test(x.e) && x.w);
        if (turns.length) fact.t = turns;
        out.push(fact);
    }
    return { version: 1, source: 'rules stored on the entries', eras: [...ERAS], groups: {}, entries: out };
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
        if (r?.book !== 'world') continue;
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
        out.push(fact);
    }
    return { version: 1, source: 'rules stored on the entries', eras: [...ERAS], entries: out };
}

return { ERAS, formatEras, parseEras, hasEmbeddedRules, charactersFactsFromEntries, worldFactsFromEntries };
})();

// ---- lib/world.js ----
const __mha_world = (() => {
const { isPastPeriod, plainLetters, tokenize } = __mha_core;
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
/** Where a film sits in the main story: before the forest camp, around the Joint Training, in the winter work
 *  studies, before the final war. */
const FILM_AT = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 15, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });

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
 */
function buildWorldIndex(facts) {
    const eraIndex = new Map(facts.eras.map((era, i) => [era, i]));
    const entries = facts.entries.map(f => ({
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
    }));
    const byUid = new Map(entries.map(e => [e.uid, e]));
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
    return { eras: facts.eras, eraIndex, entries, byUid, byTerm, byOwner, byAdoption, tieredTerms, rules: entries.filter(e => e.kind === 'r'), strictTerms: wrap(strict, 'g'), looseTerms: wrap(loose, 'gi'), size: entries.length };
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
        const found = matchLocation(extra.places, state.location, eraIdx, new Set(scored.keys()), covered).find(x => inPlay(index.byUid.get(x.uid)));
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

return { WORLD_DEFAULTS, matchTextOf, hasPeriod, periodNumber, hideLaterLines, buildWorldIndex, undatedQuirkPage, selectWorld, buildPlaceIndex, matchLocation, isWorldBook };
})();

// ---- lib/characters.js ----
const __mha_characters = (() => {
const { isPastPeriod, plainLetters } = __mha_core;
const { hasPeriod, hideLaterLines, periodNumber } = __mha_world;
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
const FILM_PERIOD = Object.freeze({ 'MHA-FILM-01': 7, 'MHA-FILM-02': 15, 'MHA-FILM-03': 17, 'MHA-FILM-04': 21 });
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
        turns: (f.t ?? []).map(x => ({ era: x.e, period: Number(x.e.slice(4)), what: x.w, codes: x.c ?? [], as: Number((x.a ?? x.e).slice(4)) })),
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
            if (mask === 0n && STATE_FROM[e.code] !== undefined) mask = fromPeriod(STATE_FROM[e.code]);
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

    return { eras: facts.eras, eraIndex, entries, byName, byUid, routable, dossiers, pageExtras, mentionMulti, mentionSingle, size: entries.length, placing: options.placeStates !== false, insideToo: !!options.namesInsideNames, periodEra, creatureNames, localNames, sharedLabels, standsFor };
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
    [15, /\b(?:Joint Training|Blackwhip|Nabu Island)\b/g],
    [16, /\b(?:Deika|Meta Liberation|MLA|Re-Destro|Gigantomachia|Machia|Paranormal Liberation|PLF|Liberation Front)\b/g],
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
function stateTitle(entry) {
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
        if (note.text) out.push({ turn, name: note.name, text: note.text, era: note.era, at: note.at ?? -1, given: note.given ?? [], names, keys: [...keys] });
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
    const placeInTime = era => (era ? (isPastPeriod(era) ? -1 : periodOf(era)) : null);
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
        const mine = answers.filter(a => nameHits(aliases, a.name)).filter((a, i, list) => !(i && a.yes === list[i - 1].yes && a.text === list[i - 1].text && a.at - list[i - 1].at < 4));
        const states = all.filter(e => e.kind === 's' && e.code);
        const firstOf = e => { for (let p = 0; p <= 24; p++) { const i = index.periodEra?.get(p); if (i !== undefined && has(e.usable ?? 0n, i)) return p; } return null; };
        const given = (state.changes?.codes ?? []).filter(c => c.names.some(n => nameHits(aliases, n)));
        for (const a of mine) {
            const turn = turns.find(x => !x.said && x.period < (placeInTime(a.era) ?? 99));
            if (turn) turn.said = a;
        }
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
        for (const x of turnsOf(names, aliasesOf(names))) if (x.answer && !x.answer.yes) denied.push({ name: x.answer.name, text: x.answer.text || `it did not happen that ${x.what}`, era: x.answer.era, at: x.answer.at, turn: x.period, given: [] });
    }
    const changes = cfg.storyChanges ? mergeChanges(index, [...denied, ...(state.changes?.notes ?? []).filter(n => begunBy(n.era))].filter(n => !(state.changes?.struck ?? []).includes(`${n.name}|${n.text}`)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) : [];
    const asks = [];
    // A family name is shared, so one of the two has to be the very name the other was called by.
    const changeOf = person => {
        const all = changes.filter(c => c.names.some(n => person.aliases.has(n)) || person.names.some(n => c.keys.includes(norm(n))));
        return all.length ? { at: Math.max(...all.map(c => c.at ?? -1)), given: all.flatMap(c => c.given), turn: all.find(c => c.turn !== undefined)?.turn } : undefined;
    };
    /** The first message in which the bot gave this person this code. */
    const firstGiven = (person, code) => Math.min(Infinity, ...(state.changes?.codes ?? []).filter(c => c.code === code && c.names.some(n => person.aliases.has(norm(n)))).map(c => c.first ?? Infinity));
    /** One of the player's facts says something about this person that canon's course may not survive. */
    const factChanges = person => cfg.storyChanges && (state.facts ?? []).some(line => RE_FACT_CHANGES.test(line) && inFacts(person, factText(line)));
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
        if (known.some(x => GONE_STATE.test(stateTitle(x.e)))) return null;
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
        const change = changeOf(person);
        const powerOnly = !!change && change.turn === undefined && change.given.some(g => g.names.some(n => person.aliases.has(norm(n))) && all.some(e => e.early && e.code === g.code));
        const changed = (!!change && !powerOnly) || factChanges(person);
        let held = null, heldAs = null, asked = false;
        if (cfg.storyChanges && !longAgo) for (const x of turnsOf(person.names, person.aliases)) {
            if (x.answer ? x.answer.yes || change?.turn === undefined : x.coded && !changed) continue;
            if (!x.answer) {
                if (!x.met && !changed) continue;
                // A bot that never answers: canon, unless the story had already changed this person.
                if (x.since >= TURN_ASKED && !changed) continue;
                if (x.since < TURN_ASKED) { asked = true; asks.push({ label: person.label, what: x.what }); }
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
                if (!change) earlyReached.push({ label: person.label, code: e.code, title: stateTitle(e) });
            } else if (!e.early.after || states.some(x => x.code === e.early.after && reachedEarly(person, x))) {
                earlyMenu.push({ label: person.label, code: e.code, title: stateTitle(e), when: e.early.when });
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
                    options: options.map(e => ({ code: e.code, title: stateTitle(e), current: e.code === chosen?.code })),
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
                : storyOver && !offCourse && !ownPortrait ? 'dossier (the story is over)' : '';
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
    result.changes = changes.map(({ keys, names, at, given, turn, ...rest }) => rest);
    result.asked = asks;
    result.changesText = cfg.storyChanges ? formatChanges(changes, earlyReached, earlyMenu, asks) : '';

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

return { CHARACTER_DEFAULTS, normalizeName, buildCharacterIndex, dossierPagesToKeep, dossierPageExtras, findDossier, findDossierRequests, findMentions, namesSomeone, findSceneLineMentions, findContacts, splitRecord, addRecordInfo, addStartingStates, cutRecord, formatStateMenu, mergeChanges, whoIsPlayed, formatPlayer, formatChanges, selectCharacters, isCharactersBook };
})();

// ---- lib/fronts.js ----
const __mha_fronts = (() => {
const { normalizeEra } = __mha_core;
const { normalizeName } = __mha_characters;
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
 * @returns {{arc: string, uid: number, title: string, pace: string, step: number, steps: number, label: string, moved: number, held: boolean,
 *   here: string[], shown: string[], text: string}|null} null when no event of the period is under way. `here` are the
 *   labels of the fronts left out because the player is on them, `shown` those sent, `text` the note ('' when
 *   every front with a line is one the player is on)
 */
function frontsNow(timetables, trail, era, present, cfg = FRONTS_DEFAULTS) {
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
    const lines = [];
    const far = [];
    for (const f of arc.fronts) {
        if (here.has(f.id)) continue;
        if (step.now[f.id]) lines.push(`- ${f.label}: ${step.now[f.id]}`);
        if (step.far[f.id]) far.push(step.far[f.id]);
    }
    const shown = arc.fronts.filter(f => !here.has(f.id) && step.now[f.id]).map(f => f.label);
    const text = lines.length ? formatFronts(arc.title, lines, far) : '';
    return {
        arc: arc.id, uid: arc.uid, title: arc.title, pace: arc.pace,
        step: progress.step, steps: arc.steps.length, label: step.label, moved: progress.moved, held: progress.held,
        here: arc.fronts.filter(f => here.has(f.id)).map(f => f.label), shown, text,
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

// ---- src/backend.js ----
const __mha_backend = (() => {
const { DEFAULT_SETTINGS, SENSITIVITY, buildIndex, showsThisWorld, isNotEnglish, isFewWords, isTooLittle, NOT_SURE_NOTE, readState, readChanges, readProgress, sceneTrail, readTracker, select, rankScenes, searchTitles, normalizeEra, scenesElsewhere, earlierYears, memoryScene, afterFlashback, ELSEWHERE_NOTE, MEMORY_NOTE, cleanFacts, formatFacts, FACTS_LIMIT } = __mha_core;
const { CHARACTER_DEFAULTS, buildCharacterIndex, selectCharacters, findDossier, dossierPagesToKeep, dossierPageExtras, findMentions, namesSomeone, normalizeName, addRecordInfo, addStartingStates, cutRecord } = __mha_characters;
const { WORLD_DEFAULTS, buildWorldIndex, buildPlaceIndex, selectWorld, matchTextOf, hideLaterLines, periodNumber, undatedQuirkPage } = __mha_world;
const { FRONTS_DEFAULTS, readTimetables, frontsNow } = __mha_fronts;
const { hasEmbeddedRules, charactersFactsFromEntries, worldFactsFromEntries } = __mha_embedded;
/**
 * MHA - Helper Bot Extension — Lumiverse (Spindle) backend.
 *
 * A port of the SillyTavern extension's index.js. The routing itself is the same code (lib/core.js,
 * lib/characters.js, lib/world.js, lib/embedded.js, unchanged); only the glue to the app is new:
 *   - a world info interceptor, which runs just before Lumiverse activates its lorebooks: it reads the era, scene,
 *     cast and state codes from the chat, picks what fits from the three MHA books, sends the picks of each book
 *     as one entry and leaves the rest of those books out of the scan. Other lorebooks are untouched;
 *   - a prompt interceptor, which adds the scene menu, the state menu and the player's facts for the story as a
 *     note inside the chat history (SillyTavern's "extension prompt");
 *   - messages to and from the drawer tab (frontend.js), which replaces SillyTavern's settings panel and the slash
 *     commands /mha-story, /mha-pin, /mha-era, /mha-fact, /mha-changed and /mha-dossier.
 * Whom the player plays and what the card is about are read through Lumiverse's own macros ({{persona}}, {{description}}
 * and so on), which needs no permission.
 *
 * Lumiverse keeps a lorebook entry's text and its extensions when it imports a SillyTavern book, but not its
 * number (uid) or its insertion order, which the rules use to break ties. A book whose entries carry
 * extensions.mha_st = { uid, order } gives both back exactly; without it the import's display order stands in.
 */






const MODULE = 'mha_story_router';
/** The router logic this port carries (the SillyTavern extension's version). */
const ROUTER_VERSION = '1.31.2';
/** The version of this port, the same as in spindle.json. */
const PORT_VERSION = '0.4.1';
const SCENE_BASE_ORDER = 210;
/** A decision older than this is not used for the scene menu of a generation. */
const FRESH_MS = 120000;
const SITUATION_ERA = 'WORLD';
const SITUATION_MIN_SCORE = 35;
const ALL_DEFAULTS = Object.freeze({ ...DEFAULT_SETTINGS, ...CHARACTER_DEFAULTS, ...WORLD_DEFAULTS, ...FRONTS_DEFAULTS });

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
    storyChanges: 'bool', playerCharacter: 'bool',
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
    };
}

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

function decide(worlds, messages, cfg, prefs, dossierAsk, who) {
    const started = now();
    const current = messages.map(m => ({ mes: m.mes, is_user: m.is_user }));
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
    let earlier = storyBook ? earlierYears(storyBook, era, state, messages.filter(m => m && !m.is_user).length, memory) : null;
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
        fronts: null, earlier: null, backTo: null, tracker: null, removed: null, changed: null, player: null,
        state: { era: null, eraSource: state.eraSource, sceneTitle: '', beat: '', location: '', cast: [] },
        duplicateBooks: false,
    };
    const tracker = readTracker(backNow ?? messages);
    const chatTexts = () => messages.map(m => String(m.mes ?? ''));
    const changes = cfg.storyChanges || cfg.playerCharacter ? readChanges(messages) : null;
    if (changes) changes.struck = prefs.struck;
    const setup = messages.filter(m => m?.is_user).slice(0, 2).map(m => String(m.mes ?? '').slice(0, 6000)).join('\n');
    const routed = { ...state, era, changes, persona: { name: who?.name ?? '', text: who?.text ?? '' }, setup, dossierRequests: dossierAsk, trackerPresent: cfg.trackerPresence ? tracker.present : [], trackerSeen: tracker.present, chatTexts, facts: prefs.facts ?? [] };
    const rulesOf = id => books.get(id)?.rules ?? null;

    const out = [];
    if (cfg.enabled) {
        const seenIds = new Set();
        for (const id of worlds.story) {
            const index = books.get(id)?.story;
            if (!index) continue;
            const progress = cfg.sceneMenu ? readProgress(messages, era) : null;
            const result = select(index, state, cfg, { ...prefs, progress });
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
            const result = selectWorld(rules, routed, cfg, { presentPeople: cast?.presentPeople ?? [], places: book.places });
            const situations = book.situations;
            if (result.active && situations && cfg.maxSituations > 0) {
                const matching = rankScenes(situations, SITUATION_ERA, state, { ...cfg, neighbourEras: false })
                    .filter(x => x.passes && x.combined >= SITUATION_MIN_SCORE && ((rules.byUid.get(x.doc.uid).def >> BigInt(eraIdx)) & 1n) === 1n);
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
    const fronts = timetables?.size ? frontsNow(timetables, sceneTrail(messages), era, new Set(cast?.physical ?? []), cfg) : null;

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
    const parts = [facts, played, changed, fronts, earlier, back, menu?.text, states].filter(Boolean);
    if (decision?.unsure && parts.length) parts.unshift(NOT_SURE_NOTE);
    return parts.join('\n');
}

/** An entry with no mark of its own, such as the characters book's always-on page, says in its title that it is one of these ("MHA — ...", or a period's code). */
const SAYS_MHA = /^\s*MHA(?: Story)?\s*[—–-]|\bMHA-(?:FILM-|VIG-(?:FB-)?)?\d\d(?!\d)/;

/** The answer for a chat from another world: every MHA entry left out (index.js's takeOut). */
function takeOut(decision, cfg) {
    const removed = { story: 0, characters: 0, world: 0 };
    const disabled = [];
    const kinds = [...(cfg.enabled ? ['story'] : []), ...(cfg.routeCharacters ? ['characters'] : []), ...(cfg.routeWorld ? ['world'] : [])];
    for (const kind of kinds) for (const id of decision.worlds[kind]) {
        const { entries, rules } = books.get(id);
        const ours = e => isStoryEntry(e) || !!e.extensions?.mha_router || !!e.extensions?.mha_atlas || (!!rules && rules.byUid.get(e.uid)?.comment === e.comment) || SAYS_MHA.test(e.comment ?? '');
        for (const e of entries) {
            if (!ours(e)) continue;
            removed[kind]++;
            if (!e.disable) disabled.push(e.id);
        }
    }
    return { disabled, forced: [], mutated: [], sent: [], removed };
}

/** SillyTavern puts lorebook text in insertion order, lowest first; equal orders come out last-listed first. */
const byInsertion = (a, b) => a.order - b.order || b.uid - a.uid;

/**
 * Turns a decision into the interceptor's answer: for each routed book, the entries it sends, joined into one
 * entry (the "carrier") in SillyTavern's order, and every other entry of the book its rules cover left out.
 * Joining keeps the book's text together and in order, and makes sure Lumiverse's entry groups cannot drop a pick.
 */
function answerFor(decision, cfg) {
    const disabled = [];
    const forced = [];
    const mutated = [];
    const sent = [];
    const removed = { story: 0, characters: 0, world: 0 };
    const period = cfg.hideLater ? periodNumber(decision.state?.era) : null;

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
            if (!isStoryEntry(e)) continue;
            const pick = picks.get(e.uid);
            if (native.has(e.uid) && !pick) continue;
            if (!pick || e.disable) {
                if (pick) pick.skipped = 'disabled in the lorebook';
                removed.story++;
                if (!e.disable) disabled.push(e.id);
                continue;
            }
            let text = e.content;
            if (pick.text) text = pick.text;
            else if (pick.memory) text = `${MEMORY_NOTE}\n${e.content}`;
            else if (pick.elsewhere) {
                text = `${ELSEWHERE_NOTE}\n${e.content}`;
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
        tables.push({ world, rules, picks, counter: 'characters', covers: e => rules.byUid.get(e.uid)?.comment === e.comment && (rules.routable.has(e.uid) || picks.has(e.uid)) });
    }
    for (const { world, result } of decision.atlas) {
        if (!result.active) continue;
        const rules = books.get(world).rules;
        tables.push({ world, rules, picks: new Map(result.picks.map(p => [p.uid, p])), counter: 'world', covers: e => rules.byUid.get(e.uid)?.comment === e.comment });
    }
    for (const table of tables) {
        const parts = [];
        for (const e of books.get(table.world).entries) {
            if (!table.covers(e)) continue;
            const pick = table.picks.get(e.uid);
            if (!pick || e.disable) {
                if (pick) pick.skipped = 'disabled in the lorebook';
                removed[table.counter]++;
                if (!e.disable) disabled.push(e.id);
                continue;
            }
            let text = e.content;
            if (pick.cut) {
                text = cutRecord(table.rules, e.content, pick.cut);
                if (!text) {
                    pick.skipped = 'nothing of it may go out yet';
                    removed[table.counter]++;
                    disabled.push(e.id);
                    continue;
                }
                pick.chars = text.length;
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
    const answer = decision.otherWorld ? takeOut(decision, cfg) : answerFor(decision, cfg);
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
    const branches = index ? [...index.branches].map(([code, docs]) => ({ code, label: docs.find(d => d.kind === 'outcome')?.title ?? docs[0]?.chapterTitle ?? code, on: prefs.branches.includes(code) })) : null;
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
        branches,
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
        case 'branch': {
            const code = String(payload.code ?? '');
            await save(prefs => ({ branches: payload.on ? [...new Set([...prefs.branches, code])] : prefs.branches.filter(x => x !== code) }));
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
        if (cfg.notify && !(context.isDryRun ?? context.dryRun) && context.generationType !== 'quiet') notify(state.decision, context.userId);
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
spindle.onFrontendMessage((payload, userId) => {
    onFrontend(payload, userId).catch(error => {
        log.error('could not handle a request from the tab', error);
        notice(userId, `Something went wrong: ${error?.message ?? error}`, 'error');
    });
});
spindle.on('CHAT_SWITCHED', (payload, userId) => {
    sendState(userOf(userId), payload?.chatId ?? null).catch(() => {});
    if (payload?.chatId) prepare(userOf(userId));
});
setTimeout(() => { prepare(); }, 2000);
log.info(`ready, router ${ROUTER_VERSION}, Lumiverse port ${PORT_VERSION}`);

return {  };
})();
