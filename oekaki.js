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
  let color = '#000000', size = 3, tool = 'pen', drawing = false, last = null;
  const undo = [];

  const fill = () => { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); };
  fill();

  const pal = document.getElementById('palette');
  pal.innerHTML = COLORS.map(c => `<button type="button" class="swatch" style="background:${c}" data-c="${c}" aria-label="色 ${c}"></button>`).join('');
  const sizes = document.getElementById('sizes');
  sizes.innerHTML = SIZES.map(s => `<button type="button" class="btn small" data-s="${s}">${s}</button>`).join('');

  const mark = () => {
    pal.querySelectorAll('.swatch').forEach(b => b.classList.toggle('on', tool !== 'eraser' && b.dataset.c === color));
    sizes.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.s) === size));
    ['pen', 'bucket', 'eraser'].forEach(t => document.getElementById(t).classList.toggle('on', tool === t));
    document.getElementById('now').style.background = tool === 'eraser' ? '#ffffff' : color;
    cv.style.cursor = tool === 'bucket' ? 'cell' : 'crosshair';
  };
  pal.addEventListener('click', e => { const c = e.target.dataset.c; if (c) { color = c; if (tool === 'eraser') tool = 'pen'; mark(); } });
  sizes.addEventListener('click', e => { const s = e.target.dataset.s; if (s) { size = Number(s); mark(); } });
  ['pen', 'bucket', 'eraser'].forEach(t => document.getElementById(t).addEventListener('click', () => { tool = t; mark(); }));
  mark();

  const save = () => { undo.push(ctx.getImageData(0, 0, cv.width, cv.height)); if (undo.length > 20) undo.shift(); };
  document.getElementById('undo').addEventListener('click', () => { const d = undo.pop(); if (d) ctx.putImageData(d, 0, 0); });
  document.getElementById('clear').addEventListener('click', () => { save(); fill(); });

  const pos = e => {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height };
  };
  const dot = (a, b) => {
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x + 0.01, b.y);
    ctx.stroke();
  };

  // 塗りつぶし（バケツ）：押した所と同じような色がつながっている範囲を塗る
  const hex = c => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const bucket = p => {
    const w = cv.width, h = cv.height;
    const x0 = Math.floor(p.x), y0 = Math.floor(p.y);
    if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return;
    const img = ctx.getImageData(0, 0, w, h), d = img.data;
    const [r, g, b] = hex(color);
    const i0 = (y0 * w + x0) * 4;
    const tr = d[i0], tg = d[i0 + 1], tb = d[i0 + 2];
    if (tr === r && tg === g && tb === b) return;
    const TOL = 48; // 線のふちのにじみも塗れるように少し幅を持たせる
    const same = i => Math.abs(d[i] - tr) <= TOL && Math.abs(d[i + 1] - tg) <= TOL && Math.abs(d[i + 2] - tb) <= TOL;
    const done = new Uint8Array(w * h);
    const stack = [x0, y0];
    while (stack.length) {
      const y = stack.pop(), x = stack.pop();
      let lx = x;
      while (lx >= 0 && !done[y * w + lx] && same((y * w + lx) * 4)) lx--;
      lx++;
      let up = false, down = false;
      for (let cx = lx; cx < w; cx++) {
        const k = y * w + cx, i = k * 4;
        if (done[k] || !same(i)) break;
        done[k] = 1; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        if (y > 0) { const ok = !done[k - w] && same(i - w * 4); if (ok && !up) stack.push(cx, y - 1); up = ok; }
        if (y < h - 1) { const ok = !done[k + w] && same(i + w * 4); if (ok && !down) stack.push(cx, y + 1); down = ok; }
      }
    }
    ctx.putImageData(img, 0, 0);
  };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    cv.setPointerCapture(e.pointerId);
    save();
    if (tool === 'bucket') { bucket(pos(e)); return; }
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
    const data = cv.toDataURL('image/png');
    if (data.length > 400000) { say('絵が細かすぎて大きくなりました。少しシンプルにしてください。'); return; }
    const btn = document.getElementById('send');
    btn.disabled = true;
    say('送っています…');
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ name, img: data, website: document.getElementById('website').value })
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
