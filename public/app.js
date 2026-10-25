const ownerKey = 'continuity.browserId';
let ownerId = localStorage.getItem(ownerKey);
if (!ownerId) {
  ownerId = crypto.randomUUID();
  localStorage.setItem(ownerKey, ownerId);
}

const $ = (selector) => document.querySelector(selector);
const timelineEl = $('#timeline');
const answerEmpty = $('#answerEmpty');
const answerResult = $('#answerResult');
const askButton = $('#askButton');
let toastTimer;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function dateLabel(value) {
  if (!value) return 'DATE UNKNOWN';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return 'DATE UNKNOWN';
  return new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(date).toUpperCase();
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
}

function renderMemories(memories, edges = []) {
  $('#memoryCount').textContent = memories.length;
  if (!memories.length) {
    timelineEl.innerHTML = '<p class="evidence-empty">No memories yet. Add one to start your graph.</p>';
    return;
  }
  const linkedFrom = new Set(edges.map((edge) => edge.fromId));
  const groups = new Map();
  for (const memory of memories) {
    const topic = memory.topic || 'Other memories';
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(memory);
  }
  timelineEl.innerHTML = [...groups.entries()].map(([topic, items]) => `
    <section class="topic-thread">
      <div class="topic-thread-heading"><button type="button" class="topic-trigger" data-topic="${escapeHtml(topic)}" aria-label="Trace ${escapeHtml(topic)} memories">${escapeHtml(topic)}</button><span>${items.length} ${items.length === 1 ? 'NOTE' : 'NOTES'}</span></div>
      <div class="topic-events">${items.sort((a, b) => String(a.occurredAt).localeCompare(String(b.occurredAt))).map((memory) => `
        <article class="memory-item ${memory.current ? 'is-current' : ''} ${linkedFrom.has(memory.id) ? 'has-next' : ''}">
          <span class="memory-node" aria-hidden="true"></span>
          <div>
            <div class="memory-meta"><span>${escapeHtml(dateLabel(memory.occurredAt))}</span><span class="type-chip">${escapeHtml(memory.kind || 'Memory')}</span>${memory.current ? '<span class="current-chip">CURRENT</span>' : ''}</div>
            <h3>${escapeHtml(memory.title)}</h3>
            <p>${escapeHtml(memory.body)}</p>
          </div>
        </article>`).join('')}
      </div>
    </section>`).join('');
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}

async function loadOverview() {
  try {
    const health = await requestJson('/api/health');
    $('#graphDot').className = `status-dot ${health.ok ? 'ready' : 'offline'}`;
    $('#graphStatus').textContent = health.ok ? 'FalkorDB connected' : 'Graph offline';
    const overview = await requestJson(`/api/overview?ownerId=${encodeURIComponent(ownerId)}`);
    renderMemories(overview.memories || [], overview.edges || []);
    if (!overview.brightDataConfigured) {
      $('#webNote').textContent = 'Add BRIGHTDATA_API_KEY on the server to enable fresh searches; memory retrieval works now.';
    }
    $('#aiNote').textContent = overview.openAIConfigured
      ? 'OpenAI is configured. Each traced question sends its matched memories and current search results to OpenAI for an answer.'
      : 'OpenAI is not configured; answers use a local summary. Add OPENAI_API_KEY on the server to enable AI synthesis.';
  } catch (error) {
    $('#graphDot').className = 'status-dot offline';
    $('#graphStatus').textContent = 'Graph unavailable';
    timelineEl.innerHTML = `<p class="error-line">${escapeHtml(error.message)}<br />Start FalkorDB with <code>docker compose up -d falkordb</code>.</p>`;
    showToast('Could not connect to FalkorDB. Check the setup instructions.');
  }
}

function renderAnswer(data) {
  answerEmpty.hidden = true;
  answerResult.hidden = false;
  $('#answerTopic').textContent = data.topic ? `MEMORY THREAD · ${data.topic}` : 'MEMORY THREAD · NO MATCH';
  $('#answerMode').textContent = data.ai?.used
    ? `OPENAI SYNTHESIS · ${data.ai.model}`
    : data.ai?.configured
      ? 'LOCAL SUMMARY · OPENAI UNAVAILABLE'
      : 'LOCAL SUMMARY · OPENAI NOT CONFIGURED';
  $('#retrievalMode').textContent = data.retrieval?.candidateTopics
    ? `FALKORDB RETRIEVAL · ${data.retrieval.matchedMemories} LINKED MEMORIES · ${data.retrieval.candidateTopics} TOPIC CANDIDATE${data.retrieval.candidateTopics === 1 ? '' : 'S'}`
    : 'FALKORDB RETRIEVAL · NO FULL-TEXT MATCH';
  $('#answerCopy').textContent = data.answer;
  const traceList = $('#traceList');
  if (data.timeline?.length) {
    const connectedFrom = new Set((data.trace || []).map((edge) => edge.fromId));
    traceList.innerHTML = data.timeline.map((item, index) => `
      <div class="trace-row">
        <span class="trace-date">${escapeHtml(dateLabel(item.occurredAt))}</span>
        <span class="trace-arrow" aria-hidden="true">${connectedFrom.has(item.id) ? '↓' : '●'}</span>
        <span class="trace-text"><strong>${escapeHtml(item.title)}</strong>${escapeHtml(item.body)}</span>
      </div>`).join('');
  } else {
    traceList.innerHTML = '';
  }
  const results = data.web?.results || [];
  $('#evidenceCount').textContent = results.length ? `${results.length} SOURCES` : '';
  const evidenceList = $('#evidenceList');
  if (results.length) {
    evidenceList.innerHTML = results.map((item) => `
      <a class="evidence-item" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
        <strong>${escapeHtml(item.title)}</strong>
        ${item.snippet ? `<span>${escapeHtml(item.snippet)}</span>` : ''}
        <small>${escapeHtml(new URL(item.url).hostname)} · CHECKED JUST NOW ↗</small>
      </a>`).join('');
  } else if (data.web?.error) {
    evidenceList.innerHTML = `<p class="evidence-empty">Live search did not complete: ${escapeHtml(data.web.error)}</p>`;
  } else if (!data.web?.configured) {
    evidenceList.innerHTML = '<p class="evidence-empty">Add a Bright Data key to the server configuration to check current sources.</p>';
  } else {
    evidenceList.innerHTML = '<p class="evidence-empty">No current sources returned. Your personal memory thread is shown above.</p>';
  }
}

async function ask(question) {
  const trimmed = question.trim();
  if (!trimmed) return;
  askButton.disabled = true;
  askButton.innerHTML = '<span>Tracing…</span><span aria-hidden="true">↗</span>';
  try {
    const data = await requestJson('/api/ask', {
      method: 'POST',
      body: JSON.stringify({ ownerId, question: trimmed, checkWeb: $('#checkWeb').checked })
    });
    renderAnswer(data);
    $('#answerTitle').textContent = data.topic ? `The ${data.topic} thread` : 'No matching thread yet';
    requestAnimationFrame(() => {
      const top = answerResult.getBoundingClientRect().top + window.scrollY - 28;
      const root = document.documentElement;
      const priorScrollBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, Math.max(0, top));
      root.style.scrollBehavior = priorScrollBehavior;
    });
    if (data.web?.error) showToast(data.web.error);
    if (data.ai?.error) showToast(data.ai.error);
  } catch (error) {
    showToast(error.message);
  } finally {
    askButton.disabled = false;
    askButton.innerHTML = '<span>Trace memory</span><span aria-hidden="true">→</span>';
  }
}

$('#askForm').addEventListener('submit', (event) => {
  event.preventDefault();
  ask($('#question').value);
});

document.querySelectorAll('.suggestion').forEach((button) => {
  button.addEventListener('click', () => {
    $('#question').value = button.dataset.question;
    ask(button.dataset.question);
  });
});

timelineEl.addEventListener('click', (event) => {
  const topicButton = event.target.closest('.topic-trigger');
  if (!topicButton) return;
  ask(`What changed about my ${topicButton.dataset.topic}?`);
});

$('#memoryForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const message = $('#formMessage');
  message.textContent = 'Saving to your graph…';
  try {
    const data = await requestJson('/api/memories', {
      method: 'POST',
      body: JSON.stringify({
        ownerId,
        topic: form.get('topic'),
        title: form.get('title'),
        body: form.get('body'),
        kind: form.get('kind'),
        occurredAt: form.get('occurredAt') || undefined,
        supersedesPrevious: form.get('supersedesPrevious') === 'on'
      })
    });
    message.textContent = data.linked ? `Saved and connected to ${data.linked} earlier view${data.linked === 1 ? '' : 's'}.` : 'Saved as a new memory.';
    event.currentTarget.reset();
    event.currentTarget.elements.supersedesPrevious.checked = true;
    await loadOverview();
    showToast(data.linked ? 'Memory saved. The graph now shows the change.' : 'Memory saved to your graph.');
  } catch (error) {
    message.textContent = error.message;
  }
});

loadOverview();
