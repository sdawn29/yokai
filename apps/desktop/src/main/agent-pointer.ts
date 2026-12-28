import { WebContentsView } from 'electron';
import type { BrowserWindow, Rectangle, WebContents } from 'electron';
import type { ExternalAgentProvider } from '@yokai/workbench-contract';
import { pointerUrl } from '../config/constants';
import { reducedMotion } from './desktop-host';

const size = 48;
/** The arrow's tip within its view, which leaves room for the edge and the shadow. */
const tip = 6;
const travelMs = 700;
const pressMs = 200;
const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/**
 * Shows where the agent clicks. It is a view of its own over the page, so a site can neither see it nor draw on it,
 * and it is not in the pictures an agent takes. A click that lands on it goes to the page below.
 */
export class AgentPointer {
  #view?: WebContentsView;
  #ready?: Promise<unknown>;
  /** The page it is over, and where in it. */
  #over?: { contents: WebContents; x: number; y: number };
  readonly #places = new Map<WebContents, Rectangle>();

  constructor(private readonly owner: BrowserWindow, private readonly above: () => number) {}

  /** Where a page is on screen, or nothing while it is not. */
  follow(contents: WebContents, bounds: Rectangle | undefined) {
    if (bounds) this.#places.set(contents, bounds);
    else this.#places.delete(contents);
    if (this.#over?.contents !== contents) return;
    if (bounds) this.#place();
    else this.#view?.setVisible(false);
  }

  /** Goes to a point in the page and presses. Resolves when it is there. */
  async point(contents: WebContents, x: number, y: number, provider: ExternalAgentProvider) {
    const bounds = this.#places.get(contents);
    if (!bounds) {
      this.leave(contents);
      return;
    }
    const view = this.#open();
    await this.#ready;
    if (this.owner.isDestroyed() || view.webContents.isDestroyed()) return;
    await view.webContents.executeJavaScript(`window.showAgent(${JSON.stringify(provider)})`);
    const still = reducedMotion();
    if (this.#over?.contents !== contents) this.#over = { contents, x: bounds.width / 2, y: bounds.height / 2 };
    this.owner.contentView.addChildView(view, this.above());
    this.#place();
    this.#over = { contents, x, y };
    this.#place(!still);
    if (still) return;
    await wait(travelMs);
    if (!view.webContents.isDestroyed()) void view.webContents.executeJavaScript('window.pressPointer()').catch(() => {});
    await wait(pressMs / 2);
  }

  hide() { this.#view?.setVisible(false); }

  leave(contents: WebContents) {
    if (this.#over?.contents !== contents) return;
    this.#over = undefined;
    this.hide();
  }

  #place(travels = false) {
    const over = this.#over;
    const bounds = over && this.#places.get(over.contents);
    if (!this.#view || !over || !bounds || this.owner.isDestroyed()) return;
    this.#view.setBounds({ x: Math.round(bounds.x + over.x) - tip, y: Math.round(bounds.y + over.y) - tip, width: size, height: size },
      travels ? { animate: { duration: travelMs, easing: 'ease-in-out' } } : undefined);
    this.#view.setVisible(true);
  }

  #open() {
    if (this.#view && !this.#view.webContents.isDestroyed()) return this.#view;
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
    const { webContents } = view;
    this.#view = view;
    view.setBackgroundColor('#00000000');
    view.setVisible(false);
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    webContents.on('will-frame-navigate', (event) => event.preventDefault());
    webContents.on('before-mouse-event', (event, mouse) => {
      event.preventDefault();
      const bounds = this.#over && this.#places.get(this.#over.contents);
      if (!bounds || this.#over!.contents.isDestroyed()) return;
      const at = view.getBounds();
      if (mouse.type === 'mouseDown') this.#over!.contents.focus();
      this.#over!.contents.sendInputEvent({ ...mouse, x: at.x + mouse.x - bounds.x, y: at.y + mouse.y - bounds.y });
    });
    this.owner.once('closed', () => { if (!webContents.isDestroyed()) webContents.close(); });
    this.#ready = webContents.loadURL(pointerUrl);
    return view;
  }
}
