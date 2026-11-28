/* ===== HTTP 服务入口（零依赖，Node >= 20.12） =====
 *  POST   /api/audio        上传音频（现场录音 / 导入文件），返回生成的卡片
 *  GET    /api/cards        卡片列表
 *  GET    /api/cards/:id    单张卡片
 *  DELETE /api/cards/:id    删除卡片及其录音
 *  GET    /api/health       服务状态
 *  其余 GET 请求：静态文件（index.html / css / js / uploads）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { HttpError, httpError } = require('./lib/http-error');
const { parseMultipart } = require('./lib/multipart');
const { processAudio } = require('./services/pipeline');
const storage = require('./services/storage');
const asr = require('./services/asr');
const cardGen = require('./services/card-generator');

/* ---------- 工具 ---------- */
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*'); // 开发方便：允许 Live Server / file:// 页面调用
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

const summary = c => ({ id: c.id, title: c.card.title, tag: c.card.tag, source: c.source, createdAt: c.createdAt, audioUrl: c.audio.url });

/* ---------- API 路由 ---------- */
async function handleApi(req, res, pathname) {
  // 上传音频：现场录音和导入文件共用这一个接口
  if (req.method === 'POST' && pathname === '/api/audio') {
    const form = await parseMultipart(req, config.MAX_AUDIO_MB * 1024 * 1024 + 64 * 1024);
    const record = await processAudio(form.get('audio'), form.get('source'));
    console.log(`[audio] ${record.source === 'record' ? '现场录音' : '导入文件'} ${record.audio.originalName} -> 「${record.card.title}」${record.mock ? '（演示数据）' : ''}`);
    return sendJson(res, 201, record);
  }

  if (req.method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, asr: asr.isConfigured(), llm: cardGen.isConfigured(), maxAudioMB: config.MAX_AUDIO_MB });
  }

  if (req.method === 'GET' && pathname === '/api/cards') {
    return sendJson(res, 200, (await storage.listCards()).map(summary));
  }

  const m = pathname.match(/^\/api\/cards\/([\w-]+)$/);
  if (m && req.method === 'GET') {
    const card = await storage.getCard(m[1]);
    if (!card) throw httpError(404, '卡片不存在');
    return sendJson(res, 200, card);
  }
  if (m && req.method === 'DELETE') {
    const removed = await storage.deleteCard(m[1]);
    if (!removed) throw httpError(404, '卡片不存在');
    return sendJson(res, 200, { ok: true, id: removed.id });
  }

  throw httpError(404, '接口不存在');
}

/* ---------- 静态文件（只开放白名单目录，支持 Range 以便音频拖动进度） ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', ...config.AUDIO_TYPES
};
const PUBLIC = [/^\/index\.html$/, /^\/css\//, /^\/js\//, /^\/uploads\//];

function serveStatic(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  const filePath = path.join(config.ROOT, pathname);
  if (!PUBLIC.some(r => r.test(pathname)) || !filePath.startsWith(config.ROOT + path.sep)) {
    return sendJson(res, 404, { error: 'Not Found' });
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) return sendJson(res, 404, { error: 'Not Found' });
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      const start = range[1] ? +range[1] : Math.max(0, stat.size - +range[2]);
      const end = range[1] && range[2] ? Math.min(+range[2], stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': stat.size });
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ---------- 主处理器 ---------- */
const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { return sendJson(res, 400, { error: '非法 URL' }); }

  try {
    if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, pathname);
    throw httpError(405, 'Method Not Allowed');
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error('[error]', err);
    if (status === 413) res.setHeader('Connection', 'close'); // 不再读取剩余的超大请求体
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? '服务器内部错误' : err.message });
  }
});

server.listen(config.PORT, () => {
  console.log(`拾知后端已启动：http://localhost:${config.PORT}`);
  console.log(`语音识别：${asr.isConfigured() ? config.asr.model : '未配置（演示数据）'}；卡片生成：${cardGen.isConfigured() ? config.llm.model : '未配置（演示数据）'}`);
});
