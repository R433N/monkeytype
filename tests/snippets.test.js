const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../app');
const Snippet = require('../models/snippet');

let server;
let url;
before(async () => {
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = `http://127.0.0.1:${server.address().port}/api/snippet`;
});

after(() => server.close());

const first = { _id: 'a', code: 'print(1)' };
const second = { _id: 'b', code: 'print(2)' };

test('next snippet skips the previous ID in the selected category', async t => {
    const aggregate = t.mock.method(Snippet, 'aggregate', async () => [first, second]);
    const response = await fetch(`${url}/python/beginner?previousId=a`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        id: 'b', language: 'python', difficulty: 'beginner', code: 'print(2)'
    });
    assert.deepEqual(aggregate.mock.calls[0].arguments[0], [
        { $match: { language: 'python', difficulty: 'beginner' } },
        { $sample: { size: 2 } }
    ]);
});

test('one available snippet is still playable', async t => {
    t.mock.method(Snippet, 'aggregate', async () => [first]);
    const response = await fetch(`${url}/python/beginner?previousId=a`);
    assert.equal((await response.json()).id, 'a');
});

test('invalid and empty categories return useful errors', async t => {
    const aggregate = t.mock.method(Snippet, 'aggregate', async () => []);
    const invalid = await fetch(`${url}/unknown/beginner`);
    assert.equal(invalid.status, 400);
    assert.equal(aggregate.mock.callCount(), 0);
    const empty = await fetch(`${url}/python/beginner`);
    assert.equal(empty.status, 404);
    assert.ok((await empty.json()).error);
});

test('a database failure returns JSON without internal details', async t => {
    t.mock.method(console, 'error', () => {});
    t.mock.method(Snippet, 'aggregate', async () => { throw new Error('internal details'); });
    const response = await fetch(`${url}/python/beginner`);
    assert.equal(response.status, 503);
    const { error } = await response.json();
    assert.ok(error);
    assert.doesNotMatch(error, /internal details/);
});
