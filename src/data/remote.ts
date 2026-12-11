/**
 * Where the store tells the server about a change it has just made on the phone. In demo mode
 * nothing is registered and the store works on its own, exactly as before. In live mode
 * `sync.ts` registers itself here, sends each change to the matching endpoint and puts the
 * server's answer back into the store (the server's numbers are the truth).
 *
 * Every call comes AFTER the store's own instant change, and returns at once: the sending
 * happens in the background, one change at a time per bill.
 */
import type { Receipt } from './receipt';
import type { Bill, PersonId } from './types';

/** A payment marked (or un-marked) on Settle up. `got` is a part payment. */
export type PaymentChange = { from: PersonId; to: PersonId; amount: number; done: boolean; got?: number };

export type FriendAction = 'send' | 'accept' | 'ignore' | 'cancel' | 'unfriend';

export interface Remote {
  /**
   * A bill made on the phone (Check it, Quick bill). `reveal` for a Quick bill that's ready;
   * `scanId` when Check it was filled from a scan.
   */
  createBill(bill: Bill, receipt: Receipt, opts: { reveal: boolean; scanId?: string }): void;
  /** Its receipt changed: lines, add-ons, who had what or who paid. */
  receiptChanged(bill: Bill): void;
  /** A bill's new name (Edit bill). */
  renameBill(bill: Bill): void;
  /** Who's on it. */
  billPeople(bill: Bill): void;
  /** Into a group, out of one, or from one to another. */
  moveBill(bill: Bill, from: string | undefined): void;
  reveal(bill: Bill): void;
  reopen(bill: Bill): void;
  /** One payment of a bill or a group. */
  payment(bill: Bill, change: PaymentChange): void;
  createGroup(group: Bill): void;
  editGroup(group: Bill): void;
  groupPeople(group: Bill): void;
  /** Deletes it once Undo has had its moment. Returns a function that calls it off (Undo). */
  deleteGroup(group: Bill): () => void;
  /** Deletes a bill once Undo has had its moment, as `deleteGroup` does. Returns Undo. */
  deleteBill(bill: Bill): () => void;
  /** Your name or UPI ID (Profile). */
  saveMe(change: { name?: string; upi?: string | null }): void;
  /** A friend request sent, accepted, ignored or taken back, or a friend dropped. */
  friend(action: FriendAction, id: PersonId): void;
}

let current: Remote | null = null;

export function setRemote(r: Remote | null) {
  current = r;
}

/** The server link, in live mode; null in demo mode. */
export const remote = (): Remote | null => current;
