// 記録・回復状況の確認画面（サマリー・グラフ・カレンダー・履歴・書き出し）

import {
  getRecords,
  getStats,
  getLocalDateStr,
  formatDateTimeJP,
  deleteRecord,
  exportRecordsCSV,
  exportBackupJSON,
  importBackupJSON,
} from '../storage.js';

export function renderHistory(container, { showToast }) {
  let filterType = 'all';
  const now = new Date();
  let calYear = now.getFullYear();
  let calMonth = now.getMonth(); // 0-indexed

  function render() {
    const records = getRecords();
    const stats = getStats();
    const topicRecords = records.filter((r) => r.type === 'topic').slice(0, 14).reverse();
    const filteredRecords = filterType === 'all' ? records : records.filter((r) => r.type === filterType);

    container.innerHTML = `
      <section class="card">
        <h1 class="section-title">📊 回復の記録・まとめ</h1>
        <div class="grid-4">
          <div class="stat-box">
            <div class="stat-value">${stats.totalDays}日</div>
            <div class="stat-label">取り組んだ日数</div>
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

      <section class="card">
        <h2 class="section-title">📈 お題トレーニングの推移（直近14回）</h2>
        ${
          topicRecords.length === 0
            ? '<p class="muted" style="margin:0;">お題トレーニングの記録が増えると、回答数の推移グラフがここに表示されます。</p>'
            : `<div class="chart-wrap">${buildTopicChartSVG(topicRecords)}</div>`
        }
      </section>

      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 class="section-title" style="margin:0;">📅 取り組みカレンダー</h2>
          <div class="btn-row">
            <button id="cal-prev" class="btn btn-secondary btn-sm" type="button">◀ 前の月</button>
            <strong>${calYear}年 ${calMonth + 1}月</strong>
            <button id="cal-next" class="btn btn-secondary btn-sm" type="button">次の月 ▶</button>
          </div>
        </div>
        ${buildCalendarHTML(calYear, calMonth, records)}
      </section>

      <section class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:14px;">
          <h2 class="section-title" style="margin:0;">📝 過去の履歴（${filteredRecords.length}件）</h2>
          <div class="btn-row">
            <button class="btn btn-sm ${filterType === 'all' ? 'btn-primary' : 'btn-secondary'}" data-filter="all" type="button">すべて</button>
            <button class="btn btn-sm ${filterType === 'topic' ? 'btn-primary' : 'btn-secondary'}" data-filter="topic" type="button">お題</button>
            <button class="btn btn-sm ${filterType === 'picture' ? 'btn-primary' : 'btn-secondary'}" data-filter="picture" type="button">画像</button>
            <button class="btn btn-sm ${filterType === 'kanji' ? 'btn-primary' : 'btn-secondary'}" data-filter="kanji" type="button">漢字</button>
          </div>
        </div>

        ${
          filteredRecords.length === 0
            ? '<p class="muted" style="margin:0;">該当する記録はまだありません。</p>'
            : filteredRecords.map(renderRecordItem).join('')
        }
      </section>

      <section class="card">
        <h2 class="section-title">💾 データの書き出し・バックアップ</h2>
        <p class="muted" style="margin-top:0;">
          記録はこの端末のブラウザに保存されています。表計算ソフトで見たり、ご家族や言語聴覚士さんに共有するためのCSV出力や、バックアップ保存ができます。
        </p>
        <div class="btn-row">
          <button id="btn-export-csv" class="btn btn-secondary" type="button">📄 CSVで書き出す（Excel対応）</button>
          <button id="btn-export-json" class="btn btn-secondary" type="button">💾 バックアップを保存（JSON）</button>
          <label class="btn btn-secondary" style="margin:0;">
            📂 バックアップから復元
            <input id="input-import-json" type="file" accept=".json,application/json" style="display:none;" />
          </label>
        </div>
      </section>
    `;

    container.querySelector('#cal-prev').addEventListener('click', () => {
      calMonth--;
      if (calMonth < 0) {
        calMonth = 11;
        calYear--;
      }
      render();
    });

    container.querySelector('#cal-next').addEventListener('click', () => {
      calMonth++;
      if (calMonth > 11) {
        calMonth = 0;
        calYear++;
      }
      render();
    });

    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterType = btn.dataset.filter;
        render();
      });
    });

    container.querySelectorAll('[data-del-record]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (confirm('この記録を削除してもよろしいですか？')) {
          deleteRecord(btn.dataset.delRecord);
          showToast('記録を削除しました');
          render();
        }
      });
    });

    container.querySelector('#btn-export-csv').addEventListener('click', () => {
      const csv = exportRecordsCSV();
      downloadFile(csv, `kotoba-record-${getLocalDateStr()}.csv`, 'text/csv;charset=utf-8');
      showToast('CSVファイルをダウンロードしました');
    });

    container.querySelector('#btn-export-json').addEventListener('click', () => {
      const json = exportBackupJSON();
      downloadFile(json, `kotoba-backup-${getLocalDateStr()}.json`, 'application/json');
      showToast('バックアップファイルを保存しました');
    });

    container.querySelector('#input-import-json').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const count = importBackupJSON(reader.result);
          showToast(`${count}件の記録を復元しました`);
          render();
        } catch (err) {
          showToast(err.message || '復元に失敗しました');
        }
      };
      reader.readAsText(file);
    });
  }

  render();
}

function renderRecordItem(r) {
  const badge =
    r.type === 'topic'
      ? '<span class="badge">お題</span>'
      : r.type === 'picture'
      ? '<span class="badge badge-accent">画像</span>'
      : '<span class="badge badge-info">漢字</span>';

  const summary =
    r.type === 'topic'
      ? `「${escapeHtml(r.topicTitle)}」 — <strong>${r.wordCount}個</strong>（${r.durationSec || 60}秒）`
      : r.type === 'picture'
      ? `画像を見て答える — <strong>${r.correctCount}/${r.totalCount}問</strong>（ヒントなし ${r.noHintCount ?? 0}問）`
      : `漢字を読む（${escapeHtml(r.levelLabel || 'すべて')}） — <strong>${r.correctCount}/${r.totalCount}問</strong>`;

  const wordsHtml =
    r.type === 'topic' && Array.isArray(r.words) && r.words.length > 0
      ? `<div style="margin-top:8px; font-size:0.9rem; color:var(--text-muted);">
          出た言葉：${r.words.map(escapeHtml).join('、')}
        </div>`
      : '';

  const memoHtml = r.memo
    ? `<div style="margin-top:6px; font-size:0.9rem; background:var(--surface-soft); padding:6px 10px; border-radius:8px;">
        メモ：${escapeHtml(r.memo)}
      </div>`
    : '';

  return `
    <div class="history-item">
      <div class="history-item-top">
        <div>${badge} <span style="margin-left:6px;">${summary}</span></div>
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="muted" style="font-size:0.88rem;">${formatDateTimeJP(r.createdAt)}</span>
          <button class="btn btn-secondary btn-sm" data-del-record="${r.id}" type="button" style="padding:4px 10px;">削除</button>
        </div>
      </div>
      ${wordsHtml}
      ${memoHtml}
    </div>
  `;
}

function buildTopicChartSVG(records) {
  const width = Math.max(560, records.length * 56);
  const height = 220;
  const padL = 42;
  const padR = 24;
  const padT = 26;
  const padB = 46;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxVal = Math.max(5, ...records.map((r) => r.wordCount || 0));
  const stepX = records.length > 1 ? plotW / (records.length - 1) : plotW / 2;

  const points = records.map((r, i) => {
    const x = records.length > 1 ? padL + i * stepX : padL + plotW / 2;
    const y = padT + plotH - ((r.wordCount || 0) / maxVal) * plotH;
    const d = new Date(r.createdAt);
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    return { x, y, val: r.wordCount || 0, label, title: r.topicTitle };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');

  return `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="お題の回答数推移グラフ">
      <!-- 横グリッド線 -->
      ${[0, 0.5, 1]
        .map((ratio) => {
          const y = padT + plotH - ratio * plotH;
          const val = Math.round(maxVal * ratio);
          return `
            <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="#e5e7eb" stroke-dasharray="4 4" />
            <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="12" fill="#52606d">${val}</text>
          `;
        })
        .join('')}

      <!-- 折れ線 -->
      ${
        points.length > 1
          ? `<polyline fill="none" stroke="#2a7b66" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="${polyline}" />`
          : ''
      }

      <!-- 各データ点 -->
      ${points
        .map(
          (p) => `
          <g>
            <circle cx="${p.x}" cy="${p.y}" r="6" fill="#2a7b66" stroke="#ffffff" stroke-width="2">
              <title>${escapeHtml(p.title)}: ${p.val}個</title>
            </circle>
            <text x="${p.x}" y="${p.y - 12}" text-anchor="middle" font-size="13" font-weight="700" fill="#1f2933">${p.val}</text>
            <text x="${p.x}" y="${height - 16}" text-anchor="middle" font-size="12" fill="#52606d">${p.label}</text>
          </g>
        `
        )
        .join('')}
    </svg>
  `;
}

function buildCalendarHTML(year, month, records) {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = getLocalDateStr();

  // 日付ごとの実施回数マップ
  const countByDate = {};
  for (const r of records) {
    countByDate[r.date] = (countByDate[r.date] || 0) + 1;
  }

  const heads = ['日', '月', '火', '水', '木', '金', '土']
    .map((w) => `<div class="cal-head">${w}</div>`)
    .join('');

  const cells = [];
  for (let i = 0; i < firstDay; i++) {
    cells.push('<div class="cal-cell empty"></div>');
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const count = countByDate[dateStr] || 0;
    const isToday = dateStr === todayStr;
    cells.push(`
      <div class="cal-cell ${count > 0 ? 'done' : ''} ${isToday ? 'today' : ''}">
        <span>${d}</span>
        ${count > 0 ? `<span class="cal-mark">🌱 ${count}回</span>` : ''}
      </div>
    `);
  }

  return `<div class="calendar-grid">${heads}${cells.join('')}</div>`;
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
