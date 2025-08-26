// /api/search.js - Search proxy endpoint (stub)
// This is a Node.js/Express-style handler example
module.exports = async function(req, res) {
  // TODO: Implement search API call (e.g., SerpAPI, Bing, etc.)
  // For now, return canned results
  res.json({ results: [
    { title: 'IBM - Wikipedia', snippet: 'IBM is an American multinational technology corporation...', link: 'https://en.wikipedia.org/wiki/IBM' },
    { title: 'IBM | History, Products, & Facts | Britannica', snippet: 'International Business Machines Corporation (IBM)...', link: 'https://www.britannica.com/topic/IBM' }
  ] });
};
