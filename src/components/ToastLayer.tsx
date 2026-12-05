import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

/**
 * Where the toast is drawn. On an iPhone, in a layer over the whole window: iOS shows the screens
 * that slide up over everything (Check it, the camera, the + screen; `fullScreenModal` in the root
 * layout) on top of the root layout, so a toast drawn there sat underneath them, and Check it's
 * messages (why a scan failed, Removed with Undo) never showed on an iPhone (found 5 Dec, from a
 * screen recording). `FullWindowOverlay` lets every touch through except on the toast itself, so
 * Undo still works. Android draws those screens inside the same view, so there the toast stays
 * right where the root layout puts it. The web build has its own file (`ToastLayer.web.tsx`) for
 * the same reason as the iPhone: its pop-ups are drawn in a layer of their own.
 */
export function ToastLayer({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'ios') return children;
  return <FullWindowOverlay>{children}</FullWindowOverlay>;
}
