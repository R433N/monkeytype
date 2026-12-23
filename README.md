# CodeCat

Practise typing Python, Java and C++ snippets or paste your own code. Custom
code stays in the browser.

## Run locally

1. Install Node.js 22 or newer and run `npm ci`.
2. Start MongoDB and create a `.env` file in the project root with
   `MONGO_URI=mongodb://127.0.0.1:27017/codecat`.
   If you already have a database, keep your existing `MONGO_URI`.
3. For a fresh **development** database, run `node seeds/seed.js`.
   This replaces every document in the configured `snippets` collection.
4. Run `node app.js` and open http://localhost:7070.

## Practice controls

- **Esc** in the game or results retries the same code and resets the timer.
  **Next snippet** loads a random example, avoiding an immediate repeat when possible.
- **Tab** and **Shift+Tab** navigate the controls.
- In **Paste**, use **Ctrl/⌘ + ]** to indent and **Ctrl/⌘ + Enter** to start.
  **Simplify punctuation** changes smart quotes, dashes and ellipses in the
  editor so you can review the changes before typing.
- The first typed character starts the timer. Enter advances a line and skips
  indentation automatically. Backspace lets you fix a typo, but the original
  mistake still counts toward accuracy.

## Tests

`npm test` runs the cleaner and API tests. `npm run test:browser` exercises the
page in an installed Google Chrome. For a nonstandard Chrome or Chromium install,
set `CHROME_PATH` to the browser executable. Neither suite needs a running app
or a database.
