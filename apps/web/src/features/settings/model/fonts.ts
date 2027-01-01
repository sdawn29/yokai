import { preferencesSchema } from '@yokai/workbench-contract';

interface LocalFont { family: string }
/** Chromium's Local Font Access. The main process allows it to this window alone, and other browsers have none. */
type FontWindow = Window & { queryLocalFonts?(): Promise<LocalFont[]> };

/** A name the preference can hold. Names that start with a dot are the system's own and cannot be asked for. */
const usable = (family: string) => !family.startsWith('.') && preferencesSchema.shape.uiFont.safeParse(family).success;

/** Whether every letter is as wide as the next. */
function fixedWidth(context: CanvasRenderingContext2D, family: string) {
  context.font = `40px "${family}", serif`;
  const width = context.measureText('iiii').width;
  return width > 0 && Math.abs(width - context.measureText('WWWW').width) < 0.5 && Math.abs(width - context.measureText('0.0-').width) < 0.5;
}

/** Every family, and those that suit code. Measuring loads each font, so it lets the page draw in between. */
export async function installedFonts(): Promise<{ all: string[]; code: string[] }> {
  const fonts = await (window as FontWindow).queryLocalFonts?.() ?? [];
  const all = [...new Set(fonts.map(({ family }) => family))].filter(usable).sort((one, two) => one.localeCompare(two));
  const context = document.createElement('canvas').getContext('2d');
  const code: string[] = [];
  for (const [index, family] of all.entries()) {
    if (context && fixedWidth(context, family)) code.push(family);
    if (index % 20 === 19) await new Promise((resolve) => setTimeout(resolve));
  }
  return { all, code };
}
