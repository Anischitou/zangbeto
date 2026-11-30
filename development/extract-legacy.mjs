import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';

// Work from a repository checkout, without uploading the original large blob.
const source = resolve(process.argv[2] || 'v09/index.html');
const target = resolve(process.argv[3] || 'production/legacy');
const html = await readFile(source, 'utf8');
const match = html.match(/<script>([\s\S]*?)<\/script>/);
if (!match) throw new Error('The legacy HTML does not contain the expected inline script.');
const lines = match[1].split('\n');
const assets = lines.filter(line => /^const (DATA|BODY_TEXTURE|BODY_PACK)=/.test(line));
const engine = lines.filter(line => !/^const (DATA|BODY_TEXTURE|BODY_PACK)=/.test(line));
if (assets.length !== 3) throw new Error('Expected DATA, BODY_TEXTURE, BODY_PACK.');
const split = html.slice(0, match.index) + '<script src="assets.js"></script>\n<script src="game.js"></script>' + html.slice(match.index + match[0].length);
await mkdir(target, { recursive: true });
await Promise.all([
 writeFile(resolve(target, 'index.html'), split),
 writeFile(resolve(target, 'assets.js'), assets.join('\n')+'\n'),
 writeFile(resolve(target, 'game.js'), engine.join('\n'))
]);
console.log('Extracted legacy prototype into', target, '- source preserved:', source);
