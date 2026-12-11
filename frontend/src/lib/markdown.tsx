import type { ReactNode } from "react";

/** The assistant answer is "body + **Limitations** + **Sources**". The structured fields render the latter two. */
export function answerBody(answer: string): string {
  const cut = answer.search(/\n\s*\*\*(Limitations|Sources)\*\*/);
  return (cut >= 0 ? answer.slice(0, cut) : answer).trim();
}

/** Inline: **bold** and [n] citation markers. */
export function renderInline(text: string, onCite?: (n: number) => void, valid?: Set<number>): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[(\d{1,2})\]/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={k++} className="font-semibold text-fg">{renderInline(m[1], onCite, valid)}</strong>);
    else if (valid && !valid.has(Number(m[2]))) out.push(m[0]);          // "[7]" with no matching source stays plain text
    else {
      const n = Number(m[2]);
      out.push(
        <button key={k++} type="button" onClick={() => onCite?.(n)} aria-label={`Source ${n}`} data-cite={n}
          className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-0.5 items-center justify-center rounded-md bg-accent-soft px-1 text-[10px] font-bold text-accent-strong ring-1 ring-inset ring-accent/30 transition hover:bg-accent hover:text-accent-on">{n}</button>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdownish({ text, onCite, valid }: { text: string; onCite?: (n: number) => void; valid?: Set<number> }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      blocks.push(<ul key={blocks.length} className="my-2 list-disc space-y-1 pl-5 marker:text-accent">{list.map((l, i) => <li key={i}>{renderInline(l, onCite, valid)}</li>)}</ul>);
      list = [];
    }
  };
  for (const line of text.split("\n")) {
    const b = line.match(/^\s*[-*]\s+(.*)$/);
    if (b) { list.push(b[1]); continue; }
    flush();
    if (line.trim()) blocks.push(<p key={blocks.length} className="my-2">{renderInline(line, onCite, valid)}</p>);
  }
  flush();
  return <div className="text-[15px] leading-7 text-fg/90">{blocks}</div>;
}
