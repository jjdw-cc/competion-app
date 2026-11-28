/* ===== 核心流程：录音文件 -> 校验 -> 落盘 -> 语音识别 -> 生成卡片 -> 入库 =====
 * 「现场录音」和「导入录音文件」在这里完全一视同仁，唯一区别只是 source 字段。
 */
const config = require('../config');
const { httpError } = require('../lib/http-error');
const storage = require('./storage');
const { transcribe } = require('./asr');
const { generateCard } = require('./card-generator');

const SOURCES = ['record', 'upload'];

function validateAudio(file) {
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    throw httpError(400, '没有收到录音文件（表单字段名应为 audio）');
  }
  if (file.size === 0) throw httpError(400, '录音文件是空的，请重新录制或选择文件');
  if (file.size > config.MAX_AUDIO_MB * 1024 * 1024) {
    throw httpError(413, `文件太大，最大支持 ${config.MAX_AUDIO_MB}MB`);
  }
  if (!storage.pickExt(file)) {
    throw httpError(415, `不支持的格式「${file.name || file.type}」，支持：${Object.keys(config.AUDIO_TYPES).join(' ')}`);
  }
}

/**
 * @param {File}   file    表单中的音频文件
 * @param {string} source  'record' | 'upload'
 */
async function processAudio(file, source) {
  validateAudio(file);
  source = SOURCES.includes(source) ? source : 'upload';

  const audio = await storage.saveAudio(file, source);
  try {
    const asr = await transcribe(audio);
    const gen = await generateCard(asr.text);

    const record = {
      id: audio.id,
      source,
      createdAt: new Date().toISOString(),
      transcript: asr.text,
      card: gen.card,
      audio: {
        url: audio.url,
        filename: audio.filename,
        originalName: audio.originalName,
        mime: audio.mime,
        size: audio.size
      },
      mock: asr.mock || gen.mock
    };
    return await storage.addCard(record);
  } catch (err) {
    await storage.removeAudio(audio.filename); // 处理失败就清理掉孤儿文件
    throw err;
  }
}

module.exports = { processAudio, validateAudio };
