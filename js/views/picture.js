// 画像を見て答える（呼称トレーニング）画面

import { getAllPictures, addCustomPicture, addRecord } from '../storage.js';
import {
  checkAnswerMatch,
  createSpeechController,
  isSpeechRecognitionSupported,
  speakText,
} from '../speech.js';

export function renderPicture(container, { navigate, showToast }) {
  let setCount = 5;
  let phase = 'ready'; // 'ready' | 'playing' | 'finished'
  let questions = [];
  let currentIdx = 0;
  let hintLevel = 0; // 0:なし, 1:文字数と1文字目, 2:ヒント文, 3:答え表示
  let results = []; // { item, correct, usedHint }
  let feedback = null; // { type: 'correct'|'retry', text }
  let speechCtrl = null;
  let isListening = false;

  function stopSpeech() {
    if (speechCtrl) {
      speechCtrl.stop();
      isListening = false;
    }
  }

  function startSet() {
    const pool = [...getAllPictures()].sort(() => Math.random() - 0.5);
    questions = pool.slice(0, Math.min(setCount, pool.length));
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
      addRecord({
        type: 'picture',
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
    const allPics = getAllPictures();
    container.innerHTML = `
      <section class="card">
        <h1 class="section-title">🖼️ 画像を見て答える</h1>
        <p class="muted" style="margin-top:0;">
          表示されたイラストや写真を見て、それが何かを声または文字で答えます。<br />
          思い出せないときは、段階的なヒントを使ったり、音声で答えを聞くことができます。
        </p>

        <div style="max-width:320px; margin:18px 0;">
          <label for="pic-count" style="display:block; font-weight:700; margin-bottom:6px;">1セットの問題数</label>
          <select id="pic-count" class="select-box">
            <option value="5" ${setCount === 5 ? 'selected' : ''}>5問（気軽に取り組む）</option>
            <option value="10" ${setCount === 10 ? 'selected' : ''}>10問（しっかり取り組む）</option>
          </select>
        </div>

        <button id="btn-start-pic" class="btn btn-primary btn-lg" type="button">▶ トレーニングを始める</button>

        <details class="details-box" style="margin-top:22px;">
          <summary>自分の写真で問題を追加する（現在 全${allPics.length}問）</summary>
          <form id="custom-pic-form" style="margin-top:14px; display:grid; gap:12px;">
            <div>
              <label style="display:block; font-weight:700; margin-bottom:4px;">写真を選ぶ（端末内にのみ保存されます）</label>
              <input id="pic-file" type="file" accept="image/*" required />
            </div>
            <div>
              <label style="display:block; font-weight:700; margin-bottom:4px;">答え（ひらがな推奨）</label>
              <input id="pic-answer" class="input-text" type="text" placeholder="例：めがね、コーヒーカップ" required />
            </div>
            <div>
              <label style="display:block; font-weight:700; margin-bottom:4px;">ヒント文（任意）</label>
              <input id="pic-hint" class="input-text" type="text" placeholder="例：毎日朝に使うものです" />
            </div>
            <div>
              <button class="btn btn-primary btn-sm" type="submit">＋ マイ問題として追加</button>
            </div>
          </form>
        </details>
      </section>
    `;

    container.querySelector('#pic-count').addEventListener('change', (e) => {
      setCount = Number(e.target.value);
    });

    container.querySelector('#btn-start-pic').addEventListener('click', startSet);

    container.querySelector('#custom-pic-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = container.querySelector('#pic-file').files[0];
      const answer = container.querySelector('#pic-answer').value.trim();
      const hint = container.querySelector('#pic-hint').value.trim();
      if (!file || !answer) return;

      try {
        const dataUrl = await resizeImageToDataUrl(file, 400);
        addCustomPicture({
          imageDataUrl: dataUrl,
          answer,
          readings: [answer],
          hint,
        });
        showToast(`「${answer}」を追加しました！`);
        renderReady();
      } catch {
        showToast('画像の読み込みに失敗しました');
      }
    });
  }

  function renderPlaying() {
    const item = questions[currentIdx];
    const speechSupported = isSpeechRecognitionSupported();
    const firstChar = item.answer.slice(0, 1);
    const blanks = '◯'.repeat(Math.max(1, item.answer.length - 1));

    let hintHtml = '';
    if (hintLevel === 1) {
      hintHtml = `<div class="hint-box">ヒント1：<strong>${firstChar}${blanks}</strong>（${item.answer.length}文字）</div>`;
    } else if (hintLevel === 2) {
      hintHtml = `<div class="hint-box">ヒント2：${escapeHtml(item.hint)}（<strong>${firstChar}${blanks}</strong>）</div>`;
    } else if (hintLevel >= 3) {
      hintHtml = `<div class="hint-box">答え：<strong>${escapeHtml(item.answer)}</strong></div>`;
    }

    container.innerHTML = `
      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px;">
          <span class="badge badge-accent">第 ${currentIdx + 1} 問 / 全 ${questions.length} 問</span>
          <span class="muted">${escapeHtml(item.category)}</span>
        </div>

        <div class="quiz-stage">
          ${
            item.imageDataUrl
              ? `<img src="${item.imageDataUrl}" alt="問題画像" class="quiz-photo" />`
              : `<div class="quiz-emoji" role="img" aria-label="問題イラスト">${item.emoji}</div>`
          }
          <p class="muted" style="margin:12px 0 0;">これは何でしょうか？</p>
          ${hintHtml}
        </div>

        ${
          feedback
            ? `<div class="feedback-banner ${feedback.type === 'correct' ? 'feedback-correct' : 'feedback-retry'}">${escapeHtml(feedback.text)}</div>`
            : ''
        }

        <form id="pic-answer-form">
          <div class="input-row">
            <input id="pic-input" class="input-text input-lg" type="text" autocomplete="off" placeholder="答えを入力（ひらがな・漢字どちらでもOK）" />
            <button class="btn btn-primary btn-lg" type="submit">答える</button>
            <button id="btn-pic-mic" class="btn btn-mic btn-lg ${isListening ? 'listening' : ''}" type="button" ${!speechSupported ? 'disabled' : ''}>
              ${isListening ? '⏹ 停止' : '🎤 声で答える'}
            </button>
          </div>
          <div id="pic-interim" class="interim-box"></div>
        </form>

        <div class="btn-row" style="justify-content:space-between; margin-top:20px; padding-top:16px; border-top:1px solid var(--border);">
          <div class="btn-row">
            <button id="btn-hint" class="btn btn-secondary" type="button">
              💡 ${hintLevel === 0 ? 'ヒントを見る（1文字目）' : hintLevel === 1 ? 'さらにヒント' : '答えを見る'}
            </button>
            ${
              hintLevel >= 3
                ? `<button id="btn-speak-ans" class="btn btn-secondary" type="button">🔊 答えを聞く</button>`
                : ''
            }
          </div>
          <div class="btn-row">
            <button id="btn-self-ok" class="btn btn-outline" type="button" title="音声認識がうまくいかないときも自分で正解にできます">✓ 言えた（次へ）</button>
            <button id="btn-pass" class="btn btn-secondary" type="button">パスする</button>
          </div>
        </div>
      </section>
    `;

    const inputEl = container.querySelector('#pic-input');
    const interimEl = container.querySelector('#pic-interim');
    const micBtn = container.querySelector('#btn-pic-mic');

    if (feedback?.type === 'correct') {
      // 正解したら少し待って次へ、またはボタンで進める
    } else {
      inputEl.focus();
    }

    function evaluateInput(text) {
      if (!text) return;
      if (checkAnswerMatch(text, item.readings)) {
        speakText(`正解、${item.answer}`);
        feedback = { type: 'correct', text: `⭕ 正解です！「${item.answer}」` };
        renderPlaying();
        setTimeout(() => {
          if (phase === 'playing' && questions[currentIdx]?.id === item.id) {
            recordAndNext(true);
          }
        }, 1100);
      } else {
        feedback = {
          type: 'retry',
          text: `「${text}」と入力されました。もう一度試すか、ヒントを見てみましょう（声で正しく言えていれば「言えた」ボタンでも進めます）。`,
        };
        renderPlaying();
      }
    }

    container.querySelector('#pic-answer-form').addEventListener('submit', (e) => {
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
          micBtn.textContent = listening ? '⏹ 停止' : '🎤 声で答える';
        }
      },
      onError: (msg) => showToast(msg),
    });

    micBtn.addEventListener('click', () => {
      if (isListening) speechCtrl.stop();
      else speechCtrl.start();
    });

    container.querySelector('#btn-hint').addEventListener('click', () => {
      if (hintLevel < 3) {
        hintLevel++;
        if (hintLevel === 3) speakText(item.answer);
        renderPlaying();
      }
    });

    const speakBtn = container.querySelector('#btn-speak-ans');
    if (speakBtn) {
      speakBtn.addEventListener('click', () => speakText(item.answer, { force: true }));
    }

    container.querySelector('#btn-self-ok').addEventListener('click', () => recordAndNext(true));
    container.querySelector('#btn-pass').addEventListener('click', () => recordAndNext(false));
  }

  function renderFinished() {
    const correctCount = results.filter((r) => r.correct).length;
    const noHintCount = results.filter((r) => r.correct && !r.usedHint).length;

    container.innerHTML = `
      <section class="card card-highlight">
        <div style="text-align:center;">
          <span class="badge badge-accent">画像トレーニング完了</span>
          <h1 style="margin:10px 0;">おつかれさまでした！</h1>
          <div style="font-size:2.6rem; font-weight:800; color:var(--primary);">
            ${correctCount} / ${results.length} 問
          </div>
          <p class="muted">うちヒントなしで正解：${noHintCount} 問</p>
        </div>

        <div style="margin:18px 0;">
          ${results
            .map(
              (r) => `
            <div class="history-item">
              <div class="history-item-top">
                <div>
                  <span style="font-size:1.3rem; margin-right:8px;">${r.item.emoji || '📷'}</span>
                  <strong>${escapeHtml(r.item.answer)}</strong>
                  ${r.usedHint ? '<span class="muted" style="font-size:0.85rem;">（ヒントあり）</span>' : ''}
                </div>
                <span class="badge ${r.correct ? '' : 'badge-accent'}">${r.correct ? 'できた' : 'また挑戦'}</span>
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <div class="btn-row" style="justify-content:center;">
          <button id="btn-pic-again" class="btn btn-primary btn-lg" type="button">↻ もう1セット挑戦する</button>
          <button id="btn-pic-history" class="btn btn-secondary" type="button">📊 記録を見る</button>
        </div>
      </section>
    `;

    container.querySelector('#btn-pic-again').addEventListener('click', startSet);
    container.querySelector('#btn-pic-history').addEventListener('click', () => navigate('history'));
  }

  render();
  return stopSpeech;
}

// アップロード画像をローカル保存しやすいサイズにリサイズ
function resizeImageToDataUrl(file, maxSize) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
