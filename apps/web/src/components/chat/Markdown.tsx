import { Fragment } from "react";
import { parseMarkdown, type Inline } from "@/lib/chat/markdown";

function Inlines({ items }: { items: Inline[] }) {
  return (
    <>
      {items.map((it, i) => {
        switch (it.type) {
          case "link":
            return (
              <a
                key={i}
                href={it.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent break-words underline"
              >
                {it.text}
              </a>
            );
          case "bold":
            return <strong key={i}>{it.text}</strong>;
          case "italic":
            return <em key={i}>{it.text}</em>;
          case "code":
            return (
              <code key={i} className="bg-surface rounded px-1 text-[0.9em]">
                {it.text}
              </code>
            );
          default:
            return <Fragment key={i}>{it.text}</Fragment>;
        }
      })}
    </>
  );
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 leading-relaxed">
      {parseMarkdown(text).map((b, i) => {
        if (b.type === "heading")
          return (
            <h3 key={i} className="font-semibold">
              <Inlines items={b.inlines} />
            </h3>
          );
        if (b.type === "list") {
          const List = b.ordered ? "ol" : "ul";
          return (
            <List
              key={i}
              className={`flex flex-col gap-1 pl-5 ${b.ordered ? "list-decimal" : "list-disc"}`}
            >
              {b.items.map((item, j) => (
                <li key={j}>
                  <Inlines items={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i}>
            <Inlines items={b.inlines} />
          </p>
        );
      })}
    </div>
  );
}
