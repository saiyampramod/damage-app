import { router } from 'expo-router';

/**
 * Back, or Home when there's nothing to go back to. On a phone these screens always have one
 * behind them; the web build can open on any screen straight from a link (the website sends
 * /bills/new to /app/add, /groups/new to /app/group/new), with nothing behind it, and a bare
 * `router.back()` there does nothing at all.
 */
export function backOrHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
