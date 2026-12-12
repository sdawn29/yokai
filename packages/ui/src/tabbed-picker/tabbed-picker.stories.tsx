import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, waitFor, within } from 'storybook/test';
import { Button } from '../button/button';
import { GhostIcon, TerminalIcon, WrenchIcon } from '../icons';
import { PickerSlider, TabbedPicker } from './tabbed-picker';

const meta = { title: 'Controls/Tabbed Picker', component: TabbedPicker } satisfies Meta<typeof TabbedPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Models: Story = {
  args: {
    label: 'Model', groupLabel: 'Agents', searchLabel: 'Search agents or models', value: 'standard', onValueChange: () => {},
    groupChangeNotice: 'Switching agent starts a fresh session.',
    emptyGroup: (group) => <p className="px-2 py-2.5 text-ui">{group.label} has no model yet.</p>,
    groups: [
      { id: 'cursor', label: 'Cursor', icon: <TerminalIcon size={14} />, items: [
        { value: 'standard', label: 'Standard' }, { value: 'fast', label: 'Fast', keywords: ['cursor-fast-v2'] },
      ] },
      { id: 'codex', label: 'Codex', icon: <WrenchIcon size={14} />, items: [{ value: 'codex-default', label: 'Codex default', hasOptions: true }] },
      { id: 'local', label: 'Local', icon: <GhostIcon size={14} />, items: [] },
    ],
  },
  render: function Models(args) {
    const [value, setValue] = useState(args.value);
    return <div className="flex min-h-128 items-end justify-end p-4">
      <TabbedPicker {...args} value={value} onValueChange={setValue} />
    </div>;
  },
};

/** One agent with more models than fit, to check the list scrolls. */
export const LongList: Story = {
  ...Models,
  args: {
    ...Models.args,
    groups: [
      { id: 'ollama', label: 'Ollama', icon: <GhostIcon size={14} />,
        items: Array.from({ length: 30 }, (_, index) => ({ value: 'local-' + (index + 1), label: 'Local model ' + (index + 1) })) },
      ...Models.args.groups,
    ],
  },
};

const efforts = [
  { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High', detail: 'Recommended' }, { value: 'max', label: 'Max' },
];

export const ModelSettings: Story = {
  ...Models,
  render: function ModelSettings(args) {
    const [value, setValue] = useState(args.value);
    const [effort, setEffort] = useState('low');
    return <div className="flex min-h-128 items-end justify-end p-4">
      <TabbedPicker {...args} value={value} onValueChange={setValue}
        triggerDetail={value === 'codex-default' ? efforts.find((item) => item.value === effort)?.label : undefined}
        settings={{
          required: (next) => next === 'codex-default',
          showForSelection: value === 'codex-default',
          render: (next, { close }) => <div className="rule-t flex flex-wrap items-center justify-between gap-2 p-2">
            <PickerSlider label="Effort" value={effort} items={efforts} onValueChange={setEffort} />
            <Button type="button" variant="primary" onClick={() => { setValue(next); close(); }}>Use model</Button>
          </div>,
        }} />
    </div>;
  },
};

export const AgentInteraction: Story = {
  ...ModelSettings,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Model' }));
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Model' });
    const agent = createAgent();
    const result = await agent.act({ steps: [{ ref: 'Codex', action: 'press' }] });
    await expect(result.ok, result.error?.message).toBe(true);
    await expect(within(dialog).getByRole('tab', { name: 'Codex' })).toHaveAttribute('aria-selected', 'true');
    // The popup fades in, so visibility settles a moment after it opens.
    await waitFor(() => expect(within(dialog).getByText('Switching agent starts a fresh session.')).toBeVisible());
    await userEvent.click(within(dialog).getByRole('option', { name: 'Codex default' }));
    const slider = within(dialog).getByRole('slider', { name: 'Effort' });
    slider.focus();
    await userEvent.keyboard('{End}');
    await expect(slider).toHaveAttribute('aria-valuetext', 'Max');
    const confirm = await agent.act({ steps: [{ ref: 'Use model', action: 'press' }] });
    await expect(confirm.ok, confirm.error?.message).toBe(true);
    await expect(dialog).not.toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Model' })).toHaveFocus();
  },
};
