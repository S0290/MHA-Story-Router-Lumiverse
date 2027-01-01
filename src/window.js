/**
 * The Hero notebook in Lumiverse. The notebook itself (lib/notebook.js, lib/desk.js) is SillyTavern's, unchanged; this
 * file is what it stands on: the chat, the settings, the last decision, the books' tables and the pictures come from the
 * backend, the message box is Lumiverse's own, and what is changed goes back.
 */
import { createDesk } from '../lib/desk.js';
import { shrink } from '../lib/pictures.js';
import { buildCharacterIndex } from '../lib/characters.js';
import { buildWorldIndex } from '../lib/world.js';
import { AHEAD, unpack } from '../lib/wire.js';

const MODULE = 'mha_story_router', SHELVES = ['MHA-Portraits', 'MHA-Places', 'MHA-Episodes'], WAIT_MS = 120000, LOST_MS = 15000, KNOCK_MS = 4000;
const NEEDS_IMAGES = 'Pictures need the permission "images".', OWNER_ALLOWS = 'The owner of this Lumiverse allows it: Extensions, MHA - Helper Bot Extension, permissions.';
const ICONS = {
    'arrow-down-up-across-line': 'e4af', bolt: 'f0e7', book: 'f02d', 'book-open': 'f518', burst: 'e4dc', 'chart-simple': 'e473', 'chevron-left': 'f053', 'chevron-right': 'f054', 'circle-chevron-down': 'f13a',
    dice: 'f522', download: 'f019', 'file-zipper': 'f1c6', 'folder-open': 'f07c', forward: 'f04e', gear: 'f013', hammer: 'f6e3', 'house-crack': 'e3b1', image: 'f03e', 'location-dot': 'f3c5', 'map-location-dot': 'f5a0',
    moon: 'f186', newspaper: 'f1ea', 'paper-plane': 'f1d8', 'person-running': 'f70c', rotate: 'f2f1', route: 'f4d7', scroll: 'f70e', 'shield-halved': 'f3ed', skull: 'f54c', star: 'f005', sun: 'f185', users: 'f0c0',
    'wand-magic-sparkles': 'e2ca', xmark: 'f00d',
};
const ICON_CSS = `.mha-nb .fa-solid, .mha-nb .fa-regular { font-family: 'MHA Icons'; font-weight: 900; font-style: normal; line-height: 1; display: inline-block; text-rendering: auto; -webkit-font-smoothing: antialiased; }
${Object.entries(ICONS).map(([name, code]) => `.mha-nb .fa-${name}::before { content: '\\${code}'; }`).join('\n')}
.mha-nb .fa-regular.fa-star { opacity: 0.45; }
.mha-nb button, .mha-nb select, .mha-nb input, .mha-nb textarea { font: inherit; }
.mha-nb .marginBot5 { margin-bottom: 5px; }
#mha_nb:not([data-page=settings]) .mha-nb-needs { display: none; }
.mha-nb .mha-nb-note { position: absolute; left: 16px; right: 16px; bottom: 16px; z-index: 5; margin: 0; }
#mha_nb .mha-nb-last .mha-menu { white-space: pre-wrap; margin: 4px 0; color: var(--nb-soft); }
#mha_nb .mha-nb-last .mha-book { font-weight: 700; margin-top: 8px; }
#mha_nb .mha-nb-last .mha-pick { margin: 2px 0; }
#mha_nb .mha-nb-last .mha-sub { margin: 1px 0 1px 14px; }
#mha_nb .mha-nb-last .mha-tag { display: inline-block; padding: 0 5px; border: 1px solid var(--nb-soft); border-radius: 4px; font-size: 0.9em; }
#mha_nb .mha-nb-last .mha-dim { color: var(--nb-soft); }
#mha_nb .mha-nb-last .mha-warn { color: var(--nb-wrong); }
#mha_nb .mha-nb-last summary { cursor: pointer; margin: 4px 0; }`;

/** The place pages' words (buildPlaceIndex in lib/world.js), put together again from what the backend sends of them. */
function wordingOf(world, list) {
    const docs = list.map(d => ({ ...d, fact: world.byUid.get(d.uid) })).filter(d => d.fact), df = new Map(), n = docs.length || 1;
    for (const d of docs) for (const t of new Set([...d.name, ...d.body])) df.set(t, (df.get(t) ?? 0) + 1);
    return { docs, size: docs.length, idf: t => Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5)) };
}

/**
 * @param {object} ctx Lumiverse's frontend context
 * @param {{css: string, form: object[], hints: object}} own the notebook's styles and the settings of the tab
 */
export function createWindow(ctx, { css, form, hints }) {
    // ---- asking the backend ----
    // Lumiverse hands an answer to every open tab, so that each tab needs numbers of its own.
    const own = Math.random().toString(36).slice(2, 8);
    let asks = 0;
    const open = new Map();
    /** The chat this window shows. Lumiverse itself remembers one per player, which another device can have opened since. */
    const chatHere = () => { try { return ctx.getActiveChat?.()?.chatId || undefined; } catch { return undefined; } };
    function ask(want, data = {}) {
        const id = `${own}-${++asks}`, message = { type: 'desk', id, want, chatId: s.chatId, here: chatHere(), ...data };
        // Lumiverse throws away what is sent while the line is down. So a request is sent again until the backend says it has it (a
        // picture takes longer to get there), and one that stays without an answer is asked for its answer.
        const patience = KNOCK_MS + (typeof data.data === 'string' ? data.data.length / 50 : 0);
        return new Promise((resolve, reject) => {
            const over = () => { open.delete(id); clearTimeout(entry.knock); reject(new Error('The extension did not answer.')); };
            const entry = {
                parts: [], of: 0, left: 4, resolve, reject, timer: setTimeout(over, WAIT_MS), got: false, knock: null,
                wait() {
                    clearTimeout(this.knock);
                    this.knock = setTimeout(() => {
                        if (this.of || !open.has(id)) return;
                        try { ctx.sendToBackend(this.got ? { type: 'desk-more', id, at: 0 } : message); } catch { return; }
                        this.wait();
                    }, this.got ? LOST_MS : patience);
                },
                // A long answer comes in pieces, and each one that has arrived calls for a further one. A piece that was lost on the way is asked for again.
                again() {
                    clearTimeout(this.timer);
                    this.timer = setTimeout(() => {
                        const next = Array.from({ length: this.of }, (_, i) => i).find(i => this.parts[i] === undefined);
                        if (next === undefined || !this.left--) return over();
                        ctx.sendToBackend({ type: 'desk-more', id, at: next });
                        this.again();
                    }, LOST_MS);
                },
            };
            open.set(id, entry);
            ctx.sendToBackend(message);
            entry.wait();
        });
    }
    function answered({ id, at, of, text, error }) {
        const entry = open.get(id);
        if (!entry) return;
        if (error === undefined) {
            const anew = entry.parts[at] === undefined;
            entry.parts[at] = text;
            entry.of = of;
            if (entry.parts.filter(x => x !== undefined).length < of) {
                entry.again();
                if (anew && at + AHEAD < of && entry.parts[at + AHEAD] === undefined) ctx.sendToBackend({ type: 'desk-more', id, at: at + AHEAD });
                return;
            }
        }
        clearTimeout(entry.timer);
        clearTimeout(entry.knock);
        open.delete(id);
        if (error !== undefined) return entry.reject(new Error(error));
        try { entry.resolve(JSON.parse(entry.parts.join(''))); } catch (problem) { entry.reject(problem); }
    }

    // ---- what the notebook sees ----
    const s = { chatId: null, chat: [], prefs: {}, settings: {}, sent: {}, shown: {}, card: '', persona: { name: '', text: '' }, books: {}, booksMark: '', factsNote: '', busy: false, can: {} };
    const metadata = { get [MODULE]() { return s.prefs; }, set [MODULE](v) { s.prefs = v; } };
    const context = {
        get chat() { return s.chat; }, get chatId() { return s.chatId; }, get name1() { return s.persona.name; }, chatMetadata: metadata, groupId: null,
        getCurrentChatId: () => s.chatId, saveSettingsDebounced: () => saveSettings(), saveMetadataDebounced() {},
        substituteParams: text => String(text ?? '').replace(/\{\{user\}\}/gi, s.persona.name || 'you'),
    };
    const composer = () => (ctx.composer && ctx.composer.getState().mounted ? ctx.composer : null);
    const messageBox = {
        get value() { return composer()?.getState().text ?? ''; }, set value(text) { composer()?.setText(text); },
        dispatchEvent() { return true; }, focus() { try { composer()?.focus(); } catch { /* no message box on screen */ } },
    };
    const sendButton = { click() { Promise.resolve(composer()?.send()).catch(error => toast(`The message was not sent: ${error?.message ?? error}`)); } };
    /** Lumiverse's own messages would stand behind the open notebook, so that it shows them itself. */
    const note = document.createElement('p');
    note.className = 'mha-nb-box mha-nb-note';
    note.setAttribute('role', 'alert');
    let noteTimer = null;
    const toast = (text, title) => {
        if (!dialog?.open) return void ask('toast', { text: String(text), title: title ?? 'MHA - Helper Bot Extension' }).catch(() => {});
        note.textContent = String(text);
        dialog.append(note);
        clearTimeout(noteTimer);
        noteTimer = setTimeout(() => note.remove(), 9000);
    };

    // The settings, in the shape of SillyTavern's settings panel, from which the notebook draws its page.
    const panel = document.createElement('div'), status = document.createElement('div');
    function buildPanel() {
        const make = (tag, props = {}, ...children) => { const el = Object.assign(document.createElement(tag), props); el.append(...children); return el; };
        let first = true;
        for (const f of form) {
            if (f.section) { if (!first) panel.append(make('hr')); first = false; continue; }
            const id = `mha_desk_${f.key}`, title = hints[f.key] ?? '';
            const input = f.type === 'select' ? make('select', { id }, ...f.options.map(([value, text]) => make('option', { value }, text))) : make('input', { id, type: f.type === 'check' ? 'checkbox' : 'number' });
            if (f.min !== undefined) { input.min = f.min; input.max = f.max; }
            input.addEventListener('change', () => { s.settings[f.key] = f.type === 'check' ? input.checked : f.type === 'select' ? input.value : Number(input.value); saveSettings(); });
            if (f.type === 'check') { const label = make('label', { className: 'checkbox_label', title }, input, f.label); panel.append(label); }
            else { const label = make('label', { title }, f.label); label.setAttribute('for', id); panel.append(make('div', { className: 'mha-router-grid' }, label, input)); }
        }
    }
    function fillPanel() {
        for (const f of form) if (f.key) { const input = panel.querySelector(`#mha_desk_${f.key}`); if (f.type === 'check') input.checked = !!s.settings[f.key]; else input.value = String(s.settings[f.key] ?? ''); }
    }
    const page = new Proxy(document, {
        get(target, name) {
            if (name === 'getElementById') return id => (id === 'send_textarea' ? (composer() ? messageBox : null) : id === 'send_but' ? sendButton : id === 'mha_router_plain' ? panel : id === 'mha_router_status' ? status : target.getElementById(id));
            const value = Reflect.get(target, name, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    const few = target => ({ text: () => (target === '#mha_router_facts_note' ? s.factsNote : ''), prop(name, value) { target[name] = value; return this; }, trigger(name) { target.dispatchEvent(new Event(name)); return this; } });

    // ---- pictures and files ----
    const shelves = new Map(), assets = new Map();
    let shelf = null, reading = null;
    // The pictures of the pack can also lie in the extension's own folder (dist/pictures), from where Lumiverse shows them as they are.
    const bare = name => name.replace(/\.\w+$/, '').toLowerCase();
    let names = null;
    async function readFolder() {
        const at = file => ctx.assets.url(`pictures/${file}`), found = [];
        try {
            if (!ctx.assets?.url) return found;
            names ??= await (await fetch(ctx.assets.url('pictures.json'))).json();
            // One of the first and one of the last tell whether a folder is there.
            const there = async file => { const got = await fetch(at(file)); return got.ok && /^image\//.test(got.headers.get('content-type') ?? ''); };
            await Promise.all(SHELVES.map(async shelf => {
                const list = names[shelf] ?? [];
                if (list.length && (await there(`${shelf}/${list[0]}`) || await there(`${shelf}/${list.at(-1)}`))) for (const file of list) found.push({ name: `${shelf}~${file}`, url: at(`${shelf}/${file}`), fixed: true });
            }));
        } catch (error) { console.warn('[MHA - Helper Bot Extension] the pictures in the extension\'s folder', error); }
        return found;
    }
    const readShelf = () => (reading ??= Promise.all([readFolder(), ask('pictures')]).then(([folder, kept]) => {
        const mine = new Set(kept.map(p => bare(p.name)));
        shelf = new Map([...folder.filter(p => !mine.has(bare(p.name))), ...kept].map(p => [p.name, p]));
    }).finally(() => { reading = null; }));
    const base64 = data => { let text = ''; for (let i = 0; i < data.length; i += 8192) text += String.fromCharCode(...data.subarray(i, i + 8192)); return btoa(text); };
    let fault = '';
    const keep = async (name, format, data) => {
        try {
            if (s.can.images === false) throw new Error(NEEDS_IMAGES);
            fault = '';
            return await ask('save', { name, format, data });
        } catch (error) { fault = String(error?.message ?? error); throw error; }
    };
    /** Asks for permissions with Lumiverse's own window. That one would stand behind the notebook, so the notebook steps aside meanwhile. */
    async function allow(permissions, reason) {
        const wasOpen = desk.notebook.isOpen();
        let granted = [];
        const which = `This needs the permission ${permissions.map(p => `"${p}"`).join(' and ')}.`;
        if (!ctx.permissions?.request) { toast(`${which} ${OWNER_ALLOWS}`); return false; }
        if (wasOpen) desk.notebook.close();
        try { granted = await ctx.permissions.request(permissions, { reason }); } catch (error) { console.warn('[MHA - Helper Bot Extension]', error); }
        const all = permissions.every(p => granted.includes(p));
        if (granted.includes('images')) s.can.images = true;
        if (granted.includes('chat_mutation')) s.can.messages = true;
        if (granted.includes('world_books')) s.can.books = true;
        if (granted.includes('chats')) s.can.chats = true;
        if (wasOpen) { desk.notebook.open(); showNeeds(); }
        if (all) load().catch(problem);
        else toast(`${which} ${OWNER_ALLOWS}`);
        return all;
    }
    /** Lets a file be chosen. The field lies beside the pages, where it stays while they are drawn anew. */
    async function pick(field, key) {
        if (s.can.images === false) {
            if (!await allow(['images'], 'To keep the pictures you add to the Hero notebook and to show them.')) return;
            toast('Allowed. If no window opens to choose the file, press the button once more.');
            // The page has been drawn anew, and the button on it is another one now.
            return void (key && dialog?.querySelector(`[data-key="${CSS.escape(key)}"]`)?.click());
        }
        const gone = () => { field.remove(); note.remove(); };
        dialog.append(field);
        field.value = '';
        field.addEventListener('change', gone, { once: true });
        field.addEventListener('cancel', gone, { once: true });
        field.click();
    }
    function pictures(name) {
        if (shelves.has(name)) return shelves.get(name);
        const full = file => `${name}~${file}`, retried = new Set();
        let files = null;
        const list = () => { files = [...shelf.keys()].filter(x => x.startsWith(`${name}~`)).map(x => x.slice(name.length + 1)).sort((a, b) => a.localeCompare(b)); return files; };
        const own = {
            files: () => files,
            read: async () => { await readShelf(); retried.clear(); return list(); },
            urlOf: file => shelf?.get(full(file))?.url ?? '',
            again(file) { if (retried.has(file)) return null; retried.add(file); const url = own.urlOf(file); return url ? `${url}${url.includes('?') ? '&' : '?'}again=${Date.now()}` : null; },
            async save(title, file) { const { base64: data, format } = await shrink(file, name === SHELVES[0] ? 720 : 1280); await keep(full(`${title}.${format}`), format, data); return `${title}.${format}`; },
            put: (title, data, format) => keep(full(`${title}.${format}`), format, base64(data)),
            async remove(file) {
                if (shelf?.get(full(file))?.fixed) throw new Error('This picture came with the extension. Choose another one, and that is shown in its place.');
                return ask('remove', { name: full(file) });
            },
        };
        shelves.set(name, own);
        return own;
    }
    const TYPES = { jpg: 'image/jpeg', ttf: 'font/ttf', woff2: 'font/woff2', json: 'application/json' };
    function asset(name) {
        if (!assets.has(name)) {
            const entry = { url: '', blob: null };
            entry.done = ask('asset', { name }).then(text => { entry.blob = new Blob([Uint8Array.from(atob(text), c => c.charCodeAt(0))], { type: TYPES[name.split('.').pop()] ?? '' }); entry.url = URL.createObjectURL(entry.blob); return entry.blob; });
            entry.done.catch(() => { assets.delete(name); });
            assets.set(name, entry);
        }
        return assets.get(name);
    }

    // ---- the notebook itself ----
    let frame = null, dialog = null;
    const desk = createDesk({
        version: '%VERSION%', context: () => context, settings: () => s.settings, savePrefs, rescan, persona: () => s.persona, cardText: () => s.card, busy: () => s.busy,
        books: s.books, pictures, pick: (field, key) => { pick(field, key).catch(problem); }, pictureFault: () => (fault ? ` ${fault}` : ''), news: async () => JSON.parse(await (await asset('news.json').done).text()), font: () => asset('Bangers-Regular.ttf').done.catch(() => null),
        map(name) { const a = asset(`maps/${name}`); if (!a.url) a.done.then(() => desk.notebook.refresh(), () => {}); return a.url; },
        startHint() {}, turnTo, missing: () => s.missing ?? [], advice: () => (s.advice ?? []).map(text => ['', text]),
        nothing: decision => (decision ? (decision.otherWorld ? 'This chat does not look like an MHA story, so the MHA lorebooks stay out of it.' : '') : s.problem || 'Open an MHA chat to see what the bot is given.'),
        messageElement: at => { const id = s.chat[at]?.id; return id ? ctx.dom.findMessageElement?.(id) ?? null : null; },
        jump: at => jumpTo(at), continueStory,
        document: page, $: few, createSceneBar: () => ({ draw() {}, update() {}, refresh() {}, remove() {}, on: () => false }),
        globalThis: { toastr: { info: (text, title) => { toast(text, title); return true; }, clear() {} } },
        mount(box) {
            // Lumiverse keeps the frame and takes it away with the extension.
            frame = ctx.dom.inject('body', '<div class="mha-nb-frame"></div>');
            dialog = box;
            frame.append(box);
        },
    });

    /** The bot's empty greeting instead of a page of its manual. That page may have been all that says whose bot this is, so it is remembered in the card's place. */
    async function turnTo(number) {
        const said = s.card || s.chat[0]?.mes || '';
        try { await ask('greeting', { page: number }); await load(); } catch (error) { console.warn('[MHA - Helper Bot Extension]', error); }
        s.card ||= said;
    }

    /** On the settings page: which permission is not granted, and what it would be for. */
    const needs = document.createElement('section');
    needs.className = 'mha-nb-box mha-nb-needs';
    needs.style.marginBottom = '12px';
    function showNeeds() {
        const page = frame?.querySelector('.mha-nb-body'), lines = [
            s.can.books === false && '"world_books": reads the MHA lorebooks in your library. Without it nothing of them goes to the bot unless they are attached to the chat.',
            s.can.chats === false && '"chats": tells which chat is open and keeps your facts, pins and era with it.',
            s.can.images === false && '"images": keeps and shows the pictures you add.',
            s.can.messages === false && '"chat_mutation": reads the chat as it is right now, older and hidden messages included, and lets a story go on in a new chat. Without it the notebook goes by what the last reply was sent with.',
        ].filter(Boolean);
        if (!page || !lines.length) return needs.remove();
        const text = lines.map(line => { const p = document.createElement('p'); p.textContent = line; return p; }), head = document.createElement('h3'), how = document.createElement('p');
        head.textContent = 'Not allowed in Lumiverse yet';
        how.className = 'mha-nb-dim';
        how.textContent = `${OWNER_ALLOWS}${s.can.books === false || s.can.chats === false ? '' : ' Everything else works without it.'}`;
        const go = document.createElement('button');
        Object.assign(go, { type: 'button', className: 'mha-nb-button mha-nb-on', textContent: 'Allow it now' });
        go.dataset.key = 'allow';
        go.addEventListener('click', () => { allow([s.can.books === false && 'world_books', s.can.chats === false && 'chats', s.can.images === false && 'images', s.can.messages === false && 'chat_mutation'].filter(Boolean), 'To read the MHA lorebooks and your chat as it is right now, and to keep your facts and pictures.').catch(problem); });
        needs.replaceChildren(head, ...text, ...(ctx.permissions?.request ? [go] : []), how);
        if (needs.parentNode !== page) page.prepend(needs);
    }

    /** An older message is not drawn: go up step by step until it is there. */
    async function jumpTo(at) {
        const id = s.chat[at]?.id, find = () => ctx.dom.findMessageElement?.(id);
        const rows = () => (ctx.dom.listMessageElements?.() ?? []).map(x => ({ el: x.element, at: s.chat.findIndex(m => m.id === x.messageId) })).filter(x => x.at >= 0);
        for (let i = 0; id && i < 400 && !find(); i++) {
            const seen = rows();
            if (!seen.length) return;
            const up = at < Math.min(...seen.map(x => x.at)), edge = seen.reduce((a, b) => ((up ? b.at < a.at : b.at > a.at) ? b : a));
            edge.el.scrollIntoView({ block: up ? 'end' : 'start', behavior: 'instant' });
            await new Promise(r => setTimeout(r, 30));
        }
    }

    async function continueStory({ keep, recap }) {
        if (s.busy) return { ok: false, text: 'The bot is still writing. Try again when it has finished.' };
        try {
            await flush('prefs');
            await ask('carry', { keep, recap });
            return { ok: true, text: 'Noted. Now open a new chat with this bot, then open the notebook there: it offers to go on from here.' };
        } catch (error) { return { ok: false, text: String(error?.message ?? error) }; }
    }
    /** In a chat nobody has written in yet: the story that was to go on in a new chat. */
    const offer = document.createElement('section');
    offer.className = 'mha-nb-box';
    offer.style.marginBottom = '12px';
    function showOffer(said = '') {
        const page = frame?.querySelector('.mha-nb-body'), carry = s.carry, wanted = !!carry && carry.chatId !== s.chatId && s.chat.length > 0 && !s.chat.some(m => m.is_user);
        if (!page || (!wanted && !said)) return offer.remove();
        const make = (tag, props, ...inside) => { const el = Object.assign(document.createElement(tag), props); el.append(...inside); return el; };
        const answer = make('p', { className: 'mha-nb-said' }, said), go = make('button', { type: 'button', className: 'mha-nb-button mha-nb-on' }, 'Go on here'), not = make('button', { type: 'button', className: 'mha-nb-button' }, 'Not now');
        answer.setAttribute('role', 'status');
        go.addEventListener('click', async () => {
            go.disabled = not.disabled = true;
            answer.textContent = 'One moment…';
            try { const text = await ask('carry-on'); await load(); showOffer(text); } catch (error) { go.disabled = not.disabled = false; answer.textContent = String(error?.message ?? error); }
        });
        not.addEventListener('click', () => { s.carry = null; offer.remove(); ask('carry', { drop: true }).catch(() => {}); });
        offer.replaceChildren(...(wanted ? [make('h3', {}, 'Your story goes on'), make('p', {}, `Go on in this chat with the story${carry.name ? ` of "${carry.name}"` : ' of your other chat'}? Its last ${carry.keep} messages, the story so far, your facts and changes come along. The old chat stays as it is.`), make('div', { className: 'mha-nb-chips' }, go, not)] : []), answer);
        if (offer.parentNode !== page) page.prepend(offer);
    }

    // What has been changed here waits a moment, so that everything that changes at once is saved at once.
    const differs = (now, was) => Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== undefined && JSON.stringify(v) !== JSON.stringify(was[k])));
    // Each save has a number. An answer to something asked before the newest one does not know of it yet, and changes nothing here.
    const later = { prefs: null, settings: null }, saves = { prefs: 0, settings: 0 }, sending = { prefs: 0, settings: 0 }, failed = { prefs: 0, settings: 0 };
    const asOf = () => ({ ...saves }), isNewest = (kind, at) => !later[kind] && !sending[kind] && at[kind] === saves[kind];
    const problem = error => { console.error('[MHA - Helper Bot Extension]', error); toast(error?.message ?? error); };
    function wait(kind, ms) { clearTimeout(later[kind]?.timer); later[kind] = { chatId: s.chatId, timer: setTimeout(() => { flush(kind).catch(problem); }, ms) }; }
    async function flush(kind) {
        const own = later[kind];
        if (!own) return null;
        clearTimeout(own.timer);
        later[kind] = null;
        const now = kind === 'prefs' ? s.prefs : s.settings, was = kind === 'prefs' ? 'shown' : 'sent', changes = differs(now, s[was]);
        if (!Object.keys(changes).length) return null;
        const before = s[was], sent = s[was] = structuredClone(now), at = { ...asOf(), [kind]: ++saves[kind] };
        sending[kind]++;
        try {
            const state = await ask(kind, kind === 'prefs' ? { changes, chatId: own.chatId } : { changes }).finally(() => { sending[kind]--; });
            failed[kind] = 0;
            return takeState(state, at);
        } catch (error) {
            // Not saved: it counts as changed again, and goes out once more in a moment.
            if (kind === 'settings' || own.chatId === s.chatId) {
                for (const key of Object.keys(changes)) if (JSON.stringify(s[was][key]) === JSON.stringify(sent[key])) s[was][key] = before[key];
                if (++failed[kind] <= 3 && !later[kind]) wait(kind, 5000);
            }
            throw error;
        }
    }
    const saveSettings = () => wait('settings', 150);
    function savePrefs(prefs) { s.prefs = prefs; wait('prefs', 60); }

    function takeState(state, at, moved = false) {
        const other = state.chatId !== s.chatId;
        // An answer about a chat that has been left meanwhile: what is shown is fetched anew.
        if (other && s.chat.length) { load().catch(problem); return null; }
        s.chatId = state.chatId;
        // What has been changed here a moment ago is newer than an answer that was already on its way.
        if (isNewest('settings', at)) { s.settings = state.settings; s.sent = structuredClone(state.settings); }
        if (other || moved || isNewest('prefs', at)) { s.prefs = state.prefs; s.shown = structuredClone(state.prefs); }
        Object.assign(s, { persona: state.persona, factsNote: state.factsNote, can: state.can, busy: state.busy, carry: state.carry, problem: state.problem, missing: state.missing, advice: state.advice });
        status.replaceChildren(...new DOMParser().parseFromString(state.statusHtml, 'text/html').body.childNodes);
        fillPanel();
        desk.dossiers(state.dossiers);
        desk.take(state.decision ? unpack(state.decision) : null);
        desk.notebook.refresh();
        showOffer();
        showNeeds();
        return state;
    }
    async function takeChat() {
        const { chatId, messages, card } = await ask('chat');
        if (chatId !== s.chatId) return;
        // A message that is still the same one stays the same object: the quick start goes by that.
        const known = new Map(s.chat.map(m => [m.id, m]));
        s.chat.splice(0, s.chat.length, ...messages.map(m => Object.assign(known.get(m.id) ?? {}, m)));
        s.card = card;
    }
    async function takeBooks(mark) {
        if (mark === s.booksMark) return;
        const [story, people, world, wording] = await Promise.all(['story', 'characters', 'world', 'wording'].map(kind => ask('book', { kind }).then(x => (x ? unpack(x) : null))));
        s.books.story = story ?? undefined;
        s.books.characters = people ? buildCharacterIndex(people) : undefined;
        s.books.world = world ? buildWorldIndex(world) : undefined;
        s.books.wording = s.books.world && wording ? wordingOf(s.books.world, wording) : undefined;
        s.booksMark = mark;
    }
    /** Everything anew, one after the other: whatever happens while it is read is read once more. */
    let loading = null, again = false, anew = false, ready = false;
    function load() {
        if (loading) { again = true; return loading; }
        return loading = (async () => {
            do {
                again = false;
                await flush('prefs');
                const ended = anew && desk.notebook.isOpen();
                anew = false;
                const at = asOf(), state = await ask('open', { anew: ended }), moved = state.chatId !== s.chatId;
                if (moved) { s.chat.length = 0; s.chatId = state.chatId; clearTimeout(later.prefs?.timer); later.prefs = null; s.prefs = state.prefs; s.shown = structuredClone(state.prefs); }
                await Promise.all([takeChat(), takeBooks(state.books)]);
                takeState(state, at, moved && !later.prefs);
                ready = true;
                // The facts a first message has brought along come and go with it.
                desk.start.recheck();
                desk.start.sent();
            } while (again);
        })().finally(() => { loading = null; });
    }
    async function rescan() {
        try {
            const waits = later.prefs, dossiers = desk.asked();
            await flush('settings');
            if (waits) await flush('prefs');
            else { const at = asOf(); takeState(await ask('rescan', { dossiers }), at); }
        } catch (error) { problem(error); }
    }

    const removeStyle = ctx.dom.addStyle(`${css}\n${ICON_CSS}`);
    buildPanel();
    let fonts = false;
    function loadFonts() {
        if (fonts || typeof FontFace !== 'function') return;
        fonts = true;
        for (const [family, name, weight] of [['MHA Bangers', 'Bangers-Regular.ttf', '400'], ['MHA Icons', 'fa-solid-900.woff2', '900']]) asset(name).done.then(blob => blob.arrayBuffer()).then(data => new FontFace(family, data, { weight }).load()).then(font => document.fonts.add(font)).catch(() => {});
    }
    return {
        /** `tell`: opened from where nothing shows that it takes a moment the first time. */
        async open(id, tell = false) {
            loadFonts();
            if (tell && !ready) toast('Opening the notebook. The first time takes a moment.');
            try { await load(); desk.notebook.open(id); showOffer(); showNeeds(); } catch (error) { problem(error); }
        },
        isOpen: () => desk.notebook.isOpen(),
        /** Messages from the backend that belong to the window. */
        take(payload) {
            if (payload?.type === 'desk-answer') { answered(payload); return true; }
            if (payload?.type === 'desk-got') { const entry = open.get(payload.id); if (entry && !entry.got) { entry.got = true; entry.wait(); } return true; }
            if (payload?.type === 'desk-changed') {
                // Something in another chat, on another device or in another window.
                const here = chatHere(), other = !!here && !!payload.chatId && payload.chatId !== here;
                if (!other) { s.busy = !!payload.busy; anew ||= !!payload.ended; }
                // Closed, it looks only for what the first message of a quick start brings along: when that has been sent, and when it is changed or taken back.
                const put = desk.start.put, starts = !!put && put.id === payload.chatId && (!put.noted || payload.edited), opened = !!payload.edited && payload.chatId === s.chatId && !!s.prefs.opener?.length;
                if (other ? desk.notebook.isOpen() && s.chatId !== here : desk.notebook.isOpen() || starts || opened) load().catch(problem);
                return true;
            }
            return false;
        },
        destroy() { desk.notebook.close(); removeStyle(); for (const a of assets.values()) if (a.url) URL.revokeObjectURL(a.url); if (frame) ctx.dom.uninject(frame); for (const e of open.values()) { clearTimeout(e.timer); clearTimeout(e.knock); } for (const x of Object.values(later)) clearTimeout(x?.timer); },
        desk,
    };
}
