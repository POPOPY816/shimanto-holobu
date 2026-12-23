// トップ：おえかきBBSの承認済みの絵からランダムで1枚出す
{
  const box = document.getElementById('random-pic');
  const say = t => { box.innerHTML = ''; const p = document.createElement('p'); p.className = 'empty'; p.textContent = t; box.append(p); };
  if (!ENDPOINT) {
    say('まだ絵がありません。');
  } else {
    say('読み込んでいます…');
    fetch(ENDPOINT)
      .then(r => r.json())
      .then(r => {
        const posts = (r && r.posts) || [];
        if (!posts.length) { say('まだ絵がありません。'); return; }
        const p = posts[Math.floor(Math.random() * posts.length)];
        const fig = document.createElement('figure');
        fig.className = 'post';
        const cap = document.createElement('figcaption');
        cap.textContent = `No.${p.no}　${p.name}`;
        const img = document.createElement('img');
        img.src = p.img; img.alt = 'おえかき'; img.width = 400; img.height = 300;
        fig.append(cap, img);
        box.innerHTML = '';
        box.append(fig);
      })
      .catch(() => say('絵を読み込めませんでした。'));
  }
}
