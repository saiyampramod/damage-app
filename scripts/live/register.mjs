// `import './live/register.mjs'` first, then import the app's modules dynamically.
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);
