// 漢字を読む（音読トレーニング）画面

import { getAllKanji, addRecord } from '../storage.js';
import {
  checkAnswerMatch,
  createSpeechController,
  isSpeechRecognitionSupported,
  speakText,
} from '../speech.js';

const LEVELS = [
  { id: 'all', label: 'すべて（80問）' },
  { id: 'place', label: '地名（25問）' },
  { id: 'person', label: '人名・よく見る苗字（25問）' },
  { id: 'basic', label: '日常語・初級（10問）' },
  { id: 'medium', label: '日常語・中級（10問）' },
  { id: 'advanced', label: '日常語・上級（10問）' },
];

const LEVEL_BADGE_MAP = {
  place: '地名',
  person: '人名',
  basic: '初級',
  medium: '中級',
  advanced: '上級',
};

export function renderKanji(container, { navigate, showToast }) {
  let selectedLevel = 'all';
  let setCount = 5;
  let phase = 'ready'; // 'ready' | 'playing' | 'finished'
  let questions = [];
  let currentIdx = 0;
  let hintLevel = 0;
  let results = [];
  let feedback = null;
  let speechCtrl = null;
  let isListening = false;

  function stopSpeech() {
    if (speechCtrl) {
      speechCtrl.stop();
      isListening = false;
    }
  }

  function startSet() {
    const all = getAllKanji();
    const filtered = selectedLevel === 'all' ? all : all.filter((k) => k.level === selectedLevel);
    questions = [...filtered].sort(() => Math.random() - 0.5).slice(0, Math.min(setCount, filtered.length));
    currentIdx = 0;
    hintLevel = 0;
    results = [];
    feedback = null;
    phase = 'playing';
    render();
  }

  function recordAndNext(correct) {
    stopSpeech();
    const item = questions[currentIdx];
    results.push({ item, correct, usedHint: hintLevel > 0 });
    currentIdx++;
    hintLevel = 0;
    feedback = null;

    if (currentIdx >= questions.length) {
      phase = 'finished';
      const correctCount = results.filter((r) => r.correct).length;
      const noHintCount = results.filter((r) => r.correct && !r.usedHint).length;
      const levelObj = LEVELS.find((l) => l.id === selectedLevel);
      addRecord({
        type: 'kanji',
        level: selectedLevel,
        levelLabel: levelObj ? levelObj.label : 'すべて',
        totalCount: results.length,
        correctCount,
        noHintCount,
      });
      showToast(`記録を保存しました（${correctCount}/${results.length}問正解）`);
    }
    render();
  }

  function render() {
    if (phase === 'ready') renderReady();
    else if (phase === 'playing') renderPlaying();
    else renderFinished();
  }

  function renderReady() {
    container.innerHTML = `
      <section class="card">
        <h1 class="section-title">✍️ 漢字を読む</h1>
        <p class="muted" style="margin-top:0;">
          表示された漢字の読み方を、声に出して答えるか、ひらがなで入力します。<br />
          読み上げ機能で正しい発音を確認しながら進めることもできます。
        </p>

        <div class="grid-2" style="max-width:580px; margin:18px 0;">
          <div>
            <label for="kanji-level" style="display:block; font-weight:700; margin-bottom:6px;">難易度</label>
            <select id="kanji-level" class="select-box">
              ${LEVELS.map((l) => `<option value="${l.id}" ${l.id === selectedLevel ? 'selected' : ''}>${l.label}</option>`).join('')}
            </select>
          </div>
          <div>
            <label for="kanji-count" style="display:block; font-weight:700; margin-bottom:6px;">問題数</label>
            <select id="kanji-count" class="select-box">
              <option value="5" ${setCount === 5 ? 'selected' : ''}>5問</option>
              <option value="10" ${setCount === 10 ? 'selected' : ''}>10問</option>
            </select>
          </div>
        </div>

        <button id="btn-start-kanji" class="btn btn-primary btn-lg" type="button">▶ トレーニングを始める</button>
      </section>
    `;

    container.querySelector('#kanji-level').addEventListener('change', (e) => {
      selectedLevel = e.target.value;
    });
    container.querySelector('#kanji-count').addEventListener('change', (e) => {
      setCount = Number(e.target.value);
    });
    container.querySelector('#btn-start-kanji').addEventListener('click', startSet);
  }

  function renderPlaying() {
    const item = questions[currentIdx];
    const speechSupported = isSpeechRecognitionSupported();
    const firstChar = item.reading.slice(0, 1);
    const blanks = '◯'.repeat(Math.max(1, item.reading.length - 1));

    let hintHtml = '';
    if (hintLevel === 1) {
      hintHtml = `<div class="hint-box">ヒント1：<strong>${firstChar}${blanks}</strong>（${item.reading.length}文字）</div>`;
    } else if (hintLevel === 2) {
      hintHtml = `<div class="hint-box">ヒント2：${escapeHtml(item.hint)}（<strong>${firstChar}${blanks}</strong>）</div>`;
    } else if (hintLevel >= 3) {
      hintHtml = `<div class="hint-box">読み方：<strong>${escapeHtml(item.reading)}</strong></div>`;
    }

    container.innerHTML = `
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <span class="badge badge-info">第 ${currentIdx + 1} 問 / 全 ${questions.length} 問</span>
          <span class="muted">${LEVEL_BADGE_MAP[item.level] || ''}</span>
        </div>

        <div class="quiz-stage">
          <div class="quiz-kanji">${escapeHtml(item.kanji)}</div>
          <p class="muted" style="margin:12px 0 0;">この漢字の読み方は何でしょうか？</p>
          ${hintHtml}
        </div>

        ${
          feedback
            ? `<div class="feedback-banner ${feedback.type === 'correct' ? 'feedback-correct' : 'feedback-retry'}">${escapeHtml(feedback.text)}</div>`
            : ''
        }

        <form id="kanji-form">
          <div class="input-row">
            <input id="kanji-input" class="input-text input-lg" type="text" autocomplete="off" placeholder="読み方をひらがなで入力" />
            <button class="btn btn-primary btn-lg" type="submit">答える</button>
            <button id="btn-kanji-mic" class="btn btn-mic btn-lg ${isListening ? 'listening' : ''}" type="button" ${!speechSupported ? 'disabled' : ''}>
              ${isListening ? '⏹ 停止' : '🎤 声で読む'}
            </button>
          </div>
          <div id="kanji-interim" class="interim-box"></div>
        </form>

        <div class="btn-row" style="justify-content:space-between; margin-top:20px; padding-top:16px; border-top:1px solid var(--border);">
          <div class="btn-row">
            <button id="btn-k-hint" class="btn btn-secondary" type="button">
              💡 ${hintLevel === 0 ? 'ヒントを見る（1文字目）' : hintLevel === 1 ? 'さらにヒント' : '読み方を見る'}
            </button>
            ${
              hintLevel >= 3
                ? `<button id="btn-k-speak" class="btn btn-secondary" type="button">🔊 読み方を聞く</button>`
                : ''
            }
          </div>
          <div class="btn-row">
            <button id="btn-k-ok" class="btn btn-outline" type="button">✓ 読めた（次へ）</button>
            <button id="btn-k-pass" class="btn btn-secondary" type="button">パスする</button>
          </div>
        </div>
      </section>
    `;

    const inputEl = container.querySelector('#kanji-input');
    const interimEl = container.querySelector('#kanji-interim');
    const micBtn = container.querySelector('#btn-kanji-mic');
    if (feedback?.type !== 'correct') inputEl.focus();

    function evaluateInput(text) {
      if (!text) return;
      if (checkAnswerMatch(text, item.readings)) {
        speakText(`正解、${item.reading}`);
        feedback = { type: 'correct', text: `⭕ 正解です！「${item.kanji}（${item.reading}）」` };
        renderPlaying();
        setTimeout(() => {
          if (phase === 'playing' && questions[currentIdx]?.id === item.id) {
            recordAndNext(true);
          }
        }, 1100);
      } else {
        feedback = {
          type: 'retry',
          text: `「${text}」と入力されました。もう一度試すか、ヒントを見てみましょう（声で読めていれば「読めた」ボタンでも進めます）。`,
        };
        renderPlaying();
      }
    }

    container.querySelector('#kanji-form').addEventListener('submit', (e) => {
      e.preventDefault();
      evaluateInput(inputEl.value.trim());
    });

    speechCtrl = createSpeechController({
      continuous: false,
      onResult: (finalText, interimText) => {
        if (interimEl) interimEl.textContent = interimText ? `🎤 認識中：${interimText}` : '';
        if (finalText) {
          inputEl.value = finalText;
          evaluateInput(finalText);
        }
      },
      onStateChange: (listening) => {
        isListening = listening;
        if (micBtn) {
          micBtn.classList.toggle('listening', listening);
          micBtn.textContent = listening ? '⏹ 停止' : '🎤 声で読む';
        }
      },
      onError: (msg) => showToast(msg),
    });

    micBtn.addEventListener('click', () => {
      if (isListening) speechCtrl.stop();
      else speechCtrl.start();
    });

    container.querySelector('#btn-k-hint').addEventListener('click', () => {
      if (hintLevel < 3) {
        hintLevel++;
        if (hintLevel === 3) speakText(item.reading);
        renderPlaying();
      }
    });

    const speakBtn = container.querySelector('#btn-k-speak');
    if (speakBtn) {
      speakBtn.addEventListener('click', () => speakText(item.reading, { force: true }));
    }

    container.querySelector('#btn-k-ok').addEventListener('click', () => recordAndNext(true));
    container.querySelector('#btn-k-pass').addEventListener('click', () => recordAndNext(false));
  }

  function renderFinished() {
    const correctCount = results.filter((r) => r.correct).length;
    const noHintCount = results.filter((r) => r.correct && !r.usedHint).length;

    container.innerHTML = `
      <section class="card card-highlight">
        <div style="text-align:center;">
          <span class="badge badge-info">漢字トレーニング完了</span>
          <h1 style="margin:10px 0;">おつかれさまでした！</h1>
          <div style="font-size:2.6rem; font-weight:800; color:var(--primary);">
            ${correctCount} / ${results.length} 問
          </div>
          <p class="muted">うちヒントなしで読めた：${noHintCount} 問</p>
        </div>

        <div style="margin:18px 0;">
          ${results
            .map(
              (r) => `
            <div class="history-item">
              <div class="history-item-top">
                <div>
                  <strong style="font-size:1.25rem;">${escapeHtml(r.item.kanji)}</strong>
                  <span class="muted" style="margin-left:8px;">（${escapeHtml(r.item.reading)}）</span>
                </div>
                <span class="badge ${r.correct ? '' : 'badge-accent'}">${r.correct ? '読めた' : 'また挑戦'}</span>
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="btn-row" style="justify-content:center;">
          <button id="btn-k-again" class="btn btn-primary btn-lg" type="button">↻ もう1セット挑戦する</button>
          <button id="btn-k-history" class="btn btn-secondary" type="button">📊 記録を見る</button>
        </div>
      </section>
    `;

    container.querySelector('#btn-k-again').addEventListener('click', startSet);
    container.querySelector('#btn-k-history').addEventListener('click', () => navigate('history'));
  }

  render();
  return stopSpeech;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
