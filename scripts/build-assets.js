'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { transform } = require('esbuild');
const root = path.resolve(__dirname, '..');
const output = path.join(root, '.optimized');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 24);

async function build() {
  await fs.mkdir(output, { recursive: true });
  const assets = path.join(root, 'public/assets');
  const manifest = { files: {}, images: {} };
  const previous = JSON.parse(await fs.readFile(path.join(output, 'manifest.json'), 'utf8')
    .catch(error => { if (error.code === 'ENOENT') return '{}'; throw error; }));
  for (const loader of ['css', 'js']) {
    for (const name of await fs.readdir(path.join(assets, loader))) {
      if (!name.endsWith('.' + loader)) continue;
      const url = '/assets/' + loader + '/' + name;
      const source = await fs.readFile(path.join(root, 'public', url), 'utf8');
      const { code: minified } = await transform(source, { loader, minify: true, target: 'es2020', charset: 'utf8' });
      const code = loader === 'css' ? minified.replaceAll('../fonts/', '/assets/fonts/') : minified;
      const filename = hash(code) + '.' + loader;
      await fs.writeFile(path.join(output, filename), code);
      manifest.files[url] = filename;
    }
  }
  const folder = path.join(assets, 'img');
  for (const name of await fs.readdir(folder, { recursive: true })) {
    if (!/\.(png|jpe?g|webp)$/i.test(name)) continue;
    const url = '/assets/img/' + name.split(path.sep).join('/');
    const bytes = await fs.readFile(path.join(folder, name));
    if (bytes.length < 16000) continue;
    const image = sharp(bytes);
    const meta = await image.metadata();
    if (meta.pages > 1) continue;
    const width = meta.autoOrient.width;
    const compact = ['sssb-mark.png', 'sssb-44-years.webp', 'nato-logo.webp', 'haji-avatar2.png'].includes(name);
    const extraWidth = { 'sssb-44-years.webp': 360, 'nato-certificate-preview.jpg': 640 }[name];
    const profile = extraWidth ? 'responsive-' + extraWidth : compact ? 'compact-v1' : 'v1';
    const id = hash(Buffer.concat([Buffer.from(profile), bytes]));
    const cached = previous.images?.[url];
    if (cached?.id === id) {
      const files = Object.entries(cached.variants).flatMap(([w, formats]) =>
        Object.keys(formats).map(fmt => path.join(output, id + '-' + w + '.' + fmt)));
      if (await Promise.all(files.map(file => fs.access(file))).then(() => true, () => false)) {
        manifest.images[url] = cached;
        continue;
      }
    }
    const variants = {};
    const widths = compact ? [96, 144, 240, 480, width] : [480, 800, 1280, 1920, width];
    if (extraWidth) widths.push(extraWidth);
    for (const w of widths.filter((w, i, all) => w <= width && all.indexOf(w) === i)) {
      const formats = {};
      for (const format of ['webp', 'avif']) {
        const file = id + '-' + w + '.' + format;
        const dest = path.join(output, file);
        let size = (await fs.stat(dest).catch(() => null))?.size;
        if (!size) {
          const resized = image.clone().autoOrient().resize(w);
          const result = format === 'webp' ? resized.webp({ quality: 87 }) : resized.avif({ quality: 65, effort: 2 });
          const data = await result.toBuffer();
          size = data.length;
          if (size < bytes.length) await fs.writeFile(dest, data);
        }
        if (size < bytes.length) formats[format] = size;
      }
      if (Object.keys(formats).length) variants[w] = formats;
    }
    manifest.images[url] = { id, variants };
  }
  await fs.writeFile(path.join(output, 'manifest.tmp'), JSON.stringify(manifest));
  await fs.rename(path.join(output, 'manifest.tmp'), path.join(output, 'manifest.json'));
  console.log('Built assets for', Object.keys(manifest.images).length, 'images');
}
build().catch(error => { console.error(error); process.exitCode = 1; });
