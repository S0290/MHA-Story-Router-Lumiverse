// Makes the Lumiverse edition of the MHA lorebooks: the same SillyTavern files, with each entry's number (uid) and
// insertion order also kept in extensions.mha_st, which Lumiverse's import keeps and the port reads.
// Nothing else changes; SillyTavern ignores the extra field.
// Usage: node tools/lumiverse-books.mjs <input.json> <output.json> [<input.json> <output.json> ...]
import fs from 'node:fs';

const args = process.argv.slice(2);
if (!args.length || args.length % 2) {
    console.error('usage: node tools/lumiverse-books.mjs <input.json> <output.json> [...]');
    process.exit(1);
}
for (let i = 0; i < args.length; i += 2) {
    const [input, output] = [args[i], args[i + 1]];
    const book = JSON.parse(fs.readFileSync(input, 'utf8'));
    const entries = Object.values(book.entries ?? {});
    const uids = new Set();
    for (const e of entries) {
        if (!Number.isInteger(e.uid) || uids.has(e.uid)) throw new Error(`${input}: entry numbers must be whole and unique (${e.uid})`);
        uids.add(e.uid);
        e.extensions = { ...(e.extensions ?? {}), mha_st: { uid: e.uid, order: Number(e.order ?? 0) } };
    }
    fs.writeFileSync(output, JSON.stringify(book));
    console.log(`${output}: ${entries.length} entries`);
}
