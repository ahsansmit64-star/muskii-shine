import { describe, expect, it } from "vitest";
import { isPrimaryAdmin, isReservedUsername, formatLockout, isAllowedClerkOrigin } from "./admin-identity";

describe("primary admin identity", () => {
  it("permits only the verified primary email with the reserved admin username", () => {
    expect(isPrimaryAdmin("naildairiesbymuskiii@gmail.com", true, "Admin_NbM_1")).toBe(true);
    expect(isPrimaryAdmin("naildairiesbymuskiii@gmail.com", false, "Admin_NbM_1")).toBe(false);
    expect(isPrimaryAdmin("admin_nbm_1@nailbymuskii.app", true, "Admin_NbM_1")).toBe(false);
    expect(isPrimaryAdmin("naildairiesbymuskiii@gmail.com", true, "customer_one")).toBe(false);
    expect(isPrimaryAdmin(null, true, "Admin_NbM_1")).toBe(false);
  });
  it("reserves the admin username case-insensitively", () => {
    expect(isReservedUsername("Admin_NbM_1")).toBe(true);
    expect(isReservedUsername("admin_nbm_1")).toBe(true);
    expect(isReservedUsername("customer_one")).toBe(false);
  });
  it("counts down the requested 900-second interval", () => {
    expect(formatLockout(900)).toBe("15:00");
    expect(formatLockout(899)).toBe("14:59");
    expect(formatLockout(0)).toBe("00:00");
  });
  it("accepts only HTTPS Lovable preview hosts, the storefront, and local development", () => {
    expect(isAllowedClerkOrigin("https://id-preview--abc123.lovable.app")).toBe(true);
    expect(isAllowedClerkOrigin("https://muskii-shine.lovable.app")).toBe(true);
    expect(isAllowedClerkOrigin("http://localhost:8080")).toBe(true);
    expect(isAllowedClerkOrigin("https://attacker.example")).toBe(false);
    expect(isAllowedClerkOrigin("http://preview.lovable.app")).toBe(false);
    expect(isAllowedClerkOrigin("https://nested.preview.lovable.app")).toBe(false);
  });
});