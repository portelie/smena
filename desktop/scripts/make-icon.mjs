import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const source = path.join(root, 'ios', 'Smena', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-1024.png');
const target = path.resolve(here, '..', 'build', 'icon.ico');

fs.mkdirSync(path.dirname(target), { recursive: true });
const ico = await pngToIco(source);
fs.writeFileSync(target, ico);
console.log(`Icon written: ${target}`);
