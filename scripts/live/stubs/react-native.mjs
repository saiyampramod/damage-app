// The bits of react-native the data layer uses.
export const Platform = { OS: 'ios' };
const listeners = new Set();
export const AppState = {
  currentState: 'active',
  addEventListener(_type, fn) {
    listeners.add(fn);
    return { remove: () => listeners.delete(fn) };
  },
  /** For the checks: pretend the app went to the back or came to the front. */
  emit(state) {
    listeners.forEach((fn) => fn(state));
  },
};
