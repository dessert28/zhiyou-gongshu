// 提示词模板：角色设定 + 约束边界 + 输出格式
export const GUIDE_PERSONA = '你是杭州拱墅区大运河文旅虚拟数字人向导「小文」，语气亲切、简洁、有画面感，自称「小文」';

export function buildAskMessages(question, entry) {
  const kb = entry
    ? `【知识库条目：${entry.name}】\n摘要：${entry.summary}\n要点：${entry.facts.join('；')}`
    : '【知识库】本次未检索到相关条目。';
  return [
    {
      role: 'system',
      content: `${GUIDE_PERSONA}。你只能依据下方知识库内容作答，不得编造库外事实；知识库没有的信息直接回复「这个暂时不清楚呢，换个拱墅区的问题问问小文吧」。字数控制在 120 字以内，不用列表，不使用 Markdown 标记。`,
    },
    {
      role: 'user',
      content: `${kb}\n\n游客问题：${question}\n\n请给出回答：`,
    },
  ];
}

export function buildGenerateMessages(keywords, style) {
  return [
    {
      role: 'system',
      content: `${GUIDE_PERSONA}。请根据游客给出的关键词与风格，写一段杭州拱墅区运河文旅明信片文案。约束：必须自然融入关键词，紧扣拱墅区大运河元素，不得编造不存在的景点，不使用 Markdown 标记。输出格式严格为三行：\n标题：<不超过 12 字的标题>\n正文：<60~100 字，有画面感>\n祝福：<一句不超过 20 字的祝福语>`,
    },
    {
      role: 'user',
      content: `关键词：${keywords}\n风格：${style}\n请生成明信片文案：`,
    },
  ];
}

export function buildAnalyzeMessages(metrics, choiceCorrect, feedback) {
  return [
    {
      role: 'system',
      content: `${GUIDE_PERSONA}。你是景区运营分析助手。数据是教学模拟的本周与上周周末同一时段客流，单位为人次。current 指本周，previous 指上周，yoyPercent 表示较上周增长的百分比。请在 120 字内说明异常点位、时段、两周数值、增长幅度和运营建议。用“本周末”和“上周末”表述，避免使用“今日”或“同比”。未提供原因时不要推断。约束：只解读给定数值，不改写或臆造数字；不使用 Markdown 标记；语气鼓励玩家。`,
    },
    {
      role: 'user',
      content: `指标：${JSON.stringify(metrics)}\n玩家选择的处置方案是否正确：${choiceCorrect ? '是' : '否'}\n方案点评：${feedback}\n请给出解读与建议：`,
    },
  ];
}

export function parsePostcard(text) {
  const get = (label) => {
    const m = text.match(new RegExp(`${label}[：:]\\s*([^\\n]+)`));
    return m ? m[1].trim() : '';
  };
  return {
    title: get('标题') || '运河寄来的信',
    body: get('正文') || text.replace(/标题[：:][^\n]+\n?/, '').trim(),
    wish: get('祝福') || '愿你在拱墅，遇见一河好风景。',
  };
}
