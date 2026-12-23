const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  path = require('path');
const { pathToFileURL } = require('url');
process.env.DEEPSEEK_API_KEY = '';
(async () => {
  const { app } = await import(pathToFileURL(path.resolve('server/index.js')));
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const server = app.listen(0, '127.0.0.1');
  await require('events').once(server, 'listening');
  try {
    // 桌面和手机宽度各走一遍从首页到重置的完整流程。
    for (let width of [1366, 375]) {
      const p = await browser.newPage({ viewport: { width, height: 810 } });
      p.setDefaultTimeout(10000);
      const errors = [];
      p.on('pageerror', (e) => {
        console.log(e.message);
        errors.push(e);
      });
      const click = (t) => p.getByText(t, { exact: false }).first().click();
      const el = (s) => p.locator(s);
      async function check(name) {
        await p.waitForTimeout(150);
        let diff = await p.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        console.log(width, name, '横向溢出像素', diff);
        assert.equal(diff, 0);
      }
      await p.goto('http://127.0.0.1:' + server.address().port);
      await check('start');
      await click('开始探索');
      assert(await el('.level-card button').nth(1).isDisabled());
      assert(await p.getByText('查看通关报告').isDisabled());
      await check('map');
      // 先拿 40 分，刷新后重玩，验证积分只增加差额。
      for (const n of [2, 3]) {
        await el('.level-card').first().click();
        await el('.row .btn').click();
        await el('.log-item').first().waitFor();
        await check('quiz');
        for (let i = 0; i < 3; i++) {
          await el('.opt')
            .nth(i < n ? i : 0)
            .click();
          await click('提交答案');
          await click(i === 2 ? '完成作答' : '下一题');
        }
        await click('领取智慧印章 →');
        await p.reload();
        await el('.level-card').first().waitFor();
        assert.equal(
          await el('.topbar strong').textContent(),
          n === 2 ? '40' : '50',
        );
      }
      await el('.level-card').nth(1).click();
      await click('简洁');
      await click('生成明信片 ✨');
      await el('.postcard').waitFor();
      await check('card');
      await click('换一版');
      await click('收下明信片');
      await el('.level-card').last().click();
      await el('.cell').first().click();
      await el('.opt').first().click();
      await click('提交数据分析');
      await el('.feedback.no').waitFor();
      await el('.cell').nth(5).click();
      await click('提交数据分析');
      await el('.feedback.ok').waitFor();
      await check('analysis');
      await el('.opt').last().click();
      assert.equal(await el('.btn-gold').count(), 0);
      await el('.opt').first().click();
      await click('提交数据分析');
      await click('领取印章');
      await click('查看通关报告');
      assert.equal(await el('.score-big').textContent(), '130');
      await check('result');
      await p.emulateMedia({ media: 'print' });
      assert.equal(await el('.topbar').isVisible(), false);
      await p.emulateMedia({ media: 'screen' });
      p.once('dialog', (d) => d.accept());
      await click('重新开始探索');
      await p.reload();
      await el('.hero').waitFor();
      assert.equal(errors.length, 0);
      await p.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
