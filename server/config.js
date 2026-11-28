/* ===== 全局配置：从 .env / 环境变量读取 ===== */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile); // Node >= 20.12 内置

const env = (k, d = '') => (process.env[k] ?? d).toString().trim();

module.exports = {
  ROOT,
  PORT: Number(env('PORT', '3000')),
  UPLOAD_DIR: path.join(ROOT, 'uploads'),   // 录音文件（现场录音 + 导入文件统一放这里）
  DATA_DIR: path.join(ROOT, 'data'),        // 卡片 JSON 数据
  MAX_AUDIO_MB: Number(env('MAX_AUDIO_MB', '25')),

  // 允许的音频格式：扩展名 -> MIME
  AUDIO_TYPES: {
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4',
    '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg',
    '.webm': 'audio/webm', '.flac': 'audio/flac', '.amr': 'audio/amr'
  },

  // 语音识别（OpenAI 兼容的 /audio/transcriptions 接口）
  asr: {
    baseUrl: env('ASR_BASE_URL', env('OPENAI_BASE_URL', 'https://api.openai.com/v1')).replace(/\/+$/, ''),
    apiKey: env('ASR_API_KEY', env('OPENAI_API_KEY')),
    model: env('ASR_MODEL', 'whisper-1'),
    language: env('ASR_LANGUAGE', 'zh')
  },

  // 大模型生成卡片（OpenAI 兼容的 /chat/completions 接口）
  llm: {
    baseUrl: env('LLM_BASE_URL', env('OPENAI_BASE_URL', 'https://api.openai.com/v1')).replace(/\/+$/, ''),
    apiKey: env('LLM_API_KEY', env('OPENAI_API_KEY')),
    model: env('LLM_MODEL', 'gpt-4o-mini'),
    jsonMode: env('LLM_JSON_MODE', 'true') !== 'false'
  }
};
