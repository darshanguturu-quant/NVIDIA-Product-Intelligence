import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DEFAULT_CELL, partsPicked, requirementsFor, toUsda } from "@/lib/twin";
import TwinPage from "@/pages/TwinPage";
import recommendGmsl from "./fixtures/real/recommend_gmsl.json";
import { mockFetch, renderApp } from "./utils";

describe("digital twin logic", () => {
  it("turns the cell design into catalog requirements", () => {
    expect(requirementsFor(DEFAULT_CELL)).toEqual({ category: ["system"], min_gmsl_inputs: 4, min_temp_c_lte: -20 });
    expect(requirementsFor({ ...DEFAULT_CELL, link: "poe", minAmbientC: null, minMemoryGb: 32 }))
      .toEqual({ category: ["system"], features: ["poe"], min_ethernet_ports: 4, min_ram_gb: 32 });
  });
  it("counts parts deterministically", () => {
    expect(partsPicked(0, 1)).toBe(0);
    expect(partsPicked(16, 1)).toBe(8); // 16 m of belt travel at one part every 2 m
  });
  it("exports one USD camera per configured camera", () => {
    const usd = toUsda({ ...DEFAULT_CELL, cameras: 3 });
    expect(usd.startsWith("#usda 1.0")).toBe(true);
    expect(usd.match(/def Camera /g)).toHaveLength(3);
    expect(usd.split("{").length).toBe(usd.split("}").length);
  });
});

describe("Twin page", () => {
  it("says it is not Omniverse and checks hardware through the real recommend endpoint", async () => {
    const m = mockFetch({ "POST /api/recommend": recommendGmsl });
    renderApp(<TwinPage />);
    expect(screen.getByRole("note")).toHaveTextContent("does not use NVIDIA Omniverse");
    await userEvent.click(screen.getByRole("button", { name: "Check catalog hardware" }));
    expect(await screen.findByRole("region", { name: "Hardware check" })).toHaveTextContent("EAC-2100");
    expect((m.last("/recommend")!.body as { requirements: { min_gmsl_inputs: number } }).requirements.min_gmsl_inputs).toBe(4);
  });
});
