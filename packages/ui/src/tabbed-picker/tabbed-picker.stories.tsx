import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createAgent } from '@ui-sdk/react/agent';
import { expect, waitFor, within } from 'storybook/test';
import { Button } from '../button/button';
import { GhostIcon, TerminalIcon, WrenchIcon } from '../icons';
import { PickerChoices, TabbedPicker } from './tabbed-picker';

const meta = { title: 'Controls/Tabbed Picker', component: TabbedPicker } satisfies Meta<typeof TabbedPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Models: Story = {
  args: {
    label: 'Model', groupLabel: 'Agents', searchLabel: 'Search agents or models', value: 'standard', onValueChange: () => {},
    groups: [
      { id: 'cursor', label: 'Cursor', icon: <TerminalIcon size={14} />, items: [
        { value: 'standard', label: 'Standard' }, { value: 'fast', label: 'Fast', keywords: ['cursor-fast-v2'] },
      ] },
      { id: 'codex', label: 'Codex', icon: <WrenchIcon size={14} />, items: [{ value: 'codex-default', label: 'Codex default' }] },
      { id: 'mock', label: 'Mock', icon: <GhostIcon size={14} />, items: [{ value: 'mock-agent', label: 'Mock agent' }] },
    ],
  },
  render: function Models(args) {
    const [value, setValue] = useState(args.value);
    return <div className="flex min-h-96 items-end justify-end p-4">
      <TabbedPicker {...args} value={value} onValueChange={setValue} />
    </div>;
  },
};

export const AgentInteraction: Story = {
  ...Models,
  render: function AgentInteraction(args) {
    const [value, setValue] = useState(args.value);
    const [effort, setEffort] = useState('low');
    return <div className="flex min-h-96 items-end justify-end p-4">
      <TabbedPicker {...args} value={value} onValueChange={setValue} nextStep={{
        start: (value) => value === 'codex-default',
        render: (value, back, close) => <>
          <div className="p-2">
            <PickerChoices label="Effort" value={effort} items={[
              { value: 'low', label: 'Low' },
              { value: 'high', label: 'High' },
            ]} onValueChange={setEffort} />
            <div className="mt-2 flex items-center justify-between">
              <Button type="button" onClick={back}>Back to models</Button>
              <Button type="button" onClick={() => { setValue(value); close(); }}>Confirm effort</Button>
            </div>
          </div>
        </>,
      }} />
    </div>;
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Model' }));
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Model' });
    const agent = createAgent();
    const result = await agent.act({ steps: [{ ref: 'Codex', action: 'press' }] });
    await expect(result.ok, result.error?.message).toBe(true);
    await expect(within(dialog).getByRole('tab', { name: 'Codex' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(within(dialog).getByRole('option', { name: 'Codex default' }));
    await expect(agent.snapshot().some(({ label }) => label === 'Confirm effort')).toBe(true);
    const back = await agent.act({ steps: [{ ref: 'Back to models', action: 'press' }] });
    await expect(back.ok, back.error?.message).toBe(true);
    await userEvent.click(within(dialog).getByRole('option', { name: 'Codex default' }));
    const choose = await agent.act({ steps: [{ ref: 'Effort', action: 'setValue', args: ['High'] }] });
    await expect(choose.ok, choose.error?.message).toBe(true);
    await expect(within(dialog).getByRole('radio', { name: 'High' })).toBeChecked();
    const confirm = await agent.act({ steps: [{ ref: 'Confirm effort', action: 'press' }] });
    await expect(confirm.ok, confirm.error?.message).toBe(true);
    await expect(dialog).not.toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Model' })).toHaveFocus();
  },
};

export const QuickSettings: Story = {
  ...Models,
  render: function QuickSettings(args) {
    const [effort, setEffort] = useState('medium');
    const [context, setContext] = useState('200k');
    const efforts = [
      { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' },
    ];
    return <div className="flex min-h-96 items-end justify-end p-4">
      <TabbedPicker {...args} triggerDetail={efforts.find(({ value }) => value === effort)?.label}
        settingsShortcut={{ label: 'Context length', value: context === '1m' ? '1M' : '200K' }}
        adjustment={{ label: 'Effort', items: efforts, value: effort, onValueChange: setEffort }}
        additionalSettings={<PickerChoices compact label="Context length" value={context} onValueChange={setContext}
          items={[{ value: '200k', label: '200K' }, { value: '1m', label: '1M' }]} />} />
    </div>;
  },
};

export const QuickSettingsAgent: Story = {
  ...QuickSettings,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole('button', { name: 'Model' });
    await userEvent.click(trigger);
    const dialog = within(canvasElement.ownerDocument.body).getByRole('dialog', { name: 'Model' });
    const controls = within(dialog);
    const slider = controls.getByRole('slider', { name: 'Effort' });
    const agent = createAgent();
    await expect(agent.snapshot().some(({ label }) => label === 'Effort')).toBe(true);
    const adjust = await agent.act({ steps: [{ ref: 'Effort', action: 'setValue', args: [2] }] });
    await expect(adjust.ok, adjust.error?.message).toBe(true);
    await expect(slider).toHaveAttribute('aria-valuetext', 'High');
    await within(trigger).findByText('High', { exact: true });
    const open = await agent.act({ steps: [{ ref: 'Browse models', action: 'press' }] });
    await expect(open.ok, open.error?.message).toBe(true);
    const search = await controls.findByRole('combobox', { name: 'Search agents or models' });
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.click(controls.getByRole('button', { name: 'Back to model settings' }));
    const browse = await controls.findByRole('button', { name: 'Browse models' });
    await waitFor(() => expect(browse).toHaveFocus());
    await expect(agent.snapshot().some(({ label }) => label === 'Context length')).toBe(true);
    const resize = await agent.act({ steps: [{ ref: 'Context length', action: 'setValue', args: ['1M'] }] });
    await expect(resize.ok, resize.error?.message).toBe(true);
    await controls.findByRole('radio', { name: '1M', checked: true });
  },
};
