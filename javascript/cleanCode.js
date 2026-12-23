// Smart quotes may be intentional inside strings. Only change them on request,
// while the student can still inspect the result in the editor.
const PUNCTUATION = [
    [/[\u201C\u201D\u201E\u2033]/g, '"'],                 // “ ” „ ″ -> "
    [/[\u2018\u2019\u201A\u2032]/g, "'"],                 // ‘ ’ ‚ ′ -> '
    [/[\u2013\u2014\u2212]/g, '-'],                       // – — − -> -
    [/\u2026/g, '...'],                                   // … -> ...
];

export function simplifyPunctuation(code) {
    let cleaned = code;
    for (const [pattern, replacement] of PUNCTUATION) {
        cleaned = cleaned.replace(pattern, replacement);
    }
    return cleaned;
}

export function cleanCode(code) {
    const cleaned = code
        .replace(/\r\n?|[\u2028\u2029]/g, '\n')
        .replace(/\t/g, '    ')
        .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
        .replace(/[\u200B\uFEFF]/g, '')
        .replace(/ +$/gm, '')
        .replace(/^\n+|\n+$/g, '');

    if (!cleaned.trim()) return '';
    return removeCommonIndent(cleaned);
}

// If every line starts with the same spaces (e.g. a method copied out of a class), remove them
function removeCommonIndent(code) {
    const lines = code.split('\n');
    const indents = lines
        .filter(line => line.trim() !== '')
        .map(line => line.match(/^ */)[0].length);
    const smallest = Math.min(...indents);

    return lines.map(line => line.slice(smallest)).join('\n');
}