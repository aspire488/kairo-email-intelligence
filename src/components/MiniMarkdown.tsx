import React from 'react';

// Renders the small markdown subset Gemini uses (headings, bullets, **bold**, `code`)
// as React elements. No HTML is ever injected, so model output cannot run script.
function inline(text: string, key: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={`${key}-${i}`} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={`${key}-${i}`} className="font-mono-tech text-[0.9em]">{part.slice(1, -1)}</code>;
    return part;
  });
}

export const MiniMarkdown: React.FC<{ text: string }> = ({ text }) => {
  const blocks: React.ReactNode[] = [];
  let list: React.ReactNode[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={`ul-${blocks.length}`} className="list-disc pl-5 space-y-1">{list}</ul>);
    list = [];
  };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) return void list.push(<li key={i}>{inline(bullet[1], `l${i}`)}</li>);
    flush();
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) return void blocks.push(<p key={i} className="font-semibold mt-3 first:mt-0">{inline(heading[1], `h${i}`)}</p>);
    if (line.trim()) blocks.push(<p key={i}>{inline(line, `p${i}`)}</p>);
  });
  flush();
  return <div className="space-y-2">{blocks}</div>;
};
