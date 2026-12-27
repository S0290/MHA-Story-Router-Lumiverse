// Writes src/numbers.js: for each MHA lorebook the entries' numbers (uid) and insertion orders, found by the entry's title.
// Lumiverse's import drops both; with this table the extension knows them again, so the SillyTavern books work as they are.
// Usage: node tools/numbers.mjs <characters.json> <world.json> <story.json>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { titleHash } from '../src/titles.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2);
if (files.length !== 3) { console.error('usage: node tools/numbers.mjs <characters.json> <world.json> <story.json>'); process.exit(1); }
const books = files.map(file => {
    const entries = Object.values(JSON.parse(fs.readFileSync(file, 'utf8')).entries).sort((a, b) => a.displayIndex - b.displayIndex);
    const titles = new Map();
    for (const e of entries) {
        const h = titleHash(e.comment ?? '');
        if (titles.has(h) && titles.get(h) !== e.comment) throw new Error(`${file}: two titles share a hash (${e.comment})`);
        titles.set(h, e.comment);
    }
    return entries.map(e => [titleHash(e.comment ?? ''), e.uid, Number(e.order ?? 0)].map(n => n.toString(36)).join('.')).join(' ');
});
fs.writeFileSync(path.join(root, 'src/numbers.js'), `// Made by tools/numbers.mjs from the lorebooks: title.number.order of every entry, in the book's own order.\nexport const NUMBERS = [\n${books.map(b => `'${b}'`).join(',\n')},\n];\n`);
console.log(`src/numbers.js: ${books.map(b => b.split(' ').length).join(' + ')} entries`);
