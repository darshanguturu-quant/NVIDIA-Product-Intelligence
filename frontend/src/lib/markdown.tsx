import type { ReactNode } from "react";

/** The assistant answer is "body + **Limitations** + **Sources**". The structured fields render the latter two. */
export function answerBody(answer: string): string {
  const cut = answer.search(/\n\s*\*\*(Limitations|Sources)\*\*/);
  return (cut >= 0 ? answer.slice(0, cut) : answer).trim();
}

/** Inline: **bold** and [n] citation markers. */
export function renderInline(text: string, onCite?: (n: number) => void): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\[(\d{1,2})\]/g;
  let last = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) out.push(<strong key={k++} className="font-semibold text-ink-900">{m[1]}</strong>);
    else {
      const n = Number(m[2]);
      out.push(
        <button key={k++} type="button" onClick={() => onCite?.(n)} aria-label={`Source ${n}`} data-cite={n}
          className="mx-0.5 inline-flex h-4 min-w-4 -translate-y-0.5 items-center justify-center rounded bg-nv-light px-1 text-[10px] font-bold text-nv-dark hover:bg-nv hover:text-ink-950">{n}</button>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdownish({ text, onCite }: { text: string; onCite?: (n: number) => void }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      blocks.push(<ul key={blocks.length} className="my-2 list-disc space-y-1 pl-5 marker:text-nv">{list.map((l, i) => <li key={i}>{renderInline(l, onCite)}</li>)}</ul>);
      list = [];
    }
  };
  for (const line of text.split("\n")) {
    const b = line.match(/^\s*[-*]\s+(.*)$/);
    if (b) { list.push(b[1]); continue; }
    flush();
    if (line.trim()) blocks.push(<p key={blocks.length} className="my-1.5">{renderInline(line, onCite)}</p>);
  }
  flush();
  return <div className="text-sm leading-relaxed text-ink-700">{blocks}</div>;
}
