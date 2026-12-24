// トップ：おえかきBBSの承認済みの絵からランダムで1枚出す／BBSが開いているかを出す
{
  const box = document.getElementById('random-pic');
  const say = t => { box.innerHTML = ''; const p = document.createElement('p'); p.className = 'empty'; p.textContent = t; box.append(p); };
  const state = document.getElementById('bbs-state');
  const showState = open => {
    state.textContent = open ? 'BBS：🔓 いま開いています。書き込めます。' : 'BBS：🔒 いまは閉まっています。会の日に開きます。';
    state.classList.toggle('open', open);
  };
  if (!ENDPOINT) {
    say('まだ絵がありません。');
    showState(false);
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
    fetch(ENDPOINT + '?mode=bbs')
      .then(r => r.json())
      .then(r => { if (r && 'open' in r) showState(!!r.open); else state.textContent = 'BBS：準備中です。'; })
      .catch(() => { state.textContent = 'BBS：開いているか読み込めませんでした。'; });
  }
}
