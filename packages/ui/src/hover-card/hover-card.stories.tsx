import type { Meta, StoryObj } from '@storybook/react-vite';
import { Button } from '../button/button';
import { HoverCard, HoverCardContent, HoverCardTrigger } from './hover-card';
import { FolderIcon } from '../icons';

const meta = { title: 'Controls/Hover Card', component: HoverCard } satisfies Meta<typeof HoverCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ProjectDetails: Story = {
  render: () => <HoverCard delay={220}>
    <HoverCardTrigger render={<Button><FolderIcon size={15} />Documentation</Button>} />
    <HoverCardContent>
      <section aria-label="Documentation details" className="text-xs">
        <div className="flex justify-between gap-2 px-2.5 py-2">
          <h2 className="text-[13px] font-semibold">Documentation</h2>
          <span className="rounded-control bg-raised px-1.5 py-0.5 text-muted">2 threads</span>
        </div>
        <div className="rule-t px-2.5 py-1.5">
          <h3 className="font-medium text-muted">Source folders</h3>
          <p className="mt-1">guides</p>
        </div>
        <div className="rule-t px-2.5 py-1">
          <a className="ui-control" href="#project">Open project overview</a>
        </div>
      </section>
    </HoverCardContent>
  </HoverCard>,
};
