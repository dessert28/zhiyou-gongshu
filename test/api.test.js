import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';

// 隔离个人配置，整个测试过程只访问回环地址。
process.env.DEEPSEEK_API_KEY = '';
process.env.DEEPSEEK_BASE_URL = 'http://127.0.0.1';
const { app } = await import('../server/index.js');
const { aiConfig } = await import('../server/deepseek.js');
let server, url;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  server.closeAllConnections();
});

async function request(route, body, status = 200) {
  const response = await fetch(url + '/api/' + route, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  } : {});
  assert.equal(response.status, status);
  return response.json();
}

test('首页可加载，启动数据不包含答案或密钥', async () => {
  assert.match(await (await fetch(url)).text(), /main\.js/);
  const config = await request('config');
  assert.equal(config.aiEnabled, false);
  assert.ok(!('apiKey' in config));
  const data = await request('data');
  assert.equal(data.quiz.questions.length, 3);
  assert.ok(data.quiz.questions.every(q => !('answer' in q)));
  assert.ok(data.traffic.actions.every(a => !('correct' in a)));
});

test('本地检索区分已知、未知和空白问题', async () => {
  const answer = await request('ask', { question: '拱宸桥有什么历史？' });
  const museums = await request('ask', { question: '桥西街区有哪些非遗工艺博物馆？' });
  assert.equal(museums.matched, '运河三馆与非遗工艺');
  assert.equal(answer.matched, '拱宸桥');
  assert.equal(answer.source, 'local');
  assert.equal((await request('ask', { question: '月球有多远？' })).matched, null);
  await request('ask', { question: '   ' }, 400);
});

test('答错时逐层提示，答对时给出解析', async () => {
  const question = { questionId: 'q1', answer: '断桥' };
  const first = await request('answer', { ...question, attempt: 1 });
  const second = await request('answer', { ...question, attempt: 2 });
  assert.equal(first.correct, false);
  assert.notEqual(first.hint, second.hint);
  assert.ok((await request('answer', { questionId: 'q1', answer: '拱宸桥' })).explain);
  await request('answer', { questionId: 'x' }, 400);
});

test('本地明信片有三种风格，每种可换版', async () => {
  const texts = new Set();
  for (const style of ['诗意', '活泼', '简洁']) {
    for (const retry of [0, 1]) {
      const card = await request('generate', { style, retry, keywords: '茶香' });
      assert.match(card.body, /茶香/);
      assert.equal(card.source, 'local');
      texts.add(card.body);
    }
  }
  assert.equal(texts.size, 6);
  await request('generate', { keywords: '茶香', retry: -1 }, 400);
});

test('客流判断需同时选对点位、时段和方案，首次选错不返回异常位置', async () => {
  const selection = { point: '拱宸桥', slot: '19:00-21:00' };
  const wrong = await request('analyze', { selection: { ...selection, point: '香积寺' }, choice: 'A' });
  assert.deepEqual(wrong.metrics.anomalies, []);
  assert.equal(wrong.correct, false);
  assert.equal((await request('analyze', { selection, choice: 'B' })).correct, false);
  const result = await request('analyze', { selection, choice: 'A' });
  assert.equal(result.correct, true);
  assert.equal(result.metrics.anomalies[0].yoyPercent, 160);
  assert.ok(Math.abs(result.metrics.slotShare.reduce((n, x) => n + x.percent, 0) - 100) < .31);
  await request('analyze', { choice: 'A' }, 400);
});

test('模拟模型生成成功及 HTTP 503 后回退', async t => {
  const mock = createServer((req, res) => {
    if (req.url !== '/chat/completions' || req.headers.authorization !== 'Bearer demo') {
      res.writeHead(400).end();
      return;
    }
    res.end(JSON.stringify({ choices: [{ message: { content: '标题：桥边\n正文：运河茶香\n祝福：旅途愉快' } }] }));
  }).listen(0, '127.0.0.1');
  await once(mock, 'listening');
  const previous = aiConfig.baseUrl;
  t.after(() => {
    aiConfig.apiKey = '';
    aiConfig.baseUrl = previous;
    mock.close();
    mock.closeAllConnections();
  });
  aiConfig.apiKey = 'demo';
  aiConfig.baseUrl = `http://127.0.0.1:${mock.address().port}`;
  const card = await request('generate', { keywords: '茶香' });
  assert.equal(card.source, 'deepseek');
  assert.equal(card.body, '运河茶香');
  mock.removeAllListeners('request');
  mock.on('request', (_, res) => res.writeHead(503).end());
  assert.equal((await request('generate', { keywords: '茶香' })).source, 'local');
});
