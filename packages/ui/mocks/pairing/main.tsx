// Settings → Devices, the pairing dialogs, the phone page and the terminal. The QR pattern is a sample, not a code.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button, CopyButton, GlobeIcon, IconButton, LaptopIcon, Modal, Notice, PageGroup, PageHeading, Segments, StatusLabel, Switch, TrashIcon,
} from '../../src';
import './style.css';

const address = 'https://mac-mini.local:47821';
const copy = async () => {};

/** Dark on light in both themes, so a camera can read it. */
function SampleCode() {
  const size = 29;
  const finder = (x: number, y: number) => [[0, 0], [size - 7, 0], [0, size - 7]].some(([left, top]) => {
    const dx = x - left!, dy = y - top!;
    return dx >= 0 && dx < 7 && dy >= 0 && dy < 7 && (Math.max(Math.abs(dx - 3), Math.abs(dy - 3)) !== 2);
  });
  const nearFinder = (x: number, y: number) => (x < 8 && y < 8) || (x > size - 9 && y < 8) || (x < 8 && y > size - 9);
  const cells = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (finder(x, y) || (!nearFinder(x, y) && (x * 7 + y * 13 + x * y * 3) % 5 < 2)) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />);
  }
  return <svg role="img" aria-label="Pairing code" viewBox={`-2 -2 ${size + 4} ${size + 4}`} shapeRendering="crispEdges"
    className="ui-squircle size-56 max-w-full rounded-field bg-white fill-black">{cells}</svg>;
}

const devices = [{ name: 'iPhone, Safari', approved: 'Paired today', used: 'Used just now' }, { name: 'iPad, Safari', approved: 'Paired Dec 20', used: 'Used 2 days ago' }];

function DevicesPage({ state }: { state: 'off' | 'missing' | 'empty' | 'on' }) {
  const on = state === 'empty' || state === 'on';
  return <div className="mx-auto grid w-full max-w-3xl min-w-0 content-start gap-6 p-8">
    <p className="text-xs text-subtle">Settings / Devices</p>
    <PageHeading title="Devices" description="Use Yokai from a phone or browser on your local network." />
    <PageGroup id="remote" label="Remote access">
      <ul className="ui-list"><li className="ui-row min-h-11 flex-wrap justify-between gap-x-4 gap-y-2 py-2">
        <div className="min-w-0 flex-1 basis-56"><p className="text-ui font-medium">Allow paired devices to connect</p>
          <p className="text-xs text-muted">{on ? 'Closing the window keeps Yokai running. Quitting stops remote access.' : 'Devices on the same network as this Mac can connect.'}</p></div>
        <Switch aria-label="Allow paired devices to connect" checked={on} onCheckedChange={() => {}} />
      </li></ul>
      {state === 'missing' && <Notice tone="caution" title="Yokai couldn’t open remote access" actions={<Button variant="secondary">Try again</Button>}>Another app is using port 47821.</Notice>}
      {state === 'off' && <p className="text-xs text-subtle">A laptop also accepts connections on other private networks it joins.</p>}
    </PageGroup>
    {on && <>
      <PageGroup id="address" label="Address">
        <ul className="ui-list"><li className="ui-row justify-between gap-2"><span className="min-w-0 truncate font-mono text-xs">{address}</span><CopyButton label="Copy address" onCopy={copy} /></li></ul>
      </PageGroup>
      <PageGroup id="paired" label="Paired devices" action={<Button variant="secondary">Add device</Button>}>
        {state === 'empty' ? <p className="text-xs text-muted">No devices yet. Add one to show a code for its camera.</p>
          : <ul className="ui-list">{devices.map((device) => <li key={device.name} className="ui-row min-h-11 gap-3 py-2">
            <GlobeIcon className="shrink-0 text-subtle" />
            <div className="min-w-0 flex-1"><p className="truncate text-ui font-medium">{device.name}</p><p className="text-xs text-muted">{device.approved} · {device.used}</p></div>
            <IconButton label={`Remove ${device.name}`}><TrashIcon /></IconButton>
          </li>)}</ul>}
      </PageGroup>
    </>}
  </div>;
}

function Phone({ state }: { state: 'waiting' | 'paired' | 'expired' }) {
  const words = {
    waiting: { title: 'Approve on your Mac', text: 'Choose Allow in Yokai on mac-mini.' },
    paired: { title: 'This phone is paired', text: 'Connected to mac-mini. Threads on the phone arrive in a later update.' },
    expired: { title: 'This code no longer works', text: 'Choose Add device on your Mac and scan the new code.' },
  }[state];
  return <div className="ui-squircle mx-auto grid h-150 w-full max-w-80 content-center justify-items-center gap-4 rounded-window border border-solid border-line bg-canvas p-8 text-center">
    <span className="ui-emblem" aria-hidden="true"><LaptopIcon /></span>
    <h2 className="ui-section-title">{words.title}</h2><p className="text-ui text-muted">{words.text}</p>
    {state === 'waiting' && <StatusLabel indicator="running">Waiting</StatusLabel>}
    {state === 'paired' && <StatusLabel indicator="on">Paired</StatusLabel>}
  </div>;
}

const terminal = `$ pnpm yokai pair
Remote access is on: ${address}

  [ QR code ]

Scan with your phone’s camera. The code works once, for 5 minutes.
The first time, your phone warns about the connection. Continue to the site.
"iPhone, Safari" wants to pair. Allow it? [y/N] y
Paired. Remove it with: yokai devices remove 1

$ pnpm yokai devices
1  iPhone, Safari   paired today   used just now`;

const scenes = {
  off: 'Off', missing: 'Not ready', empty: 'No devices', on: 'Devices', code: 'Add device', approve: 'Approve',
  waiting: 'Phone waiting', paired: 'Phone paired', expired: 'Phone expired', terminal: 'Terminal',
} as const;
type Scene = keyof typeof scenes;

function Mock() {
  const [scene, setScene] = useState<Scene>('off');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const back = () => setScene('on');
  return <main className="grid min-h-screen grid-rows-[auto_1fr] gap-4 p-4 text-ui">
    <div className="flex flex-wrap items-center gap-2"><h1 className="text-title font-semibold">Pairing</h1>
      <div className="max-w-full overflow-x-auto [scrollbar-width:none]"><Segments label="Scene" value={scene} options={Object.entries(scenes).map(([value, label]) => ({ value: value as Scene, label }))} onChange={(next) => setScene(next)} /></div>
      <span className="flex-1" />
      <Segments label="Theme" value={theme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} onChange={(next) => setTheme(next)} /></div>
    <div className="min-w-0">
      {scene === 'waiting' || scene === 'paired' || scene === 'expired' ? <Phone state={scene} />
        : scene === 'terminal' ? <pre className="ui-squircle mx-auto max-w-3xl overflow-x-auto rounded-field bg-sidebar p-4 font-mono text-xs leading-5.5">{terminal}</pre>
        : <DevicesPage state={scene === 'code' || scene === 'approve' ? 'on' : scene} />}
    </div>
    <Modal open={scene === 'code'} onOpenChange={back} title="Add device">
      <div className="grid justify-items-center gap-3 text-center">
        <SampleCode />
        <p className="text-ui text-muted">Scan with your phone’s camera. The code works once.</p>
        <p className="text-xs text-muted">The first time, your phone warns about the connection. Continue to the site.</p>
        <p className="text-xs tabular-nums text-subtle">4m 52s left</p>
      </div>
      <div className="flex justify-end gap-2"><CopyButton label="Copy link" onCopy={copy} /><Button variant="secondary" onClick={back}>Cancel</Button></div>
    </Modal>
    <Modal open={scene === 'approve'} onOpenChange={back} title="Allow this device?">
      <p className="text-ui text-muted">“iPhone, Safari” scanned your code. It will be able to connect to this Mac until you remove it.</p>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={back}>Don’t allow</Button><Button variant="primary" onClick={back}>Allow</Button></div>
    </Modal>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Mock />);
