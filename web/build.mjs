import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, 'src');
const fontsDir = path.join(src, 'fonts');
const distDir = path.join(here, 'dist');
const iosWebDir = path.join(here, '..', 'ios', 'Smena', 'web');
const theosWebDir = path.join(here, '..', 'ios-theos', 'Resources', 'web');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function buildFontCss() {
  const css = read(path.join(fontsDir, 'fonts.css'));
  const selected = JSON.parse(read(path.join(fontsDir, 'selected.json')));
  const fileByUrl = new Map();
  for (const item of selected) {
    if (!fileByUrl.has(item.url)) fileByUrl.set(item.url, item.file);
  }

  const blocks = css.split('/*').slice(1).map((part) => `/*${part}`);
  const seen = new Set();
  const faces = [];

  for (const block of blocks) {
    const subsetMatch = block.match(/^\/\* ([^*]+) \*\//);
    if (!subsetMatch) continue;
    const subset = subsetMatch[1].trim();
    if (subset !== 'cyrillic' && subset !== 'latin') continue;

    const family = (block.match(/font-family: '([^']+)'/) || [])[1];
    const weight = (block.match(/font-weight: (\d+)/) || [])[1];
    const url = (block.match(/url\(([^)]+)\)/) || [])[1];
    const range = (block.match(/unicode-range: ([^;]+);/) || [])[1];
    if (!family || !weight || !url || !range) continue;

    const key = `${family}|${subset}|${url}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const file = fileByUrl.get(url);
    if (!file) continue;
    const fontPath = path.join(fontsDir, file);
    if (!fs.existsSync(fontPath)) continue;
    const base64 = fs.readFileSync(fontPath).toString('base64');
    const weightRange = family === 'IBM Plex Sans' ? '400 600' : weight;

    faces.push(`@font-face {
  font-family: '${family}';
  font-style: normal;
  font-weight: ${weightRange};
  font-display: swap;
  src: url(data:font/woff2;base64,${base64}) format('woff2');
  unicode-range: ${range};
}`);
  }

  return faces.join('\n');
}

const template = read(path.join(src, 'index.html'));
const css = read(path.join(src, 'styles.css'));
const js = read(path.join(src, 'app.js'));
const fonts = buildFontCss();

const html = template
  .replace('/*__FONTS__*/', () => fonts)
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js);

fs.mkdirSync(distDir, { recursive: true });
fs.mkdirSync(iosWebDir, { recursive: true });
fs.mkdirSync(theosWebDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'index.html'), html);
fs.writeFileSync(path.join(iosWebDir, 'index.html'), html);
fs.writeFileSync(path.join(theosWebDir, 'index.html'), html);

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built index.html (${kb} KB)`);
console.log(`  ${path.join(distDir, 'index.html')}`);
console.log(`  ${path.join(iosWebDir, 'index.html')}`);
console.log(`  ${path.join(theosWebDir, 'index.html')}`);
