// 对话：让展品里的猫回答观众的问题。
// 三条路，按顺序试：
// 1. 页面在 Claude 里打开（Artifact）：用 sample 能力，由观众自己的 Claude 扮演猫；
// 2. 本地开发服务器的 /api/chat：服务器代理 Claude（claude-opus-5-5）；
// 3. 都没有：用 exhibit.json 里的预设回答做关键词匹配。
// 不管走哪条，猫都只按展品资料回答。
const BASE = import.meta.env.BASE_URL;

let _sample;
async function getSample() {
  if (_sample !== undefined) return _sample;
  try { _sample = window.claude?.use ? await window.claude.use('sample') : null; } catch { _sample = null; }
  return _sample;
}
const _knowledge = {};
async function knowledgeOf(exhibit) {
  if (_knowledge[exhibit.id] != null) return _knowledge[exhibit.id];
  try { const r = await fetch(exhibit.base + 'knowledge.md'); _knowledge[exhibit.id] = r.ok ? await r.text() : ''; } catch { _knowledge[exhibit.id] = ''; }
  return _knowledge[exhibit.id];
}

let _status = null;
export async function chatStatus() {
  if (_status) return _status;
  _status = (async () => {
    if (await getSample()) return { live: true, via: 'sample' };
    if (import.meta.env.VITE_STATIC_SHARE === 'true') return { live: false };
    try {
      const r = await fetch(`${BASE}api/chat/status`, { cache: 'no-store' });
      if (!r.ok) return { live: false };
      const j = await r.json();
      return { live: !!j.live, model: j.model };
    } catch { return { live: false }; }
  })();
  return _status;
}

// 预设回答：exhibit.offline 可以是 { 问题: 回答 } 或 { 问题: { answer, keywords } }，也兼容 offlineKeywords
function offlineTable(exhibit) {
  const rows = [];
  const kwMap = exhibit.offlineKeywords || {};
  const src = exhibit.offline || {};
  if (Array.isArray(src)) {
    for (const r of src) rows.push({ q: r.q || r.question || '', a: r.a || r.answer || '', k: r.keywords || r.k || [] });
  } else {
    for (const [q, v] of Object.entries(src)) {
      if (typeof v === 'string') rows.push({ q, a: v, k: kwMap[q] || [] });
      else if (v) rows.push({ q, a: v.answer || v.a || '', k: v.keywords || v.k || kwMap[q] || [] });
    }
  }
  return rows.filter(r => r.a);
}

function norm(s) { return String(s || '').replace(/[\s？?！!。，,、．.~～·「」『』《》“”"'：:；;（）()]/g, '').toLowerCase(); }

// 「是什么」「为什么」这类词几乎每个问题都有，不能拿来区分问题
const GENERIC = new Set(['是什么', '什么', '为什么', '怎么', '怎么样', '哪里', '多少', '是谁', '你是', '吗', '呢', '的', '是', '有']);
export function offlineAnswer(exhibit, question) {
  const rows = offlineTable(exhibit);
  const nq = norm(question);
  let best = null, bestScore = 0;
  for (const r of rows) {
    if (norm(r.q) === nq) return r.a;
    let score = 0;
    for (const k of r.k) {
      const nk = norm(k);
      if (!nk || GENERIC.has(nk) || !nq.includes(nk)) continue;
      score += nk.length >= 3 ? 2 : nk.length === 2 ? 1.2 : 0.6;
    }
    // 问题字面的重合（去掉泛泛的词）也算一点
    const nr = norm(r.q).replace(/是什么|为什么|什么|怎么/g, '');
    for (let i = 0; i + 1 < nr.length; i++) if (nq.includes(nr.slice(i, i + 2))) score += 0.25;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  if (best && bestScore >= 1) return best.a;
  const sugg = (exhibit.suggestedQuestions || []).slice(0, 2).map(q => `「${q}」`).join('或');
  return exhibit.offlineDefault || `这个我现在答不上来，喵。${sugg ? `你可以问我${sugg}。` : ''}`;
}

// 流式提问。onText(fullTextSoFar) 会被多次调用；返回最终文本和来源（live / offline）。
export async function askCat({ exhibit, history, question, scene, onText, signal }) {
  const st = await chatStatus();
  if (st.live && st.via === 'sample') {
    try {
      const sample = await getSample();
      const rules = exhibit.rules || `你是《${exhibit.title}》里的猫。用第一人称、中文口语回答，每次最多 3 句话。只根据【资料】回答，资料里没有的就说不知道。`;
      const brief = `${rules}\n\n【资料】\n${await knowledgeOf(exhibit)}\n\n（此刻的情境：${scene || '观众站在展品前'}）\n下面是观众和你的对话。只输出猫要说的话。`;
      const turns = history.slice(-8);
      const input = [{ role: 'user', content: brief + (turns.length ? '\n\n观众：' + (turns[0].role === 'user' ? turns[0].content : '你好') : '\n\n观众：' + question) }];
      if (turns.length) {
        for (const m of turns.slice(1)) input.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content });
        if (input.at(-1).role === 'user') input.push({ role: 'assistant', content: '喵。' });
        input.push({ role: 'user', content: question });
      }
      const res = await sample(input, { modelTier: 'quick', cache: false, signal, onText: ({ text }) => onText?.(text) });
      if (res?.text?.trim()) return { text: res.text, source: 'live' };
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      if (e?.code === 'not_granted') _status = Promise.resolve({ live: false });
    }
  } else if (st.live) {
    try {
      const messages = [...history, { role: 'user', content: question }];
      const r = await fetch(`${BASE}api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exhibitId: exhibit.id, messages, scene }),
        signal,
      });
      if (r.ok && r.body) {
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let text = '';
        const firstByte = Promise.race([
          reader.read(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
        ]);
        let chunk = await firstByte;
        while (!chunk.done) {
          text += dec.decode(chunk.value, { stream: true });
          onText?.(text);
          chunk = await reader.read();
        }
        if (text.trim()) return { text, source: 'live' };
      }
      if (r.status === 503) _status = Promise.resolve({ live: false });
    } catch (e) {
      if (e.name === 'AbortError') throw e;
    }
  }
  const text = offlineAnswer(exhibit, question);
  // 预设回答也一个字一个字出来，和在线回答的观感一致
  let shown = '';
  for (const ch of text) {
    if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
    shown += ch; onText?.(shown);
    await new Promise(r => setTimeout(r, 18));
  }
  return { text, source: 'offline' };
}

// ---------- 语音 ----------
export function speak(text, { lang = 'zh-CN', rate = 1.05, pitch = 1.25 } = {}) {
  if (!('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/喵/g, '喵～'));
  u.lang = lang; u.rate = rate; u.pitch = pitch;
  const v = speechSynthesis.getVoices().find(v => v.lang?.startsWith('zh'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
export function stopSpeaking() { if ('speechSynthesis' in window) speechSynthesis.cancel(); }

export function createListener(onResult) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  const rec = new SR();
  rec.lang = 'zh-CN'; rec.interimResults = true; rec.maxAlternatives = 1;
  rec.onresult = e => {
    const r = e.results[e.results.length - 1];
    onResult(r[0].transcript, r.isFinal);
  };
  return rec;
}
