export const marketLinkStorageKey = "tamp.market.saved-link";

export function readSavedMarketLink() {
  try {
    return localStorage.getItem(marketLinkStorageKey);
  } catch {
    return null;
  }
}
