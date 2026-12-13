/** Pulls mermaid blocks (titled by the nearest heading) out of the project's own docs, so there is one source of truth. */
export interface Diagram { title: string; code: string }
export function extractDiagrams(markdown: string): Diagram[] {
  const out: Diagram[] = [];
  let heading = "Diagram", buf: string[] | null = null;
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (buf) {
      if (line.startsWith("```")) { out.push({ title: heading, code: buf.join("\n") }); buf = null; } else buf.push(line);
    } else if (line.startsWith("```mermaid")) buf = [];
    else { const m = /^#{1,3}\s+(.*)/.exec(line); if (m) heading = m[1].replace(/\s*\(.*\)$/, ""); }
  }
  return out;
}
