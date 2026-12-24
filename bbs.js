// しまんとホロ部 BBS（開いている日だけ書ける）
// 保存先のURLは config.js にあります。
{
  const $ = id => document.getElementById(id);
  const form = $('form'), msg = $('msg'), lock = $('lock'), list = $('list');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = iso => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  // 送る前にも同じ確かめをする（本当の確かめは保存先でする）
  const contact = t => {
    const h = t.replace(/[０-９Ａ-Ｚａ-ｚ＠．：／－]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/ー/g, '-');
    return /\d[\d\-\s()]{8,}\d/.test(h) || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(h) ||
      /(https?:|www\.|[a-z0-9-]+\.(com|jp|net|org|io|me|ly|gg|co|tv|xyz)\b)/i.test(h);
  };

  const setOpen = open => {
    lock.textContent = open ? '🔓 鍵開けました。いま書き込めます。' : '🔒 鍵閉めました。いまは読むだけです。';
    lock.classList.toggle('open', open);
    form.hidden = !open;
  };

  const load = async () => {
    if (!ENDPOINT) { setOpen(false); lock.textContent = '見本なので書き込めません。'; list.innerHTML = '<p>まだ書き込みがありません。</p>'; return; }
    try {
      const r = await (await fetch(ENDPOINT + '?mode=bbs')).json();
      // 保存先のプログラムがまだ文字のBBSに対応していないときは「準備中」と出す
      if (!('open' in r)) { setOpen(false); lock.textContent = 'BBSは準備中です。'; list.innerHTML = '<p>まだ書き込みがありません。</p>'; return; }
      setOpen(!!r.open);
      list.innerHTML = r.posts.length ? r.posts.map(p =>
        `<div class="bbs-post"><p class="bbs-head"><b>${p.no}</b>　<span class="bbs-name">${esc(p.name)}</span>　<span class="bbs-date">${when(p.date)}</span></p><p class="bbs-text">${esc(p.text).replace(/\n/g, '<br>')}</p></div>`
      ).join('') : '<p>まだ書き込みがありません。</p>';
    } catch (e) {
      lock.textContent = '読み込めませんでした。';
    }
  };

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('name').value.trim(), text = $('text').value.trim();
    if (!name || !text) { msg.textContent = 'ニックネームと本文を書いてください。'; return; }
    if (contact(name + ' ' + text)) { msg.textContent = '電話番号・メールアドレス・URLのようなものは書けません。'; return; }
    $('send').disabled = true; msg.textContent = '送っています…';
    try {
      const r = await (await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ mode: 'bbs', name, text, website: $('website').value }) })).json();
      if (r.ok) { msg.textContent = '書き込みました。'; $('text').value = ''; }
      else msg.textContent = { closed: 'いまは鍵が閉まっています。', contact: '電話番号・メールアドレス・URLのようなものは書けません。',
        full: '書き込みが多すぎるので、少し待ってください。', empty: 'ニックネームと本文を書いてください。' }[r.error] || '書き込めませんでした。';
    } catch (e) { msg.textContent = '書き込めませんでした。'; }
    $('send').disabled = false;
    load();
  });

  load();
}
