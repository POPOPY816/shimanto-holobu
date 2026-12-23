/**
 * しまんとホロ部 おえかきBBS の保存先（Google Apps Script）
 *
 * - 絵は Google ドライブのフォルダ、一覧はスプレッドシートに置きます。
 * - 載るのは管理人が「承認」にチェックを入れた絵だけです。
 * - 30日たった絵と行は、毎日1回の自動処理で消します。
 * - 投稿者のメールアドレスやIPアドレスは、この仕組みでは受け取れないので記録しません。
 *
 * 置き方は README.md の「おえかきBBSの準備」を見てください。
 */

const KEEP_DAYS = 30;          // 何日で消すか
const MAX_IMAGE_CHARS = 400000; // 1枚の大きさの上限（だいたい300KB）
const MAX_PENDING = 30;        // 承認待ちがこれ以上たまったら受け付けを止める
const MAX_NAME = 20;           // ニックネームの文字数
const SHEET_NAME = '投稿';

// ---- 初めに1回だけ、エディタから実行する ----
function setup() {
  const props = PropertiesService.getScriptProperties();
  let ss, folder;
  if (props.getProperty('SHEET_ID')) {
    ss = SpreadsheetApp.openById(props.getProperty('SHEET_ID'));
  } else {
    ss = SpreadsheetApp.create('しまんとホロ部 おえかきBBS（投稿一覧）');
    props.setProperty('SHEET_ID', ss.getId());
  }
  if (props.getProperty('FOLDER_ID')) {
    folder = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));
  } else {
    folder = DriveApp.createFolder('しまんとホロ部 おえかきBBS（絵）');
    props.setProperty('FOLDER_ID', folder.getId());
  }
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.getSheets()[0];
    sh.setName(SHEET_NAME);
    sh.getRange(1, 1, 1, 5).setValues([['番号', '投稿日時', 'ニックネーム', '絵のファイルID', '承認']]);
    sh.setFrozenRows(1);
  }
  // 毎日1回、古い投稿を消す
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'cleanup')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cleanup').timeBased().everyDays(1).atHour(4).create();
  Logger.log('一覧: ' + ss.getUrl());
  Logger.log('絵のフォルダ: ' + folder.getUrl());
}

function sheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
}
function folder_() {
  const id = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  return DriveApp.getFolderById(id);
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function cutoff_() {
  return new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
}

// ---- 一覧を返す（承認済み・30日以内だけ） ----
function doGet() {
  const sh = sheet_();
  const rows = sh.getDataRange().getValues().slice(1);
  const limit = cutoff_();
  const posts = rows
    .filter(r => r[4] === true && r[1] instanceof Date && r[1] > limit)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 30)
    .map(r => {
      let img = '';
      try { img = DriveApp.getFileById(r[3]).getBlob().getDataAsString(); } catch (e) { img = ''; }
      return { no: r[0], name: String(r[2]), date: r[1].toISOString(), img: img };
    })
    .filter(p => p.img.indexOf('data:image/png;base64,') === 0);
  return json_({ ok: true, posts: posts });
}

// ---- 投稿を受け付ける（承認待ちとして保存） ----
function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad' }); }
  if (data.website) return json_({ ok: true }); // 機械による投稿よけ（人には見えない欄）

  const name = String(data.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
  const img = String(data.img || '');
  if (!name) return json_({ ok: false, error: 'name' });
  if (img.indexOf('data:image/png;base64,') !== 0 || img.length > MAX_IMAGE_CHARS) {
    return json_({ ok: false, error: 'image' });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    const rows = sh.getDataRange().getValues().slice(1);
    const pending = rows.filter(r => r[4] !== true).length;
    if (pending >= MAX_PENDING) return json_({ ok: false, error: 'full' });

    const last = rows.reduce((m, r) => Math.max(m, Number(r[0]) || 0), 0);
    const no = last + 1;
    const now = new Date();
    const file = folder_().createFile('oekaki-' + no + '.txt', img, MimeType.PLAIN_TEXT);
    sh.appendRow([no, now, name, file.getId(), false]);
    sh.getRange(sh.getLastRow(), 5).insertCheckboxes();
    return json_({ ok: true, no: no });
  } finally {
    lock.releaseLock();
  }
}

// ---- 30日たった投稿を消す（毎日自動） ----
function cleanup() {
  const sh = sheet_();
  const values = sh.getDataRange().getValues();
  const limit = cutoff_();
  for (let i = values.length - 1; i >= 1; i--) {
    const d = values[i][1];
    if (!(d instanceof Date) || d <= limit) {
      try { DriveApp.getFileById(values[i][3]).setTrashed(true); } catch (e) {}
      sh.deleteRow(i + 1);
    }
  }
}
