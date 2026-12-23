import { Timer } from './timer.js';
import { cleanCode, simplifyPunctuation } from './cleanCode.js';

const game = document.getElementById('game');
const codebox = document.getElementById('code');
const elapsed = document.getElementById('elapsed');
const editor = document.getElementById('editor');
const loadStatus = document.getElementById('load-status');
const retrySnippet = document.getElementById('retrySnippet');

const filename = document.getElementById('filename');
const progress = document.getElementById('progress');
const count = document.getElementById('count');
const status = document.getElementById('status');
const speed = document.getElementById('speed');
const accuracy = document.getElementById('accuracy');
const extensions = { python: 'py', java: 'java', cpp: 'cpp' };

let text = [];      // one entry per Unicode code point in the practice text
let letters = [];   // one <span> for every character in text
let position = 0;   // index of the next character the user should type

let typedCount = 0;     // every character typed, right or wrong
let mistakeCount = 0;   // wrong characters (still counted after Backspace)
let previousId = null;
let pendingRequest = null;
let activeLine = null;

const timer = new Timer((seconds) => {
    elapsed.textContent = `${Math.floor(seconds)}s`;
    speed.textContent = getWpm();
});


// Lightweight colour hints only. Keep one span per character for typing.
const keywords = new Set([
    'def', 'class', 'return', 'if', 'elif', 'else', 'while', 'for', 'in', 'not', 'and', 'or',
    'raise', 'public', 'private', 'static', 'int', 'void', 'bool', 'boolean', 'double',
    'true', 'false', 'const', 'template', 'typename', 'new', 'include'
]);

function tokenColors(code) {
    const tokens = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\w+|[\s\S]/gu;
    const colors = [];
    for (const match of code.matchAll(tokens)) {
        const token = match[0];
        let color;
        if (token === '\n') color = 'newline';
        else if (token.startsWith('"') || token.startsWith("'")) color = 'string';
        else if (keywords.has(token)) color = 'keyword';
        else if (/^\d+$/.test(token)) color = 'number';
        else if (/^\w/.test(token) && code[match.index + token.length] === '(') color = 'function';
        colors.push(...Array.from(token, () => color));
    }
    return colors;
}

function startPractice(code) {
    text = Array.from(code);
    letters = [];
    activeLine = null;
    position = 0;
    codebox.replaceChildren();
    codebox.style.transform = '';
    resetStats();
    document.body.dataset.mode = 'playing';
    game.tabIndex = 0;
    progress.max = text.length;
    const colors = tokenColors(text.join(''));
    let line = 0;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const span = document.createElement('span');
        span.className = 'letter';
        if (colors[i]) span.classList.add(colors[i]);
        if (i === 0 || text[i - 1] === '\n') span.dataset.line = ++line;
        // A newline is invisible, so show a ↵ symbol before it
        span.textContent = char === '\n' ? '↵\n' : char;
        codebox.appendChild(span);
        letters.push(span);
    }

    layoutCode();
    game.focus();
}

// Only display the illustration in empty space, never over a line of code.
function layoutCode() {
    if (document.body.dataset.mode !== 'playing') return;
    const bounds = game.getBoundingClientRect();
    const hasRoom = codebox.offsetHeight <= game.clientHeight - 2 * codebox.offsetTop &&
        letters.every(letter => {
            const rect = letter.getBoundingClientRect();
            return rect.right < bounds.right - 215 || rect.bottom < bounds.bottom - 130;
        });
    game.classList.toggle('has-room', hasRoom);
    updateCursor();
}

new ResizeObserver(layoutCode).observe(game);
document.fonts.ready.then(layoutCode);

function updateCursor() {
    if (document.body.dataset.mode !== 'playing') return;
    progress.value = position;
    count.textContent = `${position} / ${text.length} chars`;
    status.textContent = typedCount ? 'Typing' : 'Ready to type';
    accuracy.textContent = typedCount ? `${getAccuracy()}%` : '—';
    const old = codebox.querySelector('.current');
    if (old) {
        old.classList.remove('current');
    }

    if (position < letters.length) {
        const current = letters[position];
        current.classList.add('current');
        let line = current;
        while (!line.dataset.line) line = line.previousElementSibling;
        if (line !== activeLine) {
            activeLine?.classList.remove('active');
            activeLine = line;
            line.classList.add('active');
        }
        scrollToCursor();
    }
}

function scrollToCursor() {
    const lineHeight = parseFloat(getComputedStyle(game).lineHeight);
    const letterTop = letters[position].getBoundingClientRect().top;
    const codeTop = codebox.getBoundingClientRect().top;
    const row = Math.floor((letterTop - codeTop) / lineHeight);
    const visibleRows = Math.floor((game.clientHeight - 2 * codebox.offsetTop) / lineHeight);
    const totalRows = Math.round(codebox.offsetHeight / lineHeight);
    const hiddenRows = Math.max(0, Math.min(row - 2, totalRows - visibleRows));
    codebox.style.setProperty('--active-row', `${row * lineHeight}px`);
    codebox.style.transform = `translateY(-${hiddenRows * lineHeight}px)`;
}


// ---------- Typing logic ----------

function typeChar(char) {
    if (position >= text.length) {
        return;
    }

    if (!timer.hasStarted()) {
        timer.start();
    }
    typedCount++;

    if (char === text[position]) {
        letters[position].classList.add('correct');
    } else {
        letters[position].classList.add('incorrect');
        mistakeCount++;
    }
    position++;

    skipIndentation();

    if (position === text.length) {
        endGame();
    }
}

// Like a code editor: after a newline, jump over the spaces at the start of the line
function skipIndentation() {
    if (text[position - 1] !== '\n') {
        return;
    }
    while (text[position] === ' ' || text[position] === '\t') {
        letters[position].classList.add('auto');
        position++;
    }
}

function goBack() {
    // Step back over indentation that was skipped automatically
    while (position > 0 && letters[position - 1].classList.contains('auto')) {
        position--;
    }

    if (position === 0) {
        return;
    }

    position--;
    letters[position].classList.remove('correct', 'incorrect');
}


// ---------- Stats ----------

function getWpm() {
    const correctCount = codebox.querySelectorAll('.correct').length;
    const minutes = timer.getSeconds() / 60;
    if (minutes === 0) {
        return 0;
    }
    // A "word" is counted as 5 characters, the standard used by typing tests
    return Math.round(correctCount / 5 / minutes);
}

function getAccuracy() {
    if (typedCount === 0) {
        return 0;
    }
    return Math.round((typedCount - mistakeCount) / typedCount * 100);
}

function resetStats() {
    timer.reset();
    typedCount = 0;
    mistakeCount = 0;
    elapsed.textContent = '0s';
    speed.textContent = '0';
}

function endGame() {
    timer.stop();

    document.getElementById('stat-wpm').textContent = getWpm();
    document.getElementById('stat-accuracy').textContent = `${getAccuracy()}%`;
    document.getElementById('stat-time').textContent = `${timer.getSeconds().toFixed(1)}s`;

    document.body.dataset.mode = 'results';
    retrySnippet.focus();
}


// ---------- Keyboard ----------

game.addEventListener('keydown', (event) => {
    if (document.body.dataset.mode !== 'playing' || event.isComposing ||
        event.metaKey || (event.ctrlKey && !event.getModifierState('AltGraph'))) {
        return;
    }

    const key = event.key;

    if (key === 'Backspace') {
        goBack();
    } else if (key === 'Enter') {
        typeChar('\n');
    } else if (Array.from(key).length === 1) {
        typeChar(key);
    } else {
        return; // Leave Tab and other navigation keys to the browser.
    }

    event.preventDefault();
    updateCursor();
});


// ---------- Loading a new game ----------

function cancelLoad() {
    pendingRequest?.abort();
    pendingRequest = null;
}

async function newGame() {
    cancelLoad();
    resetStats();
    document.body.dataset.mode = 'loading';
    loadStatus.textContent = 'Loading snippet…';
    const language = document.getElementById('language').value;
    const difficulty = document.getElementById('difficulty').value;
    filename.textContent = `practice.${extensions[language]}`;
    const query = previousId ? `?previousId=${encodeURIComponent(previousId)}` : '';
    const request = new AbortController();
    pendingRequest = request;
    const timeout = setTimeout(() => request.abort(), 10000);

    try {
        const response = await fetch(`/api/snippet/${language}/${difficulty}${query}`, {
            signal: request.signal
        });
        const data = await response.json();
        // The student may have changed categories or opened Paste while waiting.
        if (request !== pendingRequest) return;

        if (response.status === 404 && data.error) {
            document.body.dataset.mode = 'error';
            loadStatus.textContent = 'No snippets found. Change the selection or paste your own code.';
            return;
        }
        if (!response.ok || typeof data.code !== 'string') {
            throw new Error('Invalid snippet response');
        }
        const code = cleanCode(data.code);
        if (!code) throw new Error('Empty snippet');

        previousId = data.id;
        loadStatus.textContent = '';
        startPractice(code);
    } catch {
        if (request !== pendingRequest) return;
        document.body.dataset.mode = 'error';
        loadStatus.textContent = 'Could not load a snippet. Try again, change the selection, or paste your own code.';
    } finally {
        clearTimeout(timeout);
        if (request === pendingRequest) pendingRequest = null;
    }
}

// ---------- Custom code ----------

function startEditing() {
    cancelLoad();
    resetStats();
    loadStatus.textContent = '';
    text = [];
    letters = [];
    codebox.replaceChildren();
    editor.value = '';
    filename.textContent = 'Custom code';
    document.body.dataset.mode = 'editing';
    game.tabIndex = -1;
    editor.focus();
}

function confirmCustomCode() {
    const code = cleanCode(editor.value);
    if (code === '') {
        editor.focus();
        return;
    }
    startPractice(code);
}

function clearCustomCode() {
    editor.value = '';
    editor.focus();
}

document.getElementById('simplifyCode').addEventListener('click', () => {
    editor.value = simplifyPunctuation(editor.value);
    editor.focus();
});

editor.addEventListener('keydown', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    if (event.key === ']') {
        // Tab stays available for reaching the editor buttons.
        event.preventDefault();
        const { selectionStart, selectionEnd } = editor;
        if (editor.value.length - (selectionEnd - selectionStart) + 4 <= editor.maxLength) {
            editor.setRangeText('    ', selectionStart, selectionEnd, 'end');
        }
    } else if (event.key === 'Enter') {
        event.preventDefault();
        confirmCustomCode();
    }
});

function retryCurrentCode() {
    startPractice(text);
}

function handleRetryShortcut(event) {
    if (event.key === 'Escape' && !event.repeat && text.length > 0) {
        event.preventDefault();
        retryCurrentCode();
    }
}

game.addEventListener('keydown', handleRetryShortcut);
document.getElementById('results').addEventListener('keydown', handleRetryShortcut);
document.getElementById('retryLoad').addEventListener('click', newGame);
retrySnippet.addEventListener('click', retryCurrentCode);
document.getElementById('language').addEventListener('change', newGame);
document.getElementById('difficulty').addEventListener('change', newGame);
document.getElementById('newGame').addEventListener('click', newGame);
document.getElementById('logo').addEventListener('click', newGame);
document.getElementById('pasteCode').addEventListener('click', startEditing);
document.getElementById('confirmCode').addEventListener('click', confirmCustomCode);
document.getElementById('clearCode').addEventListener('click', clearCustomCode);
document.getElementById('playAgain').addEventListener('click', newGame);


newGame();