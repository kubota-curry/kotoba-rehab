// 端末内保存（localStorage）と統計・バックアップ管理

import { DEFAULT_TOPICS, DEFAULT_PICTURES, DEFAULT_KANJI } from './data.js';

const KEYS = {
  RECORDS: 'kotoba_rehab_records_v1',
  CUSTOM_TOPICS: 'kotoba_rehab_custom_topics_v1',
  CUSTOM_PICTURES: 'kotoba_rehab_custom_pictures_v1',
  CUSTOM_KANJI: 'kotoba_rehab_custom_kanji_v1',
  SETTINGS: 'kotoba_rehab_settings_v1',
};

function safeParse(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateTimeJP(isoStr) {
  const d = new Date(isoStr);
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${m}/${day} ${hh}:${mm}`;
}

// --- 記録（Records） ---
export function getRecords() {
  return safeParse(KEYS.RECORDS, []);
}

export function addRecord(record) {
  const records = getRecords();
  const entry = {
    id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: getLocalDateStr(),
    createdAt: new Date().toISOString(),
    ...record,
  };
  records.unshift(entry);
  localStorage.setItem(KEYS.RECORDS, JSON.stringify(records));
  return entry;
}

export function updateRecordMemo(recordId, memo) {
  const records = getRecords();
  const target = records.find((r) => r.id === recordId);
  if (target) {
    target.memo = memo;
    localStorage.setItem(KEYS.RECORDS, JSON.stringify(records));
  }
}

export function deleteRecord(recordId) {
  const records = getRecords().filter((r) => r.id !== recordId);
  localStorage.setItem(KEYS.RECORDS, JSON.stringify(records));
}

// --- カスタムお題 ---
export function getCustomTopics() {
  return safeParse(KEYS.CUSTOM_TOPICS, []);
}

export function getAllTopics() {
  return [...getCustomTopics(), ...DEFAULT_TOPICS];
}

export function addCustomTopic(title, category = 'daily', hint = '') {
  const list = getCustomTopics();
  const topic = {
    id: `t-custom-${Date.now()}`,
    title: title.trim(),
    category,
    hint: hint.trim() || '思いつく言葉を自由に答えてみましょう',
    isCustom: true,
  };
  list.unshift(topic);
  localStorage.setItem(KEYS.CUSTOM_TOPICS, JSON.stringify(list));
  return topic;
}

export function deleteCustomTopic(id) {
  const list = getCustomTopics().filter((t) => t.id !== id);
  localStorage.setItem(KEYS.CUSTOM_TOPICS, JSON.stringify(list));
}

// --- カスタム画像問題 ---
export function getCustomPictures() {
  return safeParse(KEYS.CUSTOM_PICTURES, []);
}

export function getAllPictures() {
  return [...getCustomPictures(), ...DEFAULT_PICTURES];
}

export function addCustomPicture({ imageDataUrl, answer, readings, hint }) {
  const list = getCustomPictures();
  const item = {
    id: `p-custom-${Date.now()}`,
    imageDataUrl,
    answer: answer.trim(),
    readings: readings.length ? readings : [answer.trim()],
    category: 'マイ問題',
    hint: hint.trim() || '身近にあるものです',
    isCustom: true,
  };
  list.unshift(item);
  localStorage.setItem(KEYS.CUSTOM_PICTURES, JSON.stringify(list));
  return item;
}

// --- カスタム漢字問題 ---
export function getCustomKanji() {
  return safeParse(KEYS.CUSTOM_KANJI, []);
}

export function getAllKanji() {
  return [...getCustomKanji(), ...DEFAULT_KANJI];
}

export function addCustomKanji({ kanji, reading, level = 'basic', hint = '' }) {
  const list = getCustomKanji();
  const cleanKanji = kanji.trim();
  const readingList = reading
    .split(/[、,・\s　]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const mainReading = readingList[0] || '';
  const item = {
    id: `k-custom-${Date.now()}`,
    kanji: cleanKanji,
    reading: mainReading,
    readings: [...new Set([...readingList, cleanKanji])],
    level,
    hint: hint.trim() || '自分で追加した漢字です',
    isCustom: true,
  };
  list.unshift(item);
  localStorage.setItem(KEYS.CUSTOM_KANJI, JSON.stringify(list));
  return item;
}

export function deleteCustomKanji(id) {
  const list = getCustomKanji().filter((k) => k.id !== id);
  localStorage.setItem(KEYS.CUSTOM_KANJI, JSON.stringify(list));
}

// --- 設定 ---
export function getSettings() {
  const defaults = {
    fontSize: 'normal', // 'normal' | 'large'
    defaultTopicDuration: 60,
    autoSpeak: true, // 正解時・答え表示時の自動読み上げ
  };
  return { ...defaults, ...safeParse(KEYS.SETTINGS, {}) };
}

export function saveSettings(partial) {
  const next = { ...getSettings(), ...partial };
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(next));
  return next;
}

// --- 今日のおすすめお題（日替わり＆未実施優先） ---
export function getDailyRecommendedTopic() {
  const topics = getAllTopics();
  const today = getLocalDateStr();
  // 日付文字列から決定的なハッシュ値を作る
  let hash = 0;
  for (let i = 0; i < today.length; i++) {
    hash = (hash * 31 + today.charCodeAt(i)) >>> 0;
  }
  return topics[hash % topics.length];
}

export function pickNextTopic(currentId, category = 'all') {
  const all = getAllTopics();
  const filtered = category === 'all' ? all : all.filter((t) => t.category === category);
  if (filtered.length <= 1) return filtered[0] || all[0];

  // 最近やったお題を避ける
  const recentIds = new Set(
    getRecords()
      .filter((r) => r.type === 'topic')
      .slice(0, 10)
      .map((r) => r.topicId)
  );
  const candidates = filtered.filter((t) => t.id !== currentId && !recentIds.has(t.id));
  const pool = candidates.length > 0 ? candidates : filtered.filter((t) => t.id !== currentId);
  return pool[Math.floor(Math.random() * pool.length)];
}

// --- 統計計算 ---
export function getStats() {
  const records = getRecords();
  const today = getLocalDateStr();
  const todayRecords = records.filter((r) => r.date === today);

  // 連続取り組み日数（ストリーク）
  const uniqueDates = [...new Set(records.map((r) => r.date))].sort().reverse();
  let streak = 0;
  if (uniqueDates.length > 0) {
    const cur = new Date();
    // 今日やっていなければ昨日からチェック
    if (uniqueDates[0] !== today) {
      cur.setDate(cur.getDate() - 1);
    }
    for (const dStr of uniqueDates) {
      const expected = getLocalDateStr(cur);
      if (dStr === expected) {
        streak++;
        cur.setDate(cur.getDate() - 1);
      } else if (dStr < expected) {
        break;
      }
    }
  }

  const topicRecords = records.filter((r) => r.type === 'topic');
  const avgTopicWords =
    topicRecords.length > 0
      ? (topicRecords.reduce((sum, r) => sum + (r.wordCount || 0), 0) / topicRecords.length).toFixed(1)
      : '0';
  const bestTopicWords = topicRecords.reduce((max, r) => Math.max(max, r.wordCount || 0), 0);

  return {
    totalSessions: records.length,
    todayCount: todayRecords.length,
    streak,
    totalDays: uniqueDates.length,
    topicSessions: topicRecords.length,
    avgTopicWords,
    bestTopicWords,
  };
}

// --- バックアップ書き出し・読み込み ---
export function exportBackupJSON() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    records: getRecords(),
    customTopics: getCustomTopics(),
    customPictures: getCustomPictures(),
    customKanji: getCustomKanji(),
    settings: getSettings(),
  };
  return JSON.stringify(payload, null, 2);
}

export function importBackupJSON(jsonText) {
  const data = JSON.parse(jsonText);
  if (!data || !Array.isArray(data.records)) {
    throw new Error('バックアップファイルの形式が正しくありません。');
  }
  localStorage.setItem(KEYS.RECORDS, JSON.stringify(data.records));
  if (Array.isArray(data.customTopics)) {
    localStorage.setItem(KEYS.CUSTOM_TOPICS, JSON.stringify(data.customTopics));
  }
  if (Array.isArray(data.customPictures)) {
    localStorage.setItem(KEYS.CUSTOM_PICTURES, JSON.stringify(data.customPictures));
  }
  if (Array.isArray(data.customKanji)) {
    localStorage.setItem(KEYS.CUSTOM_KANJI, JSON.stringify(data.customKanji));
  }
  if (data.settings) {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(data.settings));
  }
  return data.records.length;
}

export function exportRecordsCSV() {
  const records = getRecords();
  const header = ['日付', '時刻', '種別', 'お題・内容', '結果', '制限時間(秒)', '回答一覧', 'メモ'];
  const typeLabel = { topic: 'お題', picture: '画像', kanji: '漢字' };

  const escapeCSV = (val) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const rows = records.map((r) => {
    const time = new Date(r.createdAt).toTimeString().slice(0, 5);
    const title = r.type === 'topic' ? r.topicTitle : r.type === 'picture' ? '画像を見て答える' : `漢字を読む（${r.levelLabel || 'すべて'}）`;
    const result =
      r.type === 'topic'
        ? `${r.wordCount}個`
        : `${r.correctCount}/${r.totalCount}問正解`;
    const details = r.type === 'topic' ? (r.words || []).join('・') : `ヒントなし:${r.noHintCount ?? '-'}問`;
    return [r.date, time, typeLabel[r.type] || r.type, title, result, r.durationSec ?? '-', details, r.memo || '']
      .map(escapeCSV)
      .join(',');
  });

  // Excelで文字化けしないよう BOM 付きUTF-8
  return '\uFEFF' + [header.join(','), ...rows].join('\n');
}
