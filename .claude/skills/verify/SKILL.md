---
name: verify
description: こたまの公開ページ（トップ・家族の招待・プライバシーポリシー・SNS からの入口）の変更を確かめる手順。HTML を変えたあと、PR を出す前に使う。
---

# こたまの公開ページの確認手順

始める前に `CLAUDE.md`、`docs/DESIGN.md`、`docs/SECURITY.md` を読む。クラウドで全部できる。実機でアプリが開くことだけは、iPhone で見る。
文書だけの変更なら、書いた内容を HTML と照らし合わせて 7 へ進む。

## 1. 自動の確認
テストの仕組みは倉庫に無い。下の台本を一時フォルダに書いて流す。変えた所を1回、最後に全部を1回。本物の招待リンクは使わない。Playwright が要る（クラウドには入っている）。Mac に無ければ、入れる前に OK をもらう。

倉庫の一番上で実行する。

```
mkdir -p /tmp/kotama-web
python3 -m http.server 8765 --bind 127.0.0.1 >/tmp/kotama-web/server.log 2>&1 & echo $! > /tmp/kotama-web/pid
cat > /tmp/kotama-web/check.cjs <<'JS'
const { chromium } = require('playwright');
const base = 'http://127.0.0.1:8765', out = '/tmp/kotama-web/';
const enc = s => Buffer.from(s).toString('base64url');
const good = enc('https://www.icloud.com/share/TEST_dummy#sample');
const bad = { empty: '', broken: '%%%', other: enc('https://example.com/share/x'), fake: enc('https://www.icloud.com.example.com/share/x'), script: enc('javascript:alert(1)') };
let ng = 0;
const ok = (name, v) => { console.log(v ? 'OK' : 'NG', name); if (!v) ng++; };
(async () => {
  const browser = await chromium.launch();
  for (const [size, width, height] of [['small', 320, 568], ['large', 440, 956], ['ipad', 1024, 1366]]) {
    for (const scale of [1, 2]) {
      const ctx = await browser.newContext({ viewport: { width, height }, permissions: ['clipboard-read', 'clipboard-write'] });
      const page = await ctx.newPage();
      const outside = [], errors = [];
      page.on('pageerror', e => errors.push(e.message));
      // 外には本当には出さず、行き先だけ記録する
      await ctx.route(u => u.origin !== base, r => { outside.push(r.request().url()); return r.abort(); });
      for (const [name, path] of [['top', '/'], ['privacy', '/privacy/'], ['join', '/join/#' + good], ['join-bad', '/join/'], ['x', '/x/'], ['ig', '/ig/']]) {
        await page.goto('about:blank');
        const res = await page.goto(base + path);
        if (scale === 2) await page.addStyleTag({ content: 'html{zoom:2}' });
        const label = `${name} ${size} x${scale}`;
        ok(label + ' 開く', res.status() === 200);
        ok(label + ' 横にはみ出さない', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await page.screenshot({ path: `${out}${name}-${size}-x${scale}.png`, fullPage: true });
      }
      ok(`${size} x${scale} 外との通信は Apple だけ`, outside.every(u => u.startsWith('https://itunes.apple.com/lookup?')));
      ok(`${size} x${scale} 招待が外に出ない`, !outside.some(u => u.includes(good) || u.includes('TEST_dummy')));
      ok(`${size} x${scale} エラーなし`, errors.length === 0);
      await ctx.close();
    }
  }
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(u => u.origin !== base, r => r.abort());
  const page = await ctx.newPage();
  for (const [name, hash] of Object.entries(bad)) {
    await page.goto('about:blank');
    await page.goto(base + '/join/#' + hash);
    ok('読めない招待で参加ボタンを隠す ' + name, !(await page.locator('#open').isVisible()) && await page.locator('.err').isVisible());
  }
  await page.goto('about:blank');
  await page.goto(base + '/join/?openExternalBrowser=1#' + good);
  ok('読める招待で参加ボタンが出る', await page.locator('#open').isVisible());
  // アプリを開く住所を、画面の移動のかわりに Chromium の記録から読む
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Page.enable');
  const asked = new Promise(r => { cdp.on('Page.frameRequestedNavigation', e => r(e.url)); setTimeout(() => r(''), 3000); });
  await page.click('#open');
  const url = await asked;
  ok('アプリを開く住所', url === 'konokotimes://join?u=' + encodeURIComponent('https://www.icloud.com/share/TEST_dummy#sample'));
  await page.click('#install');
  await page.locator('#done', { hasText: 'コピーしました' }).waitFor({ timeout: 3000 }).then(() => ok('コピーの知らせ', true), () => ok('コピーの知らせ', false));
  ok('コピーの中身', (await page.evaluate(() => navigator.clipboard.readText())).endsWith('#' + good));
  // X とインスタの入口：同じ部分がそろっているか、写真と年齢が合って動くか
  const same = async p => (await (await fetch(base + p)).text()).match(/<!-- 同じ部分ここから[\s\S]*同じ部分ここまで -->/)?.[0].replace(/ct=lp-(x|ig)&/, 'ct=&');
  const sx = await same('/x/');
  ok('/x/ と /ig/ の同じ部分', !!sx && sx === await same('/ig/'));
  for (const ct of ['x', 'ig']) {
    await page.goto(base + `/${ct}/`);
    const links = await page.$$eval('a[href*="apps.apple.com"]', a => a.map(e => e.href));
    ok(`/${ct}/ App Store のリンク`, links.length === 2 && links.every(h => h === `https://apps.apple.com/app/apple-store/id6839199163?pt=129648461&ct=lp-${ct}&mt=8`));
  }
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(base + '/ig/'); await page.waitForTimeout(800);
  ok('/ig/ 案内の一言がカードに隠れない', await page.evaluate(() => document.querySelector('.hint').getBoundingClientRect().top >= document.querySelector('.shot.on .card').getBoundingClientRect().bottom - 1));
  await page.click('.next'); await page.waitForTimeout(800);
  ok('/ig/ タップで前の日', await page.textContent('.shot.on .date') === '2026年5月5日' && (await page.textContent('.who')).startsWith('虎徹、2歳5か月。人間なら約26歳'));
  await page.click('.back'); await page.waitForTimeout(800);
  ok('/ig/ 左のタップで戻る', await page.textContent('.shot.on .date') === '2026年5月9日');
  await page.goto(base + '/x/'); await page.evaluate(() => scrollTo(0, innerHeight * 4)); await page.waitForTimeout(800);
  ok('/x/ 下へ送ると過去へ', (await page.textContent('.who')).startsWith('コタ、2歳3か月。人間なら約25歳'));
  await browser.close();
  console.log(ng ? `NG ${ng} 件` : '全部 OK');
  process.exit(ng ? 1 : 0);
})();
JS
node /tmp/kotama-web/check.cjs
```

2026-12-24 に流した結果（`9eed4c1` の HTML）：1件だけ NG。ポリシーを幅 320 で文字2倍にすると、問い合わせ先のメールの住所が折り返さず横にはみ出す。ほかは全部 OK。直したら、この段落を消す。

## 2. 画面を見る
`/tmp/kotama-web/` の画像を開いて、自分の目で見る。小（320）・大（440）・iPad（1024）と、文字2倍（`x2`）。自動の確認が通っても、これを省かない。

## 3. 壊れやすい場面
- 招待が空、途中で切れている、iCloud ではない住所：説明が出て、「アプリで参加する」が消える（台本に入っている）
- 通信なし：Apple に聞けなくても、App Store の検索へ進む（台本は Apple への通信を止めて流している）
- 子の名前・写真の0件・保存は、このページには無い
- LINE の中のブラウザ、Safari、アプリを入れていない iPhone：実機で見る。見ていなければ「未確認」

## 4. 二重と消える入力
- 「アプリで参加する」「まだ入れていない人はこちら」を続けて押しても、おかしくならない
- App Store から戻っても、同じ招待が残っている
- `/ig/` を続けて速くタップしても、日付が止まらず、順番も飛ばない
- 入力欄は無い。足すなら、送信の失敗で消えないことも見る

## 5. 比べ画像
画面が変わったら、同じ幅で前（main）と後を撮り、1枚に並べて PR に付ける。変わらなければ「画面の変化なし」。
見た目を決める変更なら、控えめ版と攻めた版の2つを出して止まる。選ぶのはオーナー。

## 6. 審査の4点
1. アカウント削除：ログインや登録が増えていないか
2. AI の同意：外への通信が増えていないか。`grep -rnE 'https?://|<script|<img|<link|fetch\(' --include='*.html' .`
3. プライバシー：`/privacy/` が開くか。文がアプリの実物と合うか（照らすのはアプリの倉庫で）。変えたなら日付も直したか
4. 課金：料金や無料期間を書いたなら、App Store と同じか

`/x/` と `/ig/` の写真を差し替えたら、撮影場所の情報が残っていないかを見る。

住所 `/join/` と `/privacy/`、`noindex`、`no-referrer` が残っているかも見る。招待の形を変えたら、アプリ側と一緒に確かめる。

## 7. 片付けと報告
```
kill "$(cat /tmp/kotama-web/pid)"
rm -rf /tmp/kotama-web
```

報告は、通ったこと・通らなかったこと・未確認（理由も）・消したもの。流していないものを「通った」と書かない。
この倉庫は誰でも読めるので、PR に本物の招待リンクや個人の情報を書かない。main へのマージは、オーナーの OK を待つ。
