export const steps = [
  "BOOKED",
  "TO_PICKUP",
  "AT_PICKUP",
  "LOADED",
  "IN_TRANSIT",
  "AT_DELIVERY",
  "DELIVERED",
];
export const labels = [
  "Booked",
  "Heading to pickup",
  "At pickup",
  "Goods loaded",
  "In transit",
  "At destination",
  "Delivered",
];
export const stamp = (v: string) =>
  new Date(v).toLocaleString("en-ZA", {
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
    timeZone: "Africa/Johannesburg",
  }) + " SAST";
