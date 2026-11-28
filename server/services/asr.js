/* ===== 语音识别（ASR）：音频文件 -> 文字 ===== */
const fsp = require('fs').promises;
const { asr } = require('../config');
const { httpError } = require('../lib/http-error');
const mock = require('./mock');

const isConfigured = () => Boolean(asr.apiKey);

/**
 * @param {{path:string, filename:string, mime:string}} audio  storage.saveAudio 的返回值
 * @returns {Promise<{text:string, mock:boolean}>}
 */
async function transcribe(audio) {
  if (!isConfigured()) return { text: mock.TRANSCRIPT, mock: true };

  const buf = await fsp.readFile(audio.path);
  const form = new FormData();
  form.append('file', new Blob([buf], { type: audio.mime }), audio.filename);
  form.append('model', asr.model);
  if (asr.language) form.append('language', asr.language);
  form.append('response_format', 'json');

  let res;
  try {
    res = await fetch(`${asr.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${asr.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(120_000)
    });
  } catch (e) {
    throw httpError(504, `语音识别服务连接失败：${e.message}`);
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw httpError(502, `语音识别失败（${res.status}）：${detail}`);
  }

  const data = await res.json();
  const text = String(data.text || '').trim();
  if (!text) throw httpError(422, '没有识别到有效语音，请靠近麦克风重录，或换一个录音文件');
  return { text, mock: false };
}

module.exports = { transcribe, isConfigured };
