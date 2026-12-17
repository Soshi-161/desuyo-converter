/**
 * DesuyoConverter: 語尾を「Yo!」に変換する純粋関数群（DOM 非依存）
 * ブラウザでは window.DesuyoConverter、Node では module.exports として使える。
 */
(function (root) {
  'use strict';

  const YO = 'Yo!';

  // 長いパターンから順に並べる（正規表現の選択は左から評価されるため）
  const ENDING_POLITE = 'ませんでした|ました|ません|ます|でした|です';

  // だ・である調（常体）。誤爆しやすいので、直前の文字を後読みで絞り込む
  //   「まだ」「ただ」の「だ」は除外
  //   動詞の終止形（〜た/〜る/〜う/〜す…）・形容詞（〜い）は、ひらがな/漢字の直後のときだけ
  const ENDING_PLAIN = [
    'であった',
    'である',
    'だった',
    'だろう',
    '(?<![まただ])だ',
    'ない',
    '(?<=[\\p{sc=Hiragana}\\p{sc=Han}])[たるうくぐすつぶむい]',
  ].join('|');

  // 常体の「〜するよ」「〜かよ」: 直前のひらがな/漢字を残して「よ」を Yo! にする
  const PLAIN_YO = '([\\p{sc=Hiragana}\\p{sc=Han}])よ';

  // 語尾の後ろで吸収するもの
  const ELONG = '[ーｰ〜~]*';
  const PUNCT = '[。｡．.！!…‥]+(?![?？])'; // 「です!?」のような疑問は対象外

  // 句読点がない場合に「ここで文が終わった」とみなす境界（肯定先読み）
  //   空白 → 文末/改行/開き括弧/絵文字/画像(￼)/:emoji:
  //   ※「」『』は文中の引用（〜で始まった「内ゲバ」）が多いので境界にしない
  const BOUNDARY =
    '(?=[ \\t\\u3000\\u00a0]*(?:$|[\\r\\n]|[（(【\\[]|\\p{Extended_Pictographic}|\\uFFFC|:[\\w+-]+:))';

  const APOLOGY_RE =
    /申し訳|すみません|すいません|失礼いたしまし|お詫び|ごめんなさい|ご迷惑(?:を)?おかけ|もうしわけ/;

  const URL_TOKEN_RE = /(?:https?:\/\/|www\.)/i;

  const regexCache = new Map();
  function getRegex(opts) {
    const key = `${!!opts.convertNe}/${!!opts.plainMode}`;
    if (!regexCache.has(key)) {
      const tail = opts.convertNe ? '(?:よね|よ|ね)?' : 'よ?';
      const endings = opts.plainMode ? `${ENDING_POLITE}|${ENDING_PLAIN}` : ENDING_POLITE;
      // グループ1: 語尾パターン / グループ2: 「〜よ」の直前の文字（常体モードのみ）
      const head = opts.plainMode
        ? `(?:(${endings})${tail}|${PLAIN_YO})`
        : `(${endings})${tail}`;
      const src = `${head}${ELONG}(?:${PUNCT}|${BOUNDARY})`;
      regexCache.set(key, new RegExp(src, 'gmu'));
    }
    return regexCache.get(key);
  }

  /** マッチ位置が URL っぽいトークン（空白区切り）の中かどうか */
  function isInsideUrl(str, index) {
    let s = index;
    while (s > 0 && !/\s/.test(str[s - 1])) s--;
    return URL_TOKEN_RE.test(str.slice(s, index + 1));
  }

  /**
   * text を変換する。context は「このテキストの直後に続く文字列」（次のテキストノード等）。
   * DOM 上でテキストノードが分割されていても文末判定できるようにするためのもの。
   * @returns {{ text: string, consumedNext: number }}
   *   consumedNext: context 側の先頭から吸収すべき文字数（例: 次ノード先頭の「。」）
   */
  function convert(text, opts = {}, context = '') {
    const re = getRegex(opts);
    const combined = text + context;
    let out = '';
    let last = 0;
    let consumedNext = 0;

    for (const m of combined.matchAll(re)) {
      const start = m.index;
      const keep = m[1] !== undefined ? m[1] : m[2];
      if (start >= text.length) break;
      if (start + keep.length > text.length) break; // 語尾自体がノードを跨ぐ場合は諦める
      if (isInsideUrl(combined, start)) continue;

      let end = start + m[0].length;
      if (end > text.length) {
        consumedNext = end - text.length;
        end = text.length;
      }
      out += text.slice(last, start) + keep + YO;
      last = end;
    }
    out += text.slice(last);
    return { text: out, consumedNext };
  }

  /** 単純な文字列変換（テスト・記事用） */
  function convertText(text, opts = {}) {
    return convert(text, opts).text;
  }

  function detectApology(text) {
    return APOLOGY_RE.test(text);
  }

  const api = { convert, convertText, detectApology, YO };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DesuyoConverter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
