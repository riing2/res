const test = require('node:test');
const assert = require('node:assert/strict');
const { getLaunchOptions } = require('../index');
const { chromium } = require('playwright');

async function createBrowser(t) {
  const { chrome, args } = getLaunchOptions();
  const context = await chromium.launchPersistentContext('', {
    executablePath: chrome, headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: args.filter(arg => arg.startsWith('--load-extension=')),
  });
  t.after(() => context.close());
  return context;
}

test('reads CBCC config, seeks through the player and respects an open question', async t => {
  const context = await createBrowser(t);
  const page = context.pages()[0];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="utf-8">
      <div id="sequence-list">
        <button role="tab" data-index="0" data-page-title="Tài liệu"></button>
        <button role="tab" data-index="1" data-page-title="Video phần 1" aria-selected="true"></button>
        <button role="tab" data-index="2" data-page-title="Video phần 2"></button>
      </div>
      <div id="seq_contents_1" hidden>&lt;div data-videoid="first"&gt;</div>
      <div id="seq_contents_2" hidden>&lt;div data-videoid="second"&gt;</div>
      <button class="sequence-nav-button button-next">Trang sau</button>
      <div id="seq_content">
        <div class="in-video-quiz-block" data-videoid="first"></div>
        <div id="video_first" class="video">
          <video></video><div class="video-controls"><div class="slider">Seek</div></div>
        </div>
        <div class="in-video-problem" hidden>Question</div>
      </div>`,
  }));
  await page.goto('https://cbcc.binhdanhocvuso.gov.vn/courses/mock/courseware/');
  await page.addScriptTag({ path: require.resolve('jquery') });
  await page.evaluate(() => {
    window.InVideoQuizXBlockV2 = { config: {
      first: { 286: 'a', 10: 'b', invalid: 'c' }, second: { 179: 'd' },
    } };
    window.seeks = [];
    const media = document.querySelector('video');
    Object.defineProperties(media, { readyState: { value: 4 }, duration: { value: 300 } });
    $('.video').data('video-player-state', {
      videoPlayer: { play: () => { window.started = true; } },
      trigger: (name, event) => window.seeks.push([name, event.time]),
    });
    $('[data-index="2"]').on('click', () => {
      $('[data-index="1"]').attr('aria-selected', 'false');
      $('[data-index="2"]').attr('aria-selected', 'true');
      $('.video').attr('id', 'video_second');
      $('.in-video-quiz-block').attr('data-videoid', 'second');
    });
    $('.button-next').on('click', () => { window.nextClicked = true; });
  });
  const panel = page.locator('cbcc-timeline');
  const rows = panel.locator('#rows button');
  await rows.first().waitFor();
  assert.deepEqual(await rows.locator('time').allTextContents(), ['00:10', '04:46', '02:59']);
  await rows.nth(1).click();
  assert.equal(await page.evaluate(() => window.started), true);
  await page.evaluate(() => { document.querySelector('.in-video-problem').hidden = false; });
  await panel.locator('section.small').waitFor();
  await panel.locator('#toggle').click();
  assert.equal(await rows.last().isDisabled(), true);
  assert.equal(await panel.locator('#next').isDisabled(), true);
  await page.evaluate(() => { document.querySelector('.in-video-problem').hidden = true; });
  await rows.last().click();
  await page.waitForFunction(() => window.seeks.length === 2);
  await page.evaluate(() => document.querySelector('.slider').setAttribute('aria-disabled', 'true'));
  await rows.last().click();
  await panel.locator('#next').click();
  assert.equal(await page.evaluate(() => window.nextClicked), true);
  assert.deepEqual(await page.evaluate(() => window.seeks),
    [['videoPlayer.onSlideSeek', 286], ['videoPlayer.onSlideSeek', 179]]);
  assert.deepEqual(errors, []);
});

test('loads linked lessons, reuses times across visits, validates a jump against the live config', async t => {
  const context = await createBrowser(t);
  const page = context.pages()[0];
  page.setDefaultTimeout(7000);
  const course = 'https://cbcc.binhdanhocvuso.gov.vn/courses/demo/';
  const link = id => course + 'jump_to/block-v1:demo+type@sequential+block@' + id;
  const requests = [];
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  let secondTime = 145;
  await context.route('**/*', route => {
    const request = route.request();
    const url = request.url();
    const id = url === link('two') ? 'two' : 'one';
    const seconds = id === 'one' ? 72 : secondTime;
    if (!request.isNavigationRequest()) requests.push(url);
    return route.fulfill({ contentType: 'text/html', body: `
      <meta charset="utf-8">
      <a class="dropdown-item" href="${link('one')}">1.1. First</a>
      <a class="dropdown-item" href="${link('two')}">1.2. Second</a>
      <a class="dropdown-item" href="${link('review')}">Câu hỏi ôn tập</a>
      <a class="dropdown-item" href="${link('other').replace('/demo/', '/other/')}">Other</a>
      <div class="sequence" id="sequence_${id}">
        <div id="sequence-list"><button role="tab" aria-selected="true" data-index="1"
          data-page-title="Video ${id}"></button></div>
        <div id="seq_contents_1" hidden>&lt;div data-videoid="${id}"&gt;&lt;/div&gt;
          &lt;div class="problems-wrapper" id="problem_problem"
          data-content="&amp;lt;div class='wrapper-problem-response'&amp;gt;&amp;lt;p&amp;gt;Question ${id}?&amp;lt;/p&amp;gt;&amp;lt;label class='response-label'&amp;gt;Option A&amp;lt;/label&amp;gt;&amp;lt;/div&amp;gt;"&gt;&lt;/div&gt;
        </div>
        <div id="seq_content">
          <div class="in-video-quiz-block" data-videoid="${id}"></div>
          <div id="video_${id}"><video></video><div class="video-controls"><div class="slider">Seek</div></div></div>
        </div>
      </div>
      <script>
        var InVideoQuizXBlockV2 = {config:{}};
        var videoId = '${id}';
        InVideoQuizXBlockV2.config[videoId] = JSON.parse('{"${seconds}":"problem"}');
        Object.defineProperties(document.querySelector('video'), { readyState:{value:4}, duration:{value:200} });
        window.jQuery = () => ({ data: () => ({ videoPlayer: {play(){}},
          trigger(name, event){ window.lastSeek = event.time; } }) });
      </script>` });
  });
  await page.goto(link('one'));
  const panel = page.locator('cbcc-timeline');
  await panel.locator('summary').click();
  await panel.locator('#scan').click();
  await panel.locator('#report').filter({ hasText: '2/2' }).waitFor();
  assert.deepEqual(requests, [link('two')]);
  await page.reload();
  await panel.locator('summary').click();
  const stamp = panel.locator('#catalog time');
  assert.equal(await stamp.textContent(), '02:25');
  await panel.locator('#review').click();
  assert.equal(await panel.locator('#prompts li').count(), 2);
  const download = page.waitForEvent('download');
  await panel.locator('#export').click();
  const file = await download;
  const json = JSON.parse(require('node:fs').readFileSync(await file.path(), 'utf8'));
  assert.equal(json.questionCount, 2);
  assert.deepEqual(json.lessons[1].videos[0], {
    title: 'Video two', seconds: 145, timestamp: '02:25',
    questions: [{ text: 'Question two?', choices: ['Option A'] }],
  });
  await panel.locator('#review').click();
  assert.deepEqual(requests, [link('two')]);
  await stamp.click();
  await page.waitForURL(link('two'));
  await page.waitForFunction(() => window.lastSeek === 145);
  await page.goto(link('one'));
  await panel.locator('summary').click();
  secondTime = 165;
  await stamp.click();
  await page.waitForURL(link('two'));
  assert.equal(await panel.locator('#rows time').textContent(), '02:45');
  assert.equal(await page.evaluate(() => window.lastSeek), undefined);
  assert.deepEqual(errors, []);
});

test('shows searchable Q&A reference tab with answers, choices toggle, and group filter', async t => {
  const context = await createBrowser(t);
  const page = context.pages()[0];
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(5000);
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="utf-8">
      <div id="seq_content">
        <div class="in-video-problem" hidden>Question</div>
      </div>`,
  }));
  await page.goto('https://cbcc.binhdanhocvuso.gov.vn/courses/mock/courseware/');
  const panel = page.locator('cbcc-timeline');
  await panel.locator('#tab-bank').click();
  await panel.locator('section.bank-mode').waitFor();
  assert.match(await panel.locator('#bank-count').textContent(), /160\/160/);

  await panel.locator('#bank-search').fill('asml 2008');
  assert.equal(await panel.locator('.bank-card').count(), 1);
  assert.match(await panel.locator('.bank-a').first().textContent(), /Vẫn tiếp tục đầu tư cho chương trình EUV/);

  await panel.locator('#bank-choices').check();
  assert.equal(await panel.locator('.bank-choices li').count(), 4);
  assert.equal(await panel.locator('.bank-choices li.is-answer').count(), 1);

  await panel.locator('#bank-search').fill('');
  await panel.locator('#bank-group').selectOption('on-tap-02.json');
  assert.match(await panel.locator('#bank-count').textContent(), /12\/12/);

  await page.evaluate(() => { document.querySelector('.in-video-problem').hidden = false; });
  await page.waitForTimeout(700);
  assert.equal(await panel.locator('section.small').count(), 0);
  assert.deepEqual(errors, []);
});
