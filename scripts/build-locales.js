// i18n/<code>.json（翻訳の元）から、アプリが読む js/locales/<code>.js を作る
//   node scripts/build-locales.js
// 日本語は index.html と js/i18n.js、英語は js/i18n.js にあるので、ここでは 13 言語だけを扱う。
// "store"（ストア画像のキャプション）はアプリには入れない。
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const CODES = ['es', 'pt', 'de', 'fr', 'it', 'ko', 'zh-TW', 'id', 'ru', 'vi', 'tr', 'th', 'ar'];
// Web 版だけの文言（Google Play へのリンク）はアプリ用ビルドで取り除けるよう目印で囲む
const WEB_ONLY = new Set(['store.android']);
const q = (v) => JSON.stringify(v);
for (const code of CODES) {
  const src = path.join(root, 'i18n', code + '.json');
  if (!fs.existsSync(src)) { console.warn('skip (no file):', code); continue; }
  const j = JSON.parse(fs.readFileSync(src, 'utf8'));
  const lines = [`// ${code} の文言（scripts/build-locales.js が i18n/${code}.json から生成。直接編集しない）`,
    `(window.I18N_PACKS = window.I18N_PACKS || {})[${q(code)}] = {`];
  for (const sec of ['static', 'dyn', 'names']) {
    lines.push(`  ${sec}: {`);
    for (const [k, v] of Object.entries(j[sec])) {
      if (WEB_ONLY.has(k)) lines.push('    // web-only:start', `    ${q(k)}: ${q(v)},`, '    // web-only:end');
      else lines.push(`    ${q(k)}: ${q(v)},`);
    }
    lines.push('  },');
  }
  lines.push('};', '');
  fs.writeFileSync(path.join(root, 'js', 'locales', code + '.js'), lines.join('\n'));
}
console.log('built js/locales/*.js');
