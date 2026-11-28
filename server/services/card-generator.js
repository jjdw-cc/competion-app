/* ===== 卡片生成：转写文字 -> 大模型 -> 结构化知识卡片 ===== */
const { llm } = require('../config');
const { httpError } = require('../lib/http-error');
const mock = require('./mock');

const isConfigured = () => Boolean(llm.apiKey);

// 卡片结构与前端 js/data.js 中的 CONTENT 一一对应（3 档深度 / 3 档趣味 / 4 条要点）
const SYSTEM_PROMPT = `你是「知识卡片」生成器。用户会口述一段刚学到的知识（来自语音转写，可能有错别字、口语化、不完整），
请你理解并纠正后，输出一张结构化知识卡片。只输出一个 JSON 对象，不要任何解释或 markdown，格式如下：
{
  "title": "知识点名称，不超过 12 个字",
  "tag": "学科 · 子领域，例如：生物 · 植物",
  "defs": ["浅显版定义：大白话、生活化，小学生能懂", "适中版定义：教科书式标准定义", "深入版定义：专业术语与内在机制"],
  "analogies": [null, "一句简短的类比", "生动有趣、带点幽默的长类比"],
  "formula": "相关公式或核心流程，可用 <br> 换行；确实没有就填 null",
  "points": ["<b>小标题</b>：要点内容", "...", "...", "..."],
  "note": "一段补充拓展：限制条件、易错点或延伸知识"
}
要求：
1. defs 恰好 3 条，analogies 恰好 3 项（第 1 项固定为 null），points 恰好 4 条；
2. 文本中只允许使用 <b> 和 <br> 两种 HTML 标签，用 <b> 标出关键词；
3. 内容必须科学准确，如果用户口述有错误，按正确知识生成；
4. 使用简体中文。`;

/* ---------- 安全：只保留 <b> 和 <br>，其余全部转义，防止 XSS ---------- */
function sanitize(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/&lt;(\/?)b&gt;/gi, '<$1b>')
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>');
}
const plain = s => String(s).replace(/<[^>]*>/g, '');
const text = (v, max = 800) => (typeof v === 'string' && v.trim() ? sanitize(v.trim().slice(0, max)) : null);

// 把模型输出修整成前端需要的固定形状
function normalize(raw) {
  const arr = (v, n) => Array.from({ length: n }, (_, i) => text((Array.isArray(v) ? v : [])[i]));

  const defs = arr(raw.defs, 3);
  if (!defs.some(Boolean)) throw httpError(502, '大模型没有返回有效的定义，请重试');
  // 缺失的档位用相邻档位补齐
  defs[1] = defs[1] || defs[0] || defs[2];
  defs[0] = defs[0] || defs[1];
  defs[2] = defs[2] || defs[1];

  const analogies = arr(raw.analogies, 3);
  analogies[0] = null;
  analogies[2] = analogies[2] || analogies[1];

  let points = (Array.isArray(raw.points) ? raw.points : []).map(p => text(p, 300)).filter(Boolean).slice(0, 4);
  while (points.length < 4 && points.length > 0) points.push(points[points.length - 1]);
  if (!points.length) points = [defs[1], defs[1], defs[1], defs[1]];

  return {
    title: plain(text(raw.title, 30) || '未命名知识点'),
    tag: plain(text(raw.tag, 30) || '知识 · 随记'),
    defs,
    analogies,
    formula: text(raw.formula, 300),
    points,
    note: text(raw.note, 600)
  };
}

// 兼容不支持 JSON 模式的模型：从回复里抠出第一个 {...}
function extractJson(content) {
  try { return JSON.parse(content); } catch { /* fallthrough */ }
  const m = String(content).match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* fallthrough */ } }
  throw httpError(502, '大模型返回的不是合法 JSON，请重试');
}

/**
 * @param {string} transcript 语音转写文本
 * @returns {Promise<{card:object, mock:boolean}>}
 */
async function generateCard(transcript) {
  if (!isConfigured()) return { card: { ...mock.CARD }, mock: true };

  const body = {
    model: llm.model,
    temperature: 0.6,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `以下是我口述内容的语音转写：\n"""${transcript}"""` }
    ]
  };
  if (llm.jsonMode) body.response_format = { type: 'json_object' };

  let res;
  try {
    res = await fetch(`${llm.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${llm.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000)
    });
  } catch (e) {
    throw httpError(504, `大模型服务连接失败：${e.message}`);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw httpError(502, `卡片生成失败（${res.status}）：${detail}`);
  }

  const data = await res.json();
  const content = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return { card: normalize(extractJson(content || '')), mock: false };
}

module.exports = { generateCard, isConfigured, sanitize, normalize };
