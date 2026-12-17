const DEFAULTS = { enabled: true, convertNe: true, apologyMode: true };
const keys = Object.keys(DEFAULTS);

chrome.storage.local.get(DEFAULTS, (s) => {
  for (const key of keys) {
    const box = document.getElementById(key);
    box.checked = s[key];
    // storage に保存するだけで、各 Slack タブの content.js が onChanged で反映する
    box.addEventListener('change', () => chrome.storage.local.set({ [key]: box.checked }));
  }
});
