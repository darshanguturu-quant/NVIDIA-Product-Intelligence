import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { answerBody, Markdownish } from "@/lib/markdown";
import userEvent from "@testing-library/user-event";

describe("markdown helpers", () => {
  it("splits the body from the backend-appended Limitations/Sources", () => {
    const a = "**Answer** x [1]\n- y [2]\n\n**Limitations**\n- l\n\n**Sources**\n[1] f.pdf, page 1 - a: v";
    expect(answerBody(a)).toBe("**Answer** x [1]\n- y [2]");
    expect(answerBody("plain")).toBe("plain");
  });
  it("renders bold, bullets and clickable citations", async () => {
    const onCite = vi.fn();
    render(<Markdownish text={"**Answer** 275 TOPS [1]\n- AGX Orin: 64 GB [2]"} onCite={onCite} />);
    expect(screen.getByText("Answer").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Source 2" }));
    expect(onCite).toHaveBeenCalledWith(2);
    expect(screen.getByText(/275 TOPS/)).toBeInTheDocument(); // number text untouched
  });
});
