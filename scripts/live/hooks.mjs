// Module hooks that let the app's data layer (src/data/*.ts) run in plain node for the live
// checks: `@/…` and extensionless imports resolve the way Metro does, and the few native modules
// the data layer touches are swapped for small stand-ins in ./stubs.
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

const STUBS = {
  'expo-constants': 'constants.mjs',
  'expo-secure-store': 'secure-store.mjs',
  'react-native': 'react-native.mjs',
  '@/components/Toast': 'toast.mjs',
};

const isFile = (p) => existsSync(p) && statSync(p).isFile();

export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) {
    return { url: new URL(`./stubs/${STUBS[specifier]}`, import.meta.url).href, shortCircuit: true };
  }
  let file = null;
  if (specifier.startsWith('@/')) file = path.join(root, 'src', specifier.slice(2));
  else if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
    file = fileURLToPath(new URL(specifier, context.parentURL));
  }
  if (file) {
    for (const f of [file, `${file}.ts`, path.join(file, 'index.ts')]) {
      if (isFile(f)) return { url: pathToFileURL(f).href, shortCircuit: true };
    }
  }
  return next(specifier, context);
}

export async function load(url, context, next) {
  const out = await next(url, context);
  // The tokens file `require`s its font files for Metro; node only needs the colours.
  if (url.endsWith('/src/theme/tokens.ts')) {
    return { ...out, source: String(out.source).replace(/require\(/g, '((p) => p)(') };
  }
  return out;
}
