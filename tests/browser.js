const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { chromium } = require('playwright-core');
const app = require('../app');

let browser;
let server;
before(async () => {
    browser = await chromium.launch(process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: 'chrome' });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
});

after(async () => {
    server?.close();
    await browser?.close();
});

async function openGame(t, handleSnippet) {
    const page = await browser.newPage();
    t.after(() => page.close());
    page.setDefaultTimeout(5000);
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('**/api/snippet/**', handleSnippet);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    return page;
}

test('one set of controls and a large, responsive practice and paste area', async t => {
    const code = Array.from({ length: 30 }, (_, i) => `print(${i})`).join('\n');
    const page = await openGame(t, route => route.fulfill({ json: { id: 'a', code } }));
    await page.waitForSelector('#game:focus');
    assert.equal(await page.locator('nav').count(), 1);
    const ids = await page.locator('[id]').evaluateAll(nodes => nodes.map(node => node.id));
    assert.equal(new Set(ids).size, ids.length);

    const area = await page.locator('#game').boundingBox();
    assert.ok(area.width > 1000 && area.height >= 400);
    await page.keyboard.type(code.split('\n').slice(0, 20).join('\n'));
    await page.waitForSelector('[data-line="20"].active');
    await page.waitForFunction(() => {
        const cursor = document.querySelector('.current').getBoundingClientRect();
        const game = document.querySelector('#game').getBoundingClientRect();
        return cursor.bottom <= game.bottom && cursor.top >= game.top;
    });
    await page.click('#pasteCode');
    const editor = await page.locator('#editor').boundingBox();
    assert.equal(editor.width, area.width);
    assert.equal(editor.height, area.height);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('retry resets the same snippet, while next requests another ID', async t => {
    const requests = [];
    const page = await openGame(t, route => {
        requests.push(new URL(route.request().url()));
        const first = requests.length === 1;
        return route.fulfill({ json: first ? { id: 'a', code: 'abc' } : { id: 'b', code: 'xyz' } });
    });
    await page.waitForSelector('.current');
    await page.keyboard.type('abx');
    await page.waitForSelector('#results');
    assert.equal(await page.textContent('#stat-accuracy'), '67%');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('#code'), 'abc');
    assert.equal(await page.textContent('#elapsed'), '0s');
    assert.equal(await page.locator('.correct, .incorrect').count(), 0);
    await page.keyboard.type('abc');
    assert.equal(await page.textContent('#stat-accuracy'), '100%');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'playAgain');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#game:focus');
    assert.equal(await page.textContent('#code'), 'xyz');
    assert.equal(requests.length, 2);
    assert.equal(requests[1].searchParams.get('previousId'), 'a');
});

test('editing cancels a pending load and custom retries never fetch', async t => {
    let release;
    const delayed = new Promise(resolve => { release = resolve; });
    let requests = 0;
    const page = await openGame(t, async route => {
        requests++;
        await delayed;
        await route.fulfill({ json: { id: 'a', code: 'late' } });
    });
    await page.waitForSelector('#load-status:not(:empty)');
    const cancelled = page.waitForEvent('requestfailed', req => req.url().includes('/api/snippet/'));
    await page.click('#pasteCode');
    await cancelled;
    release();
    await page.fill('#editor', 'if x:\n\tprint(“hi”)');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'simplifyCode');
    await page.keyboard.press('Enter');
    assert.equal(await page.inputValue('#editor'), 'if x:\n\tprint("hi")');
    await page.keyboard.press('Control+Enter');
    await page.keyboard.type('if x:');
    await page.keyboard.press('Enter');
    await page.keyboard.type('print("hi")');
    await page.waitForSelector('#results');
    assert.equal(await page.textContent('#stat-accuracy'), '100%');
    await page.keyboard.press('Escape');
    assert.equal(await page.textContent('#code'), 'if x:↵\n    print("hi")');
    await page.keyboard.type('i');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.correct').count(), 0);
    assert.equal(requests, 1);
});

test('network and malformed response failures offer a working retry', async t => {
    let attempts = 0;
    const page = await openGame(t, route => {
        attempts++;
        if (attempts === 1) return route.abort();
        if (attempts === 2) return route.fulfill({ status: 502, body: 'Bad gateway' });
        return route.fulfill({ json: { id: 'a', code: 'ok' } });
    });
    await page.click('#retryLoad');
    await page.click('#retryLoad');
    await page.waitForSelector('#game:focus');
    assert.equal(await page.textContent('#code'), 'ok');
    assert.equal(await page.textContent('#load-status'), '');
});

test('changing languages cancels the old request; a stalled request times out', async t => {
    let release;
    const delayed = new Promise(resolve => { release = resolve; });
    const page = await openGame(t, async route => {
        if (route.request().url().includes('/java/')) {
            return route.fulfill({ json: { id: 'java', code: 'int x;' } });
        }
        await delayed;
        await route.fulfill({ json: { id: 'old', code: 'stale' } });
    });
    const cancelled = page.waitForEvent('requestfailed', req => req.url().includes('/python/'));
    await page.selectOption('#language', 'java');
    await cancelled;
    await page.waitForSelector('#game:focus');
    assert.equal(await page.textContent('#code'), 'int x;');

    await page.clock.install();
    const loading = page.waitForRequest('**/api/snippet/cpp/**');
    await page.selectOption('#language', 'cpp');
    await loading;
    await page.clock.fastForward(10001);
    await page.waitForSelector('#retryLoad');
    release();
    assert.match(await page.textContent('#load-status'), /Could not load/);
});
