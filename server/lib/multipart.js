/* ===== multipart/form-data 解析（零依赖：借用 Node 内置的 Web Request.formData） ===== */
const { httpError } = require('./http-error');

// 读取请求体，超过 limit 字节直接拒绝
async function readBody(req, limit) {
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > limit) throw httpError(413, `文件太大，最大支持 ${Math.round(limit / 1024 / 1024)}MB`);

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw httpError(413, `文件太大，最大支持 ${Math.round(limit / 1024 / 1024)}MB`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * 解析表单，返回 Web 标准 FormData：
 *   form.get('audio')  -> File { name, type, size, arrayBuffer() }
 *   form.get('source') -> string
 */
async function parseMultipart(req, limit) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.startsWith('multipart/form-data')) {
    throw httpError(400, '请求格式错误：需要 multipart/form-data');
  }
  const body = await readBody(req, limit);
  try {
    return await new Request('http://localhost/', {
      method: 'POST',
      headers: { 'content-type': contentType },
      body
    }).formData();
  } catch {
    throw httpError(400, '表单解析失败，请重新上传');
  }
}

module.exports = { parseMultipart, readBody };
