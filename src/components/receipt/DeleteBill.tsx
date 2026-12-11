/**
 * Delete bill (the founder, 8–9 Dec): the last line of the ⋯ menu on the tagging screen
 * (`receipt/BillMenu`), only for the person who made the bill (`canDeleteBill`). It asks first;
 * then the page goes back and the bill goes for everyone on it, with Undo on the toast. Once money
 * has moved on it, it can't go (`billDeletion`, his pick): the sheet says why, because deleting it
 * would erase a payment that really happened. Tried first and dropped: red words at the end of the
 * page ("so lame"), a line in the hold-a-bill sheet, a cog by the bill's name.
 */
import { router } from 'expo-router';

import { billById, billDeletion, deleteBill, paidBack } from '@/data/store';
import type { Bill } from '@/data/types';
import { inr } from '@/lib/format';
import { backOrHome } from '@/lib/nav';

import { Sheet } from '../Sheet';
import { showToast } from '../Toast';

import { BigButton, SheetFoot, SheetHead, SheetNote } from './parts';

/** The bill is deleted once its page has gone, so it never flashes "This bill isn't here any more". */
const LEAVE_MS = 350;

export function DeleteBillSheet({ bill, open, onClose }: { bill: Bill; open: boolean; onClose: () => void }) {
  // Reads the example data, which changes in place: not memoised by the React Compiler.
  'use no memo';
  const way = billDeletion(bill);
  const group = bill.groupId ? billById(bill.groupId) : undefined;
  const title = way === 'goes' ? `Delete ${bill.name}?` : 'This bill can’t be deleted';
  const note =
    way === 'goes'
      ? group
        ? `Gone for everyone on it, and out of ${group.name}. Its items and who paid go with it.`
        : 'Gone for everyone on it. Its items and who paid go with it.'
      : way === 'paid'
        ? `${inr(paidBack(bill))} has already been paid on it, and deleting it would erase that. Edit it instead: what’s been paid stays.`
        : `Someone’s already paid through ${group?.name ?? 'its group'}, and this bill is part of it. Settle the group up first.`;

  function remove() {
    onClose();
    const b = bill;
    backOrHome();
    setTimeout(() => {
      const undo = deleteBill(b);
      showToast(`${b.name} deleted`, { undo });
    }, LEAVE_MS);
  }

  return (
    <Sheet open={open} onClose={onClose} label={title}>
      <SheetHead title={title} onClose={onClose} />
      <SheetNote>{note}</SheetNote>
      <SheetFoot>
        {way === 'paid' ? (
          <BigButton label="Got it" lime onPress={onClose} />
        ) : (
          <>
            <BigButton label="Cancel" onPress={onClose} />
            {way === 'goes' ? (
              <BigButton label="Delete" danger onPress={remove} />
            ) : (
              <BigButton
                label="Settle up"
                lime
                onPress={() => {
                  onClose();
                  if (group) router.push({ pathname: '/settle', params: { bill: group.id } });
                }}
              />
            )}
          </>
        )}
      </SheetFoot>
    </Sheet>
  );
}
