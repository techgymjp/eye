// Web 版のシェア用画像 ogp.jpg（1200×630、文字なし）を作る
//   node scripts/store/make-ogp.js
// scripts/store/ogp.html を js/ の部品と一緒に開いて撮り、JPEG（300KB 以下）にする。Playwright と Python の Pillow が必要。
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..', '..');
const PORT = 8769;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const file = u === '/' ? path.join(__dirname, 'ogp.html') : path.join(root, u);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    res.end(data);
  });
});

(async () => {
  await new Promise(r => server.listen(PORT, r));
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/`);
  await p.waitForFunction(() => document.title === 'done', null, { timeout: 30000 });
  const png = path.join(root, 'ogp-tmp.png');
  await p.locator('#c').screenshot({ path: png });
  await b.close();
  server.close();
  if (errs.length) throw new Error(errs.join(' / '));
  // 300KB 以下になる画質で JPEG にする
  execFileSync('python3', ['-c', `
import io, sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
for q in (90, 86, 82, 78, 74, 70, 65, 60):
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=q, optimize=True, progressive=True)
    if buf.tell() <= 300 * 1024: break
open(sys.argv[2], 'wb').write(buf.getvalue())
print('ogp.jpg', im.size, 'quality', q, buf.tell(), 'bytes')
`, png, path.join(root, 'ogp.jpg')], { stdio: 'inherit' });
  fs.unlinkSync(png);
})();
