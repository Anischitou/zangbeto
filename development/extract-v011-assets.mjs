import { mkdir, readFile, writeFile } from 'node:fs/promises';

const source = await readFile(new URL('../v09/index.html', import.meta.url), 'utf8');
const directory = new URL('../v011/assets/', import.meta.url);
const data = JSON.parse(source.match(/^const DATA=(\{[^\n]+\});/m)?.[1]);
const manifest = new Set(JSON.parse(await readFile(new URL('scene.json', directory), 'utf8')));
await mkdir(directory, { recursive: true });

for (const key of manifest) {
  const image = data[key];
  if (!image?.startsWith('data:image/webp;base64,')) {
    throw new Error('Texture WebP introuvable : ' + key);
  }
  await writeFile(new URL(key + '.webp', directory), Buffer.from(image.split(',')[1], 'base64'));
}

const texture = source.match(/^const BODY_TEXTURE="data:image\/jpeg;base64,([^"]+)";/m)?.[1];
const motion = source.match(/^const BODY_PACK="([^"]+)";/m)?.[1];
if (!texture || !motion) throw new Error('Personnage V0.9 introuvable');
await writeFile(new URL('mere.jpg', directory), Buffer.from(texture, 'base64'));
await writeFile(new URL('course.bin.gz', directory), Buffer.from(motion, 'base64'));
