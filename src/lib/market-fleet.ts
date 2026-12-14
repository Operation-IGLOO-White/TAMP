import type { BodyType, MarketSettings } from "@/types/domain";

export function isLocal(type: BodyType) {
  return type === "BAKKIE" || type === "PANEL_VAN" || type === "MINI_TRUCK";
}

export function marketFor(type: BodyType, previous?: MarketSettings): MarketSettings {
  const settings: MarketSettings = previous ?? {
    mode: "OFF", category: "HEAVY_TRUCK", serviceRadiusKm: 30, minimumCharge: 0,
    ratePerKm: 0, loadingAssistance: false, helpers: 0, covered: false,
    immediate: false, scheduled: true, selfDrive: false,
  };
  if (isLocal(type)) return { ...settings, category: type, mode: "MARKET" };
  return { ...settings, category: settings.category === "MEDIUM_TRUCK" ? "MEDIUM_TRUCK" : "HEAVY_TRUCK" };
}

export function marketError(m: MarketSettings) {
  if (m.mode === "OFF") return;
  if (!Number.isInteger(m.serviceRadiusKm) || m.serviceRadiusKm < 1 || m.serviceRadiusKm > 500)
    return "Enter a service radius of 1–500 km.";
  if (![m.minimumCharge, m.ratePerKm].every(n => Number.isFinite(n) && n >= 0 && n <= 1000000 && Math.abs(n*100 - Math.round(n*100)) < 0.000001)
      || !(m.minimumCharge || m.ratePerKm)) return "Set a positive minimum charge or rate per km in rand and cents.";
  if (!Number.isInteger(m.helpers) || m.helpers < 0 || m.helpers > 20) return "Enter 0–20 helpers.";
  if (!m.immediate && !m.scheduled) return "Select immediate or scheduled Market jobs.";
  return undefined;
}
