// app.js - minimal agent loop + tool handlers
const functions = [
  {
    "name": "google_search",
    "description": "Return short snippet search results. Use only for factual lookups.",
    "parameters": {
      "type": "object",
      "properties": {
        "query": { "type": "string", "description": "Search query" },
        "num_results": { "type": "integer", "default": 3, "description": "How many results to return (max 5)" }
      },
      "required": ["query"]
    }
  },
  {
    "name": "aipipe",
    "description": "Run an AI Pipe pipeline via the aipipe proxy. Useful for chainable dataflows (summaries, embeddings, etc).",
    "parameters": {
      "type": "object",
      "properties": {
        "pipeline": { "type": "string", "description": "Pipeline identifier or name" },
        "input": { "type": "object", "description": "Arbitrary JSON input for pipeline" }
      },
      "required": ["pipeline", "input"]
    }
  },
  {
    "name": "execute_js",
    "description": "Execute a short JS snippet inside a sandboxed iframe. Do not perform network calls. Return logs and a result value.",
    "parameters": {
      "type": "object",
      "properties": {
        "code": { "type": "string", "description": "JS code to execute. Must be self-contained." },
        "timeout_ms": { "type": "integer", "default": 3000, "description": "Max run time in ms" }
      },
      "required": ["code"]
    }
  }
];

const conv = document.getElementById('conversation');
const alerts = document.getElementById('alerts');
function show(msg, cls='secondary') {
  const el = document.createElement('div');
  el.className = 'mb-1 text-' + cls;
  el.textContent = msg;
  conv.appendChild(el);
  conv.scrollTop = conv.scrollHeight;
}
function showAlert(text, type='danger') {
  alerts.innerHTML = `<div class="alert alert-${type}">${text}</div>`;
  setTimeout(()=> alerts.innerHTML = '', 5000);
}

async function callLLM(messages, provider, apiKey) {
  const resp = await fetch('/api/llm', {
    method: 'POST',
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ messages, functions, provider, apiKey })
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error('LLM error: '+text);
  }
  return resp.json();
}

async function handleToolCall(name, args, providerContext) {
  if (name === 'google_search') {
    const q = encodeURIComponent(args.query + '');
    const n = args.num_results || 3;
    const res = await fetch(`/api/search?q=${q}&n=${n}`);
    if(!res.ok) throw new Error('Search failed');
    return await res.json();
  }
  if (name === 'aipipe') {
    const res = await fetch('/api/aipipe', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({ pipeline: args.pipeline, input: args.input })
    });
    if (!res.ok) throw new Error('Aipipe failed');
    return await res.json();
  }
  if (name === 'execute_js') {
    return await runSandboxedJS(args.code, args.timeout_ms || 3000);
  }
  throw new Error('Unknown tool: '+name);
}

function runSandboxedJS(code, timeoutMs=3000) {
  return new Promise((resolve, reject) => {
    const id = 'sandbox-'+Date.now();
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.setAttribute('sandbox','allow-scripts');
    const html = `
      <!doctype html>
      <html><body>
      <script>
      const results = { logs: [], returnValue: null };
      const oldLog = console.log;
      console.log = function(){ results.logs.push(Array.from(arguments).join(' ')); oldLog.apply(console, arguments); };
      window.addEventListener('message', async (ev) => {
        const code = ev.data;
        try {
          const res = await (async () => { ${code} })();
          results.returnValue = res === undefined ? null : res;
        } catch (e) { results.error = e && e.toString(); }
        parent.postMessage(results, '*');
      }, false);
      </script>
      </body></html>`;
    iframe.srcdoc = html;
    document.body.appendChild(iframe);
    function listener(ev) {
      if (ev.source !== iframe.contentWindow) return;
      window.removeEventListener('message', listener);
      clearTimeout(timer);
      setTimeout(()=> { try { document.body.removeChild(iframe); } catch(e){} }, 50);
      resolve(ev.data);
    }
    window.addEventListener('message', listener);
    const timer = setTimeout(()=> {
      window.removeEventListener('message', listener);
      try { document.body.removeChild(iframe); } catch(e){}
      reject(new Error('JS execution timed out'));
    }, timeoutMs + 200);
    iframe.onload = () => {
      iframe.contentWindow.postMessage(code, '*');
    };
  });
}

async function runAgent(initialUserText) {
  const provider = document.getElementById('provider').value;
  const apiKey = document.getElementById('apiKey').value;
  const messages = [
    { role: 'system', content: `You are the agent system. Use functions for external actions.` }
  ];
  messages.push({ role: 'user', content: initialUserText });
  while (true) {
    show('Thinking...', 'muted');
    let llmResp;
    try {
      llmResp = await callLLM(messages, provider, apiKey);
    } catch (err) {
      showAlert(err.message);
      return;
    }
    if (llmResp.assistant && llmResp.assistant.content) {
      show('Agent: ' + llmResp.assistant.content, 'primary');
    }
    // Support multiple tool calls per step (OpenAI-style: function_call or function_calls)
    let toolCalls = [];
    if (llmResp.assistant && Array.isArray(llmResp.assistant.function_calls)) {
      toolCalls = llmResp.assistant.function_calls;
    } else if (llmResp.assistant && llmResp.assistant.function_call) {
      toolCalls = [llmResp.assistant.function_call];
    }
    if (toolCalls.length > 0) {
      // Run all tool calls in parallel, then append their results
      const toolResults = await Promise.all(toolCalls.map(async (fc) => {
        show(`Agent requested tool: ${fc.name}`, 'info');
        try {
          const args = JSON.parse(fc.arguments || '{}');
          const result = await handleToolCall(fc.name, args);
          return { role: 'function', name: fc.name, content: JSON.stringify(result) };
        } catch (err) {
          showAlert('Tool error: '+err.message);
          return { role: 'function', name: fc.name, content: JSON.stringify({ error: err.message }) };
        }
      }));
      messages.push(...toolResults);
      continue;
    }
    const finished = llmResp.finish_reason === 'stop' || (llmResp.assistant && /task_complete|done|finished/i.test(llmResp.assistant.content || ''));
    if (finished) {
      show('Agent finished.', 'success');
      break;
    } else {
      show('Agent wants more input from user.', 'warning');
      break;
    }
  }
}

document.getElementById('sendBtn').addEventListener('click', () => {
  const text = document.getElementById('userInput').value.trim();
  if (!text) { showAlert('Please add input'); return; }
  show('User: ' + text, 'dark');
  document.getElementById('userInput').value = '';
  runAgent(text);
});
