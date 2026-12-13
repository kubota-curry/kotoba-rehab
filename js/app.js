// メインアプリケーション・ルーター

import { getSettings, saveSettings } from './storage.js';
import { stopSpeaking } from './speech.js';
import { renderHome } from './views/home.js';
import { renderTopic } from './views/topic.js';
import { renderPicture } from './views/picture.js';
import { renderKanji } from './views/kanji.js';
import { renderHistory } from './views/history.js';

const mainEl = document.getElementById('app-main');
const toastEl = document.getElementById('toast');
const fontToggleBtn = document.getElementById('font-size-toggle');
const soundToggleBtn = document.getElementById('sound-toggle');

let currentCleanup = null;
let toastTimer = null;

export function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2800);
}

function applyFontSize(size) {
  if (size === 'large') {
    document.body.classList.add('font-large');
    fontToggleBtn.textContent = '文字：大きめ';
  } else {
    document.body.classList.remove('font-large');
    fontToggleBtn.textContent = '文字：標準';
  }
}

export function navigate(viewName, params = {}) {
  if (typeof currentCleanup === 'function') {
    currentCleanup();
    currentCleanup = null;
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.nav === viewName);
  });

  mainEl.innerHTML = '';
  const ctx = { navigate, showToast };

  switch (viewName) {
    case 'topic':
      currentCleanup = renderTopic(mainEl, ctx, params);
      break;
    case 'picture':
      currentCleanup = renderPicture(mainEl, ctx, params);
      break;
    case 'kanji':
      currentCleanup = renderKanji(mainEl, ctx, params);
      break;
    case 'history':
      currentCleanup = renderHistory(mainEl, ctx, params);
      break;
    case 'home':
    default:
      currentCleanup = renderHome(mainEl, ctx, params);
      break;
  }

  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ナビゲーションイベント
document.querySelectorAll('[data-nav]').forEach((el) => {
  el.addEventListener('click', () => {
    navigate(el.dataset.nav);
  });
});

// 文字サイズ・音声読み上げ切り替え
function applySoundToggle(enabled) {
  if (enabled) {
    soundToggleBtn.textContent = '🔊 音声：ON';
    soundToggleBtn.style.background = '';
    soundToggleBtn.style.color = '';
  } else {
    soundToggleBtn.textContent = '🔇 音声：OFF';
    soundToggleBtn.style.background = '#fde8e8';
    soundToggleBtn.style.color = '#9b2c2c';
  }
}

const settings = getSettings();
applyFontSize(settings.fontSize);
applySoundToggle(settings.autoSpeak);

soundToggleBtn.addEventListener('click', () => {
  const cur = getSettings().autoSpeak;
  const next = !cur;
  saveSettings({ autoSpeak: next });
  applySoundToggle(next);
  if (!next) stopSpeaking();
  showToast(next ? '自動音声読み上げを ON にしました' : '自動音声読み上げを OFF にしました');
});

fontToggleBtn.addEventListener('click', () => {
  const cur = getSettings().fontSize;
  const next = cur === 'large' ? 'normal' : 'large';
  saveSettings({ fontSize: next });
  applyFontSize(next);
  showToast(next === 'large' ? '文字を大きめにしました' : '文字を標準サイズにしました');
});

// 初期表示
navigate('home');
