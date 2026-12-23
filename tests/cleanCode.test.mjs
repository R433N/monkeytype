import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCode, simplifyPunctuation } from '../javascript/cleanCode.js';

test('normalizes pasted whitespace without flattening nested code', () => {
    const code = '\r\n\tdef f():  \r\n\t\treturn\u00a01\u200b\r\n';
    assert.equal(cleanCode(code), 'def f():\n    return 1');
});

test('invisible and whitespace-only input cannot start an empty game', () => {
    assert.equal(cleanCode('\uFEFF\t  \r\n\u00a0\u200b'), '');
});

test('preserves punctuation in strings and blank lines within multiline literals', () => {
    const code = 'print("She said “hi”")\nmessage = """Wait…\n\n\nNow!"""';
    assert.equal(cleanCode(code), code);
});

test('simplifying punctuation is an explicit editor action', () => {
    const code = 'print(“Hello…”) — ‘test’ − 1';
    assert.equal(cleanCode(code), code);
    assert.equal(simplifyPunctuation(code), `print("Hello...") - 'test' - 1`);
});
