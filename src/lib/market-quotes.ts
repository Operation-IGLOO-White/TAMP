import { useQuery } from "@tanstack/react-query";

export type Listing = {
  listing: string;
  provider: string;
  estimateZar: number;
  category: string;
  registration?: string;
};
export type Quote = {
  id: string;
  pickup: string;
  delivery: string;
  notes: string;
  photos?: string[];
  search: {
    pickup: string | null;
    weightKg: number | null;
    volumeM3: number | null;
    covered: boolean;
    assistance: boolean;
  };
  offers: {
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
    refetchInterval: 30000,
    retry: false,
  });
}
