/* ===== 存储：录音文件落盘 + 卡片 JSON 持久化 ===== */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const config = require('../config');

const CARDS_FILE = path.join(config.DATA_DIR, 'cards.json');
fs.mkdirSync(config.UPLOAD_DIR, { recursive: true });
fs.mkdirSync(config.DATA_DIR, { recursive: true });

const newId = () => Date.now().toString(36) + '-' + crypto.randomBytes(4).toString('hex');

// 根据文件名 / MIME 推断扩展名
function pickExt(file) {
  const ext = path.extname(file.name || '').toLowerCase();
  if (config.AUDIO_TYPES[ext]) return ext;
  const mime = (file.type || '').split(';')[0];
  const hit = Object.entries(config.AUDIO_TYPES).find(([, m]) => m === mime);
  if (hit) return hit[0];
  if (mime === 'audio/x-wav' || mime === 'audio/wave') return '.wav';
  if (mime === 'audio/x-m4a') return '.m4a';
  if (mime === 'audio/mp3') return '.mp3';
  return null;
}

/** 保存音频文件，现场录音和导入文件走完全相同的逻辑 */
async function saveAudio(file, source) {
  const ext = pickExt(file);
  const id = newId();
  const filename = id + ext;
  const filePath = path.join(config.UPLOAD_DIR, filename);
  const buf = Buffer.from(await file.arrayBuffer());
  await fsp.writeFile(filePath, buf);
  return {
    id,
    source,                                   // 'record' 现场录音 | 'upload' 导入文件
    filename,
    path: filePath,
    url: '/uploads/' + filename,
    originalName: file.name || filename,
    mime: config.AUDIO_TYPES[ext],
    size: buf.length
  };
}

async function removeAudio(filename) {
  if (!filename) return;
  await fsp.rm(path.join(config.UPLOAD_DIR, path.basename(filename)), { force: true });
}

/* ---------- 卡片：简单 JSON 文件库，写操作串行化防止并发覆盖 ---------- */
let queue = Promise.resolve();
const serial = fn => (queue = queue.then(fn, fn));

async function readCards() {
  try {
    return JSON.parse(await fsp.readFile(CARDS_FILE, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

async function writeCards(cards) {
  const tmp = CARDS_FILE + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(cards, null, 2));
  await fsp.rename(tmp, CARDS_FILE); // 先写临时文件再替换，避免写一半损坏
}

const addCard = record => serial(async () => {
  const cards = await readCards();
  cards.unshift(record);
  await writeCards(cards);
  return record;
});

const listCards = () => readCards();
const getCard = async id => (await readCards()).find(c => c.id === id) || null;

const deleteCard = id => serial(async () => {
  const cards = await readCards();
  const idx = cards.findIndex(c => c.id === id);
  if (idx < 0) return null;
  const [removed] = cards.splice(idx, 1);
  await writeCards(cards);
  await removeAudio(removed.audio && removed.audio.filename);
  return removed;
});

module.exports = { pickExt, saveAudio, removeAudio, addCard, listCards, getCard, deleteCard };
