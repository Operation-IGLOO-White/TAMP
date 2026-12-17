import { useQuery } from "@tanstack/react-query";

export type Listing = {
  listing: string;
  provider: string;
  estimateZar: number;
  category: string;
  registration?: string;
};
export type Point = { lat: number; lng: number };
export type Invoice = {
  id: string;
  status: "ISSUED" | "PAID" | "SETTLED" | "REFUNDED";
  refunded?: number;
  total: number;
  issuedAt: string;
  dueAt: string;
  paidAt?: string;
  paidOutAt?: string;
  held?: boolean;
  reported?: string;
  rejected?: boolean;
  instructions?: string;
  fee?: number;
  net?: number;
};
export type MarketIssue = {
  id: string;
  by: string;
  reason: string;
  status: "OPEN" | "RESOLVED" | "REFUND_PENDING" | "REFUNDED";
  note?: string;
  amount?: number;
  at: string;
};
export type Booking = {
  customer?: string | null;
  case?: MarketIssue;
  cancellation?: { by: string; reason: string };
  invoice?: Invoice | null;
  id: string;
  name: string;
  registration: string;
  price: number;
  stage: string;
  position?: Point & { at: string };
  pictures?: string[];
  contact?: string;
  rating?: number;
  testCode?: string;
  events: { stage: string; at: string }[];
};
export type Quote = {
  booking?: Booking;
  id: string;
  pickup: string;
  delivery: string;
  notes: string;
  photos?: string[];
  search: {
    origin: Point;
    destination: Point;
    pickup: string | null;
    weightKg: number | null;
    volumeM3: number | null;
    covered: boolean;
    assistance: boolean;
  };
  offers: {
    split?: { rate: number; fee: number; net: number };
    vehicle: Listing;
    state: string;
    expires: string;
    history: { by: string; price: number; at: string }[];
  }[];
};
export async function marketApi<T>(path: string, body?: object, token?: string): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch("/api/v1/market/" + path, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "X-TAMP-Request": "1",
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { "X-Market-Key": token } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : null,
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : typeof data.error === "string"
          ? data.error
          : "Check the request and try again.",
    );
  return data;
}
export function useMarketInbox(id: string, enabled = true) {
  return useQuery({
    queryKey: ["market-inbox", id],
    queryFn: () => marketApi<Quote[]>("inbox"),
    enabled,
    refetchInterval: (q) => (q.state.data?.some((v) => activeJob(v)) ? 10000 : 30000),
    retry: false,
  });
}

export function activeJob(q: Quote) {
  return !!q.booking && !["DELIVERED", "CANCELLED"].includes(q.booking.stage);
}


export function marketWorkCount(rows: Quote[] | undefined) {
  return rows?.filter(quote => !quote.booking && quote.offers[0]?.state === "TRANSPORTER").length ?? 0;
}

export type SavedAddress = Point & { label: string; province: string; ref: string; kind: "origin" | "destination" };
export type MarketPreferences = {
  addresses?: Record<string, SavedAddress>;
  drivers?: Record<string, { name: string; ref: string; kind: "driver" }>;
};
export type MarketAccount = { email: string; hasPassword: boolean; preferences: MarketPreferences; rows: (Quote & { archived: boolean })[] };
