import { describe, it, expect } from "vitest";
import { customerNote, isRecoveryMetadata } from "./orderNotes";

describe("order note privacy", () => {
  it("hides abandoned-checkout recovery metadata", () => {
    const n = JSON.stringify({ cart_data: [{ productId: "x", quantity: 1 }], source: "abandoned_checkout", rating: 40 });
    expect(isRecoveryMetadata(n)).toBe(true);
    expect(customerNote(n)).toBeNull();
  });
  it("keeps a real customer note", () => {
    expect(customerNote("  Call before delivery ")).toBe("Call before delivery");
  });
  it("keeps a customer note embedded in recovery metadata", () => {
    expect(customerNote(JSON.stringify({ cart_data: [], customer_note: "Gate 2" }))).toBe("Gate 2");
  });
  it("does not treat unrelated JSON-like text as metadata", () => {
    expect(customerNote('{"size":"XL"}')).toBe('{"size":"XL"}');
  });
});
