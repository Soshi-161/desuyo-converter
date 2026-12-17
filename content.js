// Slack タブで動くエントリポイント。設定を読み込み、変更を即時反映する。
const DEFAULTS = { enabled: true, convertNe: true, apologyMode: true };

function load() {
  chrome.storage.local.get(DEFAULTS, (s) => DesuyoDom.apply(s));
}

load();
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'local') load();
});
