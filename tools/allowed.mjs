// What Lumiverse does not let an extension do. It reads the built files each time it starts an extension, and when it finds one
// of these in them, used or not, nothing starts: the player only sees 'Extension "mha_story_router" uses blocked backend
// capabilities: …'. No permission helps against it. bundle.mjs asks here before it writes dist/, so such a build does not come about.
// Lumiverse leaves texts and comments out of its search. This one does not, so that it does not matter how well the two are told
// apart. If it stops at a word in a story text, that text has to be worded in another way.
// (Lumiverse's own list: src/spindle/manager.service.ts, detectDangerousBackendCapabilities and …FrontendCapabilities.)
// Usage: node tools/allowed.mjs          looks through dist/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODULES = '(?:node:)?(?:fs|fs/promises|child_process|net|tls|dgram|https?|worker_threads|cluster|sqlite)|bun(?::sqlite)?|node-fetch|undici|cross-fetch';
const GLOBAL = '(?:globalThis|global|self)';
/** `thing.word` and `thing['word']`. In brackets every text counts, as it may be put together. */
const member = (thing, words) => `\\b${thing}\\s*(?:(?:\\?\\.|\\.)\\s*(?:${words})\\b|(?:\\?\\.)?\\s*\\[\\s*(?:["'\`]|String\\b))`;
const any = (...parts) => new RegExp(parts.join('|'));
/** The background part: [the words Lumiverse uses, what to look for]. */
const BACKEND = [
    ['direct fetch API usage', any('(?<![.\\w$])fetch\\s*(?:\\?\\.\\s*)?\\(', '(?<![.\\w$])fetch\\s*\\.\\s*(?:call|apply|bind)\\b', '=\\s*fetch\\b', member(GLOBAL, 'fetch'))],
    // Another name for the global object, and its fetch taken out of it.
    ['direct fetch API usage', any(`=\\s*${GLOBAL}\\s*(?:[;,)\\n]|$)`, `\\{[^{}]*\\bfetch\\b[^{}]*\\}\\s*=\\s*${GLOBAL}\\b`)],
    ['dynamic module access', any('(?<![.\\w$])(?:import|require)\\s*\\(', `\\b(?:import|require)\\s*\\(\\s*["'\`](?:${MODULES})["'\`]`)],
    ['filesystem, socket, worker or database module access', any(`\\b(?:from|import)\\s*["'\`](?:${MODULES})["'\`]`)],
    ['dangerous Bun system API usage', any(member('Bun', 'file|write|spawn|spawnSync|serve|connect|listen|fetch'), '=\\s*Bun\\b')],
    ['dangerous process API usage', any(member('process', 'env|exit|kill|chdir|dlopen'), '=\\s*process\\b', 'getOwnPropertyDescriptor\\s*\\(\\s*process\\b')],
    ['dynamic code execution', /\beval\s*\(|\bFunction\s*\(/],
    ['base64 decoding', /\bBuffer\s*\.\s*from\s*\([^)]*["'`]base64\b/],
];
/** The window: a browser opened over http has no crypto.randomUUID, so Lumiverse refuses it there. */
const WINDOW = [['direct crypto.randomUUID API usage', /\brandomUUID\b|\bcrypto\s*(?:\?\.\s*)?\[/]];

/** Everything in a built file that Lumiverse would refuse: [{ what, line, near }]. `part` is 'backend' or 'frontend'. */
export function refusedIn(code, part) {
    // A note on a type names a module without loading it: ReturnType<import('./characters.js').buildCharacterIndex>.
    const text = code.replace(/<import\('\.\/[\w.-]+'\)/g, m => '<'.padEnd(m.length));
    return (part === 'backend' ? BACKEND : WINDOW).flatMap(([what, look]) => [...text.matchAll(new RegExp(look.source, `${look.flags}g`))].map(m => ({
        what, line: code.slice(0, m.index).split('\n').length, near: code.slice(Math.max(0, m.index - 50), m.index + 50).replace(/\s+/g, ' ').trim(),
    })));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
    const found = ['backend', 'frontend'].flatMap(part => refusedIn(fs.readFileSync(path.join(dist, `${part}.js`), 'utf8'), part).map(f => `dist/${part}.js:${f.line}: ${f.what}: ${f.near}`));
    console.log(found.length ? `Lumiverse would not start this:\n${found.join('\n')}` : 'nothing in dist/ that Lumiverse refuses');
    process.exitCode = found.length ? 1 : 0;
}
