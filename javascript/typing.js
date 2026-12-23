import { Timer } from './timer.js';
import { cleanCode, simplifyPunctuation } from './cleanCode.js';

const game = document.getElementById('game');
const codebox = document.getElementById('code');
const elapsed = document.getElementById('elapsed');
const editor = document.getElementById('editor');
const loadStatus = document.getElementById('load-status');
const retrySnippet = document.getElementById('retrySnippet');

const LINE_HEIGHT = 35;
const CURSOR_LINE = 2;

let text = [];      // one entry per Unicode code point in the practice text
let letters = [];   // one <span> for every character in text
let position = 0;   // index of the next character the user should type

let typedCount = 0;     // every character typed, right or wrong
let mistakeCount = 0;   // wrong characters (still counted after Backspace)
let previousId = null;
let pendingRequest = null;

const timer = new Timer((seconds) => {
    elapsed.textContent = `${Math.floor(seconds)}s`;
});


// ---------- Drawing the code ----------

function startPractice(code) {
    text = Array.from(code);
    letters = [];
    position = 0;
    codebox.replaceChildren();
    codebox.style.transform = '';
    resetStats();
    document.body.dataset.mode = 'playing';
    game.tabIndex = 0;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const span = document.createElement('span');
        span.className = 'letter';
        // A newline is invisible, so show a ↵ symbol before it
        span.textContent = char === '\n' ? '↵\n' : char;
        codebox.appendChild(span);
        letters.push(span);
    }

    updateCursor();
    game.focus();
}

function updateCursor() {
    const old = codebox.querySelector('.current');
    if (old) {
        old.classList.remove('current');
    }

    if (position < letters.length) {
        letters[position].classList.add('current');
        scrollToCursor();
    }
}

function scrollToCursor(){
    const letterTop = letters[position].getBoundingClientRect().top;
    const codeTop = codebox.getBoundingClientRect().top;
    const cursorLine = Math.floor((letterTop - codeTop) / LINE_HEIGHT);
    const hiddenLines = Math.max(0, cursorLine - CURSOR_LINE);
    codebox.style.transform = `translateY(-${hiddenLines * LINE_HEIGHT}px)`;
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