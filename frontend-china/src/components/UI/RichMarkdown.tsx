import { memo, useEffect, useRef, useId } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeRaw from 'rehype-raw';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import rehypeSanitize from 'rehype-sanitize';
import mermaid from 'mermaid';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github.css';

mermaid.initialize({
  startOnLoad: false,
  theme: 'neutral',
  securityLevel: 'loose',
});

function MermaidBlock({ code }: { code: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, '_');

  useEffect(() => {
    if (!containerRef.current || !code.trim()) return;
    let cancelled = false;
    mermaid.render(`mermaid-${id}`, code).then(({ svg }) => {
      if (!cancelled && containerRef.current) {
        containerRef.current.innerHTML = svg;
      }
    }).catch(() => {
      if (!cancelled && containerRef.current) {
        containerRef.current.innerHTML = `<pre class="text-sm text-red-400">${code}</pre>`;
      }
    });
    return () => { cancelled = true; };
  }, [code, id]);

  return <div ref={containerRef} className="my-4 overflow-x-auto" />;
}

const components = {
  code({ className, children, ...props }: any) {
    const match = /language-(\w+)/.exec(className || '');
    const language = match ? match[1] : '';
    const text = String(children).replace(/\n$/, '');

    if (language === 'mermaid') {
      return <MermaidBlock code={text} />;
    }

    if (language) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }

    return (
      <code className="px-1.5 py-0.5 rounded bg-gray-700 text-pink-300 text-sm" {...props}>
        {children}
      </code>
    );
  },
  pre({ children }: any) {
    return <pre className="rounded-lg overflow-x-auto my-3 p-4 bg-gray-900 text-sm">{children}</pre>;
  },
};

interface RichMarkdownProps {
  content: string;
  className?: string;
}

const RichMarkdown = memo(function RichMarkdown({ content, className }: RichMarkdownProps) {
  if (!content) return null;

  return (
    <div className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeRaw, [rehypeHighlight, { detect: true }], rehypeKatex, rehypeSanitize] as any}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});

export default RichMarkdown;