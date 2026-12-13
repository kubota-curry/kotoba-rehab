// ホーム画面

import { getDailyRecommendedTopic, getStats, getRecords, formatDateTimeJP } from '../storage.js';
import { speakText } from '../speech.js';

export function renderHome(container, { navigate }) {
  const todayTopic = getDailyRecommendedTopic();
  const stats = getStats();
  const recentRecords = getRecords().slice(0, 3);

  container.innerHTML = `
    <section class="card card-highlight">
      <div class="hero-topic">
        <div>
          <span class="badge">今日のおすすめお題（自動提案）</span>
          <h1 class="hero-topic-title">「${escapeHtml(todayTopic.title)}」</h1>
          <p id="daily-topic-hint" class="hint-box" style="display:none; margin: 8px 0 14px; text-align:left;">
            ${escapeHtml(todayTopic.hint)}
          </p>
          <div class="btn-row" style="margin-top: 12px;">
            <button id="start-daily-topic" class="btn btn-primary btn-lg" type="button">
              ▶ このお題で1分チャレンジを始める
            </button>
            <button id="speak-daily-topic" class="btn btn-secondary" type="button">
              🔊 お題を聞く
            </button>
            <button id="toggle-daily-hint" class="btn btn-secondary" type="button">
              💡 例を見る
            </button>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <h2 class="section-title">📊 これまでのあゆみ</h2>
      <div class="grid-4">
        <div class="stat-box">
          <div class="stat-value">${stats.todayCount}回</div>
          <div class="stat-label">今日の取り組み</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.streak}日</div>
          <div class="stat-label">連続日数</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.avgTopicWords}個</div>
          <div class="stat-label">お題の平均回答数</div>
        </div>
        <div class="stat-box">
          <div class="stat-value">${stats.bestTopicWords}個</div>
          <div class="stat-label">お題の最高記録</div>
        </div>
      </div>
    </section>

    <section style="margin-bottom: 24px;">
      <h2 class="section-title">🎯 トレーニングを選ぶ</h2>
      <div class="grid-3">
        <div class="card menu-card" data-go="topic" tabindex="0" role="button">
          <div>
            <div class="menu-icon">💬</div>
            <h3>お題に答える</h3>
            <p>毎日のお題を自動提案。1分タイマー付きで、音声でも文字でもテンポよく入力できます。</p>
          </div>
          <span class="btn btn-primary" style="width: 100%;">はじめる</span>
        </div>

        <div class="card menu-card" data-go="picture" tabindex="0" role="button">
          <div>
            <div class="menu-icon">🖼️</div>
            <h3>画像を見て答える</h3>
            <p>表示されたイラストや写真の名前を答えます。段階的なヒントや自分の写真追加もできます。</p>
          </div>
          <span class="btn btn-outline" style="width: 100%;">はじめる</span>
        </div>

        <div class="card menu-card" data-go="kanji" tabindex="0" role="button">
          <div>
            <div class="menu-icon">✍️</div>
            <h3>漢字を読む</h3>
            <p>日常でよく使う漢字を声に出したり入力して読みます。初級〜上級まで選べます。</p>
          </div>
          <span class="btn btn-outline" style="width: 100%;">はじめる</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
        <h2 class="section-title" style="margin:0;">📝 最近の記録</h2>
        <button id="go-history" class="btn btn-secondary btn-sm" type="button">すべての記録を見る →</button>
      </div>
      ${
        recentRecords.length === 0
          ? '<p class="muted" style="margin:0;">まだ記録がありません。まずは「今日のおすすめお題」から始めてみましょう！</p>'
          : recentRecords
              .map((r) => {
                const badge =
                  r.type === 'topic'
                    ? '<span class="badge">お題</span>'
                    : r.type === 'picture'
                    ? '<span class="badge badge-accent">画像</span>'
                    : '<span class="badge badge-info">漢字</span>';
                const label =
                  r.type === 'topic'
                    ? `「${escapeHtml(r.topicTitle)}」 — <strong>${r.wordCount}個</strong>`
                    : r.type === 'picture'
                    ? `画像を見て答える — <strong>${r.correctCount}/${r.totalCount}問</strong>`
                    : `漢字を読む（${escapeHtml(r.levelLabel || 'すべて')}） — <strong>${r.correctCount}/${r.totalCount}問</strong>`;
                return `
                  <div class="history-item">
                    <div class="history-item-top">
                      <div>${badge} <span style="margin-left:6px;">${label}</span></div>
                      <span class="muted" style="font-size:0.88rem;">${formatDateTimeJP(r.createdAt)}</span>
                    </div>
                  </div>
                `;
              })
              .join('')
      }
    </section>
  `;

  container.querySelector('#start-daily-topic').addEventListener('click', () => {
    navigate('topic', { topicId: todayTopic.id, autoStart: true });
  });

  container.querySelector('#speak-daily-topic').addEventListener('click', () => {
    speakText(`今日のお題は、${todayTopic.title}、です。`, { force: true });
  });

  const hintEl = container.querySelector('#daily-topic-hint');
  const toggleHintBtn = container.querySelector('#toggle-daily-hint');
  toggleHintBtn.addEventListener('click', () => {
    const isHidden = hintEl.style.display === 'none';
    hintEl.style.display = isHidden ? 'block' : 'none';
    toggleHintBtn.textContent = isHidden ? '💡 例を隠す' : '💡 例を見る';
  });

  container.querySelector('#go-history').addEventListener('click', () => {
    navigate('history');
  });

  container.querySelectorAll('[data-go]').forEach((card) => {
    card.addEventListener('click', () => navigate(card.dataset.go));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        navigate(card.dataset.go);
      }
    });
  });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
