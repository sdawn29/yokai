import { Button, Modal } from '@yokai/ui';
import type { GitProblem } from './use-git';

/** What Git said when an action started from the composer did not finish. */
export function GitProblemDialog({ title, problem, onClose }: { title: string; problem?: GitProblem; onClose(): void }) {
  return <Modal title={title} open={Boolean(problem)} onOpenChange={(open) => { if (!open) onClose(); }}>
    <pre className="m-0 mt-2 max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere font-mono text-xs text-muted">{problem?.detail}</pre>
    <div className="mt-4 flex justify-end"><Button variant="primary" onClick={onClose}>Close</Button></div>
  </Modal>;
}
