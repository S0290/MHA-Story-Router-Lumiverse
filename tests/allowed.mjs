// Lumiverse does not start an extension whose built files hold certain calls (tools/allowed.mjs). None is in dist/, each of them
// would be found, and what only looks like one is let through. Needs no books and no chats. Usage: node tests/allowed.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { refusedIn } from '../tools/allowed.mjs';

const dist = part => fs.readFileSync(new URL(`../dist/${part}.js`, import.meta.url), 'utf8');
for (const part of ['backend', 'frontend']) assert.deepEqual(refusedIn(dist(part), part), [], `dist/${part}.js holds something Lumiverse refuses`);

const REFUSED = [
    "fetch('/api/images/list');", "const post = path => fetch(path, { method: 'POST' });", "await fetch?.('x');", 'const get = fetch;', "fetch.call(null, 'x');", "globalThis.fetch('x');", "self['fetch']('x');",
    "const { fetch: get } = globalThis;", "const { Date, fetch } = self;", "const g = globalThis; g.fetch('x');", "import fs from 'node:fs';", "import 'undici';", "import { Database } from 'bun:sqlite';", "const a = await import('./later.js');", "require('child_process');", "Bun.write('x', 'y');",
    "host.require('fs');", "Object.getOwnPropertyDescriptor(process, 'env');", "globalThis[String.fromCharCode(102, 101, 116, 99, 104)]('x');",
    'const b = Bun;', 'const { file } = Bun;', 'if (process.env.HOME) go();', 'const p = process;', "process['exit'](0);", "eval('1 + 1');", "new Function('return 1')();", "Buffer.from(text, 'base64');",
];
for (const code of REFUSED) assert.equal(refusedIn(`const a = 1;\n${code}\n`, 'backend')[0]?.line, 2, `not found: ${code}`);
// (Spread over several lines.)
assert.equal(refusedIn('const {\n    Date,\n    fetch,\n} = globalThis;', 'backend').length, 1);
for (const code of ['const id = crypto.randomUUID();', "crypto['random' + 'UUID']();"]) assert.equal(refusedIn(code, 'frontend').length, 1, `not found: ${code}`);

const FINE = [
    'names.fetch(1);', 'prefetch(1);', "const text = 'Shoto runs to fetch it and falls.';", 'if (processed) next();', 'const process1 = 1;', 'const now = () => globalThis.performance.now();', 'function evaluate() {}', 'typeof x === "function";',
    "const a = 'his old self [MHA-10]';", "const b = 'in the process [see there]. Bun. Tea.';", "Buffer.from(text, 'utf8');", 'for (const self of people) greet(self.name);',
    "/** @param {ReturnType<import('./characters.js').buildCharacterIndex>} index */", "const line = 'goods import, 3 items';",
];
for (const code of FINE) assert.deepEqual(refusedIn(code, 'backend'), [], `wrongly found: ${code}`);
assert.deepEqual(refusedIn("await fetch(ctx.assets.url('pictures.json'));", 'frontend'), [], 'the window may ask for its own files');
console.log(`allowed: nothing in dist/ that Lumiverse refuses; ${REFUSED.length + 3} examples found, ${FINE.length + 1} let through`);
