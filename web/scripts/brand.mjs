import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(web, 'brand', 'linkmark.svg'), 'utf8').trim();
const css = readFileSync(join(web, 'src', 'index.css'), 'utf8');
const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))[1];
const primary = token('primary');
const onPrimary = token('primary-foreground');
const background = token('background');

const shapes = source.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const glyphShapes = shapes.replaceAll('currentColor', primary).replace(/style="fill:var\(--background,#[0-9a-fA-F]{6}\)"/g, `fill="${background}"`);
const tileShapes = shapes.replaceAll('currentColor', onPrimary).replace(/style="fill:var\(--background,#[0-9a-fA-F]{6}\)"/g, `fill="${primary}"`);
const tileGroup = `<g transform="translate(3.2 3.2) scale(0.8)">${tileShapes}</g>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${body}</svg>\n`;

const tile = (radius) => svg(`<rect width="32" height="32"${radius ? ` rx="${radius}"` : ''} fill="${primary}"/>${tileGroup}`);

const textFiles = {
  'favicon.svg': tile(8),
  'linkmark.svg': svg(glyphShapes),
  'site.webmanifest': `${JSON.stringify({
    name: 'LinkMap',
    short_name: 'LinkMap',
    start_url: '/',
    display: 'browser',
    theme_color: background,
    background_color: background,
    icons: [
      { src: '/icon-32.png', sizes: '32x32', type: 'image/png' },
      { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2)}\n`,
};

const rasters = { 'icon-16.png': [tile(8), 16], 'icon-32.png': [tile(8), 32], 'icon-48.png': [tile(8), 48], 'icon-512.png': [tile(8), 512], 'apple-touch-icon.png': [tile(0), 180], 'icon-maskable-512.png': [tile(0), 512] };

async function render() {
  const browser = await chromium.launch();
  const out = {};
  for (const [name, [markup, size]] of Object.entries(rasters)) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${markup}`);
    out[name] = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
  }
  await browser.close();
  return out;
}

function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(([size, data]) => {
    const entry = Buffer.alloc(16);
    entry[0] = size;
    entry[1] = size;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(([, data]) => data)]);
}

export async function build() {
  const files = { ...Object.fromEntries(Object.entries(textFiles).map(([name, text]) => [name, Buffer.from(text)])), ...(await render()) };
  files['favicon.ico'] = ico([[16, files['icon-16.png']], [32, files['icon-32.png']], [48, files['icon-48.png']]]);
  return files;
}

const mode = process.argv[2];
if (mode === 'write' || mode === 'check') {
  const files = await build();
  const stale = [];
  for (const [name, data] of Object.entries(files)) {
    const path = join(web, 'public', name);
    if (mode === 'write') writeFileSync(path, data);
    else if (!existsSync(path) || !readFileSync(path).equals(data)) stale.push(name);
  }
  if (mode === 'write') console.log(`wrote ${Object.keys(files).length} brand files to public/`);
  else {
    const html = readFileSync(join(web, 'index.html'), 'utf8');
    const problems = [...stale.map((name) => `public/${name} differs from brand/linkmark.svg`)];
    for (const needle of ['href="/favicon.svg"', 'href="/favicon.ico"', 'href="/apple-touch-icon.png"', 'href="/site.webmanifest"', `content="${background}"`]) {
      if (!html.includes(needle)) problems.push(`index.html is missing ${needle}`);
    }
    const prerender = readFileSync(join(web, 'build', 'prerender.ts'), 'utf8');
    if (!prerender.includes('icon-512.png')) problems.push('prerender.ts JSON-LD does not reference icon-512.png');
    const wordmark = readFileSync(join(web, 'src', 'components', 'Wordmark.tsx'), 'utf8');
    if (!wordmark.includes('brand/linkmark.svg?raw')) problems.push('Wordmark.tsx does not import brand/linkmark.svg');
    if (problems.length) {
      console.error(problems.join('\n'));
      process.exit(1);
    }
    console.log(`brand check passed: ${Object.keys(files).length} files match brand/linkmark.svg`);
  }
}
