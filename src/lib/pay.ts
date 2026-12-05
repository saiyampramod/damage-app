/**
 * Leaving the app to pay or to nudge. Damage never moves money: Settle opens a UPI app
 * with the ID and amount filled in, and the page then asks "Did it go through?".
 */
import * as Clipboard from 'expo-clipboard';
import { Linking, Platform, Share } from 'react-native';

import { showToast } from '@/components/Toast';
import { ME, people } from '@/data/mock';
import type { Item } from '@/data/store';
import type { PersonId } from '@/data/types';

import { inr, listNames } from './format';

/** A UPI ID as Profile and sign-in check it: a name, @, then the bank ("riya@okicici"). */
export const UPI_ID = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

/**
 * Which UPI app Pay opens (the pay card's "Opens GPay · Change", the founder, 20 Nov: make paying
 * easier). "Any" is the phone's own `upi://` link: Android asks which app, iPhone picks one itself,
 * which is why naming the app helps there. Kept while the app is open (no AsyncStorage here).
 * The app links are the apps' own; check each on a real iPhone and Android before relying on them.
 */
export type UpiApp = 'gpay' | 'phonepe' | 'paytm' | 'any';
export const UPI_APPS: { key: UpiApp; name: string }[] = [
  { key: 'gpay', name: 'GPay' },
  { key: 'phonepe', name: 'PhonePe' },
  { key: 'paytm', name: 'Paytm' },
  { key: 'any', name: 'Any UPI app' },
];
const UPI_LINK: Record<UpiApp, string> = {
  gpay: 'tez://upi/pay',
  phonepe: 'phonepe://pay',
  paytm: 'paytmmp://pay',
  any: 'upi://pay',
};
let chosenApp: UpiApp = 'any';
export const upiApp = () => chosenApp;
export function setUpiApp(app: UpiApp) {
  chosenApp = app;
}
/** "GPay", or "your UPI app". */
export const upiAppName = (app: UpiApp = chosenApp) =>
  app === 'any' ? 'your UPI app' : (UPI_APPS.find((a) => a.key === app)?.name ?? 'your UPI app');

/**
 * Opens a UPI app to pay this person (the one picked on the pay card, else any). If the picked app
 * won't open, the phone's own UPI link is tried. False when no UPI app (or ID) is there to open.
 */
export async function openUpi(
  person: PersonId,
  amount: number,
  note: string,
  app: UpiApp = chosenApp,
): Promise<boolean> {
  const p = people[person];
  if (!p?.upi || Platform.OS === 'web') return false;
  const query =
    `?pa=${encodeURIComponent(p.upi)}&pn=${encodeURIComponent(p.name)}` +
    `&am=${Math.abs(amount).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
  for (const link of app === 'any' ? [UPI_LINK.any] : [UPI_LINK[app], UPI_LINK.any]) {
    try {
      await Linking.openURL(link + query);
      return true;
    } catch {
      // Not installed: try the next.
    }
  }
  return false;
}

/** The nudge: one person gets a personal note, several get a list (for a group chat). */
export function nudgeText(items: Item[]): string {
  const by = new Map<PersonId, Item[]>();
  for (const i of items) by.set(i.person, [...(by.get(i.person) ?? []), i]);
  const upi = people[ME]?.upi ? `\nUPI: ${people[ME].upi}` : '';
  if (by.size === 1) {
    const [[person, list]] = [...by];
    const sum = list.reduce((a, i) => a + i.amount, 0);
    const lines = list.map((i) => `• ${i.bill.name}: ${inr(i.amount)}`).join('\n');
    return `Hey ${people[person]?.name ?? 'there'}, a nudge from Damage: ${inr(sum)} to settle.\n${lines}${upi}`;
  }
  const lines = [...by]
    .map(
      ([p, list]) =>
        `• ${people[p]?.name}: ${inr(list.reduce((a, i) => a + i.amount, 0))} (${listNames([...new Set(list.map((i) => i.bill.name))])})`,
    )
    .join('\n');
  return `Hey all, a nudge from Damage:\n${lines}${upi}`;
}

/**
 * Opens the share sheet (WhatsApp and the rest) with the nudge filled in.
 * False only when the sheet was closed without sending.
 */
export async function sendNudge(items: Item[]): Promise<boolean> {
  // No share sheet (web) counts as sent, so the page still shows it was reminded.
  return shareText(nudgeText(items));
}

/**
 * Opens the share sheet with any message. False only when it was closed without sending.
 * In a browser with no share sheet (most computers) the message is copied instead, and a toast
 * says so: otherwise Share link would do nothing at all there.
 */
export async function shareText(message: string): Promise<boolean> {
  if (Platform.OS === 'web') return shareOnWeb(message);
  try {
    const r = await Share.share({ message });
    return r.action !== Share.dismissedAction;
  } catch {
    return true;
  }
}

async function shareOnWeb(message: string): Promise<boolean> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (nav?.share) {
    try {
      await nav.share({ text: message });
      return true;
    } catch (e) {
      // Closed without sending. Anything else (not allowed here): copy it instead.
      if ((e as { name?: string } | null)?.name === 'AbortError') return false;
    }
  }
  try {
    await Clipboard.setStringAsync(message);
    showToast('Copied. Paste it wherever you like.');
  } catch {
    // No clipboard either: nothing more to do.
  }
  return true;
}

export const namesOf = (ids: PersonId[]) => listNames([...new Set(ids)].map((i) => people[i]?.name ?? 'Someone'));
