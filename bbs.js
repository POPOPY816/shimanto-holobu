// しまんとホロ部 チャット（開いている日だけ書ける・10秒ごとに読み直す）
// 保存先のURLは config.js にあります。
{
  const $ = id => document.getElementById(id);
  const form = $('form'), msg = $('msg'), lock = $('lock'), list = $('list');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const when = iso => {
    const d = new Date(iso), now = new Date();
    const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return d.toDateString() === now.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
  };
  // 送る前にも同じ確かめをする（本当の確かめは保存先でする）
  const contact = t => {
    const h = t.replace(/[０-９Ａ-Ｚａ-ｚ＠．：／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/ー/g, '-');
    return /\d[\d\-\s()]{8,}\d/.test(h) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(h) ||
      /(https?:|www\.|[a-z0-9-]+\.(com|jp|net|org|io|me|ly|gg|co|tv|xyz)\b)/i.test(h);
  };
  // ニックネームはこの端末に覚えておく（次に来たときに入っている）
  try { $('name').value = localStorage.getItem('holobu-name') || ''; } catch (e) {}

  const setOpen = open => {
    lock.textContent = open ? '🔓 鍵開けました。いま話せます。' : '🔒 鍵閉めました。いまは読むだけです。';
    lock.classList.toggle('open', open);
    form.hidden = !open;
  };

  let last = '';
  const load = async () => {
    if (!ENDPOINT) { setOpen(false); lock.textContent = '見本なので書き込めません。'; list.innerHTML = '<p class="empty">まだ発言がありません。</p>'; return; }
    try {
      const r = await (await fetch(ENDPOINT + '?mode=bbs')).json();
      if (!('open' in r)) { setOpen(false); lock.textContent = 'チャットは準備中です。'; return; }
      setOpen(!!r.open);
      const html = r.posts.length ? r.posts.map(p =>
        `<p class="chat-line"><span class="chat-who">${esc(p.name)}</span>＞ ${esc(p.text)} <span class="chat-time">(${when(p.date)})</span></p>`
      ).join('') : '<p class="empty">まだ発言がありません。</p>';
      if (html !== last) { list.innerHTML = html; last = html; }
    } catch (e) {
      if (!last) lock.textContent = '読み込めませんでした。';
    }
  };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('name').value.trim(), text = $('text').value.trim();
    if (!name || !text) { msg.textContent = 'ニックネームとひとことを書いてください。'; return; }
    if (contact(name + ' ' + text)) { msg.textContent = '電話番号・メールアドレス・URLのようなものは書けません。'; return; }
    $('send').disabled = true; msg.textContent = '送っています…';
    try {
      const r = await (await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ mode: 'bbs', name, text, website: $('website').value }) })).json();
      if (r.ok) {
        msg.textContent = ''; $('text').value = '';
        try { localStorage.setItem('holobu-name', name); } catch (e) {}
      } else msg.textContent = { closed: 'いまは鍵が閉まっています。', contact: '電話番号・メールアドレス・URLのようなものは書けません。',
        full: '発言が多すぎるので、少し待ってください。', empty: 'ニックネームとひとことを書いてください。' }[r.error] || '送れませんでした。';
    } catch (e) { msg.textContent = '送れませんでした。'; }
    $('send').disabled = false;
    $('text').focus();
    load();
  });

  load();
  // 10秒ごとに読み直す（ほかのタブを見ているあいだは止める）
  setInterval(() => { if (!document.hidden) load(); }, 10000);
}
