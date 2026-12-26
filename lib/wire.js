/**
 * Values with Maps, Sets, regular expressions, BigInts and shared parts as plain JSON and back: what the backend sends
 * the notebook. Every object, list, Map and Set stands once in a table; a value [n] points to it. Objects with the same
 * fields share their list of names. Functions are left out. No dependencies.
 */
const MAP = 0, SET = 1, LIST = 2, PATTERN = 3, FIRST = 4;

/** @param {(key: any, value: any, holder: object) => boolean} [drop] Fields to leave out */
export function pack(root, drop = () => false) {
    const seen = new Map(), table = [], shapes = [], known = new Map();
    const put = v => {
        if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
        if (typeof v === 'number') return Number.isFinite(v) ? v : [0, String(v)];
        if (typeof v === 'bigint') return [1, String(v)];
        if (typeof v !== 'object') return [];
        if (seen.has(v)) return [seen.get(v)];
        const at = table.length;
        seen.set(v, at);
        table.push(null);
        if (v instanceof RegExp) table[at] = [PATTERN, v.source, v.flags];
        else if (v instanceof Map) { const row = [MAP]; for (const [k, x] of v) if (!drop(k, x, v)) row.push(put(k), put(x)); table[at] = row; }
        else if (v instanceof Set) { const row = [SET]; for (const x of v) row.push(put(x)); table[at] = row; }
        else if (Array.isArray(v)) { const row = [LIST]; for (const x of v) row.push(put(x)); table[at] = row; }
        else {
            const names = Object.keys(v).filter(k => typeof v[k] !== 'function' && v[k] !== undefined && !drop(k, v[k], v)), mark = names.join('\n');
            if (!known.has(mark)) { known.set(mark, FIRST + shapes.length); shapes.push(names); }
            table[at] = [known.get(mark), ...names.map(k => put(v[k]))];
        }
        return [at];
    };
    return { root: put(root), shapes, table };
}

export function unpack({ root, shapes, table }) {
    const made = table.map(t => (t[0] === PATTERN ? new RegExp(t[1], t[2]) : t[0] === MAP ? new Map() : t[0] === SET ? new Set() : t[0] === LIST ? [] : {}));
    const get = v => (!Array.isArray(v) ? v : v.length === 1 ? made[v[0]] : v.length === 0 ? undefined : v[0] === 1 ? BigInt(v[1]) : Number(v[1]));
    table.forEach((t, i) => {
        const x = made[i];
        if (t[0] === PATTERN) return;
        if (t[0] === MAP) for (let n = 1; n < t.length; n += 2) x.set(get(t[n]), get(t[n + 1]));
        else if (t[0] === SET) for (let n = 1; n < t.length; n++) x.add(get(t[n]));
        else if (t[0] === LIST) for (let n = 1; n < t.length; n++) x.push(get(t[n]));
        else shapes[t[0] - FIRST].forEach((k, n) => { x[k] = get(t[n + 1]); });
    });
    return get(root);
}

/** A long answer goes out in pieces: this many at a time, and one more for each that has arrived. */
export const AHEAD = 2;
