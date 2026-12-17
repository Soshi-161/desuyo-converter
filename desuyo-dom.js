/**
 * DesuyoDom: ページの DOM を監視し、テキストノードだけを安全に書き換える。
 *   - innerHTML は触らない（React などのツリーを壊さない）
 *   - 元の文字列は WeakMap に退避し、OFF で即座に書き戻す
 *
 * 「ユニット」= 文末判定・謝罪検知をまとめて行う単位
 *   - Slack:   メッセージ本文（[data-qa="message-text"]）
 *   - その他:  テキストを直接含むブロック要素（p, li, h1, div ...）
 */
(function (root) {
  'use strict';

  if (root.DesuyoDom) return; // 後から再注入されても監視を二重に張らない

  const C = root.DesuyoConverter;

  // 中身を一切触らない要素（入力欄・エディタ・スクリプトなど）
  const SKIP_SELECTOR = [
    'script', 'style', 'noscript', 'template', 'textarea', 'select', 'option',
    'svg', 'math', 'iframe', 'canvas',
    '[contenteditable]:not([contenteditable="false"])',
    '[role="textbox"]',
    '[data-desuyo-ignore]',
  ].join(',');

  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'DD', 'DETAILS', 'DIALOG', 'DIV',
    'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3',
    'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION',
    'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TH', 'THEAD', 'TR', 'UL',
  ]);
  const BLOCK_SELECTOR = [...BLOCK_TAGS].map((t) => t.toLowerCase()).join(',');

  const JP_RE = /[぀-ヿ㐀-鿿]/;

  const ADAPTERS = {
    slack: {
      unitOfElement: (el) => el.closest('[data-qa="message-text"]'),
      stopAtBlocks: false, // メッセージ内の段落をまたいで 1 ユニット
      skip: '',
      noConvert: [
        'a', 'code', 'pre', 'kbd', 'samp', 'input',
        '.c-mrkdwn__code', '.c-mrkdwn__pre',
        '[data-qa="mention"]', '.c-member_slug', '.c-channel_entity',
      ].join(','),
    },
    generic: {
      unitOfElement: (el) => {
        const body = el.ownerDocument.body;
        if (!body || !body.contains(el)) return null;
        // サイト全体のヘッダー/フッターは除外（記事内の <header> は対象）
        const siteChrome = el.closest('header, footer');
        if (siteChrome && !siteChrome.closest('article, main')) return null;
        return el.closest(BLOCK_SELECTOR) || body;
      },
      stopAtBlocks: true, // 入れ子のブロックはそれぞれ別ユニット
      // 句読点のない短いテキスト（「もっと見る」「学ぶ」などの UI 文言）は変換しない
      minLength: 8,
      // ボタンやメニュー・ナビゲーションの文言は変えない
      skip: ',button,[role="button"],[role="menuitem"],[role="tab"],[role="option"],label,' +
        'nav,menu,[role="navigation"],[role="banner"],[role="contentinfo"]',
      noConvert: 'code,pre,kbd,samp,input',
    },
  };

  const APOLOGY_ATTR = 'data-desuyo-apology';
  const DONE_ATTR = 'data-desuyo';

  /** Text ノード -> { original, converted } */
  const store = new WeakMap();
  let settings = { enabled: false, plainMode: true, convertNe: true, apologyMode: true };
  let adapter = ADAPTERS.generic;
  let skipSelector = SKIP_SELECTOR;
  let observer = null;

  // ---------- ユニットの特定 ----------

  function unitOfElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return null;
    if (el.closest(skipSelector)) return null;
    return adapter.unitOfElement(el);
  }

  /** root 配下の日本語テキストを含むユニットを units に集める */
  function scan(rootNode, units) {
    if (rootNode.nodeType === Node.TEXT_NODE) {
      const u = unitOfElement(rootNode.parentElement);
      if (u) units.add(u);
      return;
    }
    if (rootNode.nodeType !== Node.ELEMENT_NODE) return;
    if (rootNode.closest(skipSelector)) return;
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
    let lastParent = null;
    let n;
    while ((n = walker.nextNode())) {
      if (n.parentElement === lastParent || !JP_RE.test(n.nodeValue)) continue;
      lastParent = n.parentElement;
      const u = unitOfElement(lastParent);
      if (u) units.add(u);
    }
  }

  // ---------- 1 ユニットの処理 ----------

  /** 変換前の文字列。サイト側が中身を差し替えていたらそれを新しい原文とみなす */
  function baseText(node) {
    const entry = store.get(node);
    if (entry && node.nodeValue === entry.converted) return entry.original;
    return node.nodeValue;
  }

  /** ユニット内を文書順に走査し、テキストノードと区切り（改行・画像など）を列挙 */
  function collectItems(unit) {
    const items = [];
    const visit = (parent, noConv) => {
      for (let n = parent.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === Node.TEXT_NODE) {
          items.push({ node: n, excluded: noConv, base: baseText(n) });
          continue;
        }
        if (n.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = n.tagName;
        if (tag === 'BR') { items.push({ brk: '\n' }); continue; }
        if (tag === 'IMG' || n.matches(skipSelector)) { items.push({ brk: '￼' }); continue; }
        if (BLOCK_TAGS.has(tag)) {
          items.push({ brk: '\n' });
          if (adapter.stopAtBlocks) continue; // 子ブロックは別ユニットとして処理
        }
        visit(n, noConv || n.matches(adapter.noConvert));
      }
    };
    const noConv = unit.matches(adapter.noConvert) ||
      !!(unit.parentElement && unit.parentElement.closest(adapter.noConvert));
    visit(unit, noConv);
    return items;
  }

  function contextAfter(items, i, maxLen = 12) {
    let ctx = '';
    for (let j = i + 1; j < items.length && ctx.length < maxLen; j++) {
      ctx += items[j].brk !== undefined ? items[j].brk : items[j].base;
    }
    return ctx;
  }

  function processUnit(unit) {
    if (!unit.isConnected) return;
    const items = collectItems(unit);
    const results = items.map((it) => (it.node ? it.base : null));

    // 短い UI 文言は対象外（文末記号があれば短くても変換する）
    const full = items.map((it) => (it.node ? it.base : it.brk)).join('').trim();
    const convertible = !adapter.minLength || full.length >= adapter.minLength || /[。．！!]/.test(full);

    for (let i = 0; convertible && i < items.length; i++) {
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

    let changed = false;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.node) continue;
      const original = baseText(it.node);
      const next = results[i];
      if (it.node.nodeValue !== next) it.node.nodeValue = next;
      if (next !== original) {
        store.set(it.node, { original, converted: next });
        changed = true;
      } else {
        store.delete(it.node);
      }
    }

    let apology = false;
    if (settings.apologyMode) {
      const full = items.filter((it) => it.node && !it.excluded).map((it) => baseText(it.node)).join('');
      apology = C.detectApology(full);
    }
    toggleAttr(unit, APOLOGY_ATTR, apology);
    toggleAttr(unit, DONE_ATTR, changed || apology);
  }

  function toggleAttr(el, name, on) {
    if (on && !el.hasAttribute(name)) el.setAttribute(name, '');
    else if (!on && el.hasAttribute(name)) el.removeAttribute(name);
  }

  function restoreUnit(unit) {
    const walker = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const entry = store.get(n);
      if (entry && n.nodeValue === entry.converted) n.nodeValue = entry.original;
      store.delete(n);
    }
    unit.removeAttribute(APOLOGY_ATTR);
    unit.removeAttribute(DONE_ATTR);
  }

  // ---------- 監視 ----------

  function onMutations(mutations) {
    const units = new Set();
    for (const m of mutations) {
      if (m.type === 'characterData') {
        scan(m.target, units);
        continue;
      }
      // 子の追加・削除で文脈（次のノード）が変わるので、親のユニットも再処理
      const u = unitOfElement(m.target);
      if (u) units.add(u);
      for (const added of m.addedNodes) scan(added, units);
    }
    units.forEach(processUnit);
    // 自分自身の書き換えで発生したレコードは捨てる（無限ループ防止）
    observer.takeRecords();
  }

  function startObserver() {
    if (observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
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
        padding: 0 8px;
        border-radius: 8px;
        font: 500 11px/18px "Roboto", "Noto Sans JP", sans-serif;
        letter-spacing: .5px;
        color: #ffffff;
        background: #bb1614; /* M3 primary（アイコンの赤をシードにした配色） */
        vertical-align: middle;
      }`;
    (document.head || document.documentElement).appendChild(style);
  }

  // ---------- 公開 API ----------

  function detectAdapter() {
    return location.hostname === 'app.slack.com' ? 'slack' : 'generic';
  }

  /**
   * 設定を反映する。ON/OFF やオプション変更時に何度呼んでもよい。
   * next.adapter で 'slack' | 'generic' を明示できる（省略時は URL から判定）
   */
  function apply(next) {
    settings = Object.assign({}, settings, next);
    const name = settings.adapter || detectAdapter();
    adapter = ADAPTERS[name] || ADAPTERS.generic;
    skipSelector = SKIP_SELECTOR + adapter.skip;
    if (observer) observer.takeRecords();

    if (!settings.enabled) {
      stopObserver();
      document.querySelectorAll(`[${DONE_ATTR}]`).forEach(restoreUnit);
      return;
    }
    if (!document.body) return;
    injectStyle();
    const units = new Set();
    document.querySelectorAll(`[${DONE_ATTR}]`).forEach((u) => units.add(u)); // 設定変更で戻るものも再処理
    scan(document.body, units);
    units.forEach(processUnit);
    startObserver();
    observer.takeRecords();
  }

  root.DesuyoDom = { apply };
})(typeof globalThis !== 'undefined' ? globalThis : this);
