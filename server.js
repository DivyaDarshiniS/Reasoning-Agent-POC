// server.js - minimal Express server to serve static files and API endpoints
const express = require('express');
const path = require('path');
const bodyParser = require('body-parser');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve static files from /public
app.use(express.static(path.join(__dirname, 'public')));
app.use(bodyParser.json());

// Dynamic API route loader
['llm', 'search', 'aipipe'].forEach(route => {
  app.all(`/api/${route}`, async (req, res) => {
    try {
      const handler = require(`./api/${route}.js`);
      await handler(req, res);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
