/**
 * しまんとホロ部 おえかきBBS の保存先（Google Apps Script）
 *
 * - スプレッドシートに付けたスクリプトとして動きます（拡張機能 → Apps Script）。
 * - 一覧も絵も、このスプレッドシートの中だけに置きます（ドライブは使いません）。
 * - 権限は appsscript.json で最小限に絞っています：このスプレッドシートだけ／毎日の自動処理。
 * - 載るのは管理人が「承認」にチェックを入れた絵だけです。
 * - 30日たった行は、毎日1回の自動処理で消します。
 * - 投稿者のメールアドレスやIPアドレスは、この仕組みでは受け取れないので記録しません。
 *
 * - 文字のBBS：「設定」シートで開いているときだけ書ける（閉じているときは読むだけ）。
 *   書き込みは承認なしですぐ載り、30日で消える。電話番号・メール・URLは書けない。
 *   管理人は「BBS」シートの「非表示」にチェックを入れると1件ずつ消せる。
 *
 * 置き方は README.md を見てください。
 */

const KEEP_DAYS = 30;           // 何日で消すか
const MAX_IMAGE_CHARS = 400000; // 1枚の大きさの上限（だいたい300KB）
const CHUNK = 45000;            // 1つのマスに入れる文字数（上限は5万字）
const CHUNKS = 9;               // 絵を分けて入れるマスの数（F列〜N列）
const MAX_PENDING = 30;         // 承認待ちがこれ以上たまったら受け付けを止める
const MAX_NAME = 20;            // ニックネームの文字数
const SHEET_NAME = '投稿';
const HEAD = ['番号', '投稿日時', 'ニックネーム', '承認', '大きさ'];

// ---- 初めに1回だけ、エディタから実行する ----
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName(SHEET_NAME);
  }
  const head = HEAD.slice();
  for (let i = 1; i <= CHUNKS; i++) head.push('絵' + i);
  sh.getRange(1, 1, 1, head.length).setValues([head]);
  sh.setFrozenRows(1);
  sh.hideColumns(HEAD.length + 1, CHUNKS);
  setupBbs_(ss);
  // 毎日1回、古い投稿を消す
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'cleanup')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cleanup').timeBased().everyDays(1).atHour(4).create();
  Logger.log('準備ができました。');
}

function sheet_() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function cutoff_() {
  return new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
}
// 番号・日時・ニックネーム・承認だけを読む（絵は読まない）
function meta_(sh) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HEAD.length).getValues();
}

// ---- 一覧を返す（承認済み・30日以内だけ） ----
function doGet(e) {
  if (e && e.parameter && e.parameter.mode === 'bbs') return bbsGet_();
  const sh = sheet_();
  const rows = meta_(sh);
  const limit = cutoff_();
  const posts = rows
    .map((r, i) => ({ r: r, row: i + 2 }))
    .filter(x => x.r[3] === true && x.r[1] instanceof Date && x.r[1] > limit)
    .sort((a, b) => b.r[1] - a.r[1])
    .slice(0, 30)
    .map(x => {
      const img = sh.getRange(x.row, HEAD.length + 1, 1, CHUNKS).getValues()[0].join('');
      return { no: x.r[0], name: String(x.r[2]), date: x.r[1].toISOString(), img: img };
    })
    .filter(p => p.img.indexOf('data:image/png;base64,') === 0);
  return json_({ ok: true, posts: posts });
}

// ---- 投稿を受け付ける（承認待ちとして保存） ----
function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad' }); }
  if (data.website) return json_({ ok: true }); // 機械による投稿よけ（人には見えない欄）
  if (data.mode === 'bbs') return bbsPost_(data);

  const name = String(data.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
  const img = String(data.img || '');
  if (!name) return json_({ ok: false, error: 'name' });
  if (img.indexOf('data:image/png;base64,') !== 0 || img.length > MAX_IMAGE_CHARS || !/^data:image\/png;base64,[A-Za-z0-9+\/=]+$/.test(img)) {
    return json_({ ok: false, error: 'image' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    const rows = meta_(sh);
    const pending = rows.filter(r => r[3] !== true).length;
    if (pending >= MAX_PENDING) return json_({ ok: false, error: 'full' });

    const no = rows.reduce((m, r) => Math.max(m, Number(r[0]) || 0), 0) + 1;
    const parts = [];
    for (let i = 0; i < CHUNKS; i++) parts.push(img.slice(i * CHUNK, (i + 1) * CHUNK));
    const row = sh.getLastRow() + 1;
    // ニックネームと絵は「ただの文字」として入れる（式として読まれないように）
    sh.getRange(row, 3).setNumberFormat('@');
    sh.getRange(row, HEAD.length + 1, 1, CHUNKS).setNumberFormat('@');
    sh.getRange(row, 1, 1, HEAD.length + CHUNKS).setValues([[no, new Date(), name, false, img.length].concat(parts)]);
    sh.getRange(row, 4).insertCheckboxes();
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
    const d = rows[i][1];
    if (!(d instanceof Date) || d <= limit) sh.deleteRow(i + 2);
  }
  cleanupBbs_();
}


// ================= 文字のBBS（開いている日だけ書ける・30日で消える） =================
const BBS_SHEET = 'BBS';
const SETTING_SHEET = '設定';
const BBS_MAX_TEXT = 300;
const BBS_MAX_PER_HOUR = 200; // 1時間に受け付ける数の上限（いたずらよけ）

function setupBbs_(ss) {
  let st = ss.getSheetByName(SETTING_SHEET);
  if (!st) {
    st = ss.insertSheet(SETTING_SHEET);
    st.getRange('A1:B1').setValues([['項目', '値']]);
    st.getRange('A2').setValue('BBSの鍵を開ける（チェックで書き込めるようになる）');
    st.getRange('B2').insertCheckboxes().setValue(false);
    st.setColumnWidth(1, 340);
  }
  let bb = ss.getSheetByName(BBS_SHEET);
  if (!bb) {
    bb = ss.insertSheet(BBS_SHEET);
    bb.getRange(1, 1, 1, 5).setValues([['番号', '書いた時刻', 'ニックネーム', '本文', '非表示（チェックで消す）']]);
    bb.setFrozenRows(1);
    bb.setColumnWidth(4, 420);
  }
}

function bbsOpen_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(SETTING_SHEET)) setupBbs_(ss);
  const st = ss.getSheetByName(SETTING_SHEET);
  return !!st && st.getRange('B2').getValue() === true;
}

function bbsRows_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(BBS_SHEET)) setupBbs_(ss);
  const bb = ss.getSheetByName(BBS_SHEET);
  const n = bb.getLastRow() - 1;
  return { bb: bb, rows: n < 1 ? [] : bb.getRange(2, 1, n, 5).getValues() };
}

function bbsGet_() {
  const limit = cutoff_();
  const posts = bbsRows_().rows
    .filter(r => r[1] instanceof Date && r[1] > limit && r[4] !== true)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 100)
    .map(r => ({ no: r[0], name: String(r[2]), text: String(r[3]), date: r[1].toISOString() }));
  return json_({ ok: true, open: bbsOpen_(), posts: posts });
}

// 全角の英数字・記号を半角にそろえてから調べる
function hankaku_(t) {
  return t.replace(/[０-９Ａ-Ｚａ-ｚ＠．：／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/ー/g, '-');
}
function forbidden_(t) {
  const h = hankaku_(t);
  if (/\d[\d\-\s()]{8,}\d/.test(h)) return true;                                                  // 電話番号っぽい
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(h)) return true;                                             // メールっぽい
  if (/(https?:|www\.|[a-z0-9-]+\.(com|jp|net|org|io|me|ly|gg|co|tv|xyz)\b)/i.test(h)) return true; // URLっぽい
  return false;
}

function bbsPost_(data) {
  if (!bbsOpen_()) return json_({ ok: false, error: 'closed' });
  const name = String(data.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
  const text = String(data.text || '').replace(/[\u0000-\u0009\u000b-\u001f<>]/g, '').trim().slice(0, BBS_MAX_TEXT);
  if (!name || !text) return json_({ ok: false, error: 'empty' });
  if (forbidden_(name + ' ' + text)) return json_({ ok: false, error: 'contact' });
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const b = bbsRows_();
    const hour = Date.now() - 60 * 60 * 1000;
    if (b.rows.filter(r => r[1] instanceof Date && r[1].getTime() > hour).length >= BBS_MAX_PER_HOUR) {
      return json_({ ok: false, error: 'full' });
    }
    const no = b.rows.reduce((m, r) => Math.max(m, Number(r[0]) || 0), 0) + 1;
    const row = b.bb.getLastRow() + 1;
    b.bb.getRange(row, 3, 1, 2).setNumberFormat('@');
    b.bb.getRange(row, 1, 1, 5).setValues([[no, new Date(), name, text, false]]);
    b.bb.getRange(row, 5).insertCheckboxes();
    return json_({ ok: true, no: no });
  } finally {
    lock.releaseLock();
  }
}

// 30日たった書き込みを消す（cleanup から毎日よばれる）
function cleanupBbs_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(BBS_SHEET)) return;
  const b = bbsRows_();
  const limit = cutoff_();
  for (let i = b.rows.length - 1; i >= 0; i--) {
    const d = b.rows[i][1];
    if (!(d instanceof Date) || d <= limit) b.bb.deleteRow(i + 2);
  }
}
