async function get(url) {
  const r = await fetch(url);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '请求失败');
  return d;
}
async function post(url, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '请求失败');
  return d;
}
export const api = {
  config: () => get('/api/config'),
  data: () => get('/api/data'),
  ask: (question, knowledgeId) => post('/api/ask', { question, knowledgeId }),
  answer: (questionId, answer, attempt) => post('/api/answer', { questionId, answer, attempt }),
  generate: (keywords, style, retry) => post('/api/generate', { keywords, style, retry }),
  analyze: (choice, selection, attempt = 1) => post('/api/analyze', { choice, selection, attempt }),
};
