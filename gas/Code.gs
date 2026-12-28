/**
 * しまんとホロ部 おえかきBBS・文字のBBS の保存先（Google Apps Script）
 *
 * - スプレッドシートに付けたスクリプトとして動きます（拡張機能 → Apps Script）。
 * - 絵も文字も「投稿」シート1枚に入ります（ドライブは使いません）。
 * - 権限は appsscript.json で最小限に絞っています：このスプレッドシートだけ／毎日の自動処理。
 *
 * 「投稿」シートの形
 *   1行目：B1のチェック＝文字のBBSの鍵（チェックあり＝開く、なし＝閉じる）
 *   2行目：見出し（番号・日時・種類・ニックネーム・本文・非公開・大きさ・絵1〜9）
 *   3行目から：投稿
 *
 * - 絵：「非公開」にチェックが入った状態で届きます。外すとサイトに載ります。
 * - 文字：すぐ載ります。隠したいものだけ「非公開」にチェックを入れます。
 *        鍵が閉まっているあいだは書き込めません（読むことはできます）。
 *        電話番号・メールアドレス・URLのようなものは受け付けません。
 * - どちらも30日たつと、毎日1回の自動処理で消えます。
 * - 投稿者のメールアドレスやIPアドレスは、この仕組みでは受け取れないので記録しません。
 */

const KEEP_DAYS = 30;           // 何日で消すか
const MAX_IMAGE_CHARS = 400000; // 1枚の大きさの上限（だいたい300KB）
const CHUNK = 45000;            // 1つのマスに入れる文字数（上限は5万字）
const CHUNKS = 9;               // 絵を分けて入れるマスの数
const MAX_HIDDEN_PICS = 30;     // 非公開の絵がこれ以上たまったら絵の受け付けを止める
const MAX_PER_HOUR = 200;       // 1時間に受け付ける数の上限（いたずらよけ）
const MAX_NAME = 20;            // ニックネームの文字数
const MAX_TEXT = 300;           // 文字の本文の文字数
const SHEET_NAME = '投稿';
const HEAD = ['番号', '日時', '種類', 'ニックネーム', '本文', '非公開', '大きさ'];
const COL = { no: 0, date: 1, kind: 2, name: 3, text: 4, hidden: 5, size: 6 };
const FIRST_ROW = 3;            // 投稿が始まる行
const PIC = '絵', TXT = '文字';

// ---- 初めに1回だけ、エディタから実行する（前の形のシートはここで移しかえる） ----
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.getSheets()[0]; sh.setName(SHEET_NAME); }

  let rows = [];
  const a1 = String(sh.getRange(1, 1).getValue());
  if (a1 === '番号') {
    // 前の形（1行目が見出し、「承認」列あり）。念のため控えのシートを作ってから移す
    sh.copyTo(ss).setName(SHEET_NAME + '（前の形の控え）');
    const n = sh.getLastRow() - 1;
    if (n > 0) {
      const old = sh.getRange(2, 1, n, 5 + CHUNKS).getValues();
      rows = old.map(r => [r[0], r[1], PIC, r[2], '', r[3] !== true, r[4]].concat(r.slice(5, 5 + CHUNKS)));
    }
    sh.clear();
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
    sh.showColumns(1, sh.getMaxColumns());
  }

  sh.getRange('A1').setValue('文字のBBSの鍵（チェックで開く）→');
  if (sh.getRange('B1').getDataValidation() === null) sh.getRange('B1').insertCheckboxes().setValue(false);
  const head = HEAD.slice();
  for (let i = 1; i <= CHUNKS; i++) head.push('絵' + i);
  sh.getRange(2, 1, 1, head.length).setValues([head]);
  sh.setFrozenRows(2);
  sh.setColumnWidth(5, 360);
  sh.hideColumns(HEAD.length + 1, CHUNKS);

  if (rows.length) {
    sh.getRange(FIRST_ROW, 1, rows.length, head.length).setValues(rows);
    sh.getRange(FIRST_ROW, COL.hidden + 1, rows.length, 1).insertCheckboxes();
  }

  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'cleanup')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cleanup').timeBased().everyDays(1).atHour(4).create();
  Logger.log('準備ができました。移した投稿：' + rows.length + '件');
}

function sheet_() { return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }
function cutoff_() { return new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000); }
function isOpen_(sh) { return sh.getRange('B1').getValue() === true; }
// 番号〜大きさだけを読む（絵は読まない）
function meta_(sh) {
  const n = sh.getLastRow() - FIRST_ROW + 1;
  if (n < 1) return [];
  return sh.getRange(FIRST_ROW, 1, n, HEAD.length).getValues();
}
function visible_(r, limit) { return r[COL.hidden] !== true && r[COL.date] instanceof Date && r[COL.date] > limit; }

// ---- 一覧を返す ----
function doGet(e) {
  const sh = sheet_();
  const rows = meta_(sh).map((r, i) => ({ r: r, row: i + FIRST_ROW }));
  const limit = cutoff_();
  if (e && e.parameter && e.parameter.mode === 'bbs') {
    const posts = rows
      .filter(x => x.r[COL.kind] === TXT && visible_(x.r, limit))
      .sort((a, b) => b.r[COL.date] - a.r[COL.date])
      .slice(0, 100)
      .map(x => ({ no: x.r[COL.no], name: String(x.r[COL.name]), text: String(x.r[COL.text]), date: x.r[COL.date].toISOString() }));
    return json_({ ok: true, open: isOpen_(sh), posts: posts });
  }
  const posts = rows
    .filter(x => x.r[COL.kind] === PIC && visible_(x.r, limit))
    .sort((a, b) => b.r[COL.date] - a.r[COL.date])
    .slice(0, 30)
    .map(x => {
      const img = sh.getRange(x.row, HEAD.length + 1, 1, CHUNKS).getValues()[0].join('');
      return { no: x.r[COL.no], name: String(x.r[COL.name]), date: x.r[COL.date].toISOString(), img: img };
    })
    .filter(p => p.img.indexOf('data:image/png;base64,') === 0);
  return json_({ ok: true, posts: posts });
}

// 全角の英数字・記号を半角にそろえてから調べる
function hankaku_(t) {
  return t.replace(/[０-９Ａ-Ｚａ-ｚ＠．：／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/ー/g, '-');
}
function contact_(t) {
  const h = hankaku_(t);
  return /\d[\d\-\s()]{8,}\d/.test(h) ||                                             // 電話番号っぽい
    /[^\s@]+@[^\s@]+\.[^\s@]+/.test(h) ||                                            // メールっぽい
    /(https?:|www\.|[a-z0-9-]+\.(com|jp|net|org|io|me|ly|gg|co|tv|xyz)\b)/i.test(h); // URLっぽい
}

// ---- 投稿を受け付ける ----
function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad' }); }
  if (data.website) return json_({ ok: true }); // 機械による投稿よけ（人には見えない欄）
  const isText = data.mode === 'bbs';

  const name = String(data.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
  if (!name) return json_({ ok: false, error: isText ? 'empty' : 'name' });
  let text = '', img = '';
  if (isText) {
    text = String(data.text || '').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim().slice(0, MAX_TEXT);
    if (!text) return json_({ ok: false, error: 'empty' });
    if (contact_(name + ' ' + text)) return json_({ ok: false, error: 'contact' });
  } else {
    img = String(data.img || '');
    if (img.indexOf('data:image/png;base64,') !== 0 || img.length > MAX_IMAGE_CHARS || !/^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(img)) {
      return json_({ ok: false, error: 'image' });
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    if (isText && !isOpen_(sh)) return json_({ ok: false, error: 'closed' });
    const rows = meta_(sh);
    const hour = Date.now() - 60 * 60 * 1000;
    if (rows.filter(r => r[COL.date] instanceof Date && r[COL.date].getTime() > hour).length >= MAX_PER_HOUR) {
      return json_({ ok: false, error: 'full' });
    }
    if (!isText && rows.filter(r => r[COL.kind] === PIC && r[COL.hidden] === true).length >= MAX_HIDDEN_PICS) {
      return json_({ ok: false, error: 'full' });
    }
    const no = rows.reduce((m, r) => Math.max(m, Number(r[COL.no]) || 0), 0) + 1;
    const parts = [];
    for (let i = 0; i < CHUNKS; i++) parts.push(img.slice(i * CHUNK, (i + 1) * CHUNK));
    const row = Math.max(sh.getLastRow() + 1, FIRST_ROW);
    // ニックネーム・本文・絵は「ただの文字」として入れる（式として読まれないように）
    sh.getRange(row, COL.name + 1, 1, 2).setNumberFormat('@');
    sh.getRange(row, HEAD.length + 1, 1, CHUNKS).setNumberFormat('@');
    sh.getRange(row, 1, 1, HEAD.length + CHUNKS).setValues([[no, new Date(), isText ? TXT : PIC, name, text, !isText, img.length].concat(parts)]);
    sh.getRange(row, COL.hidden + 1).insertCheckboxes();
    if (!isText) sh.getRange(row, COL.hidden + 1).setValue(true);
    return json_({ ok: true, no: no });
  } finally {
    lock.releaseLock();
  }
}

// ---- 30日たった投稿を消す（毎日自動） ----
function cleanup() {
  const sh = sheet_();
  const rows = meta_(sh);
  const limit = cutoff_();
  for (let i = rows.length - 1; i >= 0; i--) {
    const d = rows[i][COL.date];
    if (!(d instanceof Date) || d <= limit) sh.deleteRow(i + FIRST_ROW);
  }
}
