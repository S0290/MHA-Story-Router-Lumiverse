// Builds dist/backend.js and dist/frontend.js from lib/ and src/ without any bundler to install.
// The backend's modules (see `modules` below) are joined into one script, each in its own function scope; their imports
// become reads of the earlier modules' exports, and an imported .json file is written into the script as text.
// The window's modules (see `inWindow`) are joined the same way in front of src/frontend.js; what is in assets/ goes into
// the backend's script and is sent when it is needed, so nothing depends on how Lumiverse serves an extension's files.
// Before anything is written, allowed.mjs looks for what Lumiverse refuses to start.
// Usage: node tools/bundle.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { refusedIn } from './allowed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const everything = () => JSON.stringify(Object.fromEntries(fs.readdirSync(path.join(root, 'assets'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(path.join(root, 'assets'), path.join(f.parentPath ?? f.path, f.name)).replace(/\\/g, '/')).sort().map(f => [f, fs.readFileSync(path.join(root, 'assets', f)).toString('base64')])));
const read = rel => rel === 'assets/all.json' ? everything() : rel === 'lib/everyday.data.js' && forWindow ? NO_MODEL : fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
// Which everyday page a message calls for is weighed in the backend only: the window goes without the word table.
const NO_MODEL = 'export const EXAMPLES = 0;\nexport const SUBJECTS = [];\nexport const WORDS = {};\nexport const TOPIC_EXAMPLES = 0;\nexport const TOPICS = [];\nexport const TOPIC_WORDS = {};\n';
let forWindow = false;
const version = JSON.parse(read('spindle.json')).version;

/** A script's modules in the order they have to stand: each after those it reads. */
function modulesOf(rel, out = []) {
    for (const m of read(rel).matchAll(/^import[^;]*?from\s*'([^']+\.js)'/gm)) {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
        if (!out.includes(target)) modulesOf(target, out);
    }
    if (!out.includes(rel)) out.push(rel);
    return out;
}
let modules = [];
const nameOf = rel => `__mha_${path.basename(rel, '.js').replace(/\W/g, '_')}`;

function wrap(rel, bare = false) {
    let code = read(rel);
    const imports = [];
    // import { a, b as c } from './x.js';   (one line or several)
    code = code.replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?[ \t]*$/gm, (_m, names, from) => {
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), from));
        if (!modules.includes(target)) throw new Error(`${rel}: import from ${from} is not one of the bundled modules`);
        const list = names.split(',').map(s => s.trim()).filter(Boolean).map(s => {
            const [a, b] = s.split(/\s+as\s+/);
            return b ? `${a.trim()}: ${b.trim()}` : a.trim();
        });
        imports.push(`const { ${list.join(', ')} } = ${nameOf(target)};`);
        return '';
    });
    // import STYLES from './x.css';
    code = code.replace(/^import\s+([A-Za-z_$][\w$]*)\s+from\s*'([^']+\.css)';?[ \t]*$/gm, (_m, name, from) => {
        imports.push(`const ${name} = ${JSON.stringify(read(path.posix.normalize(path.posix.join(path.posix.dirname(rel), from))))};`);
        return '';
    });
    // import TABLE from './x.json';
    code = code.replace(/^import\s+([A-Za-z_$][\w$]*)\s+from\s*'([^']+\.json)';?[ \t]*$/gm, (_m, name, from) => {
        const text = JSON.stringify(JSON.parse(read(path.posix.normalize(path.posix.join(path.posix.dirname(rel), from)))));
        imports.push(`const ${name} = JSON.parse(${JSON.stringify(text)});`);
        return '';
    });
    if (/^\s*import\s/m.test(code)) throw new Error(`${rel}: an import this script does not understand is left`);
    const exported = [];
    code = code.replace(/^export\s+(async\s+function\*?|function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm, (_m, kind, name) => {
        exported.push(name);
        return `${kind} ${name}`;
    });
    // export { a, b };
    code = code.replace(/^export\s*\{([^}]*)\};?[ \t]*$/gm, (_m, names) => { exported.push(...names.split(',').map(s => s.trim()).filter(Boolean)); return ''; });
    if (/^\s*export\s/m.test(code)) throw new Error(`${rel}: an export this script does not understand is left`);
    if (bare) return `// ---- ${rel} ----\n${imports.join('\n')}\n${code.replace(/^(async function|function) setup\b/m, 'export $1 setup')}`;
    return `// ---- ${rel} ----\nconst ${nameOf(rel)} = (() => {\n${imports.join('\n')}\n${code}\nreturn { ${exported.join(', ')} };\n})();\n`;
}

const banner = `// MHA - Helper Bot Extension, Lumiverse port ${version}. Built by tools/bundle.mjs from lib/ and src/; edit those, not this file.\n`;
modules = modulesOf('src/backend.js');
const backend = `${banner}'use strict';\n${modules.map(rel => wrap(rel)).join('\n')}`;
forWindow = true;
modules = modulesOf('src/frontend.js');
const router = /const ROUTER_VERSION = '([^']+)'/.exec(read('src/backend.js'))[1];
const frontend = banner + modules.map(rel => wrap(rel, rel === 'src/frontend.js')).join('\n').replaceAll('%VERSION%', `${version} (router ${router})`);
const refused = Object.entries({ backend, frontend }).flatMap(([part, code]) => refusedIn(code, part).map(f => `${part}, ${f.what}: ${f.near}`));
if (refused.length) { console.error(`Nothing written. Lumiverse would not start this:\n${refused.join('\n')}`); process.exit(1); }
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/backend.js'), backend);
fs.writeFileSync(path.join(root, 'dist/frontend.js'), frontend);
console.log(`dist/backend.js ${fs.statSync(path.join(root, 'dist/backend.js')).size} bytes, dist/frontend.js ${fs.statSync(path.join(root, 'dist/frontend.js')).size} bytes`);
