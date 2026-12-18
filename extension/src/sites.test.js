'use strict';

const { JSDOM } = require('jsdom');
const Sites = require('./sites.js');

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) { passed++; console.log('  PASS  ' + msg); }
  else { failed++; console.log('  FAIL  ' + msg); }
}

const PAGES = {
  'chatgpt.com': '<div id="prompt-textarea" class="ProseMirror" contenteditable="true"><p>hi</p></div><button data-testid="send-button" aria-label="Send prompt">Send</button>',
  'claude.ai': '<fieldset><div class="ProseMirror" contenteditable="true"><p>hi</p></div></fieldset><button aria-label="Send message">Send</button>',
  'gemini.google.com': '<rich-textarea><div class="ql-editor" contenteditable="true"></div></rich-textarea><button aria-label="Send message">Send</button>',
  'copilot.microsoft.com': '<textarea id="userInput"></textarea><button data-testid="submit-button" aria-label="Submit">Submit</button>',
  'chat.mistral.ai': '<textarea placeholder="Ask Le Chat"></textarea><button type="submit" aria-label="Send">Send</button>',
  'www.perplexity.ai': '<textarea placeholder="Ask anything"></textarea><button aria-label="Submit">Submit</button>',
};

for (const [host, html] of Object.entries(PAGES)) {
  const dom = new JSDOM('<!DOCTYPE html><body>' + html + '</body>', { url: 'https://' + host + '/' });
  const { base, tool, profile } = Sites.resolveTool(host, dom.window.document);
  const editor = Sites.findEditor(dom.window.document, profile);
  const button = dom.window.document.querySelector('button');
  assert(base !== 'unknown', host + ' base tool');
  assert(tool === base, host + ' is the consumer variant without workspace chrome');
  assert(!!editor, host + ' editor found');
  assert(Sites.isSendButton(button, profile), host + ' send button recognised');
}

{
  const dom = new JSDOM('<!DOCTYPE html><body><nav data-testid="workspace-switcher">ChatGPT Enterprise</nav><div id="prompt-textarea" contenteditable="true"></div></body>', { url: 'https://chatgpt.com/' });
  assert(Sites.resolveTool('chatgpt.com', dom.window.document).tool === 'chatgpt-work', 'workspace switcher => chatgpt-work');
}

{
  const dom = new JSDOM('<!DOCTYPE html><body><div id="host"></div></body>', { url: 'https://copilot.microsoft.com/' });
  const host = dom.window.document.getElementById('host');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = '<textarea id="userInput"></textarea><button data-testid="submit-button">Go</button>';
  const profile = Sites.PROFILES.copilot;
  assert(!!Sites.findEditor(dom.window.document, profile), 'editor inside an open shadow root');
  assert(Sites.resolveTool('m365.cloud.microsoft', dom.window.document).tool === 'copilot-m365', 'm365 host is the work variant');
}

console.log('\nResult: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
