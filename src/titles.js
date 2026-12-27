/** A short number for an entry's title (FNV-1a, 32 bits). */
export function titleHash(title) {
    let h = 0x811c9dc5;
    for (let i = 0; i < title.length; i++) h = Math.imul(h ^ title.charCodeAt(i), 0x01000193);
    return h >>> 0;
}
