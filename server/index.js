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

const app = express();
app.use(express.json({ limit: '64kb' }));

// Vue 3 浏览器 ESM 免构建前端 + AIGC 图像资产
app.use(express.static(path.join(root, 'client', 'public')));

const asyncRoute = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error('[API ERROR]', err.message);
    res.status(500).json({ error: '服务处理失败', detail: err.message });
  });

/** 本地关键词检索：按命中关键词数排序，返回最相关条目 */
function retrieveEntry(question = '', knowledgeId = '') {
  if (knowledgeId) {
    const fixed = knowledge.entries.find((e) => e.id === knowledgeId);
    if (fixed) return fixed;
  }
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
  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'question 必填' });
  }
  const entry = retrieveEntry(question, knowledgeId);
  const context = entry || { name: '未命中', summary: '', facts: [] };

  try {
    const answer = await chat(buildAskMessages(question, entry), { temperature: 0.6, max_tokens: 260 });
    if (answer) {
      return res.json({ answer, source: 'deepseek', matched: entry?.name || null });
    }
    throw new Error('模型返回为空');
  } catch (err) {
    console.warn('[ASK FALLBACK]', err.message);
    const answer = entry
      ? `小文来回答～关于「${entry.name}」：${entry.summary}${entry.facts[0] ? ' ' + entry.facts[0] : ''}`
      : '这个暂时不清楚呢，换个拱墅区的问题问问小文吧～可以试试问拱宸桥、桥西街区或香积寺。';
    return res.json({ answer, source: 'local', matched: entry?.name || null, hint: context.hints?.[0] || null });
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
  const safeKeywords = keywords.trim().slice(0, 80);
  try {
    const text = await chat(buildGenerateMessages(safeKeywords, style), {
      temperature: 0.85 + Math.min(retry, 2) * 0.05,
      max_tokens: 320,
    });
    if (text) return res.json({ ...parsePostcard(text), source: 'deepseek' });
    throw new Error('模型返回为空');
  } catch (err) {
    console.warn('[GENERATE FALLBACK]', err.message);
    const variants = [
      { title: '运河寄来的信', body: `沿着大运河走进拱墅，${safeKeywords}在风里慢慢铺开。拱宸桥的倒影、桥西的灯火与老街的茶香，把这一程写成一张舍不得寄出的明信片。`, wish: '愿你在拱墅，遇见一河好风景。' },
      { title: '一河烟雨半城诗', body: `从拱宸桥到小河直街，${safeKeywords}串起运河两岸的烟火与旧时光。日光落在青石板上，船笛穿过垂柳，连脚步都跟着慢了下来。`, wish: '把运河的风，寄给远方的你。' },
    ];
    const v = variants[retry % variants.length];
    return res.json({ ...v, source: 'local' });
  }
}));

/** 关卡三：客流数据分析与方案判定 */
app.post('/api/analyze', asyncRoute(async (req, res) => {
  const { choice, selection } = req.body || {};
  const action = traffic.actions.find((a) => a.id === choice);
  if (!action) return res.status(400).json({ error: '请选择有效的运营方案' });

  const metrics = computeMetrics();
  const anomaly = metrics.anomalies[0] || null;
  const selectedPoint = selection?.point;
  const selectedSlot = selection?.slot;
  const spotted = Boolean(
    anomaly && selectedPoint === anomaly.point && selectedSlot === anomaly.slot
  );
  const correct = spotted && action.correct;
  const feedback = !spotted
    ? `再看看同比数据：真正异常的是「${anomaly?.point}」在「${anomaly?.slot}」，同比上升 ${anomaly?.yoyPercent}%。`
    : action.feedback;

  let analysis = '';
  try {
    analysis = await chat(buildAnalyzeMessages({
      anomalies: metrics.anomalies,
      pointStats: Object.fromEntries(
        Object.entries(metrics.pointStats).map(([k, v]) => [k, { peak: v.peak, peakSlot: v.peakSlot }])
      ),
      slotShare: metrics.slotShare,
    }, correct, feedback), { temperature: 0.5, max_tokens: 260 });
  } catch (err) {
    console.warn('[ANALYZE FALLBACK]', err.message);
  }
  if (!analysis) {
    const reason = traffic.anomalyRule.explanation.includes('结合')
      ? '结合' + traffic.anomalyRule.explanation.split('结合')[1]
      : '';
    analysis = spotted
      ? `程序核算显示：${anomaly.point}在${anomaly.slot}达到 ${anomaly.current} 人次，较上周同期 ${anomaly.previous} 人次增长 ${anomaly.yoyPercent}%，为全区唯一显著异常。${reason}建议采取预约错峰、现场分流与运力联动措施。`
      : `全区本周共 ${metrics.totalThisWeek} 人次，各点位峰值集中在傍晚与夜间；其中${anomaly.point}的${anomaly.slot}同比上升 ${anomaly.yoyPercent}%，明显高于其他时段，建议优先核对该点位的夜间疏导能力。`;
  }
  res.json({
    correct,
    spotted,
    feedback,
    analysis,
    source: analysis && aiConfig.enabled ? 'deepseek' : 'local',
    metrics: {
      anomalies: metrics.anomalies,
      pointStats: Object.fromEntries(
        Object.entries(metrics.pointStats).map(([k, v]) => [k, { peak: v.peak, peakSlot: v.peakSlot, sum: v.sum }])
      ),
      slotShare: metrics.slotShare,
      totalThisWeek: metrics.totalThisWeek,
    },
  });
}));

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, '127.0.0.1', () => {
  console.log(`智游拱墅服务已启动: http://127.0.0.1:${PORT}`);
  console.log(`DeepSeek 模式: ${aiConfig.enabled ? `云端 API (${aiConfig.model})` : '本地示例降级（未配置 DEEPSEEK_API_KEY）'}`);
});
