// Pack dist/ into pinako-extension.zip, for "Load unpacked" after unzipping.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const root = new URL('../dist', import.meta.url).pathname;
const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files['pinako-extension/' + relative(root, path).replaceAll('\\', '/')] = readFileSync(path);
  }
};
walk(root);
writeFileSync(new URL('../pinako-extension.zip', import.meta.url), zipSync(files, { level: 9 }));
console.log(`pinako-extension.zip: ${Object.keys(files).length} files`);
