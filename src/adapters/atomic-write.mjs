import fs from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export function atomicWrite(path, contents, mode) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode });
    fs.renameSync(temp, path);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

// A custom destination can pass through a symlink even if its last few directories do not exist yet.
export function assertOutsideAppBundle(path) {
  const absolute = resolve(path);
  let ancestor = absolute;
  while (!fs.existsSync(ancestor) && dirname(ancestor) !== ancestor) ancestor = dirname(ancestor);
  const bundle = /\.app(?:[\\/]|$)/i;
  if (bundle.test(absolute) || bundle.test(fs.realpathSync(ancestor))) {
    throw new Error('Refusing to write inside an application bundle: ' + path);
  }
}
