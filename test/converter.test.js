// 実行: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { convertText, convert, detectApology } = require('../converter.js');

const opts = { convertNe: true };

const shouldConvert = [
  ['承知しました。', '承知しましたYo!'],
  ['それで大丈夫ですよー！', 'それで大丈夫ですYo!'],
  ['まだ確認できていません。', 'まだ確認できていませんYo!'],
  ['本番環境が落ちています…', '本番環境が落ちていますYo!'],
  ['本番環境が落ちています...', '本番環境が落ちていますYo!'],
  ['ありがとうございます🙏', 'ありがとうございますYo!🙏'],
  ['ありがとうございます :bow:', 'ありがとうございますYo! :bow:'],
  ['承知しました（取り急ぎ）', '承知しましたYo!（取り急ぎ）'],
  ['お疲れ様です。\n修正しました。', 'お疲れ様ですYo!\n修正しましたYo!'],
  ['お疲れ様です。修正しました。', 'お疲れ様ですYo!修正しましたYo!'],
  ['確認しましたが、問題ないです。', '確認しましたが、問題ないですYo!'],
  ['いい感じですね〜', 'いい感じですYo!'],
  ['問題ありませんでした。', '問題ありませんでしたYo!'],
  ['了解です  ', '了解ですYo!  '],
  ['恐縮ですが、よろしくお願いします', '恐縮ですが、よろしくお願いしますYo!'],
];

const shouldNotConvert = [
  'こちらは対応済みですか？',
  '問題ないですよね?',
  '一応確認しましたけど',
  'https://example.com/desu',
  '承知しましたYo!',
  'それ本当です!?',
  '恐縮ですが、よろしくお願い',
];

for (const [input, expected] of shouldConvert) {
  test(`変換する: ${JSON.stringify(input)}`, () => {
    assert.equal(convertText(input, opts), expected);
  });
}

for (const input of shouldNotConvert) {
  test(`変換しない: ${JSON.stringify(input)}`, () => {
    assert.equal(convertText(input, opts), input);
  });
}

test('冪等性: 2回かけても結果が変わらない', () => {
  for (const [input] of shouldConvert) {
    const once = convertText(input, opts);
    assert.equal(convertText(once, opts), once);
  }
});

test('convertNe=false なら「ですね」は変換しない', () => {
  assert.equal(convertText('いい感じですね。', { convertNe: false }), 'いい感じですね。');
  assert.equal(convertText('大丈夫ですよ。', { convertNe: false }), '大丈夫ですYo!');
});

test('ノード分割: 次ノード先頭の「。」を吸収する', () => {
  assert.deepEqual(convert('します', opts, '。'), { text: 'しますYo!', consumedNext: 1 });
  assert.deepEqual(convert('しました', opts, 'が、'), { text: 'しました', consumedNext: 0 });
});

// ---------- だ・である調（plainMode） ----------
const plain = { convertNe: true, plainMode: true };

const plainConvert = [
  ['これはバグだ。', 'これはバグだYo!'],
  ['原因はキャッシュである。', '原因はキャッシュであるYo!'],
  ['想定外の挙動だった…', '想定外の挙動だったYo!'],
  ['DBに繋がらない。', 'DBに繋がらないYo!'],
  ['本番が落ちた！', '本番が落ちたYo!'],
  ['今からロールバックする。', '今からロールバックするYo!'],
  ['俺がやるよ！', '俺がやるYo!'],
  ['大丈夫だよー', '大丈夫だYo!'],
  ['マジかよ', 'マジかYo!'],
  ['それは問題ではない。', 'それは問題ではないYo!'],
  ['たぶん大丈夫だろう。', 'たぶん大丈夫だろうYo!'],
  ['原因はメモリリークだ🔥', '原因はメモリリークだYo!🔥'],
  ['修正した。\nデプロイする。', '修正したYo!\nデプロイするYo!'],
  ['直近のデプロイが怪しい。', '直近のデプロイが怪しいYo!'],
  ['今夜中に直す。', '今夜中に直すYo!'],
  ['WebPに変換しよう。', 'WebPに変換しようYo!'],
  ['会議に間に合う！', '会議に間に合うYo!'],
  ['原因はキャッシュだが、再現しない', '原因はキャッシュだが、再現しないYo!'],
  ['承知しました。', '承知しましたYo!'], // 丁寧語も引き続き変換
];

const plainNotConvert = [
  'まだ。',
  'ただ。',
  'これはバグだ？',
  'これで大丈夫だよね?',
  'まだ直らないの？',
  '原因はキャッシュだが、再現条件が不明',
  '落ちたけど',
  'ブルー。',
  'よろしく頼むわ',
  'これはバグだYo!',
  '共和党で始まった「内ゲバ」', // 文中の引用は文末ではない
];

for (const [input, expected] of plainConvert) {
  test(`常体 変換する: ${JSON.stringify(input)}`, () => {
    assert.equal(convertText(input, plain), expected);
    assert.equal(convertText(expected, plain), expected); // 冪等性
  });
}

for (const input of plainNotConvert) {
  test(`常体 変換しない: ${JSON.stringify(input)}`, () => {
    assert.equal(convertText(input, plain), input);
  });
}

test('plainMode=false なら常体は変換しない', () => {
  assert.equal(convertText('これはバグだ。', opts), 'これはバグだ。');
  assert.equal(convertText('俺がやるよ！', opts), '俺がやるよ！');
});

test('謝罪検知', () => {
  assert.equal(detectApology('ご迷惑をおかけして申し訳ありません'), true);
  assert.equal(detectApology('承知しました'), false);
});
