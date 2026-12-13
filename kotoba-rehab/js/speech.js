// 音声認識・音声読み上げ・日本語テキスト正規化ユーティリティ

import { getSettings } from './storage.js';

/**
 * カタカナをひらがなに変換し、記号・空白を除去して比較しやすくする
 */
export function normalizeText(str) {
  if (!str) return '';
  return str
    .trim()
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xfee0))
    .replace(/[\u30a1-\u30f6]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0x60))
    .replace(/[ー－―‐]/g, 'ー')
    .replace(/[\s　、。,.!！?？「」『』（）()]/g, '')
    .toLowerCase();
}

/**
 * ユーザーの回答が正解リストのいずれかと一致するか判定
 */
export function checkAnswerMatch(input, validReadings) {
  const normInput = normalizeText(input);
  if (!normInput) return false;
  return validReadings.some((r) => {
    const normTarget = normalizeText(r);
    return normInput === normTarget || normInput.includes(normTarget);
  });
}

/**
 * 音声読み上げ（Web Speech API）
 * @param {string} text 読み上げる文章
 * @param {object} [options]
 * @param {number} [options.rate=0.9] 読み上げ速度
 * @param {boolean} [options.force=false] true の場合は自動音声OFF設定でも再生する（明示ボタン押下時用）
 */
export function speakText(text, options = {}) {
  const { rate = 0.9, force = false } = typeof options === 'number' ? { rate: options } : options;
  if (!force && !getSettings().autoSpeak) return false;
  if (!('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ja-JP';
    utter.rate = rate;
    utter.pitch = 1.0;
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

/**
 * ブラウザが音声認識に対応しているか
 */
export function isSpeechRecognitionSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * 音声認識コントローラを生成する
 * @param {object} options
 * @param {boolean} options.continuous - 連続認識するか（お題トレーニングは true、1問1答は false）
 * @param {function} options.onResult - 確定テキスト受信コールバック (finalText, interimText)
 * @param {function} options.onStateChange - 状態変化 (isListening)
 * @param {function} options.onError - エラー通知 (message)
 */
export function createSpeechController({ continuous = false, onResult, onStateChange, onError }) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    return {
      supported: false,
      isListening: () => false,
      start: () => onError?.('お使いのブラウザは音声入力に対応していません。Chrome または Edge のご利用をおすすめします。'),
      stop: () => {},
    };
  }

  let recognition = null;
  let listening = false;
  let manualStop = false;

  function initInstance() {
    const rec = new SpeechRecognition();
    rec.lang = 'ja-JP';
    rec.continuous = continuous;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      listening = true;
      onStateChange?.(true);
    };

    rec.onresult = (event) => {
      let finalTranscript = '';
      let interimTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }
      onResult?.(finalTranscript.trim(), interimTranscript.trim());
    };

    rec.onerror = (event) => {
      if (event.error === 'no-speech') {
        return; // 無音はエラー扱いしない
      }
      if (event.error === 'aborted') {
        return;
      }
      const messages = {
        'not-allowed': 'マイクの使用が許可されていません。ブラウザのアドレスバーからマイクを許可してください。',
        'audio-capture': 'マイクが見つかりませんでした。PCにマイクが接続されているかご確認ください。',
        'network': '音声認識の通信エラーが発生しました。インターネット接続をご確認ください。',
      };
      onError?.(messages[event.error] || `音声入力でエラーが発生しました（${event.error}）`);
      listening = false;
      manualStop = true;
      onStateChange?.(false);
    };

    rec.onend = () => {
      // 連続モードで手動停止でない場合は自動再開
      if (continuous && !manualStop && listening) {
        try {
          rec.start();
          return;
        } catch {
          // 再開失敗時は停止扱い
        }
      }
      listening = false;
      onStateChange?.(false);
    };

    return rec;
  }

  return {
    supported: true,
    isListening: () => listening,
    start() {
      if (listening) return;
      manualStop = false;
      recognition = initInstance();
      try {
        recognition.start();
      } catch {
        onError?.('音声入力を開始できませんでした。もう一度お試しください。');
      }
    },
    stop() {
      manualStop = true;
      listening = false;
      if (recognition) {
        try {
          recognition.stop();
        } catch {
          // ignore
        }
      }
      onStateChange?.(false);
    },
  };
}
