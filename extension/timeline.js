(() => {
  'use strict';
  if (location.origin !== 'https://cbcc.binhdanhocvuso.gov.vn' ||
      !location.pathname.startsWith('/courses/') || document.querySelector('cbcc-timeline')) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const clock = seconds => [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map(n => String(n).padStart(2, '0')).join(':');
  const enabled = node => node && !node.disabled && !node.closest('[aria-disabled="true"], .disabled, .ui-state-disabled');
  const currentId = () => $('#seq_content .in-video-quiz-block')?.dataset.videoid;
  const questionOpen = () => [...document.querySelectorAll('#seq_content .in-video-problem')]
    .some(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');

  // CBCC stores not-yet-open tabs as escaped HTML under #seq_contents_N.
  // Read just the video id. Never insert this markup into the page.
  function readTabs(root = document) {
    return [...root.querySelectorAll('#sequence-list [role="tab"][data-index]')].map(tab => {
      const source = root.getElementById('seq_contents_' + tab.dataset.index);
      const active = tab.getAttribute('aria-selected') === 'true' || tab.classList.contains('active');
      const id = source?.textContent.match(/\bdata-videoid\s*=\s*["']([\w-]+)["']/i)?.[1]
        || source?.querySelector('.in-video-quiz-block')?.dataset.videoid
        || (active && $('#seq_content .in-video-quiz-block', root)?.dataset.videoid);
      const title = tab.dataset.pageTitle || 'Phần ' + tab.dataset.element;
      return { tab, source, title, active, id, video: Boolean(id) || /^video\b/i.test(title) };
    });
  }

  function readTimes(map = {}) {
    return Object.keys(map).filter(key => /^\d{1,6}$/.test(key) && map[key])
      .map(Number).sort((a, b) => a - b);
  }

  const course = location.pathname.match(/^\/courses\/[^/]+\//)?.[0];
  const prefix = 'cbcc-timeline:v1:' + course;
  const validId = id => typeof id === 'string' && /^[\w-]{1,128}$/.test(id);
  const sequenceId = root => $('.sequence[id^="sequence_"]', root)?.id.slice(9);
  const cache = new Map();
  function fragment(markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    return template.content;
  }

  // Each tab contains escaped HTML. Its problem block in turn embeds the
  // initial question as HTML in data-content. Read only prompts and labels.
  function questionsFor(entry, map, root) {
    const times = readTimes(map);
    if (!times.length) return [];
    const active = entry.active ? $('#seq_content', root) : null;
    const original = entry.source?.querySelector('.problems-wrapper')
      ? entry.source : fragment(entry.source?.textContent || '');
    const clean = node => node.textContent.replace(/\s+/g, ' ').trim();
    return times.map(time => {
      const selector = '#problem_' + CSS.escape(String(map[time]));
      const problem = (active && $(selector, active)) || $(selector, original);
      const content = problem?.querySelector('.wrapper-problem-response')
        ? problem : fragment(problem?.dataset.content || '');
      const questions = [];
      for (const response of content.querySelectorAll('.wrapper-problem-response')) {
        const paragraphs = [...response.querySelectorAll(':scope > p')].map(clean).filter(Boolean);
        const label = response.querySelector('legend, .problem-field-label, .question-title');
        const text = paragraphs.join('\n') || (label && clean(label));
        const choices = [...response.querySelectorAll('label.response-label, .choicegroup label, select option:not([value=""])')]
          .map(clean).filter(Boolean);
        if (text) questions.push({ text, choices });
      }
      return { id: entry.id, title: entry.title, time, questions };
    });
  }

  function loadMarks(id) {
    if (!validId(id)) return [];
    if (cache.has(id)) return cache.get(id);
    let rows = [];
    try {
      const saved = JSON.parse(localStorage.getItem(prefix + id));
      if (saved?.expires > Date.now() && Array.isArray(saved.rows)) {
        rows = saved.rows.filter(row => validId(row?.id) && typeof row.title === 'string'
          && Number.isSafeInteger(row.time) && row.time >= 0 && row.time < 1e6);
      }
    } catch { /* Storage may be disabled for this site. */ }
    cache.set(id, rows);
    return rows;
  }

  function saveMarks(id, rows) {
    if (!validId(id)) return;
    cache.set(id, rows);
    try {
      const expires = Date.now() + 7 * 86400000;
      localStorage.setItem(prefix + id, JSON.stringify({ expires, rows }));
    } catch { /* The in-memory list remains available. */ }
  }

  function lessonsFromMenu() {
    const lessons = new Map();
    for (const link of document.querySelectorAll('a.dropdown-item[href*="/jump_to/"]')) {
      const url = new URL(link.href);
      const id = url.pathname.split('+type@sequential+block@')[1];
      const title = link.textContent.trim();
      if (url.origin !== location.origin || !url.pathname.startsWith(course + 'jump_to/block-v1:')
          || !validId(id) || !enabled(link) || !title
          || /^(Hướng dẫn|Đăng ký|Tiến độ|Câu hỏi ôn tập|Bài kiểm tra|Khảo sát)/i.test(title)) continue;
      lessons.set(id, { id, title, href: url.pathname });
    }
    return [...lessons.values()];
  }

  // Parse the embedded JSON and matching problem blocks without running scripts.
  function parseLesson(html, id) {
    const root = fragment(html);
    if (sequenceId(root) !== id) throw new Error('Không mở được đúng bài.');
    const maps = new Map();
    const pattern = /\b(?:var|let|const)\s+videoId\s*=\s*['"]([\w-]+)['"][^]{0,800}?InVideoQuizXBlockV2\.config\[videoId\]\s*=\s*JSON\.parse\(\s*[`'](\{[^{}]*\})[`']/g;
    for (const script of root.querySelectorAll('script:not([src])')) {
      for (const match of script.textContent.matchAll(pattern)) {
        maps.set(match[1], JSON.parse(match[2]));
      }
    }
    return readTabs(root).flatMap(entry => questionsFor(entry, maps.get(entry.id), root));
  }

  const host = document.createElement('cbcc-timeline');
  const panel = host.attachShadow({ mode: 'open' });
  panel.innerHTML = `
    <style>
      :host{all:initial;position:fixed;right:14px;top:12vh;z-index:10000;
        color:#153455;font:14px/1.45 "Segoe UI",Arial,sans-serif}
      section{width:min(284px,90vw);background:white;border:1px solid #d5e3f1;
        border-radius:16px;box-shadow:0 6px 28px #14345426;overflow:hidden;
        transition:width .15s ease}
      section.bank-mode:not(.small){width:min(400px,92vw)}
      button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;
        display:flex;align-items:center;justify-content:space-between;gap:8px;
        padding:10px 12px;width:100%;text-align:left}
      button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #e8a123;outline-offset:-2px}
      button:disabled{opacity:.48;cursor:default}
      #toggle{background:#0665a9;color:white;font-weight:650;padding:12px 15px}
      #toggle span{font-size:18px;line-height:1}
      section.small{width:auto}
      .small main{display:none}
      main{max-height:76vh;overflow:auto;padding:12px}
      #tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px;
        background:#eef5fc;padding:4px;border-radius:10px}
      #tabs .tab{justify-content:center;padding:7px 8px;border-radius:7px;
        font-size:13px;font-weight:600;color:#355676}
      #tabs .tab.active{background:white;color:#065e9d;box-shadow:0 1px 4px #1434541f}
      #rows{display:grid;gap:6px}
      #rows button{border-radius:9px;border:1px solid #dee8f1;font-weight:600}
      #rows .active{background:#edf7ff;border-color:#b5d9f5;color:#075b97}
      #rows button:enabled:hover,#next:enabled:hover{background:#dbefff}
      time{font:700 15px Consolas,monospace;white-space:nowrap;color:#075b97}
      p{font-size:13px;margin:10px 2px;color:#486079}
      #next{border-top:1px solid #e2ebf4;color:#065e9d;font-weight:600;padding:10px 2px 0}
      details{border-top:1px solid #e2ebf4;margin-top:10px;padding-top:8px}
      summary{cursor:pointer;font-weight:600;color:#075b97}
      #catalog button{padding:5px 4px;border-radius:6px;font-size:13px}
      #catalog button:hover{background:#edf7ff}
      #catalog article{padding:6px 0;border-top:1px solid #e2ebf4}
      #catalog article>button:first-child{font-weight:600}
      #scan,#export{color:white;background:#0665a9;border-radius:8px;justify-content:center;margin:8px 0}
      #export{background:#09695d}
      #questions{border-top:1px solid #e2ebf4;margin-top:10px;padding-top:8px}
      #questions h4{margin:8px 0 4px;font-size:13px}
      #questions ol{margin:4px 0 12px;padding-left:22px;font-size:13px}
      #questions li{margin:4px 0}
      #review{color:#065e9d;padding:8px 2px 0;font-weight:600}
      #pane-bank{display:grid;gap:8px}
      #bank-search,#bank-group{width:100%;box-sizing:border-box;font:inherit;font-size:13px;
        color:#153455;background:#f8fbff;border:1px solid #c7d9ec;border-radius:8px;padding:8px 10px}
      .bank-controls{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      .bank-opt{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:#355676;cursor:pointer;user-select:none}
      #bank-import{width:auto;padding:5px 10px;border-radius:7px;font-size:12.5px;font-weight:600;
        background:#edf5fd;color:#065e9d;border:1px solid #c7d9ec}
      #bank-import:hover{background:#dbefff}
      #bank-count{margin:0 2px;font-size:12.5px;color:#486079}
      #bank-list{display:grid;gap:8px}
      .bank-card{border:1px solid #dce7f2;border-radius:10px;padding:10px;background:#fcfdff}
      .bank-meta{font-size:11.5px;font-weight:600;color:#4f6d8a;margin-bottom:4px}
      .bank-q{font-size:13.5px;font-weight:600;color:#102a43;white-space:pre-line}
      .bank-a{margin-top:6px;padding:6px 8px;border-radius:7px;background:#eaf8f0;
        border-left:3px solid #16803c;color:#0f5132;font-size:13px;font-weight:600}
      .bank-choices{margin:6px 0 0;padding-left:20px;font-size:12.5px;color:#355676}
      .bank-choices li{margin:2px 0}
      .bank-choices li.is-answer{color:#0f5132;font-weight:700}
      [hidden]{display:none!important}
    </style>
    <section>
      <button id="toggle" aria-expanded="true">Mốc câu hỏi <span>−</span></button>
      <main>
        <div id="tabs" role="tablist">
          <button id="tab-marks" class="tab active" role="tab" aria-selected="true" type="button">Mốc video</button>
          <button id="tab-bank" class="tab" role="tab" aria-selected="false" type="button">Câu hỏi &amp; Đáp án</button>
        </div>
        <div id="pane-marks">
          <div id="rows"></div>
          <p id="status" role="status"></p>
          <button id="next"></button>
          <button id="review" aria-expanded="false">Tổng hợp câu hỏi</button>
          <div id="questions" hidden>
            <button id="export">Lưu JSON</button>
            <p id="coverage"></p>
            <div id="prompts"></div>
          </div>
          <details hidden>
            <summary></summary>
            <p>Đọc các trang bài học trong mục lục. CBCC có thể ghi nhận lượt mở trang.</p>
            <button id="scan">Tải mốc và câu hỏi cả khóa</button>
            <p id="report" role="status"></p>
            <div id="catalog"></div>
          </details>
        </div>
        <div id="pane-bank" hidden>
          <input id="bank-search" type="search" placeholder="Tìm câu hỏi hoặc đáp án (có/không dấu)…">
          <select id="bank-group" aria-label="Chọn chuyên đề"></select>
          <div class="bank-controls">
            <label class="bank-opt"><input id="bank-choices" type="checkbox"> Hiện các lựa chọn</label>
            <button id="bank-import" type="button">Nạp JSON</button>
            <input id="bank-file" type="file" accept=".json" hidden>
          </div>
          <p id="bank-count" role="status"></p>
          <div id="bank-list"></div>
        </div>
      </main>
    </section>`;
  const ui = selector => $(selector, panel);
  const status = text => { ui('#status').textContent = text; };
  let activeTab = 'marks';
  let pending = null;
  let signature = '';
  let previousId;
  let opened = false;
  const collapse = small => {
    ui('section').classList.toggle('small', small);
    ui('#toggle').setAttribute('aria-expanded', String(!small));
    ui('#toggle span').textContent = small ? '+' : '−';
  };
  ui('#toggle').onclick = () => collapse(!ui('section').classList.contains('small'));

  const norm = text => String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();

  function parseBankJson(filename, data) {
    const items = [];
    if (Array.isArray(data?.lessons)) {
      for (const lesson of data.lessons) {
        const lessonTitle = lesson.title || '';
        for (const video of lesson.videos || []) {
          const sub = [lessonTitle, video.title, video.timestamp].filter(Boolean).join(' · ');
          for (const q of video.questions || []) {
            if (typeof q?.text !== 'string') continue;
            items.push({
              sub,
              text: q.text,
              choices: Array.isArray(q.choices) ? q.choices.filter(c => typeof c === 'string') : [],
              answer: typeof q.answer === 'string' ? q.answer : '',
            });
          }
        }
      }
      return { id: filename, label: filename.replace(/\.json$/i, ''), items };
    }
    if (Array.isArray(data?.questions)) {
      const label = data.title ? data.title.replace(/\.$/, '') : filename.replace(/\.json$/i, '');
      for (const q of data.questions) {
        if (typeof q?.text !== 'string') continue;
        items.push({
          sub: q.number ? 'Câu ' + q.number : (q.label || ''),
          text: q.text,
          choices: Array.isArray(q.choices) ? q.choices.filter(c => typeof c === 'string') : [],
          answer: typeof q.answer === 'string' ? q.answer : '',
        });
      }
      return { id: filename, label, items };
    }
    return null;
  }

  function prepareGroup(group) {
    const label = String(group.label || group.id || 'Bộ câu hỏi');
    return {
      id: String(group.id || label),
      label,
      items: (Array.isArray(group.items) ? group.items : []).map(item => ({
        groupLabel: label,
        sub: String(item.sub || ''),
        text: String(item.text || ''),
        choices: Array.isArray(item.choices) ? item.choices.map(String) : [],
        answer: String(item.answer || ''),
        haystack: norm([label, item.sub, item.text, item.answer, ...(item.choices || [])].join(' ')),
      })),
    };
  }

  const bankGroups = Array.isArray(window.__CBCC_BANK__)
    ? window.__CBCC_BANK__.map(prepareGroup)
    : [];

  function populateBankGroups(selectedValue) {
    const select = ui('#bank-group');
    const total = bankGroups.reduce((sum, g) => sum + g.items.length, 0);
    const options = [new Option(`Tất cả (${total})`, 'all')];
    for (const group of bankGroups) {
      options.push(new Option(`${group.label} (${group.items.length})`, group.id));
    }
    select.replaceChildren(...options);
    if (selectedValue && bankGroups.some(g => g.id === selectedValue)) select.value = selectedValue;
    else select.value = 'all';
  }

  function renderBank() {
    const query = norm(ui('#bank-search').value);
    const tokens = query ? query.split(' ') : [];
    const groupId = ui('#bank-group').value || 'all';
    const showChoices = ui('#bank-choices').checked;
    const pool = groupId === 'all'
      ? bankGroups.flatMap(g => g.items)
      : (bankGroups.find(g => g.id === groupId)?.items || []);
    const matched = tokens.length
      ? pool.filter(item => tokens.every(tok => item.haystack.includes(tok)))
      : pool;
    ui('#bank-count').textContent = pool.length
      ? `Hiển thị ${matched.length}/${pool.length} câu hỏi.`
      : 'Chưa có dữ liệu câu hỏi. Bấm Nạp JSON để tải tệp câu hỏi.';
    const list = ui('#bank-list');
    const frag = document.createDocumentFragment();
    for (const item of matched) {
      const card = document.createElement('article');
      card.className = 'bank-card';
      const meta = document.createElement('div');
      meta.className = 'bank-meta';
      meta.textContent = [item.groupLabel, item.sub].filter(Boolean).join(' · ');
      const q = document.createElement('div');
      q.className = 'bank-q';
      q.textContent = item.text;
      card.append(meta, q);
      if (item.answer) {
        const ans = document.createElement('div');
        ans.className = 'bank-a';
        ans.textContent = 'Đáp án: ' + item.answer;
        card.append(ans);
      }
      if (showChoices && item.choices.length) {
        const ol = document.createElement('ol');
        ol.className = 'bank-choices';
        ol.type = 'A';
        for (const choice of item.choices) {
          const li = document.createElement('li');
          li.textContent = choice;
          if (item.answer && choice === item.answer) li.className = 'is-answer';
          ol.append(li);
        }
        card.append(ol);
      }
      frag.append(card);
    }
    list.replaceChildren(frag);
  }

  function switchTab(tab) {
    activeTab = tab;
    const isBank = tab === 'bank';
    ui('#tab-marks').classList.toggle('active', !isBank);
    ui('#tab-bank').classList.toggle('active', isBank);
    ui('#tab-marks').setAttribute('aria-selected', String(!isBank));
    ui('#tab-bank').setAttribute('aria-selected', String(isBank));
    ui('#pane-marks').hidden = isBank;
    ui('#pane-bank').hidden = !isBank;
    ui('section').classList.toggle('bank-mode', isBank);
    if (isBank) {
      renderBank();
      ui('#bank-search').focus();
    }
  }

  ui('#tab-marks').onclick = () => switchTab('marks');
  ui('#tab-bank').onclick = () => switchTab('bank');
  ui('#bank-search').oninput = renderBank;
  ui('#bank-group').onchange = renderBank;
  ui('#bank-choices').onchange = renderBank;
  ui('#bank-import').onclick = () => ui('#bank-file').click();
  ui('#bank-file').onchange = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const parsed = parseBankJson(file.name, data);
      if (!parsed || !parsed.items.length) {
        ui('#bank-count').textContent = 'Không tìm thấy câu hỏi hợp lệ trong tệp JSON.';
        return;
      }
      const prepared = prepareGroup(parsed);
      const existingIndex = bankGroups.findIndex(g => g.id === prepared.id);
      if (existingIndex >= 0) bankGroups[existingIndex] = prepared;
      else bankGroups.push(prepared);
      populateBankGroups(prepared.id);
      renderBank();
    } catch {
      ui('#bank-count').textContent = 'Không đọc được tệp JSON.';
    }
  };
  populateBankGroups('all');

  let lessons = [];
  let sequence;
  let scan;
  let jump;
  const jumpKey = prefix + ':jump';
  function summaryData() {
    const list = lessons.length ? lessons : [{ id: sequence, title: document.title }];
    const groups = list.map(lesson => ({
      title: lesson.title,
      videos: loadMarks(lesson.id).map(row => ({
        title: row.title, seconds: row.time, timestamp: clock(row.time),
        questions: (Array.isArray(row.questions) ? row.questions : [])
          .filter(item => typeof item?.text === 'string' && Array.isArray(item.choices))
          .map(({ text, choices }) => ({ text, choices: choices.filter(choice => typeof choice === 'string') })),
      })),
    }));
    const videos = groups.flatMap(group => group.videos);
    const questionCount = videos.reduce((sum, video) => sum + video.questions.length, 0);
    return { course, questionCount, lessons: groups };
  }

  function updateSummary() {
    const data = summaryData();
    ui('#review').textContent = 'Tổng hợp câu hỏi (' + data.questionCount + ')';
    ui('#export').disabled = !data.questionCount;
    if (ui('#questions').hidden) return;
    const loaded = data.lessons.filter(group => group.videos.some(video => video.questions.length)).length;
    ui('#coverage').textContent = 'Đã đọc ' + loaded + '/' + data.lessons.length + ' bài. '
      + (loaded < data.lessons.length ? 'Mở Cả khóa để tải thêm.' : '');
    const prompts = ui('#prompts');
    prompts.replaceChildren();
    for (const group of data.lessons) {
      if (!group.videos.length) continue;
      const heading = document.createElement('h4');
      heading.textContent = group.title;
      prompts.append(heading);
      for (const video of group.videos) {
        const title = document.createElement('p');
        title.textContent = video.title + ' · ' + video.timestamp + (video.questions.length ? '' : ' · Chưa có nội dung');
        prompts.append(title);
        for (const question of video.questions) {
          const prompt = document.createElement('div');
          prompt.textContent = question.text;
          const choices = document.createElement('ol');
          choices.type = 'A';
          for (const choice of question.choices) {
            const option = document.createElement('li');
            option.textContent = choice;
            choices.append(option);
          }
          prompts.append(prompt, choices);
        }
      }
    }
  }
  ui('#review').onclick = () => {
    const box = ui('#questions');
    box.hidden = !box.hidden;
    ui('#review').setAttribute('aria-expanded', String(!box.hidden));
    updateSummary();
  };
  ui('#export').onclick = () => {
    const data = summaryData();
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = 'cau-hoi-cbcc.json';
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  function openLesson(lesson, row) {
    if (questionOpen()) return;
    if (row) {
      try {
        const target = { sequence: lesson.id, id: row.id, time: row.time, expires: Date.now() + 45000 };
        sessionStorage.setItem(jumpKey, JSON.stringify(target));
      } catch { /* With session storage disabled the lesson still opens. */ }
    }
    location.assign(lesson.href);
  }

  function drawCatalog() {
    updateSummary();
    ui('details').hidden = !lessons.length;
    ui('summary').textContent = 'Cả khóa · ' + lessons.length + ' bài';
    ui('#catalog').replaceChildren(...lessons.map(lesson => {
      const article = document.createElement('article');
      const heading = document.createElement('button');
      const here = sequence === lesson.id;
      heading.textContent = lesson.title + (here ? ' · Đang mở' : ' ↗');
      heading.disabled = opened;
      heading.onclick = () => {
        if (here) ui('details').open = false;
        else openLesson(lesson);
      };
      article.append(heading);
      if (!here) for (const row of loadMarks(lesson.id)) {
        const btn = document.createElement('button');
        btn.textContent = row.title;
        btn.disabled = opened;
        const stamp = document.createElement('time');
        stamp.textContent = clock(row.time);
        btn.append(stamp);
        btn.onclick = () => openLesson(lesson, row);
        article.append(btn);
      }
      return article;
    }));
  }

  ui('#scan').onclick = async () => {
    if (scan) return scan.abort();
    if (questionOpen()) return;
    scan = new AbortController();
    ui('#scan').textContent = 'Dừng tải';
    let count = 0;
    let failed = 0;
    const report = ui('#report');
    try {
      for (const lesson of lessons) {
        if (scan.signal.aborted || questionOpen()) break;
        report.textContent = 'Đang đọc bài ' + (count + 1) + '/' + lessons.length + '…';
        if (sequence !== lesson.id) {
          try {
            const response = await fetch(lesson.href, {
              mode: 'same-origin', credentials: 'same-origin',
              signal: AbortSignal.any([scan.signal, AbortSignal.timeout(15000)]),
            });
            if (!response.ok || !new URL(response.url).pathname.startsWith(course)) {
              failed++;
              break;
            }
            const rows = parseLesson(await response.text(), lesson.id);
            if (rows.length) saveMarks(lesson.id, rows);
            else failed++;
          } catch {
            if (scan.signal.aborted) break;
            failed++;
          }
          drawCatalog();
          await new Promise(resolve => setTimeout(resolve, 500));
        } else if (!loadMarks(sequence).length) failed++;
        count++;
      }
      const withMarks = lessons.filter(item => loadMarks(item.id).length).length;
      report.textContent = 'Có mốc cho ' + withMarks + '/' + lessons.length + ' bài.'
        + (count < lessons.length ? ' Đã dừng tải.' : '')
        + (failed ? ' Mở trực tiếp bài còn thiếu để kiểm tra.' : '');
    } finally {
      scan = null;
      ui('#scan').textContent = 'Tải lại mốc và câu hỏi';
    }
  };

  function nextPage(tabs = readTabs()) {
    const next = tabs[tabs.findIndex(entry => entry.active) + 1];
    const button = $('.sequence-nav-button.button-next');
    return { button, label: next?.video ? 'Tới ' + next.title + ' →' : 'Trang sau →' };
  }

  ui('#next').onclick = () => {
    const { button } = nextPage();
    if (enabled(button) && !questionOpen()) {
      pending = null;
      button.click();
    }
  };

  function selectTime(entry, time) {
    if (questionOpen()) return status('Hãy làm xong câu hỏi đang mở trước khi chuyển mốc.');
    if (!enabled(entry.tab)) return status('Phần này chưa mở.');
    pending = { id: entry.id, time, expires: Date.now() + 15000 };
    status('Đang mở ' + entry.title + '…');
    if (currentId() !== entry.id) entry.tab.click();
    trySeek();
  }

  function trySeek() {
    if (!pending) return;
    const { id, time, expires } = pending;
    if (Date.now() > expires) {
      pending = null;
      return status('Chưa tải được video. Hãy phát video rồi bấm lại mốc.');
    }
    if (id !== currentId() || questionOpen()) return;
    const container = document.getElementById('video_' + id);
    const media = container?.querySelector('video');
    const slider = container?.querySelector('.video-controls .slider');
    if (!media || !media.readyState || !slider) return;
    const state = window.jQuery?.(container).data('video-player-state');
    if (!state?.videoPlayer || typeof state.trigger !== 'function') return;
    pending = null;
    if (!enabled(slider) || !slider.getClientRects().length ||
        slider.querySelector('[aria-disabled="true"]') || time > media.duration) {
      return status('Trình phát chưa cho phép tua đến mốc này.');
    }
    container.scrollIntoView({ block: 'center', behavior: 'smooth' });
    status('Đến câu hỏi tại ' + clock(time) + '.');
    try {
      if (media.paused) state.videoPlayer.play();
      state.trigger('videoPlayer.onSlideSeek', { type: 'onSlideSeek', time });
    } catch {
      status('Không tua được. Hãy phát video rồi bấm lại mốc.');
    }
  }

  function refresh() {
    if (!$('#seq_content')) {
      host.remove();
      pending = null;
      return;
    }
    if (!host.isConnected) document.body.append(host);
    const currentSequence = sequenceId(document);
    if (sequence !== currentSequence || !lessons.length) {
      if (sequence !== currentSequence) {
        scan?.abort();
        signature = '';
        pending = null;
        sequence = currentSequence;
        try {
          const saved = JSON.parse(sessionStorage.getItem(jumpKey));
          sessionStorage.removeItem(jumpKey);
          jump = saved?.sequence === sequence && saved.expires > Date.now() ? saved : null;
        } catch { jump = null; }
      }
      lessons = lessonsFromMenu();
      if (lessons.length) drawCatalog();
    }
    const id = currentId();
    const busy = questionOpen();
    if (busy && !opened) {
      jump = pending = null;
      scan?.abort();
      if (activeTab === 'marks') collapse(true);
    }
    if (!busy && opened && activeTab === 'marks') collapse(false);
    if (busy !== opened) {
      opened = busy;
      ui('#scan').disabled = busy;
      drawCatalog();
    }
    const tabs = readTabs();
    const videos = tabs.filter(entry => validId(entry.id));
    const saved = loadMarks(sequence);
    const rows = videos.flatMap(entry => {
      const map = window.InVideoQuizXBlockV2?.config?.[entry.id];
      const times = map ? readTimes(map) : saved.filter(row => row.id === entry.id).map(row => row.time);
      return times.map(time => ({ entry, time, cached: !map }));
    });
    const { button, label } = nextPage(tabs);
    ui('#next').hidden = !button;
    ui('#next').disabled = busy || !enabled(button);
    if (ui('#next').textContent !== label) ui('#next').textContent = label;
    const key = JSON.stringify([id, busy, rows.map(({ entry, time, cached }) =>
      [entry.id, entry.title, time, cached, enabled(entry.tab)])]);
    if (key !== signature) {
      signature = key;
      if (videos.length && videos.every(entry => window.InVideoQuizXBlockV2?.config?.[entry.id])) {
        saveMarks(sequence, videos.flatMap(entry =>
          questionsFor(entry, window.InVideoQuizXBlockV2.config[entry.id], document)));
      }
      updateSummary();
      const nodes = rows.map(({ entry, time, cached }) => {
        const row = document.createElement('button');
        row.textContent = entry.title + (cached ? ' · Đã lưu' : '');
        row.disabled = busy || !enabled(entry.tab);
        row.classList.toggle('active', entry.id === id);
        const stamp = document.createElement('time');
        stamp.textContent = clock(time);
        row.append(stamp);
        row.onclick = () => selectTime(entry, time);
        return row;
      });
      ui('#rows').replaceChildren(...nodes);
      if (busy) status('Câu hỏi đang mở trên video.');
      else if (!rows.length) status('Chưa tìm thấy mốc trong phần này. Dùng Trang sau để xem tiếp.');
      else status('Bấm mốc để tua thẳng đến câu hỏi.');
    }
    if (jump && !busy) {
      const target = rows.find(row => row.entry.id === jump.id && row.time === jump.time && !row.cached);
      if (target && enabled(target.entry.tab)) {
        jump = null;
        selectTime(target.entry, target.time);
      } else if (Date.now() > jump.expires || window.InVideoQuizXBlockV2?.config?.[jump.id]) {
        jump = null;
        status('Mốc đã thay đổi hoặc chưa mở được. Hãy chọn mốc trong bài hiện tại.');
      }
    }
    if (previousId && previousId !== id && pending && id && pending.id !== id) pending = null;
    previousId = id;
    trySeek();
  }
  refresh();
  window.setInterval(refresh, 500);
})();
