import type { ReactNode } from 'react';

// react-dom is there on the web (react-native-web runs on it); the app has no types for it, and
// this one call is all it needs.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createPortal } = require('react-dom') as { createPortal: (node: ReactNode, into: Element) => ReactNode };

/**
 * The web build: the toast goes in its own layer on <body>, above the pop-ups (react-native-web
 * draws a Modal in a layer of its own at z-index 9999). It lets every touch through except on the
 * toast itself, so Undo still works.
 */
export function ToastLayer({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return children;
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 10000, pointerEvents: 'none', display: 'flex' }}>
      {children}
    </div>,
    document.body,
  );
}
