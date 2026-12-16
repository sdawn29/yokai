import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuSub, MenuSubContent,
  MenuSubTrigger, MenuTrigger,
} from '@ui-sdk/react/menu';
import claudeLogo from '../../../../apps/web/src/features/sessions/assets/claude.svg';
import {
  ArrowUpIcon, Button, CheckIcon, ChevronRightIcon, FolderIcon, HandIcon, LightningIcon, ListChecksIcon, PaperclipIcon,
  PencilIcon, PlusIcon, SegmentedControl, SegmentedControlItem, ShieldWarningIcon, XIcon,
} from '../../src';
import './style.css';

const levels = [
  { id: 'ask', label: 'Ask', tone: 'text-ink', Icon: HandIcon },
  { id: 'edit', label: 'Accept edits', tone: 'text-violet', Icon: PencilIcon },
  { id: 'auto', label: 'Auto', tone: 'text-caution', Icon: LightningIcon },
  { id: 'full', label: 'Full access', tone: 'text-danger', Icon: ShieldWarningIcon },
];

const popup = 'ui-overlay-surface ui-popup-motion ui-edge z-50 w-56 rounded-surface p-1 shadow-overlay';
const row = 'flex h-control cursor-pointer items-center gap-2.5 rounded-control px-2.5 text-ui whitespace-nowrap data-highlighted:bg-selected';
const icon = 'grid size-4 shrink-0 place-items-center';

/** The end of a row. web.css pins its own indicator over the icon, so the tick is drawn here. */
function Tick({ on }: { on: boolean }) {
  return <span aria-hidden="true" className="ms-auto grid size-3.5 shrink-0 place-items-center">{on && <CheckIcon size={12} />}</span>;
}

function Mock() {
  const [layout, setLayout] = useState('submenu');
  const [chip, setChip] = useState('always');
  const [auto, setAuto] = useState('yes');
  const [plan, setPlan] = useState(false);
  const [access, setAccess] = useState('ask');
  const level = levels.find(({ id }) => id === access)!;
  const noAuto = auto === 'no';

  const levelRows = <MenuRadioGroup aria-label="Access" value={access} onValueChange={(value) => setAccess(String(value))}>
    {levels.map(({ id, label, tone, Icon }) => <MenuRadioItem key={id} value={id} closeOnSelect className={row}>
      <span aria-hidden="true" className={`${icon} ${tone}`}><Icon size={16} /></span>
      {label}
      {id === 'auto' && noAuto && <span className="text-caption text-subtle">asks here</span>}
      <Tick on={id === access} />
    </MenuRadioItem>)}
  </MenuRadioGroup>;

  return <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
    <header className="grid gap-2">
      <h1 className="m-0 text-xl font-semibold">Plus menu with access levels</h1>
      <p className="m-0 text-ui text-muted">Press + under the message. Every row is one line. Nothing is sent.</p>
      <div className="flex flex-wrap gap-2">
        <SegmentedControl aria-label="Access levels" value={layout} onValueChange={(value) => setLayout(String(value))}>
          <SegmentedControlItem value="submenu">A · Submenu</SegmentedControlItem>
          <SegmentedControlItem value="listed">B · Listed</SegmentedControlItem>
        </SegmentedControl>
        <SegmentedControl aria-label="Level chip" value={chip} onValueChange={(value) => setChip(String(value))}>
          <SegmentedControlItem value="always">Chip always</SegmentedControlItem>
          <SegmentedControlItem value="raised">Hidden at Ask</SegmentedControlItem>
        </SegmentedControl>
        <SegmentedControl aria-label="Model" value={auto} onValueChange={(value) => setAuto(String(value))}>
          <SegmentedControlItem value="yes">Model with Auto</SegmentedControlItem>
          <SegmentedControlItem value="no">Without</SegmentedControlItem>
        </SegmentedControl>
      </div>
    </header>

    <div className="grid gap-2 border border-solid border-line bg-canvas px-3 pt-64 pb-3">
      <div className="ui-input-shell flex items-end gap-2 border border-solid border-line bg-sidebar p-2">
        <Menu>
          <MenuTrigger type="button" aria-label="Add"
            className="ui-press inline-flex size-main shrink-0 items-center justify-center rounded-control border-0 bg-transparent p-0 text-muted hover:bg-raised hover:text-ink data-open:bg-selected data-open:text-ink">
            <PlusIcon size={16} />
          </MenuTrigger>
          <MenuContent side="top" align="start" sideOffset={4} collisionPadding={12} className={popup}>
            <MenuItem value="attach" className={row}>
              <span aria-hidden="true" className={`${icon} text-subtle`}><PaperclipIcon size={16} /></span>Attach files
            </MenuItem>
            <MenuCheckboxItem value="plan" checked={plan} onCheckedChange={setPlan} closeOnSelect className={row}>
              <span aria-hidden="true" className={`${icon} text-subtle`}><ListChecksIcon size={16} /></span>Plan mode
              <Tick on={plan} />
            </MenuCheckboxItem>
            <MenuSeparator className="mx-1.5 my-1 h-(--ui-rule-width) border-0 bg-edge" />
            {layout === 'listed' ? levelRows : <MenuSub>
              <MenuSubTrigger className={row}>
                <span aria-hidden="true" className={`${icon} ${level.tone}`}><level.Icon size={16} /></span>Access
                <span className="ms-auto text-xs text-muted">{level.label}</span>
                {/* A direct child svg: otherwise web.css adds its own arrow, which splits the free space. */}
                <ChevronRightIcon aria-hidden="true" size={12} className="shrink-0 text-subtle" />
              </MenuSubTrigger>
              <MenuSubContent sideOffset={4} collisionPadding={12} className={popup}>{levelRows}</MenuSubContent>
            </MenuSub>}
          </MenuContent>
        </Menu>
        <p className="m-0 min-w-0 flex-1 py-1.5 text-ui leading-5 text-subtle">{plan ? 'Describe what to plan…' : 'Message Claude Code…'}</p>
        <Button variant="action" aria-label="Send message" disabled><ArrowUpIcon size={16} /></Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 px-1">
        <button type="button" className="ui-chip"><FolderIcon size={14} />yokai</button>
        {plan && <button type="button" aria-label="Turn off Plan mode" className="ui-chip text-info" onClick={() => setPlan(false)}>
          <ListChecksIcon size={14} />Plan<XIcon size={12} />
        </button>}
        <span className="flex-1" />
        {(chip === 'always' || access !== 'ask') && <span className={`ui-chip ${level.tone}`}>
          <level.Icon size={14} />{level.label}{access === 'auto' && noAuto && <span className="text-subtle">· asks</span>}
        </span>}
        <button type="button" className="ui-chip text-ink"><img src={claudeLogo} alt="" width={14} height={14} className="size-3.5" />Opus 5.5 · High</button>
      </div>
      <p role="status" className="m-0 min-h-4 px-1 text-caption text-danger">
        {access === 'full' && !plan ? 'Edits files and runs commands without asking.' : ''}
      </p>
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
