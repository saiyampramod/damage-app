import { receiptOf } from '@/data/store';
import type { Bill } from '@/data/types';

import type { BillIconName } from './BillIcon';

/**
 * Which icon a bill gets on its tag: what it was for, guessed from its name first ("Bob's Bar" is a
 * beer, "Fuel" a pump), then from its lines (a bill of mojitos is a cocktail), else a receipt. Bills
 * don't carry a kind on the server, so this is a best guess and only ever an icon. First match wins,
 * so the narrower kinds come before the broad ones (a "pizza bar" is pizza, a "beer cafe" beer).
 */
const RULES: [BillIconName, RegExp][] = [
  ['fuel', /\b(fuel|petrol|diesel|cng|ev charg\w*|indian oil|bharat petroleum|hpcl|iocl)\b/],
  ['taxi', /\b(cab|cabs|uber|ola|rapido|taxi|auto|rickshaw|ride)\b/],
  ['plane', /\b(flight|flights|airport|airline|indigo|vistara|akasa|trip|travel|hotel|airbnb|homestay|resort|hostel)\b/],
  ['train', /\b(train|irctc|metro|railway)\b/],
  ['bus', /\b(bus|redbus|volvo)\b/],
  ['film', /\b(movie|movies|cinema|pvr|inox|cinepolis|film|imax)\b/],
  ['ticket', /\b(ticket|tickets|concert|gig|event|match|bookmyshow|stadium|show)\b/],
  ['cart', /\b(grocery|groceries|mart|blinkit|zepto|instamart|bigbasket|dmart|supermarket|kirana|vegetables|veggies)\b/],
  ['bag', /\b(shopping|store|mall|myntra|amazon|flipkart|ajio|zara|decathlon|clothes|shoes)\b/],
  ['gift', /\b(gift|gifts|birthday|present|flowers|anniversary|bouquet)\b/],
  ['house', /\b(rent|flat|house|maintenance|society|pg|deposit)\b/],
  ['wifi', /\b(wifi|wi-fi|internet|broadband|fibernet|airtel|jio)\b/],
  ['zap', /\b(electricity|power|bescom|light bill|eb)\b/],
  ['dumbbell', /\b(gym|cult|fitness|yoga|turf|badminton|football|cricket|sports|pickleball)\b/],
  ['pizza', /\b(pizza|pizzas|pizzeria|domino'?s)\b/],
  ['cake', /\b(cake|cakes|bakery|dessert|desserts|ice ?cream|gelato|waffle|waffles|sweets|brownie)\b/],
  ['martini', /\b(cocktail|cocktails|martini|lounge|club|gin|vodka|whisk(?:e)?y|rum|tequila|shots?|mojito|mojitos|sangria)\b/],
  ['wine', /\b(wine|wines|vineyard|prosecco|champagne)\b/],
  ['beer', /\b(bar|pub|brew\w*|beer|beers|pint|pints|pitcher|taproom|tavern|ale|lager|toit|social)\b/],
  ['coffee', /\b(cafe|café|coffee|chai|tea|latte|cappuccino|espresso|starbucks|tokai)\b/],
  ['utensils', /\b(restaurant|kitchen|dinner|lunch|breakfast|brunch|food|biryani|dhaba|thali|swiggy|zomato|burger|burgers|momo|momos|eatery|bistro|grill|diner|canteen|meal|meals|naan|paneer|chicken|dosa|idli)\b/],
];

/** The kind a piece of text names, if any. */
export function kindOfText(text: string): BillIconName | undefined {
  const t = text.toLowerCase();
  return RULES.find(([, re]) => re.test(t))?.[0];
}

/** A bill's icon: its name, else the kind most of its lines are, else a receipt. */
export function billIcon(bill: Bill): BillIconName {
  const byName = kindOfText(bill.name);
  if (byName) return byName;
  const lines = receiptOf(bill.id)?.lines ?? [];
  const count = new Map<BillIconName, number>();
  for (const l of lines) {
    const k = kindOfText(l.name);
    if (k) count.set(k, (count.get(k) ?? 0) + 1);
  }
  let best: BillIconName = 'receipt';
  let most = 0;
  for (const [k, n] of count) if (n > most) [best, most] = [k, n];
  return best;
}
