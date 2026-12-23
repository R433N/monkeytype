const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const Snippet = require('./models/snippet');

const app = express();


app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use('/styles', express.static(path.join(__dirname, 'styles')));
app.use('/javascript', express.static(path.join(__dirname, 'javascript')));

app.get('/', (req, res) => {
    res.render('home');
})

app.get('/api/snippet/:language/:difficulty', async (req, res) => {
    const { language, difficulty } = req.params;
    if (!Snippet.LANGUAGES.includes(language) || !Snippet.DIFFICULTIES.includes(difficulty)) {
        return res.status(400).json({ error: 'Unsupported language or difficulty' });
    }
    // Two distinct candidates let us skip the previous one in a single query.
    // If the category only contains one snippet, it can still be practised.
    let candidates;
    try {
        candidates = await Snippet.aggregate([
            { $match: { language, difficulty } },
            { $sample: { size: 2 } }
        ]);
    } catch (error) {
        console.error('Could not load snippets:', error.message);
        return res.status(503).json({ error: 'Snippets are temporarily unavailable.' });
    }

    const snippet = candidates.find(item => String(item._id) !== req.query.previousId)
        ?? candidates[0];
    if (!snippet) {
        return res.status(404).json({ error: 'No snippets found' });
    }
    res.set('Cache-Control', 'no-store');
    res.json({ id: snippet._id, language, difficulty, code: snippet.code });
});

// Importing the app in tests shouldn't connect to the development database.
module.exports = app;

if (require.main === module) {
    require('dotenv').config();
    mongoose.connect(process.env.MONGO_URI)
        .then(() => {
            app.listen(7070, () => {
                console.log('server running on port 7070');
            });
        })
        .catch(err => {
            console.error('Failed to connect to MongoDB', err);
            process.exitCode = 1;
        });
}