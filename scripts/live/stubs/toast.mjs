// components/Toast: records what would have been shown.
export const toasts = [];
export function showToast(text) {
  toasts.push(text);
}
export function hideToast() {}
export const TOAST_LIFT = 100;
