import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

interface PlanViewerProps {
  content: string | null;
}

export function PlanViewer({ content }: PlanViewerProps) {
  // No `h-full` on either branch: this sits in a capped, scrolling footer, so
  // filling the parent would hold the footer open at its maximum and starve the
  // plan list above it. Let both states size to their content instead.
  if (!content) {
    return <p className="text-slate-500 text-center">Selecione um plano para ver</p>;
  }

  return (
    <div className="prose prose-invert prose-sm max-w-none">
      <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
    </div>
  );
}
