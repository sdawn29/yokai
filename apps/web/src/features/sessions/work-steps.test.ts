import assert from 'node:assert/strict';
import test from 'node:test';
import { groupWorkSteps, isCurrentStep, summarizeWorkSteps } from '@yokai/workbench-contract';
import type { AgentWorkStep } from '@yokai/workbench-contract';

const tool = (title: string, kind?: 'read' | 'edit' | 'execute' | 'search', status: 'running' | 'completed' | 'failed' = 'completed'): AgentWorkStep =>
  ({ kind: 'tool', title, status, ...(kind && { tool: kind }) });

test('calls and thoughts in a row are one run, and a message ends it', () => {
  const steps: AgentWorkStep[] = [
    tool('Read a', 'read'), { kind: 'thought', text: 'hmm' }, tool('Read b', 'read'),
    { kind: 'message', text: 'Found it.' },
    tool('Run tests', 'execute', 'running'),
  ];
  const groups = groupWorkSteps(steps);
  assert.equal(groups.length, 3);
  assert.deepEqual(groups.map((group) => 'run' in group ? `run@${group.start}:${group.run.length}` : group.message), ['run@0:3', 'Found it.', 'run@4:1']);
});

test('a run is named for the step in progress, or summarized once it is over', () => {
  const run: AgentWorkStep[] = [tool('Read a', 'read'), tool('Read b', 'read'), tool('Search x', 'search'), tool('Run tests', 'execute'), { kind: 'thought', text: 'ok' }];
  assert.equal(run.some(isCurrentStep), false);
  assert.equal(summarizeWorkSteps(run), 'Searched once, read 2 files, ran 1 command');
  assert.equal(isCurrentStep({ kind: 'thought', text: 'ok', live: true }), true);
  assert.equal(isCurrentStep(tool('Run tests', 'execute', 'running')), true);
  assert.equal(summarizeWorkSteps([{ kind: 'thought', text: 'ok' }]), 'Thought');
  assert.equal(summarizeWorkSteps([tool('Odd'), tool('Odder')]), 'Used 2 tools');
});
