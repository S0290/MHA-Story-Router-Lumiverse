/**
 * MHA - Helper Bot Extension — Lumiverse (Spindle) frontend: one drawer tab with the settings, this chat's era,
 * pins, facts, gender swaps, what-ifs and dossier requests, and what the router picked for the last reply.
 * Everything is decided in the backend; this file only shows it and sends the changes.
 */
import { createWindow } from './window.js';
import NOTEBOOK_CSS from './notebook.css';

const HINTS = {
    enabled: 'Picks scene entries from the HUD\'s era and what is happening, instead of the book\'s own keys.',
    sceneMenu: 'Adds a short list of this era\'s scenes to the prompt. The bot answers with Scene=05.02 in its routing comment, and that scene is loaded on the next turn.',
    skipHint: 'When your message asks for a time skip of a week or more ("2 months later", "Timeskip three weeks."), or the last reply jumped the clock and kept the era, the scene menu lists the periods that follow with roughly when each falls, and asks the bot to set the period that fits where the story stands. About 250 tokens on those turns only.',
    leadWhenOver: 'A story of its own seldom plays an arc\'s last scenes, so the bot used to stay in a finished arc until you wrote "Set stage". With this on, once the arc\'s main event is over in your story, the bot is told so, and that the next arc begins with the next new day or time jump, also in a scene that is not from canon. Between arcs that lie weeks apart it goes by the story\'s date. When a new day begins and no scene of the arc has come up for a while, the bot is asked where the story stands. About 250 to 400 tokens on those turns only.',
    leadOnMatch: 'A story of its own does not pass through a period\'s last scenes, so the usual lead into the next period never comes up. With this on, once the bot has named no scene two replies in a row, whenever a scene of the following period matches the moment well enough to be loaded, or your newest message points at one, the menu also lists that period\'s matching scenes and tells the bot to switch the period code if its reply plays one.',
    markElsewhere: 'Some canon scenes that load are about other people somewhere else. With this on, such a scene is sent with one line saying that nobody in the current scene sees it or knows of it. The lorebook is not changed.',
    otherFronts: 'When an event is fought on several fronts at once (U.S.J., Kamino, Deika, the war at Gunga and Jaku, the final war, the films\' climaxes), the story book has a timetable that lines the fronts up. With this on, every reply the bot is sent what is happening at this moment on the fronts the player is not on, so the rest of the battle goes on: one line per front, about 150 to 400 tokens. A front whose people are in the scene is left out, because the role-play decides what happens there.',
    frontsEvery: 'The event moves to its next step when the bot names a scene of that step. In a battle it also moves one step on by itself after this many replies in a row in which it did not, so the other fronts go on while the player stays in one place or leaves the book\'s scenes. When time passes in the story (its clock jumps, or you write "3 hours later"), the battle goes on by that much, whatever is set here. 0: no steps by itself.',
    frontsAhead: 'A battle that moves on by itself goes at most this many steps past the furthest step whose scenes the bot has named, then waits for the story, so a long talk in the middle of a battle cannot run it to its end. Naming a later scene still brings every front up to it. 0: it never moves by itself.',
    disclosures: 'The story book has a page on who knows which secret. It is sent only when a secret is being talked about, only the sections that matter, and only what has been revealed by the current period (300 to 600 tokens when it loads).',
    playedScenes: 'A scene the bot has named earlier in this chat has been played. With this on, the menu does not offer it again, the upcoming beats skip it, one line tells the bot what has been played, and it is not loaded again because its wording fits. The same goes for scenes the story has skipped, but for one or two right behind it.',
    holdAhead: 'The furthest chapter the bot has named in this era counts as where the story is. Scenes found by wording from further on than the leeway stay out, so the bot is not shown how an arc ends while it is beginning. Needs the scene menu.',
    guardFromMatch: 'When the bot answers the menu with Scene=none reply after reply, after two such replies the story\'s place is taken from the scene of the period that matches the moment best.',
    moveOnStall: 'When the bot names a scene and then answers Scene=none, and three of the five best matches lie in the same later chapter, the story counts as being in that chapter until the bot names a scene again.',
    routeCharacters: 'People in the scene get the portrait for the current era and the state the bot assigned. People only talked about get their short entry. A limit of 0 means everyone.',
    mentionCards: 'People talked about who have no short entry for the period get a card: the basic-info lines of their portrait, about 50 tokens, marked as talked about and not in the scene. Up to ten a turn.',
    trackerPresence: 'Some setups have the bot end each reply with a hidden World_Update block that tracks who is in the scene. With this on, people it places in the scene get their entries too. Without such a block this does nothing.',
    contactsPresent: 'The bot often leaves whoever is on the phone or writing messages out of the Cast line, and they then count as merely talked about. With this on, someone the bot\'s latest reply shows speaking over a phone, a radio or an earpiece, or writing in a chat, gets their portrait and state like everyone else in the scene. Up to four people a turn. The same goes for someone hidden: inside a wall, in the dark or behind a door, when the HUD\'s Scene line names them and somebody in the reply speaks to them by name.',
    creaturesPresent: 'A creature page (Nomu, High-End Nomu, the Monster Cat) loads when the bot\'s latest reply or the HUD\'s Scene line names it. About 100 to 250 tokens each.',
    backstory: 'When your message or the bot\'s last reply turns to the past, each person in the scene whom they name gets the Backstory section of their long record (up to three people, about 200 to 800 tokens each). It stops before the period being played, and before anything that would give a secret away unless the story or your facts have already brought it up.',
    mannerWhenThin: 'People with only a short entry in some periods also get Speech style, then Mannerisms, then Personality from their long record, until they have about 1,500 tokens. Up to four people per turn.',
    stateMenu: 'Lists, for up to four people in the scene, the states they can reach in this era. Without it the bot only advances people whose codes it happens to know.',
    menuNeedFirst: 'People the bot has given no code yet are listed before those who already have one.',
    storyChanges: 'When your story takes someone off canon\'s course (a lasting injury, a power that comes early, a death or a rescue canon does not have), the bot notes it once and the note goes back to it with every reply. From then on no canon state loads by itself for that person. About 250 tokens with every reply, plus one line per change.',
    playerCharacter: 'The bot says once whom you play and what is different about them, from your persona, your messages or your facts, whatever form they are in. Your version of a canon character then takes the place of canon\'s: none of their canon states load, and their Quirk page follows the powers you have. For a character of your own nothing changes. About 300 tokens until it has answered, about 200 after that for a changed canon character, none otherwise.',
    bookStarts: 'Someone the bot has given no code gets the state the book lists for them at the start of the period.',
    standInStates: 'People with a portrait and no state get the state they were in when the period opened (about 400 tokens), marked (now) in the menu so the bot keeps or replaces it.',
    dossiers: 'A dossier is a side character\'s page plus their whole history, later events included (about 5,000 tokens more than the page, for some heroes over 10,000). On request: sent for one reply when your message asks for it ("Show me the full dossier on Mirko") or when you ask below, and for people in the scene once the story is over (MHA-23 and MHA-24). Always: sent for everyone in the scene who has one.',
    routeWorld: 'Loads the place the HUD names, the Quirks of the people in the scene, and whatever else is named, for the current era. Situation entries are matched by wording. Rule cards and Quirk theory cards load when the scene shows several signs of one.',
    ownOrganisation: 'The page of the organisation in your HUD Affiliation line is loaded every turn, on top of the limit on named entries (about 300 to 500 tokens).',
    hideLater: 'Lines marked with a later period code, such as (MHA-22), are left out until the story reaches that period. The lorebook itself is not changed.',
    notify: 'Shows a short notice of the scenes, people and world entries picked, on each reply.',
};

/** Shorter ones for the plain fields: shown when the pointer rests on them, and in the notebook. */
const TIPS = {
    sensitivity: 'How clear the match between a scene and the moment has to be before the scene is loaded. High success finds the scene most often and now and then brings one that does not belong; Strict only takes what is beyond doubt.',
    maxScenes: 'Upper limit on scenes of the story book per reply. With the scene menu on, most of them come from the bot\'s own choice.',
    readDepth: 'How many of the latest messages are compared with the scenes. Fewer: only what is going on right now counts. More: a scene can still be found after a talk about something else.',
    lookahead: 'Also adds this many scenes that follow the best match in its chapter, so the bot knows what comes next. The scene menu has a number of its own for this, further down.',
    neighbourEras: 'Covers a HUD whose period lags behind the story or runs ahead of it by one. It is also needed for the lead into the next period.',
    menuNext: 'How many scenes after the present one the menu offers as next.',
    menuOthers: 'How many further scenes the menu offers because their wording fits the moment.',
    chosenLookahead: 'How many scenes after the one the bot has named are loaded with it, so it knows where the scene is heading.',
    menuDepth: 'How many messages from the end of the chat the note with the menu stands. 1 puts it just before your newest message. 0 puts it after that, where the bot heeds it most, but it then stands between your message and the reply.',
    aheadChapters: 'How many chapters past the furthest one the bot has named may still load because their wording fits.',
    maxPeople: 'Upper limit on people who get full pages. 0 means everyone in the scene. With a limit, the order of the Cast line decides who comes first.',
    namedCountsAsPresent: 'Whoever you name gets their full pages at once, also when the bot has not put them into the Cast line yet. Off: they get the short entry until it does.',
    mentionEntries: 'Somebody who is talked about but not there gets a few lines instead of the full pages. Off: nothing is loaded for them.',
    maxMentions: 'Upper limit on short entries for people who are only talked about. 0 means everyone mentioned.',
    maxWorld: 'Upper limit on places, organisations, Quirks and the like that load because somebody has named them.',
    maxQuirks: 'Upper limit on the Quirk pages the people in the scene bring with them. 0 means one for everyone. They do not count towards the limit above.',
    maxSituations: 'Upper limit on pages that describe one particular moment and are found by wording. 0 switches them off.',
    maxRules: 'Upper limit on cards that say how fights, injuries, arrests and the like work. One loads when the scene shows several signs of it.',
    maxTheory: 'Upper limit on cards about Quirks in general: types, limits, awakening and so on. They are counted apart from the rule cards.',
    maxEveryday: 'Upper limit on pages about homes, work, shops, clinics and the like that load by signs in the scene, and on the page for what you ask about the world of the heroes (getting into U.A., a licence, the ranking). 0 switches them off; what is named still loads.',
};

/** The settings, in the order of the SillyTavern panel. */
const FORM = [
    { section: 'Story lorebook' },
    { key: 'enabled', type: 'check', label: 'Route the story lorebook' },
    { key: 'sensitivity', type: 'select', label: 'Matching', options: [['strict', 'Strict — only very clear matches'], ['balanced', 'Balanced — fewer scenes, fewer misses'], ['high', 'High success — recommended'], ['loose', 'Loose — most scenes, some off-topic']] },
    { key: 'maxScenes', type: 'number', label: 'Scenes per turn', min: 0, max: 12 },
    { key: 'readDepth', type: 'number', label: 'Messages to read', min: 1, max: 10 },
    { key: 'lookahead', type: 'number', label: 'Next beats to add', min: 0, max: 3 },
    { key: 'neighbourEras', type: 'check', label: 'Allow a scene from the era just before or after' },
    { key: 'sceneMenu', type: 'check', label: 'Scene menu: let the bot name the canon scene' },
    { key: 'menuNext', type: 'number', label: 'Upcoming beats listed', min: 0, max: 8 },
    { key: 'menuOthers', type: 'number', label: 'Other candidates listed', min: 0, max: 12 },
    { key: 'chosenLookahead', type: 'number', label: 'Beats loaded after the bot\'s scene', min: 0, max: 3 },
    { key: 'menuDepth', type: 'number', label: 'Menu position (messages from the end)', min: 0, max: 6 },
    { key: 'skipHint', type: 'check', label: 'At a time skip, show the bot the periods that follow' },
    { key: 'leadWhenOver', type: 'check', label: 'When an arc\'s main event is over, tell the bot to go on to the next arc' },
    { key: 'leadOnMatch', type: 'check', label: 'In a story of its own, lead into the next period when its scenes match the moment' },
    { key: 'markElsewhere', type: 'check', label: 'Mark scenes that take place elsewhere' },
    { key: 'otherFronts', type: 'check', label: 'Move the other fronts of a battle on and tell the bot where they stand' },
    { key: 'frontsEvery', type: 'number', label: 'Battle moves on by itself every (replies)', min: 0, max: 20 },
    { key: 'frontsAhead', type: 'number', label: 'Goes on by itself at most (steps past the last scene named)', min: 0, max: 20 },
    { key: 'disclosures', type: 'check', label: 'Send the page on who knows what when a secret is in play' },
    { key: 'playedScenes', type: 'check', label: 'Remember scenes already played' },
    { key: 'holdAhead', type: 'check', label: 'Hold back scenes from chapters the story has not reached' },
    { key: 'guardFromMatch', type: 'check', label: 'In a story of its own, take its place in the period from the best match' },
    { key: 'moveOnStall', type: 'check', label: 'Move a story on when it has left the chapter it was following' },
    { key: 'aheadChapters', type: 'number', label: 'Chapters of leeway', min: 0, max: 20 },
    { section: 'Characters lorebook' },
    { key: 'routeCharacters', type: 'check', label: 'Route the characters lorebook' },
    { key: 'maxPeople', type: 'number', label: 'People per turn (0 = everyone)', min: 0, max: 60 },
    { key: 'maxMentions', type: 'number', label: 'Short entries per turn (0 = everyone)', min: 0, max: 60 },
    { key: 'namedCountsAsPresent', type: 'check', label: 'People you name in your message count as present' },
    { key: 'mentionEntries', type: 'check', label: 'Short entries for people only mentioned' },
    { key: 'mentionCards', type: 'check', label: 'A short card for people talked about who have no short entry' },
    { key: 'trackerPresence', type: 'check', label: 'Count people a scene tracker places in the scene' },
    { key: 'creaturesPresent', type: 'check', label: 'Count creatures the bot\'s reply names (Nomu, High-Ends)' },
    { key: 'contactsPresent', type: 'check', label: 'Count people who are calling, texting or hidden as present' },
    { key: 'backstory', type: 'check', label: 'Add a person\'s backstory when the scene turns to their past' },
    { key: 'mannerWhenThin', type: 'check', label: 'Add how a person speaks and behaves when little else is loaded for them' },
    { key: 'stateMenu', type: 'check', label: 'State menu: let the bot move people on to their next state' },
    { key: 'menuNeedFirst', type: 'check', label: 'State menu: people without a code first' },
    { key: 'bookStarts', type: 'check', label: 'Start people in the state the book lists for the period' },
    { key: 'storyChanges', type: 'check', label: 'Keep what your story changes about people' },
    { key: 'playerCharacter', type: 'check', label: 'Your version of a canon character outranks canon\'s' },
    { key: 'standInStates', type: 'check', label: 'A stand-in state for people the bot gave none' },
    { key: 'dossiers', type: 'select', label: 'Dossiers (whole history)', options: [['off', 'Off'], ['request', 'On request'], ['always', 'Always (spoilers)']] },
    { section: 'World lorebook' },
    { key: 'routeWorld', type: 'check', label: 'Route the world lorebook' },
    { key: 'maxWorld', type: 'number', label: 'Named entries per turn', min: 0, max: 30 },
    { key: 'maxQuirks', type: 'number', label: 'Quirks of people in the scene (0 = everyone)', min: 0, max: 60 },
    { key: 'maxSituations', type: 'number', label: 'Situation entries per turn', min: 0, max: 6 },
    { key: 'maxRules', type: 'number', label: 'Rule cards per turn (0 = off)', min: 0, max: 6 },
    { key: 'maxTheory', type: 'number', label: 'Quirk theory cards per turn (0 = off)', min: 0, max: 6 },
    { key: 'maxEveryday', type: 'number', label: 'Everyday life pages per turn: homes, work, shops, clinics (0 = off)', min: 0, max: 6 },
    { key: 'ownOrganisation', type: 'check', label: 'Load the page of your own organisation (HUD Affiliation line)' },
    { key: 'hideLater', type: 'check', label: 'Leave out lines dated later than the current period' },
    { section: 'Notices' },
    { key: 'notify', type: 'check', label: 'Show what was picked on each reply' },
];

const TAB_CSS = `
.mha-root { padding: 10px 12px 24px; font-size: 13px; line-height: 1.45; color: var(--lumiverse-text); }
.mha-root h3 { font-size: 13px; font-weight: 600; margin: 14px 0 6px; padding-top: 10px; border-top: 1px solid var(--lumiverse-border); }
.mha-root h3:first-child { border-top: none; padding-top: 0; margin-top: 0; }
.mha-root .mha-row { display: flex; gap: 8px; align-items: center; margin: 5px 0; }
.mha-root .mha-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 4px 10px; align-items: center; margin: 4px 0; }
.mha-root label.mha-check { display: flex; gap: 8px; align-items: flex-start; margin: 6px 0; cursor: pointer; }
.mha-root label.mha-check input { margin-top: 2px; flex: none; }
.mha-root .mha-hint { display: block; opacity: 0.7; font-size: 12px; margin: -2px 0 6px 24px; }
.mha-root input[type=text], .mha-root input[type=number], .mha-root select, .mha-root textarea {
  width: 100%; box-sizing: border-box; padding: 5px 8px; background: var(--lumiverse-fill); color: var(--lumiverse-text);
  border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius, 6px); font: inherit; }
.mha-root textarea { min-height: 80px; resize: vertical; }
.mha-root button { padding: 4px 10px; background: var(--lumiverse-fill); color: var(--lumiverse-text); border: 1px solid var(--lumiverse-border);
  border-radius: var(--lumiverse-radius, 6px); cursor: pointer; white-space: nowrap; font: inherit; }
.mha-root button.mha-notebook { width: 100%; padding: 8px 10px; font-weight: 600; }
.mha-root button:hover { background: var(--lumiverse-fill-subtle); }
.mha-root .mha-list { display: flex; flex-direction: column; gap: 3px; margin: 4px 0; }
.mha-root .mha-item { display: flex; gap: 8px; align-items: center; justify-content: space-between; font-size: 12px; }
.mha-root .mha-status { font-size: 12px; padding: 8px; border-radius: var(--lumiverse-radius, 6px); border: 1px solid var(--lumiverse-border);
  background: var(--lumiverse-fill-subtle); overflow-wrap: anywhere; }
.mha-root .mha-book { font-weight: 600; margin-top: 6px; }
.mha-root .mha-pick { margin: 2px 0; }
.mha-root .mha-sub { margin: 1px 0 1px 14px; }
.mha-root .mha-tag { display: inline-block; padding: 0 5px; border-radius: 4px; background: var(--lumiverse-fill); font-size: 11px; opacity: 0.85; }
.mha-root .mha-dim { opacity: 0.7; }
.mha-root .mha-warn { color: var(--lumiverse-warning, #d9a441); }
.mha-root .mha-menu { white-space: pre-wrap; font-size: 11px; opacity: 0.85; margin: 4px 0; }
.mha-root .mha-notice { margin: 6px 0; padding: 6px 8px; border-radius: var(--lumiverse-radius, 6px); background: var(--lumiverse-fill-subtle); font-size: 12px; }
.mha-root .mha-notice.mha-error { color: var(--lumiverse-danger, #e06c6c); }
.mha-root details > summary { cursor: pointer; margin: 4px 0; }
.mha-root .mha-version { opacity: 0.6; font-size: 11px; }
`;

const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3.5h9.5L16 6v10.5H4z"/><path d="M7 8h6M7 11h6M7 14h4"/></svg>';

const BOOK_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5z"/><path d="M8 3v14M3.5 6.5h2M3.5 10h2M3.5 13.5h2"/></svg>';

export function setup(ctx) {
    const removeStyle = ctx.dom.addStyle(TAB_CSS);
    const tab = ctx.ui.registerDrawerTab({
        id: 'mha-router',
        title: 'MHA - Helper Bot Extension',
        shortName: 'MHA',
        description: 'Story, character and world routing for the MHA lorebooks',
        keywords: ['mha', 'story', 'router', 'lorebook', 'scene', 'facts'],
        headerTitle: 'MHA Helper',
        iconSvg: ICON,
    });

    const el = (tag, attrs = {}, text) => {
        const node = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'class') node.className = v;
            else node.setAttribute(k, v);
        }
        if (text !== undefined) node.textContent = text;
        return node;
    };
    // What is pressed here is meant for the chat the tab is showing, which is not always the one just opened.
    let shownChat = null;
    const OF_THE_CHAT = new Set(['era', 'facts', 'pin', 'unpin', 'whatif', 'swaps', 'swap', 'strike', 'restore', 'dossier']);
    /** The chat this window shows, when Lumiverse says so: another device can have another one open. */
    const chatHere = () => { try { return ctx.getActiveChat?.()?.chatId || undefined; } catch { return undefined; } };
    const send = payload => ctx.sendToBackend({ ...payload, ...(chatHere() ? { here: chatHere() } : {}), ...(shownChat && OF_THE_CHAT.has(payload.type) ? { chatId: shownChat } : {}) });

    const root = el('div', { class: 'mha-root' });
    tab.root.appendChild(root);

    const openNotebook = el('button', { type: 'button', class: 'mha-notebook' }, 'Open the Hero notebook');
    root.appendChild(openNotebook);

    // ---- this chat ----
    root.appendChild(el('h3', {}, 'This chat'));
    const eraGrid = el('div', { class: 'mha-grid' });
    eraGrid.appendChild(el('label', { for: 'mha-era' }, 'Era'));
    const eraInput = el('input', { id: 'mha-era', type: 'text', placeholder: 'Automatic' });
    eraInput.addEventListener('change', () => send({ type: 'era', value: eraInput.value }));
    eraGrid.appendChild(eraInput);
    root.appendChild(eraGrid);

    const findRow = el('div', { class: 'mha-row' });
    const findInput = el('input', { type: 'text', placeholder: 'Find a scene to pin…' });
    const findButton = el('button', { type: 'button' }, 'Find');
    const find = () => send({ type: 'find', query: findInput.value });
    findButton.addEventListener('click', find);
    findInput.addEventListener('keydown', event => { if (event.key === 'Enter') find(); });
    findRow.append(findInput, findButton);
    root.appendChild(findRow);
    const found = el('div', { class: 'mha-list' });
    const pins = el('div', { class: 'mha-list' });
    root.append(found, pins);

    root.appendChild(el('label', { for: 'mha-facts', title: 'Where this story differs from canon, one fact per line: who is alive, who knows what, what your character is. These lines are sent with every reply as your continuity decisions, which the card ranks above any lorebook entry. They are kept with this chat only.' }, 'Facts of this story (one per line)'));
    const facts = el('textarea', { id: 'mha-facts', rows: '4', placeholder: 'Twice is alive.\nRen Aoki is a lieutenant of the Black Regiment.' });
    facts.addEventListener('change', () => send({ type: 'facts', text: facts.value }));
    root.appendChild(facts);
    const factsNote = el('small', { class: 'mha-hint', style: 'margin-left:0' });
    root.appendChild(factsNote);

    const SWAPS_TITLE = 'One person per line, by the name canon has. "Shoto Todoroki" alone makes him a girl, "Shoto Todoroki = Shoko" gives her another name as well, and what stands after a semicolon or a colon tells the bot how she looks and is, in as many words as you like (up to 4,000 characters, all on one line). Works for everybody in the books, both ways. The pages are read in the right words before they go to the bot; the lorebooks themselves stay as they are. What your persona, your facts or your first messages say about somebody counts without a line here.';
    root.appendChild(el('label', { for: 'mha-swaps', title: SWAPS_TITLE }, 'Gender swap (one person per line)'));
    const swaps = el('textarea', { id: 'mha-swaps', rows: '2', style: 'min-height:44px', placeholder: 'Shoto Todoroki = Shoko; short hair, quiet, blunt' });
    root.appendChild(swaps);
    const swapsAllLabel = el('label', { class: 'mha-check', title: 'On: these lines count in every MHA chat that has none of its own. Off: in this chat only.' });
    const swapsAll = el('input', { type: 'checkbox' });
    swapsAllLabel.append(swapsAll, el('span', {}, 'In every chat'));
    root.appendChild(swapsAllLabel);
    const sendSwaps = () => send({ type: 'swaps', text: swaps.value, everywhere: swapsAll.checked });
    swaps.addEventListener('change', sendSwaps);
    swapsAll.addEventListener('change', sendSwaps);
    const swapList = el('div', { class: 'mha-list' });
    root.appendChild(swapList);

    const dossierRow = el('div', { class: 'mha-row' });
    const dossierInput = el('input', { type: 'text', placeholder: 'Send a dossier with the next reply: a name' });
    const dossierButton = el('button', { type: 'button' }, 'Ask');
    const dossierClear = el('button', { type: 'button' }, 'Clear');
    dossierButton.addEventListener('click', () => { send({ type: 'dossier', name: dossierInput.value }); dossierInput.value = ''; });
    dossierInput.addEventListener('keydown', event => { if (event.key === 'Enter') { send({ type: 'dossier', name: dossierInput.value }); dossierInput.value = ''; } });
    dossierClear.addEventListener('click', () => send({ type: 'dossier', name: 'clear' }));
    dossierRow.append(dossierInput, dossierButton, dossierClear);
    root.appendChild(dossierRow);
    const dossierNote = el('small', { class: 'mha-hint', style: 'margin-left:0' });
    root.appendChild(dossierNote);

    const changedBox = el('div', { class: 'mha-list' });
    root.appendChild(changedBox);

    const whatIfBox = el('details');
    const whatIfHead = el('summary', {}, 'What-ifs');
    whatIfBox.appendChild(whatIfHead);
    whatIfBox.appendChild(el('small', { class: 'mha-hint', style: 'margin-left:0' }, 'Where this story has left canon for good. The pages then tell it your way, and what canon did instead stays out.'));
    const whatIfAutoLabel = el('label', { class: 'mha-check', title: 'On: a what-if is switched on when your facts, your persona, the bot\'s notes or the scenes so far show that it holds (Magne has gone on taking part after the period in which canon has her killed). Off: only what you add here, and what the bot has written into its branch comment.' });
    const whatIfAuto = el('input', { type: 'checkbox' });
    whatIfAuto.addEventListener('change', () => send({ type: 'set', key: 'autoWhatIfs', value: whatIfAuto.checked }));
    whatIfAutoLabel.append(whatIfAuto, el('span', {}, 'Switch them on when the chat shows them'));
    whatIfBox.appendChild(whatIfAutoLabel);
    const whatIfList = el('div', { class: 'mha-list' });
    whatIfBox.appendChild(whatIfList);
    const whatIfAdd = el('select', { id: 'mha-whatif-add' });
    whatIfAdd.addEventListener('change', () => { if (whatIfAdd.value) send({ type: 'whatif', id: whatIfAdd.value, do: 'add' }); });
    whatIfBox.appendChild(whatIfAdd);
    root.appendChild(whatIfBox);

    const noticeBox = el('div');
    root.appendChild(noticeBox);

    // ---- last scan ----
    const statusHead = el('div', { class: 'mha-row', style: 'justify-content:space-between;margin-top:14px' });
    statusHead.appendChild(el('h3', { style: 'border:none;padding:0;margin:0' }, 'Last scan'));
    const refresh = el('button', { type: 'button' }, 'Check now');
    refresh.addEventListener('click', () => { refresh.disabled = true; send({ type: 'refresh' }); setTimeout(() => { refresh.disabled = false; }, 4000); });
    statusHead.appendChild(refresh);
    root.appendChild(statusHead);
    const status = el('div', { class: 'mha-status' }, 'Open an MHA chat to see what the router picks.');
    root.appendChild(status);

    // ---- settings ----
    const settingsBox = el('details', { style: 'margin-top:14px' });
    settingsBox.appendChild(el('summary', {}, 'Settings'));
    root.appendChild(settingsBox);
    const controls = new Map();
    let grid = null;
    for (const item of FORM) {
        if (item.section) {
            settingsBox.appendChild(el('h3', {}, item.section));
            grid = null;
            continue;
        }
        if (item.type === 'check') {
            grid = null;
            const label = el('label', { class: 'mha-check', title: HINTS[item.key] ?? TIPS[item.key] ?? '' });
            const box = el('input', { type: 'checkbox' });
            box.addEventListener('change', () => send({ type: 'set', key: item.key, value: box.checked }));
            label.append(box, el('span', {}, item.label));
            settingsBox.appendChild(label);
            if (HINTS[item.key]) settingsBox.appendChild(el('small', { class: 'mha-hint' }, HINTS[item.key]));
            controls.set(item.key, { item, node: box });
            continue;
        }
        if (!grid) {
            grid = el('div', { class: 'mha-grid' });
            settingsBox.appendChild(grid);
        }
        const id = `mha-set-${item.key}`;
        grid.appendChild(el('label', { for: id, title: HINTS[item.key] ?? TIPS[item.key] ?? '' }, item.label));
        let node;
        if (item.type === 'select') {
            node = el('select', { id });
            for (const [value, text] of item.options) node.appendChild(el('option', { value }, text));
        } else {
            node = el('input', { id, type: 'number', min: String(item.min), max: String(item.max), step: '1' });
        }
        node.addEventListener('change', () => send({ type: 'set', key: item.key, value: item.type === 'number' ? Number(node.value) : node.value }));
        grid.appendChild(node);
        controls.set(item.key, { item, node });
        if (HINTS[item.key]) { grid = null; settingsBox.appendChild(el('small', { class: 'mha-hint', style: 'margin-left:0' }, HINTS[item.key])); }
    }
    const version = el('div', { class: 'mha-version' });
    root.appendChild(version);

    let statusNode = null;
    const showStatus = html => {
        if (statusNode) ctx.dom.uninject(statusNode);
        status.textContent = '';
        statusNode = ctx.dom.inject(status, `<div>${html}</div>`, 'beforeend');
    };

    const showNotice = (text, level) => {
        noticeBox.textContent = '';
        if (!text) return;
        const box = el('div', { class: `mha-notice${level === 'error' ? ' mha-error' : ''}` }, text);
        noticeBox.appendChild(box);
        setTimeout(() => { if (box.parentNode === noticeBox) noticeBox.removeChild(box); }, 12000);
    };

    let swapsFor;
    const render = s => {
        shownChat = s.chatId ?? null;
        for (const [key, { item, node }] of controls) {
            const value = s.settings?.[key];
            if (value === undefined || document.activeElement === node) continue;
            if (item.type === 'check') node.checked = !!value;
            else node.value = String(value);
        }
        if (document.activeElement !== eraInput) eraInput.value = s.prefs?.eraOverride ?? '';
        if (document.activeElement !== facts) facts.value = (s.prefs?.facts ?? []).join('\n');
        factsNote.textContent = s.chatId ? s.factsNote ?? '' : 'Open a chat to keep facts with it.';
        dossierNote.textContent = s.dossierAsk?.length ? `Dossier going out with the next reply: ${s.dossierAsk.join(', ')}` : '';

        pins.textContent = '';
        for (const pin of s.pins ?? []) {
            const row = el('div', { class: 'mha-item' });
            row.appendChild(el('span', {}, `Pinned: ${pin.label}`));
            const unpin = el('button', { type: 'button' }, 'Unpin');
            unpin.addEventListener('click', () => send({ type: 'unpin', uid: pin.uid }));
            row.appendChild(unpin);
            pins.appendChild(row);
        }

        /** A line of a list, with a button at its end. */
        const listRow = (box, text, button, message) => {
            const row = el('div', { class: 'mha-item' });
            row.appendChild(el('span', {}, text));
            if (button) {
                const b = el('button', { type: 'button' }, button);
                b.addEventListener('click', () => send(message));
                row.appendChild(b);
            }
            box.appendChild(row);
        };

        if (document.activeElement !== swaps) swaps.value = (s.swaps?.lines ?? []).join('\n');
        // Ticked before the first line is written, it stays ticked.
        if (s.swaps?.lines?.length || swapsFor !== shownChat) swapsAll.checked = !!s.swaps?.everywhere;
        swapsFor = shownChat;
        swapList.textContent = '';
        for (const x of s.swaps?.found ?? []) listRow(swapList, x.label, 'Remove', { type: 'swap', id: x.id, do: 'remove' });
        for (const text of s.swaps?.unknown ?? []) listRow(swapList, text);
        for (const x of s.swaps?.off ?? []) listRow(swapList, x.label, 'Undo', { type: 'swap', id: x.id, do: 'undo' });

        changedBox.textContent = '';
        const struckRow = (text, button, message) => listRow(changedBox, text, button, message);
        if (s.played) struckRow(s.played.label, 'Not right', { type: 'strike', key: s.played.key });
        if (s.changed?.length) changedBox.appendChild(el('b', {}, `Changed in this story (${s.changed.length}), as the bot has noted it`));
        for (const c of s.changed ?? []) struckRow(c.label, 'Strike out', { type: 'strike', key: c.key });
        if (s.struck) struckRow(`${s.struck} struck out`, 'Restore', { type: 'restore' });

        const w = s.whatIfs ?? { any: false, auto: true, on: [], off: [], add: [] };
        whatIfHead.textContent = w.on.length ? `What-ifs (${w.on.length})` : 'What-ifs';
        whatIfAuto.checked = !!w.auto;
        whatIfList.textContent = '';
        for (const x of w.on) listRow(whatIfList, x.label, 'Remove', { type: 'whatif', id: x.id, do: 'remove' });
        for (const x of w.off) listRow(whatIfList, x.label, 'Undo', { type: 'whatif', id: x.id, do: 'undo' });
        if (!w.any) whatIfList.appendChild(el('small', {}, s.reading ? 'The lorebooks are being read…' : 'No MHA lorebook with what-if pages has been read yet.'));
        whatIfAdd.textContent = '';
        whatIfAdd.appendChild(el('option', { value: '' }, w.any ? 'Add a what-if…' : 'Nothing to add yet'));
        for (const g of w.add) {
            const group = el('optgroup', { label: g.label });
            for (const x of g.items) group.appendChild(el('option', { value: x.id }, x.title));
            whatIfAdd.appendChild(group);
        }
        whatIfAdd.value = '';
        showStatus(s.statusHtml ?? '');
        version.textContent = `Router ${s.routerVersion ?? ''} · Lumiverse port ${s.version ?? ''}`;
    };

    // The Hero notebook: a window of its own, opened from this tab or from the menu beside the message box. Made when first wanted.
    let book = null;
    /** Whether a state is about the chat this window shows. One about another is left alone, and the right one is asked for once. */
    let agreed = null, askedFor = null;
    const isMine = chatId => {
        const here = chatHere();
        if (!here || chatId === here) { agreed = here ?? null; askedFor = null; return true; }
        // (Lumiverse may say that another chat is open a moment before this window does.)
        if (agreed === here) { setTimeout(() => { if (chatHere() !== shownChat) send({ type: 'hello' }); }, 400); return false; }
        if (askedFor === here) return true;
        askedFor = here;
        setTimeout(() => send({ type: 'hello' }), 300);
        return false;
    };
    const unsub = ctx.onBackendMessage(payload => {
        if (!payload || typeof payload !== 'object' || book?.take(payload)) return;
        if (payload.type === 'state') { if (isMine(payload.chatId)) render(payload); }
        else if (payload.type === 'notice') showNotice(payload.text, payload.level);
        else if (payload.type === 'found') {
            found.textContent = '';
            if (payload.note) found.appendChild(el('small', {}, payload.note));
            for (const r of payload.results ?? []) {
                const row = el('div', { class: 'mha-item' });
                row.appendChild(el('span', {}, r.label));
                const pin = el('button', { type: 'button' }, 'Pin');
                pin.addEventListener('click', () => { send({ type: 'pin', uid: r.uid }); found.textContent = ''; });
                row.appendChild(pin);
                found.appendChild(row);
            }
        }
    });
    // The first time the books travel to the page, which takes some seconds: the button says so meanwhile.
    const openBook = async tell => {
        openNotebook.disabled = true;
        openNotebook.textContent = 'Opening the notebook…';
        try { await (book ??= createWindow(ctx, { css: NOTEBOOK_CSS, form: FORM, hints: { ...TIPS, ...HINTS } })).open(undefined, tell); }
        finally { openNotebook.disabled = false; openNotebook.textContent = 'Open the Hero notebook'; }
    };
    openNotebook.addEventListener('click', () => { openBook(false); });
    let action = null;
    try {
        action = ctx.ui.registerInputBarAction?.({ id: 'mha_notebook', label: 'Hero notebook', iconSvg: BOOK_ICON });
        action?.onClick(() => { openBook(true); });
    } catch (error) { console.warn('[MHA - Helper Bot Extension]', 'no entry in the message box\'s menu', error); }
    const unActivate = tab.onActivate(() => send({ type: 'hello' }));
    send({ type: 'hello' });

    return () => {
        unsub();
        unActivate();
        action?.destroy?.();
        book?.destroy();
        tab.destroy();
        removeStyle();
        ctx.dom.cleanup();
    };
}
