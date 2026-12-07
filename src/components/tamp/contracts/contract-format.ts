export const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const label = (value: string) =>
  value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
export const money = (amount: string) =>
  Number(amount).toLocaleString("en-ZA", { style: "currency", currency: "ZAR" });
export const dateLabel = (value: string) =>
  new Date(`${value}T12:00:00+02:00`).toLocaleDateString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  });
