// しまんとホロ部 おえかきBBS
// 保存先（Google Apps Script のウェブアプリのURL）。空のあいだは見本として動き、保存はしません。
const ENDPOINT = 'https://script.google.com/macros/s/AKfycbwsTvZ14tjZb0DoPn-89fXGfMhByuRzDguywaG7S4RwMW21lUYTmLnjCl7U96aFfn_4/exec';

{
  const cv = document.getElementById('cv');
  const ctx = cv.getContext('2d');
  const COLORS = ['#000000','#808080','#c0c0c0','#ffffff','#800000','#ff0000','#808000','#ffff00',
                  '#008000','#00ff00','#008080','#00ffff','#000080','#0000ff','#800080','#ff00ff',
                  '#ff8040','#ffc0cb','#804000','#ffe0b0'];
  const SIZES = [1, 3, 6, 12];
  let color = '#000000', size = 3, eraser = false, drawing = false, last = null;
  const undo = [];

  const fill = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); };
  fill();

  const pal = document.getElementById('palette');
  pal.innerHTML = COLORS.map(c => `<button type="button" class="swatch" style="background:${c}" data-c="${c}" aria-label="色 ${c}"></button>`).join('');
  const sizes = document.getElementById('sizes');
  sizes.innerHTML = SIZES.map(s => `<button type="button" class="btn small" data-s="${s}">${s}</button>`).join('');

  const mark = () => {
    pal.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', !eraser && b.dataset.c === color));
    sizes.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.s) === size));
    document.getElementById('eraser').classList.toggle('on', eraser);
    document.getElementById('now').style.background = eraser ? '#ffffff' : color;
  };
  pal.addEventListener('click', e => { const c = e.target.dataset.c; if (c) { color = c; eraser = false; mark(); } });
  sizes.addEventListener('click', e => { const s = e.target.dataset.s; if (s) { size = Number(s); mark(); } });
  document.getElementById('eraser').addEventListener('click', () => { eraser = !eraser; mark(); });
  mark();

  const save = () => { undo.push(ctx.getImageData(0, 0, cv.width, cv.height)); if (undo.length > 20) undo.shift(); };
  document.getElementById('undo').addEventListener('click', () => { const d = undo.pop(); if (d) ctx.putImageData(d, 0, 0); });
  document.getElementById('clear').addEventListener('click', () => { save(); fill(); });

  const pos = e => {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
  };
  const dot = (a, b) => {
    ctx.strokeStyle = eraser ? '#ffffff' : color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + 0.01, b.y);
    ctx.stroke();
  };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    save();
    drawing = true;
    last = pos(e);
    dot(last, last);
  });
  cv.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = pos(e);
    dot(last, p);
    last = p;
  });
  const stop = () => { drawing = false; last = null; };
  cv.addEventListener('pointerup', stop);
  cv.addEventListener('pointercancel', stop);

  const msg = document.getElementById('msg');
  const say = t => { msg.textContent = t; };

  document.getElementById('form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = document.getElementById('name').value.trim();
    if (!name) { say('ニックネームを書いてください。'); return; }
    if (!ENDPOINT) { say('いまは見本なので、絵は保存されません。'); return; }
    const btn = document.getElementById('send');
    btn.disabled = true;
    say('送っています…');
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ name, img: cv.toDataURL('image/png'), website: document.getElementById('website').value })
      });
      const r = await res.json();
      if (r.ok) { say('受け付けました。管理人が見てから載ります。'); save(); fill(); }
      else if (r.error === 'full') say('いま承認待ちがいっぱいです。少し時間をおいてください。');
      else if (r.error === 'image') say('絵が大きすぎるか、うまく読めませんでした。');
      else say('送れませんでした。もう一度ためしてください。');
    } catch (err) {
      say('送れませんでした。もう一度ためしてください。');
    }
    btn.disabled = false;
  });

  const list = document.getElementById('list');
  const show = posts => {
    list.textContent = '';
    if (!posts.length) { list.innerHTML = '<p class="empty">まだ絵はありません。</p>'; return; }
    posts.forEach(p => {
      const box = document.createElement('figure');
      box.className = 'post';
      const img = document.createElement('img');
      img.src = p.img; img.alt = 'おえかき'; img.width = 400; img.height = 300; img.loading = 'lazy';
      const cap = document.createElement('figcaption');
      const d = new Date(p.date);
      cap.textContent = `No.${p.no}　${p.name}　${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
      box.append(cap, img);
      list.append(box);
    });
  };
  if (ENDPOINT) {
    fetch(ENDPOINT).then(r => r.json()).then(r => show(r.posts || [])).catch(() => { list.innerHTML = '<p class="empty">読み込めませんでした。</p>'; });
  } else {
    show([]);
  }
}
