import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { aiConfig, chat } from './deepseek.js';
import {
  buildAskMessages,
  buildGenerateMessages,
  buildAnalyzeMessages,
  parsePostcard,
} from './prompts.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(__dirname, 'data');
const readJson = (name) => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

const knowledge = readJson('knowledge.json');
const quiz = readJson('quiz.json');
const traffic = readJson('traffic.json');

export const app = express();
app.use(express.json({ limit: '64kb' }));

// Vue 3 浏览器 ESM 免构建前端 + AIGC 图像资产
app.use(express.static(path.join(root, 'client', 'public')));

const asyncRoute = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error('[API ERROR]', err.message);
    res.status(500).json({ error: '服务处理失败' });
  });

/** 本地关键词检索：按命中关键词数排序，返回最相关条目 */
function retrieveEntry(question = '', knowledgeId = '') {
  if (knowledgeId) {
    const fixed = knowledge.entries.find((e) => e.id === knowledgeId);
    if (fixed) return fixed;
  }
  const suggested = quiz.questions.find(item => item.suggestedAsk === question.trim());
  if (suggested) return knowledge.entries.find(item => item.id === suggested.knowledgeId);
  const q = String(question);
  let best = null;
  let bestScore = 0;
  for (const entry of knowledge.entries) {
    let score = 0;
    if (q.includes(entry.name)) score += 3;
    for (const kw of entry.keywords) {
      if (q.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return bestScore > 0 ? best : null;
}

/** 计算客流指标（程序负责数值，模型只做解读） */
function computeMetrics() {
  const { points, slots, series, anomalyRule } = traffic;
  const yoyThreshold = anomalyRule.yoyThreshold ?? 1.0;
  const pointStats = {};
  const anomalies = [];
  let totalThisWeek = 0;

  for (const p of points) {
    const cur = series['本周'][p];
    const prev = series['上周'][p];
    const peak = Math.max(...cur);
    const peakSlot = slots[cur.indexOf(peak)];
    const sum = cur.reduce((a, b) => a + b, 0);
    totalThisWeek += sum;
    pointStats[p] = { peak, peakSlot, sum, series: cur };
    cur.forEach((v, i) => {
      const prevVal = prev[i] || 1;
      const yoy = (v - prevVal) / prevVal;
      if (yoy > yoyThreshold) {
        anomalies.push({
          point: p,
          slot: slots[i],
          current: v,
          previous: prevVal,
          yoyPercent: Math.round(yoy * 100),
        });
      }
    });
  }
  const slotShare = slots.map((slot, i) => ({
    slot,
    percent: Math.round(
      (points.reduce((sum, p) => sum + series['本周'][p][i], 0) / totalThisWeek) * 1000
    ) / 10,
  }));
  return { points, slots, series, pointStats, slotShare, anomalies, totalThisWeek };
}

app.get('/api/config', (_req, res) => {
  res.json({
    district: knowledge.district,
    theme: knowledge.theme,
    aiEnabled: aiConfig.enabled,
    model: aiConfig.model,
    guideName: '小文',
  });
});

// 前端启动数据：剔除答案，避免答案暴露在前端
app.get('/api/data', (_req, res) => {
  res.json({
    knowledgeCatalog: knowledge.entries.map(({ id, name, category, summary }) => ({
      id, name, category, summary,
    })),
    quiz: {
      level: quiz.level,
      title: quiz.title,
      passScore: quiz.passScore,
      description: quiz.description,
      questions: quiz.questions.map(({ id, question, suggestedAsk, options, hints }) => ({
        id, question, suggestedAsk, options, hints,
      })),
    },
    traffic: {
      level: traffic.level,
      title: traffic.title,
      description: traffic.description,
      note: traffic.note,
      points: traffic.points,
      slots: traffic.slots,
      series: traffic.series,
      actions: traffic.actions.map(({ id, text }) => ({ id, text })),
    },
  });
});

/** 关卡一：知识问答（检索增强 + DeepSeek / 本地降级） */
app.post('/api/ask', asyncRoute(async (req, res) => {
  const { question, knowledgeId } = req.body || {};
  if (typeof question !== 'string' || !question.trim() || question.length > 200) {
    return res.status(400).json({ error: '请输入 1 至 200 字的问题' });
  }
  const entry = retrieveEntry(question, knowledgeId);
  if (!entry) return res.json({
    answer: '这个暂时不清楚呢，可以试试问拱宸桥、桥西街区或香积寺。', source: 'local', matched: null,
  });

  try {
    const answer = await chat(buildAskMessages(question, entry), { temperature: 0.6, max_tokens: 260 });
    if (answer) {
      return res.json({ answer, source: 'deepseek', matched: entry?.name || null });
    }
    throw new Error('模型返回为空');
  } catch (err) {
    if (aiConfig.enabled) console.warn('[ASK FALLBACK]', err.message);
    const answer = `小文来回答～关于「${entry.name}」：${entry.summary} ${entry.facts[0] || ''}`;
    return res.json({ answer, source: 'local', matched: entry.name });
  }
}));

/** 关卡一：答案判定与分层提示（规则由程序执行） */
app.post('/api/answer', (req, res) => {
  const { questionId, answer, attempt = 0 } = req.body || {};
  const q = quiz.questions.find((item) => item.id === questionId);
  if (!q) return res.status(400).json({ error: '未知题目' });
  const correct = answer === q.answer;
  const hintIndex = Math.min(Math.max(attempt - 1, 0), q.hints.length - 1);
  res.json({
    correct,
    explain: correct ? q.explain : undefined,
    hint: correct ? undefined : q.hints[hintIndex],
    knowledgeId: q.knowledgeId,
  });
});

/** 关卡二：文旅明信片文案生成 */
app.post('/api/generate', asyncRoute(async (req, res) => {
  const { keywords, style = '诗意', retry = 0 } = req.body || {};
  if (!keywords || typeof keywords !== 'string' || !keywords.trim()) {
    return res.status(400).json({ error: 'keywords 必填' });
  }
  if (!['诗意', '活泼', '简洁'].includes(style) || keywords.length > 80 ||
      !Number.isSafeInteger(retry) || retry < 0) {
    return res.status(400).json({ error: '请检查风格、关键词长度或重试次数' });
  }
  const safeKeywords = keywords.trim();
  try {
    const text = await chat(buildGenerateMessages(safeKeywords, style), {
      temperature: 0.85 + Math.min(retry, 2) * 0.05,
      max_tokens: 320,
    });
    if (text) return res.json({ ...parsePostcard(text), source: 'deepseek' });
    throw new Error('模型返回为空');
  } catch (err) {
    if (aiConfig.enabled) console.warn('[GENERATE FALLBACK]', err.message);
    const variants = [
      { title: '运河寄来的信', body: `沿着大运河走进拱墅，${safeKeywords}在风里慢慢铺开。拱宸桥的倒影、桥西的灯火与老街的茶香，把这一程写成一张舍不得寄出的明信片。`, wish: '愿你在拱墅，遇见一河好风景。' },
      { title: '一河烟雨半城诗', body: `从拱宸桥到小河直街，${safeKeywords}串起运河两岸的烟火与旧时光。日光落在青石板上，船笛穿过垂柳，连脚步都跟着慢了下来。`, wish: '把运河的风，寄给远方的你。' },
    ];
    if (style === '活泼') {
      variants[0] = { title: '运河边见！', body: `快来拱墅走走！今天的旅行清单里有${safeKeywords}。从拱宸桥走到桥西，猜猜看，下一条巷子藏着什么惊喜？`, wish: '下次一起出发吧！' };
      variants[1] = { title: '寄你一阵河风', body: `叮！你有一份来自拱墅的快乐，请查收。说起${safeKeywords}，我又想起运河边追着船影跑的那个下午。你也来试试吧！`, wish: '祝你今天也有好心情！' };
    } else if (style === '简洁') {
      variants[0] = { title: '拱墅小记', body: `今日漫步杭州拱墅。沿运河走过桥西，记下${safeKeywords}。河上有船，岸边有人家。`, wish: '愿你一路平安。' };
      variants[1] = { title: '河畔留影', body: `从拱宸桥望向运河，水面映着两岸灯火。这一程，我记住了${safeKeywords}。`, wish: '期待再会。' };
    }
    const v = variants[retry % variants.length];
    return res.json({ ...v, source: 'local' });
  }
}));

/** 关卡三：客流数据分析与方案判定 */
app.post('/api/analyze', asyncRoute(async (req, res) => {
  const { choice, selection, attempt = 1 } = req.body || {};
  const action = traffic.actions.find((a) => a.id === choice);
  if (!action) return res.status(400).json({ error: '请选择有效的运营方案' });

  if (!traffic.points.includes(selection?.point) || !traffic.slots.includes(selection?.slot)) {
    return res.status(400).json({ error: '请选择有效点位和时段' });
  }
  const metrics = computeMetrics();
  const anomaly = metrics.anomalies[0] || null;
  const selectedPoint = selection?.point;
  const selectedSlot = selection?.slot;
  const spotted = Boolean(
    anomaly && selectedPoint === anomaly.point && selectedSlot === anomaly.slot
  );
  const correct = spotted && action.correct;
  // 分层提示：首次只给方向，二次给更具体线索，不一次泄露答案
  const feedback = !spotted
    ? (Number(attempt) <= 1
      ? '再核对一下两周数据：全区只有一个点位在某个时段较上周增长超过 100%，重点留意周末傍晚到夜间的时段。'
      : '提示：请对照运河夜游的终点地标，核查其 19:00 之后时段的本周与上周数值。')
    : action.feedback;

  let analysis = '';
  let usedAI = false;
  // 未找出异常时仅做规则引导，不调用模型，避免通过解读文本泄露答案
  if (spotted) {
    try {
      const text = await chat(buildAnalyzeMessages({
        anomalies: metrics.anomalies,
        pointStats: Object.fromEntries(
          Object.entries(metrics.pointStats).map(([k, v]) => [k, { peak: v.peak, peakSlot: v.peakSlot }])
        ),
        slotShare: metrics.slotShare,
      }, correct, feedback), { temperature: 0.5, max_tokens: 260 });
      if (text) {
        analysis = text;
        usedAI = true;
      }
    } catch (err) {
      if (aiConfig.enabled) console.warn('[ANALYZE FALLBACK]', err.message);
    }
  }
  if (!analysis) {
    const reason = traffic.anomalyRule.explanation.includes('结合')
      ? '结合' + traffic.anomalyRule.explanation.split('结合')[1]
      : '';
    analysis = !spotted
      ? `全区本周共 ${metrics.totalThisWeek} 人次。请先按「本周 ÷ 上周 − 1」逐格核对较上周的增幅，找出唯一超过 100% 的点位与时段，再选择合适的疏导方案。`
      : `程序核算显示：${anomaly.point}在${anomaly.slot}达到 ${anomaly.current} 人次，较上周同期 ${anomaly.previous} 人次增长 ${anomaly.yoyPercent}%，为全区唯一显著异常。${reason}建议采取预约错峰、现场分流与运力联动措施。`;
  }
  res.json({
    correct,
    spotted,
    feedback,
    analysis,
    source: usedAI ? 'deepseek' : (spotted ? 'local' : 'rule'),
    metrics: {
      anomalies: spotted ? metrics.anomalies : [],
      pointStats: Object.fromEntries(
        Object.entries(metrics.pointStats).map(([k, v]) => [k, { peak: v.peak, peakSlot: v.peakSlot, sum: v.sum }])
      ),
      slotShare: metrics.slotShare,
      totalThisWeek: metrics.totalThisWeek,
    },
  });
}));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT || 3001);
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`智游拱墅服务已启动: http://127.0.0.1:${PORT}`);
    console.log(`DeepSeek 模式: ${aiConfig.enabled ? `云端 API (${aiConfig.model})` : '本地示例降级（未配置 DEEPSEEK_API_KEY）'}`);
  });
}
