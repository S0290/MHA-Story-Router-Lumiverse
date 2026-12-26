// Builds dist/backend.js and dist/frontend.js from lib/ and src/ without any bundler to install.
// The backend's modules (see `modules` below) are joined into one script, each in its own function scope; their imports
// become reads of the earlier modules' exports, and an imported .json file is written into the script as text.
// Usage: node tools/bundle.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const version = JSON.parse(read('spindle.json')).version;

const modules = ['lib/everyday.data.js', 'lib/everyday.js', 'lib/whatif.js', 'lib/core.js', 'lib/embedded.js', 'lib/world.js', 'lib/characters.js', 'lib/fronts.js', 'lib/recast.js', 'src/backend.js'];
const nameOf = rel => `__mha_${path.basename(rel, '.js').replace(/\W/g, '_')}`;

function wrap(rel) {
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
    if (/^\s*export\s/m.test(code)) throw new Error(`${rel}: an export this script does not understand is left`);
    return `// ---- ${rel} ----\nconst ${nameOf(rel)} = (() => {\n${imports.join('\n')}\n${code}\nreturn { ${exported.join(', ')} };\n})();\n`;
}

const banner = `// MHA - Helper Bot Extension, Lumiverse port ${version}. Built by tools/bundle.mjs from lib/ and src/; edit those, not this file.\n`;
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/backend.js'), `${banner}'use strict';\n${modules.map(wrap).join('\n')}`);
fs.writeFileSync(path.join(root, 'dist/frontend.js'), banner + read('src/frontend.js'));
console.log(`dist/backend.js ${fs.statSync(path.join(root, 'dist/backend.js')).size} bytes, dist/frontend.js ${fs.statSync(path.join(root, 'dist/frontend.js')).size} bytes`);
