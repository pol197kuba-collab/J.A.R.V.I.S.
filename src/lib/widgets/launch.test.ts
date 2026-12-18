import { describe, expect, it } from "vitest";
import { takeListenParam } from "./launch";

describe("takeListenParam", () => {
  it("bez parametru nic nie robi", () => {
    expect(takeListenParam("https://x.app/jarvis")).toEqual({
      listen: false,
      cleaned: "https://x.app/jarvis",
    });
  });
  it("listen=1 włącza nasłuch i znika z adresu", () => {
    expect(takeListenParam("https://x.app/?listen=1")).toEqual({
      listen: true,
      cleaned: "https://x.app/",
    });
  });
  it("zostawia inne parametry", () => {
    const r = takeListenParam("https://x.app/rynki?tab=fund&listen=1");
    expect(r.listen).toBe(true);
    expect(r.cleaned).toBe("https://x.app/rynki?tab=fund");
  });
  it("listen=0 nie włącza, ale też znika", () => {
    expect(takeListenParam("https://x.app/?listen=0")).toEqual({
      listen: false,
      cleaned: "https://x.app/",
    });
  });
});
