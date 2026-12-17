/**
 * DesuyoDom: Slack の DOM を監視し、テキストノードだけを安全に書き換える。
 *   - innerHTML は触らない（React のツリーを壊さない）
 *   - 元の文字列は WeakMap に退避し、OFF で即座に書き戻す
 */
(function (root) {
  'use strict';

  const C = root.DesuyoConverter;

  // Slack のメッセージ本文。CSS クラスより安定している data-qa 属性をフックにする
  const MESSAGE_SELECTOR = '[data-qa="message-text"]';

  // この中のテキストは変換しない
  const EXCLUDE_SELECTOR = [
    'a',
    'code',
    'pre',
    '.c-mrkdwn__code',
    '.c-mrkdwn__pre',
    '[data-qa="mention"]',
    '.c-member_slug',
    '.c-channel_entity',
    '[contenteditable="true"]',
    'textarea',
    'input',
  ].join(',');

  const BLOCK_TAGS = new Set([
    'DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'BR', 'TABLE', 'TR', 'TD',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
  ]);

  const APOLOGY_ATTR = 'data-desuyo-apology';
  const DONE_ATTR = 'data-desuyo';

  /** Text ノード -> { original, converted } */
  let store = new WeakMap();
  let settings = { enabled: false, convertNe: true, apologyMode: true };
  let observer = null;

  // ---------- 1 メッセージの処理 ----------

  /** メッセージ内を文書順に走査し、テキストノードと区切り（改行・画像）を列挙 */
  function collectItems(message) {
    const items = [];
    const walker = document.createTreeWalker(
      message,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT
    );
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeType === Node.TEXT_NODE) {
        const ex = n.parentElement && n.parentElement.closest(EXCLUDE_SELECTOR);
        const excluded = !!ex && message.contains(ex);
        items.push({ node: n, excluded, base: baseText(n) });
      } else if (BLOCK_TAGS.has(n.tagName)) {
        items.push({ brk: '\n' });
      } else if (n.tagName === 'IMG') {
        items.push({ brk: '￼' }); // カスタム絵文字など
      }
    }
    return items;
  }

  /** 変換前の文字列。React が中身を差し替えていたらそれを新しい原文とみなす */
  function baseText(node) {
    const entry = store.get(node);
    if (entry && node.nodeValue === entry.converted) return entry.original;
    return node.nodeValue;
  }

  function contextAfter(items, i, maxLen = 12) {
    let ctx = '';
    for (let j = i + 1; j < items.length && ctx.length < maxLen; j++) {
      ctx += items[j].brk !== undefined ? items[j].brk : items[j].base;
    }
    return ctx;
  }

  function processMessage(message) {
    const items = collectItems(message);
    const results = items.map((it) => (it.node ? it.base : null));

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.node || it.excluded) continue;

      const { text, consumedNext } = C.convert(results[i], settings, contextAfter(items, i));
      results[i] = text;

      // 「確認<b>します</b>。」の「。」のように、次ノード先頭の記号を吸収
      let rest = consumedNext;
      for (let j = i + 1; rest > 0 && j < items.length; j++) {
        if (items[j].brk !== undefined) { rest -= items[j].brk.length; continue; }
        if (items[j].excluded) break;
        const take = Math.min(rest, results[j].length);
        results[j] = results[j].slice(take);
        items[j].base = results[j]; // 後続の context 計算用
        rest -= take;
      }
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.node) continue;
      const original = baseText(it.node);
      const next = results[i];
      if (it.node.nodeValue !== next) it.node.nodeValue = next;
      if (next !== original) store.set(it.node, { original, converted: next });
      else store.delete(it.node);
    }

    if (settings.apologyMode) {
      const full = items.filter((it) => it.node).map((it) => baseText(it.node)).join('');
      if (C.detectApology(full)) message.setAttribute(APOLOGY_ATTR, '');
      else message.removeAttribute(APOLOGY_ATTR);
    } else {
      message.removeAttribute(APOLOGY_ATTR);
    }
    message.setAttribute(DONE_ATTR, '');
  }

  function restoreMessage(message) {
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const entry = store.get(n);
      if (entry && n.nodeValue === entry.converted) n.nodeValue = entry.original;
      store.delete(n);
    }
    message.removeAttribute(APOLOGY_ATTR);
    message.removeAttribute(DONE_ATTR);
  }

  // ---------- 監視 ----------

  function onMutations(mutations) {
    const targets = new Set();
    for (const m of mutations) {
      const el = m.target.nodeType === Node.TEXT_NODE ? m.target.parentElement : m.target;
      const msg = el && el.closest && el.closest(MESSAGE_SELECTOR);
      if (msg) targets.add(msg);
      for (const added of m.addedNodes) {
        if (added.nodeType !== Node.ELEMENT_NODE) continue;
        if (added.matches(MESSAGE_SELECTOR)) targets.add(added);
        added.querySelectorAll(MESSAGE_SELECTOR).forEach((x) => targets.add(x));
      }
    }
    targets.forEach(processMessage);
    // 自分自身の書き換えで発生したレコードは捨てる（無限ループ防止）
    observer.takeRecords();
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stopObserver() {
    if (!observer) return;
    observer.disconnect();
    observer = null;
  }

  // ---------- 演出用 CSS（DOM を足さず ::after で表示） ----------

  function injectStyle() {
    if (document.getElementById('desuyo-style')) return;
    const style = document.createElement('style');
    style.id = 'desuyo-style';
    style.textContent = `
      [${APOLOGY_ATTR}]::after {
        content: "あ〜いとぅいまて〜ん！";
        display: inline-block;
        margin-left: 6px;
        padding: 0 6px;
        border-radius: 4px;
        font-size: 11px;
        font-weight: bold;
        color: #fff;
        background: linear-gradient(90deg, #ff6ec4, #7873f5);
      }`;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- 公開 API ----------

  /** 設定を反映する。ON/OFF やオプション変更時に何度呼んでもよい */
  function apply(next) {
    settings = Object.assign({}, settings, next);
    if (observer) observer.takeRecords();

    if (!settings.enabled) {
      stopObserver();
      document.querySelectorAll(`[${DONE_ATTR}]`).forEach(restoreMessage);
      return;
    }
    injectStyle();
    document.querySelectorAll(MESSAGE_SELECTOR).forEach(processMessage);
    startObserver();
    observer.takeRecords();
  }

  root.DesuyoDom = { apply, MESSAGE_SELECTOR };
})(typeof globalThis !== 'undefined' ? globalThis : this);
