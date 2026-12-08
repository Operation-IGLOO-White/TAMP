import { describe, expect, it } from "vitest";
import { contractReference } from "./contract-loads";
import type { Load } from "@/types/domain";

describe("contract references", () => {
  it("uses the structured reference", () => {
    expect(contractReference({ id: "LD-CT-123", contractId: "CT-1" } as Load)).toBe("CT-1");
  });
  it("recognises older generated loads without mislabelling manually posted work", () => {
    const specialRequirements = "Contract CT-2: Weekly deliveries. 2 drivers per truck required.";
    expect(contractReference({ id: "LD-CT-123", specialRequirements } as Load)).toBe("CT-2");
    expect(contractReference({ id: "LD-123", specialRequirements } as Load)).toBeUndefined();
  });
});
