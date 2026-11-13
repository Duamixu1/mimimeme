// 对话接口：开发服务器里的一个中间件，把观众的问题交给 Claude，让它扮演展品里的猫。
// 只在本地 `npm run dev` / `npm run preview` 时存在；静态部署时前端会退回预设回答。
//
// POST /api/chat   { exhibitId, messages: [{role:'user'|'assistant', content}], scene? }
//   → text/plain 流式返回猫的回答
// GET  /api/chat/status → { live: boolean, model }
//
// 凭证：ANTHROPIC_API_KEY（环境变量或 web/.env.local），或 `ant auth login` 的登录档案。
import Anthropic from '@anthropic-ai/sdk';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

const MODEL = 'claude-opus-5-5';
const EXHIBITS_DIR = join(import.meta.dirname, '..', 'public', 'exhibits');
const ID_RE = /^[a-z0-9-]{1,64}$/;

function hasCredentials(env) {
  return Boolean(
    env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.ANTHROPIC_PROFILE ||
    existsSync(join(homedir(), '.config', 'anthropic')),
  );
}

async function loadPersona(exhibitId) {
  const dir = join(EXHIBITS_DIR, exhibitId);
  const exhibit = JSON.parse(await readFile(join(dir, 'exhibit.json'), 'utf8'));
  let knowledge = '';
  try { knowledge = await readFile(join(dir, 'knowledge.md'), 'utf8'); } catch { /* 没有资料文件时只用规则 */ }
  const rules = exhibit.rules || `你是《${exhibit.title}》里的猫。用第一人称、中文口语回答，每次最多 3 句话。只根据【资料】回答，资料里没有的就说不知道。`;
  return `${rules}\n\n【资料】\n${knowledge}`.trim();
}

function sanitizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw.slice(-12)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const content = String(m.content ?? '').slice(0, 600).trim();
    if (!content) continue;
    out.push({ role: m.role, content });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 64_000) throw new Error('body too large'); chunks.push(c); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export function chatApiPlugin(opts = {}) {
  let client = null;
  let live = false;

  const handler = async (req, res, next) => {
    const url = req.url?.split('?')[0];
    if (url === '/api/chat/status' && req.method === 'GET') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ live, model: live ? MODEL : null }));
      return;
    }
    if (url !== '/api/chat' || req.method !== 'POST') return next();

    if (!live) { res.statusCode = 503; res.end('offline'); return; }
    let body;
    try { body = await readJson(req); } catch { res.statusCode = 400; res.end('bad request'); return; }
    const exhibitId = String(body.exhibitId || '');
    if (!ID_RE.test(exhibitId)) { res.statusCode = 400; res.end('bad exhibit'); return; }
    const messages = sanitizeMessages(body.messages);
    if (!messages.length || messages.at(-1).role !== 'user') { res.statusCode = 400; res.end('no question'); return; }

    let system;
    try { system = await loadPersona(exhibitId); } catch { res.statusCode = 404; res.end('unknown exhibit'); return; }

    // 观众此刻在做什么（走进去 / 放出来 / 猫正在哪儿），作为对话中途的系统消息附在最后，不破坏前面的缓存
    const scene = typeof body.scene === 'string' ? body.scene.slice(0, 300).trim() : '';
    const apiMessages = scene ? [...messages, { role: 'system', content: `（此刻的情境：${scene}）` }] : messages;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    let aborted = false;
    req.on('close', () => { aborted = true; });

    try {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 2000,
        // 聊天回答短、要快：低 effort；被安全策略拒答时由服务端自动换模型接着答
        output_config: { effort: 'low' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        cache_control: { type: 'ephemeral' },
        system,
        messages: apiMessages,
      });
      for await (const event of stream) {
        if (aborted) { stream.abort(); break; }
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') res.write(event.delta.text);
      }
      if (!aborted) {
        const final = await stream.finalMessage();
        if (final.stop_reason === 'refusal') res.write('喵……这个我不方便说。换个关于这件展品的问题吧。');
      }
      res.end();
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        live = false;
        console.warn('[chat-api] 凭证不可用，改用预设回答：', err.message);
      } else if (err instanceof Anthropic.RateLimitError) {
        console.warn('[chat-api] 被限流：', err.message);
      } else if (err instanceof Anthropic.APIError) {
        console.warn(`[chat-api] API 错误 ${err.status}：`, err.message);
      } else {
        console.warn('[chat-api] 请求失败：', err?.message || err);
      }
      if (!res.headersSent) res.statusCode = 502;
      res.end();
    }
  };

  return {
    name: 'chat-api',
    configureServer(server) { init(); server.middlewares.use(handler); },
    configurePreviewServer(server) { init(); server.middlewares.use(handler); },
  };

  function init() {
    // vite.config.js 用 loadEnv 读到的 .env.local 里的 ANTHROPIC_API_KEY 也算
    const key = process.env.ANTHROPIC_API_KEY || opts.apiKey;
    const merged = { ...process.env, ...(key ? { ANTHROPIC_API_KEY: key } : {}) };
    live = hasCredentials(merged);
    client = live ? new Anthropic(key ? { apiKey: key } : {}) : null;
    console.log(live ? `[chat-api] 对话已接通（${MODEL}）` : '[chat-api] 没有找到 Claude 凭证，对话使用预设回答');
  }
}
