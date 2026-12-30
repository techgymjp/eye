// Google Play の 15 言語分のストア画像を作る
//   npm run build:app && node scripts/store/shoot-locales.js [locale ...]
//   FG_ONLY=1 node scripts/store/shoot-locales.js   … フィーチャーグラフィックだけ作り直す（スクリーンショットはそのまま）
// 出力（fastlane の決まりの場所）:
//   fastlane/metadata/android/<locale>/images/phoneScreenshots/1.png … 6.png（1080×1920、上にその言語のキャプション帯）
//   fastlane/metadata/android/<locale>/images/featureGraphic.png（1024×500、Google Play に登録済みのその言語のタイトル）
// アプリの画面は各言語の画面を使う。キャプションとタイトルは i18n/store.json と i18n/<code>.json の store。
// Playwright と、タイ語・アラビア語・韓国語・中国語（繁体字）を描けるフォント（Noto Sans Thai / Arabic / CJK）が必要。
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const www = path.join(root, 'www');
const store = JSON.parse(fs.readFileSync(path.join(root, 'i18n', 'store.json'), 'utf8'));
const PORT = 8767;
const BASE = `http://localhost:${PORT}/`;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const extra = { '/fg.html': path.join(__dirname, 'feature-graphic.html'), '/icon.png': path.join(root, 'assets', 'icon-only.png') };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const file = extra[u] || path.join(www, u === '/' ? 'index.html' : u);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

function captionsFor(code) {
  if (store.captions[code]) return store.captions[code];
  return JSON.parse(fs.readFileSync(path.join(root, 'i18n', code + '.json'), 'utf8')).store;
}
const HTML_LANG = { ja: 'ja', en: 'en', es: 'es-419', pt: 'pt-BR', 'zh-TW': 'zh-TW' };

// 記録の画面用の見本データ（14 日分）
function records() {
  const rec = {}; const d = new Date();
  const mins = [5, 3, 6, 4, 0, 5, 7, 3, 5, 6, 4, 8, 5, 6];
  for (let i = 0; i < 14; i++) {
    const day = new Date(d); day.setDate(d.getDate() - (13 - i));
    const k = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
    if (!mins[i]) continue;
    rec[k] = { sec: mins[i] * 60, total: mins[i] * 4, correct: Math.round(mins[i] * 4 * 0.85), sessions: Math.ceil(mins[i] / 3), timeSum: mins[i] * 4 * 0.85 * 3.4, timeN: Math.round(mins[i] * 4 * 0.85) };
  }
  return rec;
}

// キャプション帯 + アプリの画面を 1 枚にする（CSS 360×640 を 3 倍で撮って 1080×1920）
function composeHtml(png, text, hl, rtl) {
  return `<!doctype html><html lang="${hl}"><head><meta charset="utf-8"><style>
  body{margin:0;width:360px;height:640px;overflow:hidden;background:#0e1c31}
  .band{height:110px;box-sizing:border-box;padding:0 20px;display:flex;align-items:center;justify-content:center;text-align:center;
    background:linear-gradient(160deg,#2d5f9a 0%,#1f3a5f 55%,#0e1c31 100%);color:#fff}
  .band p{margin:0;font-weight:800;font-size:25px;line-height:1.28;letter-spacing:.01em;text-shadow:0 2px 6px rgba(0,0,0,.35)}
  .band p{text-wrap:balance} :lang(ko) .band p{word-break:keep-all} :lang(ja) .band p{word-break:auto-phrase}
  .shot{display:block;width:360px;height:530px}
  body{font-family:system-ui,"Noto Sans",sans-serif}
  :lang(ja) body{font-family:"Noto Sans CJK JP",sans-serif} :lang(ko) body{font-family:"Noto Sans CJK KR",sans-serif}
  :lang(zh-TW) body{font-family:"Noto Sans CJK TC",sans-serif} :lang(th) body{font-family:"Noto Sans Thai",sans-serif}
  :lang(ar) body{font-family:"Noto Sans Arabic",sans-serif}
  </style></head><body><div class="band"><p id="cap" ${rtl ? 'dir="rtl"' : ''}></p></div>
  <img class="shot" src="data:image/png;base64,${png.toString('base64')}">
  <script>
  // setContent は同じページを使い回すので、変数が重ならないよう関数の中で書く
  (function () {
    const p = document.getElementById('cap'); p.textContent = ${JSON.stringify(text)};
    // 2 行に収まるまで文字を小さくする
    const lh = () => parseFloat(getComputedStyle(p).lineHeight);
    for (let fs = 25; fs > 15 && p.getBoundingClientRect().height > lh() * 2 + 1; fs -= 1) p.style.fontSize = fs + 'px';
  })();
  </script></body></html>`;
}

(async () => {
  const only = process.argv.slice(2);
  const locales = Object.keys(store.locales).filter(l => !only.length || only.includes(l));
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch();
  const report = [];
  const FG_ONLY = process.env.FG_ONLY === '1';
  for (const loc of locales) {
    const code = store.locales[loc];
    const hl = HTML_LANG[code] || code;
    const rtl = code === 'ar';
    const cap = captionsFor(code);
    const dir = path.join(root, 'fastlane', 'metadata', 'android', loc, 'images');
    const shotsDir = path.join(dir, 'phoneScreenshots');
    const shots = [];
    const errs = [];
    if (!FG_ONLY) {
    fs.rmSync(shotsDir, { recursive: true, force: true });
    fs.mkdirSync(shotsDir, { recursive: true });

    const ctx = await b.newContext({ viewport: { width: 360, height: 530 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: hl });
    await ctx.addInitScript(([r, l]) => {
      localStorage.setItem('stereo.settings', JSON.stringify({ mode: 'parallel', pattern: 'jewel', mu: 0.3, period: 76, dot: 1, dots: true }));
      localStorage.setItem('stereo.records', JSON.stringify(r));
      localStorage.setItem('stereo.lang', l);
      localStorage.setItem('stereo.sound', JSON.stringify({ bgm: false, bgmSet: true, sfx: true, bgmVol: .5, sfxVol: .6, track: 'calm' }));
    }, [records(), code]);
    const p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    const scrollTo = (sel, off) => p.evaluate(([s, o]) => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - o); }, [sel, off]);
    const grab = async () => shots.push(await p.screenshot());

    // 1. ホーム
    await p.goto(BASE + '#home'); await p.waitForTimeout(900); await grab();
    // 2. 3Dアート（土星・カラフル図形）
    await p.goto(BASE + '#gallery'); await p.waitForTimeout(800);
    await p.evaluate(() => { [...document.querySelectorAll('#galleryThumbs .thumb')][11].click(); });
    await p.waitForTimeout(600); await scrollTo('#page-gallery h2', 64); await p.waitForTimeout(200); await grab();
    // 3. トレーニング（クイズ）
    await p.goto(BASE + '#training'); await p.waitForTimeout(500);
    await p.selectOption('#trainSet', 'shape');
    await p.click('#trainStart'); await p.waitForTimeout(1600);
    await scrollTo('#trainRun', 64); await p.waitForTimeout(200); await grab();
    // 4. 遠近トレーニング（呼吸）
    await p.goto(BASE + '#focus'); await p.waitForTimeout(500);
    await p.selectOption('#focusMotion', 'breath'); await p.selectOption('#focusShape', 'sphere');
    await p.click('#focusToggle'); await p.waitForTimeout(2300);
    await scrollTo('#focusStage', 64); await p.waitForTimeout(150); await grab();
    await p.click('#focusToggle');
    // 5. 騙し絵（不可能な三角形・種明かし）
    await p.goto(BASE + '#illusion'); await p.waitForTimeout(500);
    await p.click('#illReveal'); await p.waitForTimeout(300);
    await scrollTo('#illStage', 62); await p.waitForTimeout(150); await grab();
    // 6. 記録
    await p.goto(BASE + '#record'); await p.waitForTimeout(500); await grab();
    await ctx.close();

    // キャプション帯をつけて保存
    const cp = await b.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });
    for (let i = 0; i < shots.length; i++) {
      await cp.setContent(composeHtml(shots[i], cap['cap.' + (i + 1)], hl, rtl));
      await cp.waitForTimeout(150);
      await cp.screenshot({ path: path.join(shotsDir, `${i + 1}.png`) });
    }
    await cp.close();
    }

    // フィーチャーグラフィック
    const fp = await b.newPage({ viewport: { width: 1024, height: 500 } });
    const q = new URLSearchParams({ t: store.titles[loc], g: cap.tagline, hl, dir: rtl ? 'rtl' : 'ltr' });
    await fp.goto(BASE + 'fg.html?' + q); await fp.waitForTimeout(900);
    await fp.locator('#c').screenshot({ path: path.join(dir, 'featureGraphic.png') });
    await fp.close();
    report.push(`${loc}: screenshots ${FG_ONLY ? 'kept' : shots.length}, featureGraphic 1${errs.length ? ', errors: ' + errs.join(' / ') : ''}`);
    console.log(report[report.length - 1]);
  }
  await b.close();
  server.close();
})();
