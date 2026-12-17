// 実行: node --test test/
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

test('謝罪検知', () => {
  assert.equal(detectApology('ご迷惑をおかけして申し訳ありません'), true);
  assert.equal(detectApology('承知しました'), false);
});
