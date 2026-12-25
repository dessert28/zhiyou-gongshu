import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

// 极简 .env 加载，避免额外依赖；不覆盖已存在的环境变量
function loadEnv() {
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}
loadEnv();

export const aiConfig = {
  apiKey: process.env.DEEPSEEK_API_KEY || '',
  baseUrl: (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, ''),
  model: process.env.DEEPSEEK_MODEL || 'deepseek-flash',
  get enabled() {
    return Boolean(this.apiKey);
  },
};

/**
 * 调用 DeepSeek OpenAI 兼容接口；失败时抛出错误由上层降级处理。
 */
export async function chat(messages, { temperature = 0.7, max_tokens = 400, timeout = 15000 } = {}) {
  if (!aiConfig.enabled) {
    throw new Error('DEEPSEEK_API_KEY 未配置');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(`${aiConfig.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiConfig.apiKey}`,
      },
      body: JSON.stringify({
        model: aiConfig.model,
        messages,
        // 短回答关闭思考模式，避免推理占用正文额度。
        ...(aiConfig.model === 'deepseek-flash' ? { thinking: { type: 'disabled' } } : {}),
        temperature,
        max_tokens,
      }),
      signal: controller.signal,
    });
    if (!resp.ok) {
      await resp.body?.cancel();
      throw new Error(`DeepSeek HTTP ${resp.status}`);
    }
    const data = await resp.json();
    return data?.choices?.[0]?.message?.content?.trim() || '';
  } finally {
    clearTimeout(timer);
  }
}
