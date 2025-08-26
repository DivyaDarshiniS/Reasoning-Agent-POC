// /api/llm.js - LLM proxy endpoint (stub)
// This is a Node.js/Express-style handler example
module.exports = async function(req, res) {
  // TODO: Implement provider forwarding logic
  // For now, just echo the request for testing
  res.json({ assistant: { content: 'LLM backend stub: implement provider call here.' }, finish_reason: 'stop' });
};
