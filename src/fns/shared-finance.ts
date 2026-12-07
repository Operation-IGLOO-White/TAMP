import { useQuery } from "@tanstack/react-query";
import { useTamp } from "@/context/TampContext";
import { responseError } from "@/lib/api-errors";

export type SharedInvoice = {
  id: string; invoiceNumber: string; journeyId: string; agreementId: string; loadId: string;
  customerId: string; supplierId: string; customerName: string; supplierName: string;
  status: "ISSUED" | "PAID" | "SETTLED" | "VOID";
  currency: "ZAR"; subtotal: number; vatAmount: number; total: number;
  carrierPayout?: number; platformFee?: number; platformFeeRate?: number;
  waybillNumber: string; origin: string; destination: string; deliveryProofId: string;
  issuedAt: string; dueAt: string; paidAt: string | null; paidOutAt?: string | null;
  exceptionHolds?: {id:string;kind:string}[];
  holdReason: string | null;
  events: { action: string; at: string; reference?: string; note?: string | null }[];
};
export type SettlementAction = "RECORD_PAYMENT" | "RELEASE_PAYOUT" | "VOID" | "HOLD" | "RELEASE_HOLD";
export async function sharedFinanceRequest<T>(path = "", data?: unknown): Promise<T> {
  const response = await fetch(`/api/v1/shared-finance${path}`, {
    method: data === undefined ? "GET" : "POST", credentials: "include",
    headers: { "Content-Type": "application/json", "X-TAMP-Request": "1" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  if (!response.ok) throw new Error(await responseError(response, "Billing could not be updated. Please try again."));
  return response.json();
}
export function useSharedInvoices() {
  const { authParty } = useTamp();
  return useQuery({
    queryKey: ["shared-finance", authParty?.id, authParty?.activeOrganisationId],
    queryFn: () => sharedFinanceRequest<SharedInvoice[]>(),
    enabled: Boolean(authParty?.permissions?.includes("finance.read")), refetchInterval: 20000,
  });
}
