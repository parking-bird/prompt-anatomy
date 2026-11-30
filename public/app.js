(() => {
  'use strict';

  // The sections shown on the page, in order. Edit titles, icons, or hints here.
  // The "key" must match a section name the server returns.
  const SECTIONS = [
    { key: 'scene', title: 'Scene', icon: '🎬', hint: 'What is happening' },
    { key: 'persona', title: 'Persona', icon: '👤', hint: 'Who or what is in it' },
    { key: 'atmosphere_location', title: 'Atmosphere & Location', icon: '🌆', hint: 'Where, when, and the mood' },
    { key: 'camera_style', title: 'Camera & Style', icon: '📷', hint: 'How it is shot or drawn' },
    { key: 'other', title: 'Other Details', icon: '🧩', hint: 'Settings and extras' },
    { key: 'avoid', title: 'Avoid', icon: '🚫', hint: 'Things to leave out' },
  ];

  const MAX_CHARS = 20000;

  const EXAMPLE_PROMPT =
    'Cinematic 8-second video of a weathered old fisherman in his seventies with a thick white beard, deep wrinkles, ' +
    'and a faded yellow raincoat standing at the bow of a small wooden boat, slowly pulling in a glowing net full of ' +
    'bioluminescent fish while gentle waves rock the boat, set on a misty Norwegian fjord at blue hour just after ' +
    'sunset with towering dark cliffs on both sides and soft fog drifting across the water, the only light coming from ' +
    'the cyan glow of the fish reflecting on his face and a single warm lantern hanging from the mast, the mood calm, ' +
    'melancholic and quietly magical; the camera starts with a wide aerial drone shot and slowly pushes in to a medium ' +
    'close-up of his face as he begins to smile, shot on ARRI Alexa with a 35mm anamorphic lens, shallow depth of ' +
    'field, subtle film grain, teal-and-orange color grade, in the style of Roger Deakins; 16:9 aspect ratio, 4K, ' +
    '24fps, ambient sound of lapping water and distant gulls; no text, no watermark, no extra people, avoid a ' +
    'cartoonish look, no blurry hands.';

  const $ = (id) => document.getElementById(id);
  const els = {
    prompt: $('prompt'),
    go: $('go-btn'),
    example: $('example-btn'),
    clear: $('clear-btn'),
    count: $('char-count'),
    status: $('status'),
    results: $('results'),
    badge: $('type-badge'),
    summary: $('summary'),
    cards: $('cards'),
    emptyNote: $('empty-note'),
    original: $('original-text'),
    copyAll: $('copy-all-btn'),
    warning: $('setup-warning'),
    footer: $('footer'),
    treemapView: $('treemap-view'),
    treemap: $('treemap'),
    treemapLegend: $('treemap-legend'),
    viewButtons: [...document.querySelectorAll('.view-toggle .seg')],
  };

  const VIEW_KEY = 'prompt-explainer:view';
  const VIEWS = ['flat', 'treemap'];

  let lastResult = null;
  let busy = false;
  let view = loadView();

  function loadView() {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      return VIEWS.includes(saved) ? saved : 'flat';
    } catch {
      return 'flat';
    }
  }

  // ---------- Small helpers ----------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text; // textContent keeps any HTML in the prompt harmless
    return node;
  }

  function setStatus(kind, text) {
    els.status.className = 'status' + (kind ? ' ' + kind : '');
    els.status.textContent = text || '';
  }

  function updateCount() {
    els.count.textContent = `${els.prompt.value.length.toLocaleString()} / ${MAX_CHARS.toLocaleString()}`;
  }

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = el('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    const original = button.textContent;
    button.textContent = 'Copied ✓';
    setTimeout(() => (button.textContent = original), 1400);
  }

  function itemLine(item) {
    return item.label ? `• ${item.label}: ${item.text}` : `• ${item.text}`;
  }

  function sectionAsText(section, items) {
    return [section.title.toUpperCase(), ...items.map(itemLine)].join('\n');
  }

  function resultAsText(result) {
    const parts = [];
    if (result.summary) parts.push(`Summary: ${result.summary}`);
    for (const section of SECTIONS) {
      const items = result.sections?.[section.key] || [];
      if (items.length) parts.push(sectionAsText(section, items));
    }
    return parts.join('\n\n');
  }

  // ---------- Rendering ----------

  function buildCard(section, items) {
    const card = el('article', 'card');
    card.dataset.key = section.key;

    const head = el('header', 'card-head');
    const title = el('div', 'card-title');
    const titleText = el('div');
    titleText.append(el('h2', null, section.title), el('p', 'card-hint', section.hint));
    title.append(el('span', 'card-icon', section.icon), titleText);

    const copyBtn = el('button', 'btn ghost tiny', 'Copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', `Copy ${section.title}`);
    copyBtn.addEventListener('click', () => copyText(sectionAsText(section, items), copyBtn));
    head.append(title, copyBtn);

    const list = el('ul', 'items');
    for (const item of items) {
      const li = el('li');
      if (item.label) li.append(el('span', 'label', item.label), el('span', 'text', item.text));
      else li.append(el('span', 'text full', item.text));
      list.append(li);
    }

    card.append(head, list);
    return card;
  }

  // ---------- Treemap view ----------
  // Each section is a box sized by how many details it holds; each detail is a tile
  // sized by how much text it has. Built with flexbox so text never gets cut off.

  function buildTreemapTile(section, item) {
    const tile = el('div', 'tm-tile');
    const length = (item.label + ' ' + item.text).length;
    const basis = Math.round(Math.min(320, Math.max(120, length * 5.5)));
    tile.style.flex = `${length} 1 ${basis}px`;
    tile.title = `${section.title} › ${item.label ? item.label + ': ' : ''}${item.text}`;
    if (item.label) tile.append(el('span', 'tm-label', item.label));
    tile.append(el('span', 'tm-text', item.text));
    return tile;
  }

  function buildTreemapSection(section, items, total) {
    const box = el('section', 'tm-sec');
    box.dataset.key = section.key;
    box.setAttribute('aria-label', `${section.title}, ${items.length} details`);
    box.style.flex = `${items.length} 1 ${200 + items.length * 30}px`;

    const head = el('header', 'tm-head');
    const title = el('div', 'tm-title');
    const percent = Math.round((items.length / total) * 100);
    title.append(
      el('span', 'tm-icon', section.icon),
      el('h2', null, section.title),
      el('span', 'tm-count', `${items.length} · ${percent}%`),
    );
    const copyBtn = el('button', 'btn ghost tiny', 'Copy');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', `Copy ${section.title}`);
    copyBtn.addEventListener('click', () => copyText(sectionAsText(section, items), copyBtn));
    head.append(title, copyBtn);

    const tiles = el('div', 'tm-tiles');
    for (const item of items) tiles.append(buildTreemapTile(section, item));

    box.append(head, tiles);
    return box;
  }

  function renderTreemap(result) {
    // Biggest section first, like a classic treemap. Ties keep the normal section order.
    const filled = SECTIONS.map((section) => ({ section, items: result.sections?.[section.key] || [] }))
      .filter((entry) => entry.items.length)
      .sort((a, b) => b.items.length - a.items.length);
    const total = filled.reduce((sum, entry) => sum + entry.items.length, 0);

    els.treemapLegend.replaceChildren(el('span', 'tm-legend-note', 'Bigger box = more details.'));
    for (const { section, items } of filled) {
      const chip = el('span', 'tm-chip');
      chip.dataset.key = section.key;
      chip.append(el('span', 'tm-swatch'), document.createTextNode(`${section.title} ${items.length}`));
      els.treemapLegend.append(chip);
    }

    els.treemap.replaceChildren(...filled.map(({ section, items }) => buildTreemapSection(section, items, total)));
  }

  // ---------- Flat view ----------

  function renderFlat(result) {
    els.cards.replaceChildren();
    for (const section of SECTIONS) {
      const items = result.sections?.[section.key] || [];
      if (items.length) els.cards.append(buildCard(section, items));
    }
  }

  // Draws the chosen view from a result we already have. Never calls the server.
  function renderView(result) {
    const isTreemap = view === 'treemap';
    if (isTreemap) renderTreemap(result);
    else renderFlat(result);
    els.cards.hidden = isTreemap;
    els.treemapView.hidden = !isTreemap;
  }

  function setView(next) {
    if (!VIEWS.includes(next)) return;
    view = next;
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      /* private mode: the choice just won't be remembered */
    }
    for (const button of els.viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    if (lastResult) renderView(lastResult);
  }

  function render(result) {
    const badges = { image: '🖼️ Image prompt', video: '🎞️ Video prompt' };
    els.badge.textContent = badges[result.prompt_type] || '📝 Prompt';
    els.summary.textContent = result.summary || 'Here is your prompt, split into sections.';

    renderView(result);

    const emptySections = SECTIONS.filter((section) => !(result.sections?.[section.key] || []).length).map((s) => s.title);
    els.emptyNote.hidden = emptySections.length === 0;
    els.emptyNote.textContent = emptySections.length ? `Nothing found for: ${emptySections.join(', ')}.` : '';
    els.original.textContent = result.prompt;
    els.results.hidden = false;
  }

  // ---------- Main action ----------

  async function run() {
    if (busy) return;
    const prompt = els.prompt.value.trim();
    if (!prompt) {
      setStatus('error', 'Paste a prompt first.');
      els.prompt.focus();
      return;
    }

    busy = true;
    els.go.disabled = true;
    els.go.textContent = 'Working…';
    const started = Date.now();
    setStatus('loading', 'Breaking it down…');
    const timer = setInterval(() => {
      setStatus('loading', `Breaking it down… ${Math.round((Date.now() - started) / 1000)}s`);
    }, 1000);

    try {
      const response = await fetch('/api/breakdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* not JSON */
      }
      if (!response.ok) throw new Error(data?.error || `The server returned an error (${response.status}).`);

      lastResult = { ...data, prompt };
      render(lastResult);
      setStatus('', '');
      els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      const message = err instanceof TypeError
        ? 'Cannot reach the local server. Is it still running in your terminal?'
        : err.message;
      setStatus('error', message);
    } finally {
      clearInterval(timer);
      busy = false;
      els.go.disabled = false;
      els.go.textContent = 'Break it down';
    }
  }

  // ---------- Wire up the page ----------

  els.go.addEventListener('click', run);
  els.prompt.addEventListener('input', updateCount);
  els.prompt.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      run();
    }
  });
  els.example.addEventListener('click', () => {
    els.prompt.value = EXAMPLE_PROMPT;
    updateCount();
    els.prompt.focus();
  });
  els.clear.addEventListener('click', () => {
    els.prompt.value = '';
    updateCount();
    setStatus('', '');
    els.results.hidden = true;
    lastResult = null;
    els.prompt.focus();
  });
  els.copyAll.addEventListener('click', () => {
    if (lastResult) copyText(resultAsText(lastResult), els.copyAll);
  });
  for (const button of els.viewButtons) {
    button.addEventListener('click', () => setView(button.dataset.view));
  }

  setView(view); // apply the saved choice to the toggle buttons
  updateCount();

  // Show the model name, and a setup warning if the API key is missing.
  fetch('/api/health')
    .then((response) => response.json())
    .then((health) => {
      els.warning.hidden = Boolean(health.hasKey);
      els.footer.textContent =
        `Using OpenAI model: ${health.model} · thinking: ${health.reasoningEffort || 'model default'}`;
    })
    .catch(() => {});
})();
