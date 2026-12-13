// お題トレーニング画面（メイン機能：自動お題提案・1分タイマー・音声/文字入力・結果まとめ）

import { TOPIC_CATEGORIES } from '../data.js';
import {
  getAllTopics,
  getDailyRecommendedTopic,
  pickNextTopic,
  addCustomTopic,
  addRecord,
  updateRecordMemo,
  getRecords,
  getSettings,
  saveSettings,
} from '../storage.js';
import {
  createSpeechController,
  isSpeechRecognitionSupported,
  normalizeText,
  speakText,
} from '../speech.js';

export function renderTopic(container, { navigate, showToast }, params = {}) {
  const settings = getSettings();
  let selectedCategory = 'all';
  let durationSec = settings.defaultTopicDuration ?? 60; // 0 = タイマーなし

  // 初期お題の決定
  const allTopics = getAllTopics();
  let currentTopic =
    (params.topicId && allTopics.find((t) => t.id === params.topicId)) ||
    getDailyRecommendedTopic();

  // セッション状態: 'ready' | 'running' | 'paused' | 'finished'
  let phase = 'ready';
  let remainingSec = durationSec;
  let elapsedSec = 0;
  let timerId = null;
  let words = []; // { text, norm }
  let savedRecord = null;
  let speechCtrl = null;
  let isListening = false;

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function stopSpeech() {
    if (speechCtrl) {
      speechCtrl.stop();
      isListening = false;
    }
  }

  function cleanup() {
    stopTimer();
    stopSpeech();
  }

  // 単語を追加（読点・空白区切りで複数まとめて追加にも対応）
  function addWordsFromText(rawText) {
    if (!rawText) return 0;
    const parts = rawText
      .split(/[\s　、。,.・/／]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let added = 0;
    for (const part of parts) {
      const norm = normalizeText(part);
      if (!norm) continue;
      if (words.some((w) => w.norm === norm)) {
        continue; // 重複スキップ
      }
      words.push({ text: part, norm });
      added++;
    }
    return added;
  }

  function startSession() {
    phase = 'running';
    words = [];
    savedRecord = null;
    remainingSec = durationSec;
    elapsedSec = 0;
    render();

    const inputEl = container.querySelector('#topic-word-input');
    if (inputEl) inputEl.focus();

    startTimerLoop();
  }

  function startTimerLoop() {
    stopTimer();
    timerId = setInterval(() => {
      if (phase !== 'running') return;
      elapsedSec++;
      if (durationSec > 0) {
        remainingSec--;
        updateTimerUI();
        if (remainingSec <= 0) {
          finishSession();
        }
      } else {
        updateTimerUI();
      }
    }, 1000);
  }

  function updateTimerUI() {
    const displayEl = container.querySelector('#timer-display');
    const barEl = container.querySelector('#timer-bar');
    if (!displayEl) return;

    if (durationSec > 0) {
      displayEl.textContent = formatSec(remainingSec);
      const isWarn = remainingSec <= 10;
      displayEl.classList.toggle('warning', isWarn);
      if (barEl) {
        const pct = Math.max(0, (remainingSec / durationSec) * 100);
        barEl.style.width = `${pct}%`;
        barEl.classList.toggle('warning', isWarn);
      }
    } else {
      displayEl.textContent = `経過 ${formatSec(elapsedSec)}`;
    }
  }

  function finishSession() {
    stopTimer();
    stopSpeech();

    // 入力欄に残っている未確定文字があれば取り込む
    const inputEl = container.querySelector('#topic-word-input');
    if (inputEl && inputEl.value.trim()) {
      addWordsFromText(inputEl.value);
    }

    phase = 'finished';

    // 自動保存
    savedRecord = addRecord({
      type: 'topic',
      topicId: currentTopic.id,
      topicTitle: currentTopic.title,
      category: currentTopic.category,
      durationSec: durationSec > 0 ? durationSec : elapsedSec,
      wordCount: words.length,
      words: words.map((w) => w.text),
      memo: '',
    });

    showToast(`記録を保存しました（${words.length}個）`);
    render();
  }

  function updateWordsUI() {
    const countEl = container.querySelector('#word-count');
    const listEl = container.querySelector('#word-chips');
    if (countEl) countEl.textContent = `${words.length}個`;
    if (!listEl) return;

    if (words.length === 0) {
      listEl.innerHTML = '<p class="muted" style="margin:0;">まだ入力されていません。思いついた言葉をどんどん入れてみましょう！</p>';
      return;
    }

    listEl.innerHTML = words
      .map(
        (w, idx) => `
        <span class="word-chip">
          <span>${idx + 1}. ${escapeHtml(w.text)}</span>
          <button class="word-chip-del" data-del-idx="${idx}" type="button" title="削除">×</button>
        </span>
      `
      )
      .join('');

    listEl.querySelectorAll('[data-del-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.delIdx);
        words.splice(i, 1);
        updateWordsUI();
      });
    });
  }

  function render() {
    if (phase === 'ready') {
      renderReady();
    } else if (phase === 'running' || phase === 'paused') {
      renderRunning();
    } else {
      renderFinished();
    }
  }

  function renderReady() {
    const topics = getAllTopics();
    const pastForTopic = getRecords().filter((r) => r.type === 'topic' && r.topicId === currentTopic.id);
    const bestForTopic = pastForTopic.reduce((m, r) => Math.max(m, r.wordCount || 0), 0);

    container.innerHTML = `
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <h1 class="section-title" style="margin:0;">💬 お題トレーニング</h1>
          <span class="muted" style="font-size:0.9rem;">お題は自動で選ばれます</span>
        </div>

        <div class="topic-banner">
          <div class="topic-banner-label">今回のお題</div>
          <div class="topic-banner-title">「${escapeHtml(currentTopic.title)}」</div>
          <div id="topic-ready-hint" class="hint-box" style="display:none; margin: 10px auto 12px;">
            ${escapeHtml(currentTopic.hint)}
          </div>
          ${
            pastForTopic.length > 0
              ? `<span class="badge">過去 ${pastForTopic.length}回実施 ・ 最高 ${bestForTopic}個</span>`
              : `<span class="badge badge-accent">はじめて挑戦するお題</span>`
          }
          <div class="btn-row" style="justify-content:center; margin-top:14px;">
            <button id="btn-next-topic" class="btn btn-secondary" type="button">🎲 別のお題にする</button>
            <button id="btn-speak-topic" class="btn btn-secondary" type="button">🔊 お題を聞く</button>
            <button id="btn-toggle-topic-hint" class="btn btn-secondary" type="button">💡 例を見る</button>
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:18px;">
          <div>
            <label for="category-select" style="display:block; font-weight:700; margin-bottom:6px;">お題のカテゴリー</label>
            <select id="category-select" class="select-box">
              ${TOPIC_CATEGORIES.map(
                (c) => `<option value="${c.id}" ${c.id === selectedCategory ? 'selected' : ''}>${c.label}</option>`
              ).join('')}
            </select>
          </div>
          <div>
            <label for="duration-select" style="display:block; font-weight:700; margin-bottom:6px;">制限時間</label>
            <select id="duration-select" class="select-box">
              <option value="60" ${durationSec === 60 ? 'selected' : ''}>1分（60秒・おすすめ）</option>
              <option value="30" ${durationSec === 30 ? 'selected' : ''}>30秒（短め）</option>
              <option value="90" ${durationSec === 90 ? 'selected' : ''}>1分30秒（じっくり）</option>
              <option value="0" ${durationSec === 0 ? 'selected' : ''}>タイマーなし（マイペース）</option>
            </select>
          </div>
        </div>

        <div style="text-align:center; margin: 22px 0 10px;">
          <button id="btn-start" class="btn btn-primary btn-lg" type="button" style="min-width: 280px;">
            ▶ スタートする
          </button>
        </div>

        <details class="details-box">
          <summary>お題を一覧から選ぶ・自分のお題を追加する（全${topics.length}件）</summary>
          <div style="margin-top:14px;">
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
              <input id="custom-topic-input" class="input-text" style="flex:1; min-width:220px;" type="text" placeholder="新しいお題を入力（例：好きなテレビ番組、赤いもの）" />
              <button id="btn-add-custom-topic" class="btn btn-primary btn-sm" type="button">＋ 追加して選択</button>
            </div>
            <div style="max-height:200px; overflow-y:auto; display:flex; flex-wrap:wrap; gap:8px;">
              ${topics
                .map(
                  (t) => `
                <button class="btn btn-sm ${t.id === currentTopic.id ? 'btn-primary' : 'btn-secondary'}" data-pick-topic="${t.id}" type="button">
                  ${escapeHtml(t.title)}
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        </details>
      </section>
    `;

    container.querySelector('#btn-next-topic').addEventListener('click', () => {
      currentTopic = pickNextTopic(currentTopic.id, selectedCategory);
      renderReady();
    });

    container.querySelector('#btn-speak-topic').addEventListener('click', () => {
      speakText(`お題は、${currentTopic.title}、です。`, { force: true });
    });

    const readyHintEl = container.querySelector('#topic-ready-hint');
    const toggleReadyHintBtn = container.querySelector('#btn-toggle-topic-hint');
    toggleReadyHintBtn.addEventListener('click', () => {
      const isHidden = readyHintEl.style.display === 'none';
      readyHintEl.style.display = isHidden ? 'block' : 'none';
      toggleReadyHintBtn.textContent = isHidden ? '💡 例を隠す' : '💡 例を見る';
    });

    container.querySelector('#category-select').addEventListener('change', (e) => {
      selectedCategory = e.target.value;
      currentTopic = pickNextTopic(currentTopic.id, selectedCategory);
      renderReady();
    });

    container.querySelector('#duration-select').addEventListener('change', (e) => {
      durationSec = Number(e.target.value);
      saveSettings({ defaultTopicDuration: durationSec });
    });

    container.querySelector('#btn-start').addEventListener('click', startSession);

    container.querySelector('#btn-add-custom-topic').addEventListener('click', () => {
      const val = container.querySelector('#custom-topic-input').value.trim();
      if (!val) {
        showToast('お題の名前を入力してください');
        return;
      }
      const created = addCustomTopic(val, selectedCategory === 'all' ? 'daily' : selectedCategory);
      currentTopic = created;
      showToast(`「${created.title}」を追加しました`);
      renderReady();
    });

    container.querySelectorAll('[data-pick-topic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getAllTopics().find((t) => t.id === btn.dataset.pickTopic);
        if (found) {
          currentTopic = found;
          renderReady();
        }
      });
    });
  }

  function renderRunning() {
    const speechSupported = isSpeechRecognitionSupported();
    const isPaused = phase === 'paused';

    container.innerHTML = `
      <section class="card">
        <div class="topic-banner" style="padding:14px 16px; margin-bottom:14px;">
          <div class="topic-banner-label">お題</div>
          <div class="topic-banner-title" style="font-size:1.85rem;">「${escapeHtml(currentTopic.title)}」</div>
        </div>

        <div class="timer-bar-wrap">
          <div class="timer-header">
            <div>
              <span class="muted">現在の回答数：</span>
              <strong id="word-count" style="font-size:1.5rem; color:var(--primary);">${words.length}個</strong>
            </div>
            <div id="timer-display" class="timer-display ${durationSec > 0 && remainingSec <= 10 ? 'warning' : ''}">
              ${durationSec > 0 ? formatSec(remainingSec) : `経過 ${formatSec(elapsedSec)}`}
            </div>
          </div>
          ${
            durationSec > 0
              ? `<div class="progress-track"><div id="timer-bar" class="progress-fill ${remainingSec <= 10 ? 'warning' : ''}" style="width:${Math.max(0, (remainingSec / durationSec) * 100)}%;"></div></div>`
              : ''
          }
        </div>

        <form id="word-form" style="margin-top:18px;">
          <div class="input-row">
            <input
              id="topic-word-input"
              class="input-text input-lg"
              type="text"
              autocomplete="off"
              placeholder="言葉を入力して Enter（読点「、」でまとめて入力も可）"
              ${isPaused ? 'disabled' : ''}
            />
            <button class="btn btn-primary btn-lg" type="submit" ${isPaused ? 'disabled' : ''}>追加</button>
            <button id="btn-mic" class="btn btn-mic btn-lg ${isListening ? 'listening' : ''}" type="button" ${!speechSupported || isPaused ? 'disabled' : ''}>
              ${isListening ? '⏹ 音声停止' : '🎤 音声入力'}
            </button>
          </div>
          <div id="interim-box" class="interim-box">
            ${isListening ? '🎤 聞き取っています… 言葉をはっきり話してみてください' : ''}
          </div>
        </form>

        <div style="margin-top:14px; padding-top:14px; border-top:1px solid var(--border);">
          <div style="font-weight:700; margin-bottom:6px;">出た言葉リスト</div>
          <div id="word-chips" class="word-chips"></div>
        </div>

        <div class="btn-row" style="justify-content:space-between; margin-top:24px; padding-top:16px; border-top:1px solid var(--border);">
          <div class="btn-row">
            <button id="btn-pause" class="btn btn-secondary" type="button">
              ${isPaused ? '▶ 再開する' : '⏸ 一時停止'}
            </button>
            ${
              durationSec > 0
                ? `<button id="btn-extend" class="btn btn-secondary" type="button">＋30秒延長</button>`
                : ''
            }
          </div>
          <button id="btn-finish" class="btn btn-accent" type="button">✓ 終了して結果をまとめる</button>
        </div>
      </section>
    `;

    updateWordsUI();

    const inputEl = container.querySelector('#topic-word-input');
    const interimEl = container.querySelector('#interim-box');
    const micBtn = container.querySelector('#btn-mic');

    container.querySelector('#word-form').addEventListener('submit', (e) => {
      e.preventDefault();
      if (phase !== 'running') return;
      const val = inputEl.value.trim();
      if (!val) return;
      const added = addWordsFromText(val);
      inputEl.value = '';
      if (added === 0) {
        showToast('その言葉はすでに入っています');
      }
      updateWordsUI();
      inputEl.focus();
    });

    // 音声認識コントローラ
    speechCtrl = createSpeechController({
      continuous: true,
      onResult: (finalText, interimText) => {
        if (phase !== 'running') return;
        if (interimEl) {
          interimEl.textContent = interimText ? `🎤 認識中：${interimText}` : '🎤 聞き取っています…';
        }
        if (finalText) {
          const added = addWordsFromText(finalText);
          if (added > 0) {
            updateWordsUI();
          }
        }
      },
      onStateChange: (listening) => {
        isListening = listening;
        if (micBtn) {
          micBtn.classList.toggle('listening', listening);
          micBtn.textContent = listening ? '⏹ 音声停止' : '🎤 音声入力';
        }
        if (interimEl) {
          interimEl.textContent = listening ? '🎤 聞き取っています… 言葉を話してみてください' : '';
        }
      },
      onError: (msg) => showToast(msg),
    });

    micBtn.addEventListener('click', () => {
      if (isListening) {
        speechCtrl.stop();
      } else {
        speechCtrl.start();
      }
    });

    container.querySelector('#btn-pause').addEventListener('click', () => {
      if (phase === 'running') {
        phase = 'paused';
        stopSpeech();
      } else {
        phase = 'running';
      }
      renderRunning();
      if (phase === 'running') {
        container.querySelector('#topic-word-input')?.focus();
      }
    });

    const extendBtn = container.querySelector('#btn-extend');
    if (extendBtn) {
      extendBtn.addEventListener('click', () => {
        remainingSec += 30;
        durationSec += 30;
        updateTimerUI();
        showToast('30秒延長しました');
      });
    }

    container.querySelector('#btn-finish').addEventListener('click', finishSession);
  }

  function renderFinished() {
    // 同じお題の過去記録と比較
    const pastSame = getRecords().filter(
      (r) => r.type === 'topic' && r.topicId === currentTopic.id && r.id !== savedRecord?.id
    );
    const prevBest = pastSame.reduce((m, r) => Math.max(m, r.wordCount || 0), 0);
    const isNewBest = pastSame.length > 0 && words.length > prevBest;

    container.innerHTML = `
      <section class="card card-highlight">
        <div style="text-align:center;">
          <span class="badge">おつかれさまでした！</span>
          <h1 style="margin:10px 0 4px; font-size:1.7rem;">お題「${escapeHtml(currentTopic.title)}」</h1>
          <div style="font-size:3rem; font-weight:800; color:var(--primary); margin:8px 0;">
            ${words.length}<span style="font-size:1.3rem;"> 個</span>
          </div>
          ${
            isNewBest
              ? `<p style="color:var(--accent); font-weight:700; margin:0 0 8px;">🎉 このお題の自己ベスト更新！（前回最高：${prevBest}個）</p>`
              : pastSame.length > 0
              ? `<p class="muted" style="margin:0 0 8px;">このお題のこれまでの最高：${Math.max(prevBest, words.length)}個（全${pastSame.length + 1}回）</p>`
              : `<p class="muted" style="margin:0 0 8px;">記録を自動で保存しました。</p>`
          }
        </div>

        <div style="margin-top:18px; padding:16px; background:#fff; border-radius:var(--radius-sm); border:1px solid var(--border);">
          <div style="font-weight:700; margin-bottom:8px;">今回出た言葉（${words.length}個）</div>
          ${
            words.length === 0
              ? '<p class="muted" style="margin:0;">回答はありませんでした。次のお題も気楽に試してみましょう！</p>'
              : `<div class="word-chips" style="margin-top:0;">
                  ${words.map((w, i) => `<span class="word-chip">${i + 1}. ${escapeHtml(w.text)}</span>`).join('')}
                </div>`
          }
        </div>

        <div style="margin-top:16px;">
          <label for="session-memo" style="display:block; font-weight:700; margin-bottom:6px;">ひとことメモ（任意・記録に残ります）</label>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <input id="session-memo" class="input-text" style="flex:1; min-width:220px;" type="text" placeholder="例：調子が良かった、後半少し詰まった など" />
            <button id="btn-save-memo" class="btn btn-secondary" type="button">メモを保存</button>
          </div>
        </div>

        <div class="btn-row" style="justify-content:center; margin-top:24px;">
          <button id="btn-next-challenge" class="btn btn-primary btn-lg" type="button">🎲 次のお題に挑戦する</button>
          <button id="btn-retry-same" class="btn btn-outline" type="button">↻ 同じお題でもう1回</button>
          <button id="btn-see-history" class="btn btn-secondary" type="button">📊 記録を見る</button>
        </div>
      </section>
    `;

    container.querySelector('#btn-save-memo').addEventListener('click', () => {
      const memo = container.querySelector('#session-memo').value.trim();
      if (savedRecord) {
        updateRecordMemo(savedRecord.id, memo);
        showToast('メモを保存しました');
      }
    });

    container.querySelector('#btn-next-challenge').addEventListener('click', () => {
      currentTopic = pickNextTopic(currentTopic.id, selectedCategory);
      phase = 'ready';
      render();
    });

    container.querySelector('#btn-retry-same').addEventListener('click', () => {
      startSession();
    });

    container.querySelector('#btn-see-history').addEventListener('click', () => {
      navigate('history');
    });
  }

  // ホームから「すぐ開始」で遷移した場合
  if (params.autoStart) {
    startSession();
  } else {
    render();
  }

  return cleanup;
}

function formatSec(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
