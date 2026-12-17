// 各ページで動くエントリポイント。設定を読み込み、変更を即時反映する。
// ポップアップから後から注入されることもあるので、二重に動かないようにガードする。
(() => {
  if (window.__desuyoContentLoaded) return;
  window.__desuyoContentLoaded = true;

  const DEFAULTS = {
    enabled: true,
    plainMode: true,
    convertNe: true,
    apologyMode: true,
    disabledSites: [], // 変換しないサイトのホスト名
  };

  /** iframe 内でも「タブのサイト」で ON/OFF を判定するため、最上位のホスト名を使う */
  function topHostname() {
    try {
      const ancestors = location.ancestorOrigins;
      if (ancestors && ancestors.length) return new URL(ancestors[ancestors.length - 1]).hostname;
    } catch (_) { /* ignore */ }
    return location.hostname;
  }

  const host = topHostname();

  function load() {
    chrome.storage.local.get(DEFAULTS, (s) => {
      DesuyoDom.apply(Object.assign({}, s, {
        enabled: s.enabled && !s.disabledSites.includes(host),
      }));
    });
  }

  load();
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') load();
  });

  // ポップアップからの問い合わせ: このタブのサイトを返す
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'desuyo:ping' && window === window.top) sendResponse({ host });
  });
})();
