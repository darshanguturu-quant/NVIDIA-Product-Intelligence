/** The diagrams are the .mmd files in docs/diagrams: the same files the VS Code Mermaid extension previews. */
export interface Diagram { title: string; code: string }

/** Ordered by file name; the title comes from the file's Mermaid frontmatter. */
export function toDiagrams(files: Record<string, string>): Diagram[] {
  return Object.keys(files).sort().map((path) => {
    const code = files[path].replace(/\r\n?/g, "\n");
    const title = /^---\n(?:.*\n)*?title:[ \t]*"?(.*?)"?[ \t]*\n(?:.*\n)*?---\n/.exec(code)?.[1];
    return { title: title || path.split("/").pop()!.replace(/\.mmd$/, ""), code };
  });
}

export const DIAGRAMS = toDiagrams(import.meta.glob("../../../docs/diagrams/*.mmd", { query: "?raw", import: "default", eager: true }) as Record<string, string>);
