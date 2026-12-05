// expo-secure-store, in memory. `items` is there for the checks to look at.
export const items = new Map();
export async function getItemAsync(k) {
  return items.has(k) ? items.get(k) : null;
}
export async function setItemAsync(k, v) {
  items.set(k, v);
}
export async function deleteItemAsync(k) {
  items.delete(k);
}
