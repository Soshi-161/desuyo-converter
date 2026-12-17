const DEFAULTS = {
  enabled: true,
  plainMode: true,
  convertNe: true,
  apologyMode: true,
  disabledSites: [],
};
const TOGGLE_KEYS = ['enabled', 'plainMode', 'convertNe', 'apologyMode'];

const PREVIEW_TEXT = '本番が落ちた。至急確認します！';

const $ = (id) => document.getElementById(id);
$("version").textContent = ` v${chrome.runtime.getManifest().version}`;
// 現在のタブの状態
let host = null;        // ホスト名（わからなければ null）
let injected = false;   // content.js がこのタブで動いているか
let internal = false;   // chrome:// などのブラウザ内部ページか
let injectedNow = false; // 自動では動いておらず、ポップアップを開いたときに注入した
let injectError = null; // 注入に失敗したときの Chrome のエラーメッセージ

function siteEnabled(s) {
  return host !== null && !s.disabledSites.includes(host);
}

function siteNote(s) {
  if (internal) return 'ブラウザの内部ページでは動作しません';
  if (injectError) return `このサイトでは動作できません（${injectError}）`;
  if (injectedNow) return '今回のみ有効化しました。自動で動かすには拡張機能の「サイトへのアクセス」を「すべてのサイト」にしてください';
  if (host === null) return 'ページを再読み込みしてから開き直してください';
  if (!injected) return siteEnabled(s) ? 'ページを再読み込みすると変換が始まります' : 'このサイトでは変換しない';
  return siteEnabled(s) ? 'このサイトで変換する' : 'このサイトでは変換しない';
}

function render(s) {
  const active = s.enabled && siteEnabled(s);
  $('sheet').classList.toggle('on', s.enabled);
  $('statusText').textContent = !s.enabled ? '停止中'
    : internal || injectError ? 'このページでは動作しません'
    : host === null || (active && !injected) ? '再読み込みが必要です'
    : active ? '変換中'
    : 'このサイトでは停止中';

  $('siteEnabled').checked = siteEnabled(s);
  $('siteEnabled').disabled = host === null;
  $('siteHost').textContent = host || 'このページ';
  $('siteNote').textContent = siteNote(s);

  // 現在の設定で変換した結果をプレビュー（Yo! を太字に）
  const out = s.enabled ? DesuyoConverter.convertText(PREVIEW_TEXT, s) : PREVIEW_TEXT;
  const preview = $('preview');
  preview.textContent = '';
  out.split(/(Yo!)/).forEach((part) => {
    if (part === 'Yo!') {
      const b = document.createElement('span');
      b.className = 'yo';
      b.textContent = part;
      preview.append(b);
    } else {
      preview.append(part);
    }
  });
}

/** ページ内の content.js に問い合わせる。動いていなければ null */
function ping(tabId, callback) {
  chrome.tabs.sendMessage(tabId, { type: 'desuyo:ping' }, { frameId: 0 }, (res) => {
    if (chrome.runtime.lastError || !res || !res.host) return callback(null);
    callback(res);
  });
}

/**
 * タブの状態を調べる。
 *   1. タブの URL を読む（activeTab 権限で読める）
 *   2. ページ内の content.js に問い合わせる
 *   3. 動いていなければその場で注入する
 *      （サイトへのアクセスが「クリック時」の場合や、拡張の読み込み前から開いていたタブ）
 */
function detectTab(callback) {
  chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
    if (!tab) return callback();
    if (tab.url) {
      try {
        const url = new URL(tab.url);
        if (url.protocol === 'http:' || url.protocol === 'https:') host = url.hostname;
        else internal = true;
      } catch (_) { /* ignore */ }
    }
    if (internal) return callback();

    ping(tab.id, (res) => {
      if (res) {
        host = res.host;
        injected = true;
        return callback();
      }
      chrome.scripting.executeScript(
        { target: { tabId: tab.id }, files: ['converter.js', 'desuyo-dom.js', 'content.js'] },
        () => {
          if (chrome.runtime.lastError) {
            injectError = chrome.runtime.lastError.message;
            return callback();
          }
          ping(tab.id, (res2) => {
            if (res2) {
              host = res2.host;
              injected = true;
              injectedNow = true;
            }
            callback();
          });
        }
      );
    });
  });
}

detectTab(() => {
  chrome.storage.local.get(DEFAULTS, (s) => {
    render(s);

    // storage に保存するだけで、各タブの content.js が onChanged で反映する
    for (const key of TOGGLE_KEYS) {
      const box = $(key);
      box.checked = s[key];
      box.addEventListener('change', () => {
        s[key] = box.checked;
        chrome.storage.local.set({ [key]: box.checked });
        render(s);
      });
    }

    $('siteEnabled').addEventListener('change', (e) => {
      const set = new Set(s.disabledSites);
      if (e.target.checked) set.delete(host);
      else set.add(host);
      s.disabledSites = [...set];
      chrome.storage.local.set({ disabledSites: s.disabledSites });
      render(s);
    });
  });
});
