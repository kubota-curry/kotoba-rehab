// 漢字を読む（音読トレーニング）画面

import { getAllKanji, getCustomKanji, addCustomKanji, deleteCustomKanji, addRecord } from '../storage.js';
import {
  checkAnswerMatch,
  createSpeechController,
  isSpeechRecognitionSupported,
  speakText,
} from '../speech.js';

const LEVEL_DEFS = [
  { id: 'all', baseLabel: 'すべて' },
  { id: 'custom', baseLabel: '自分で追加した漢字のみ' },
  { id: 'place', baseLabel: '地名' },
  { id: 'person', baseLabel: '人名・よく見る苗字' },
  { id: 'basic', baseLabel: '日常語・初級' },
  { id: 'medium', baseLabel: '日常語・中級' },
  { id: 'advanced', baseLabel: '日常語・上級' },
];

const LEVEL_BADGE_MAP = {
  place: '地名',
  person: '人名',
  basic: '初級',
  medium: '中級',
  advanced: '上級',
};

function getFilteredKanji(all, levelId) {
  if (levelId === 'all') return all;
  if (levelId === 'custom') return all.filter((k) => k.isCustom);
  return all.filter((k) => k.level === levelId);
}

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
    const filtered = getFilteredKanji(all, selectedLevel);
    if (filtered.length === 0) {
      showToast('このジャンルにはまだ問題がありません。下のフォームから追加してみてください。');
      return;
    }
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
      const levelObj = LEVEL_DEFS.find((l) => l.id === selectedLevel);
      addRecord({
        type: 'kanji',
        level: selectedLevel,
        levelLabel: levelObj ? levelObj.baseLabel : 'すべて',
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
    const allKanji = getAllKanji();
    const customKanji = getCustomKanji();

    container.innerHTML = `
      <section class="card">
        <h1 class="section-title">✍️ 漢字を読む</h1>
        <p class="muted" style="margin-top:0;">
          表示された漢字の読み方を、声に出して答えるか、ひらがなで入力します。<br />
          読み上げ機能で正しい発音を確認しながら進めることもできます。
        </p>

        <div class="grid-2" style="max-width:580px; margin:18px 0;">
          <div>
            <label for="kanji-level" style="display:block; font-weight:700; margin-bottom:6px;">ジャンル・難易度</label>
            <select id="kanji-level" class="select-box">
              ${LEVEL_DEFS.map((l) => {
                const cnt = getFilteredKanji(allKanji, l.id).length;
                return `<option value="${l.id}" ${l.id === selectedLevel ? 'selected' : ''}>${l.baseLabel}（${cnt}問）</option>`;
              }).join('')}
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

        <details class="details-box" style="margin-top:22px;">
          <summary>自分の漢字問題を追加する（現在 全${allKanji.length}問 / マイ漢字 ${customKanji.length}問）</summary>
          <form id="custom-kanji-form" style="margin-top:14px; display:grid; gap:12px;">
            <div class="grid-2">
              <div>
                <label for="ck-kanji" style="display:block; font-weight:700; margin-bottom:4px;">漢字（必須）</label>
                <input id="ck-kanji" class="input-text" type="text" placeholder="例：斑鳩、河合、醍醐" required />
              </div>
              <div>
                <label for="ck-reading" style="display:block; font-weight:700; margin-bottom:4px;">読み方・ひらがな（必須）</label>
                <input id="ck-reading" class="input-text" type="text" placeholder="例：いかるが（複数ある場合は「、」区切り）" required />
              </div>
            </div>
            <div class="grid-2">
              <div>
                <label for="ck-level" style="display:block; font-weight:700; margin-bottom:4px;">ジャンル</label>
                <select id="ck-level" class="select-box">
                  <option value="place">地名</option>
                  <option value="person">人名・苗字</option>
                  <option value="basic">日常語・初級</option>
                  <option value="medium">日常語・中級</option>
                  <option value="advanced">日常語・上級</option>
                </select>
              </div>
              <div>
                <label for="ck-hint" style="display:block; font-weight:700; margin-bottom:4px;">ヒント文（任意）</label>
                <input id="ck-hint" class="input-text" type="text" placeholder="例：法隆寺がある奈良県の町" />
              </div>
            </div>
            <div>
              <button class="btn btn-primary btn-sm" type="submit">＋ マイ漢字として追加</button>
            </div>
          </form>

          ${
            customKanji.length > 0
              ? `
            <div style="margin-top:16px; padding-top:12px; border-top:1px solid var(--border);">
              <div style="font-weight:700; margin-bottom:8px;">追加済みのマイ漢字（${customKanji.length}問）</div>
              <div class="word-chips" style="margin-top:0;">
                ${customKanji
                  .map(
                    (k) => `
                  <span class="word-chip">
                    <span>${escapeHtml(k.kanji)}（${escapeHtml(k.reading)}）</span>
                    <button class="word-chip-del" data-del-kanji="${k.id}" type="button" title="削除">×</button>
                  </span>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </details>
      </section>
    `;

    container.querySelector('#kanji-level').addEventListener('change', (e) => {
      selectedLevel = e.target.value;
    });
    container.querySelector('#kanji-count').addEventListener('change', (e) => {
      setCount = Number(e.target.value);
    });
    container.querySelector('#btn-start-kanji').addEventListener('click', startSet);

    container.querySelector('#custom-kanji-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const kanji = container.querySelector('#ck-kanji').value.trim();
      const reading = container.querySelector('#ck-reading').value.trim();
      const level = container.querySelector('#ck-level').value;
      const hint = container.querySelector('#ck-hint').value.trim();
      if (!kanji || !reading) return;

      addCustomKanji({ kanji, reading, level, hint });
      showToast(`「${kanji}（${reading}）」を追加しました！`);
      renderReady();
    });

    container.querySelectorAll('[data-del-kanji]').forEach((btn) => {
      btn.addEventListener('click', () => {
        deleteCustomKanji(btn.dataset.delKanji);
        showToast('マイ漢字を削除しました');
        renderReady();
      });
    });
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
