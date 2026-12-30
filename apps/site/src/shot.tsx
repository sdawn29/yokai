import approvalDark from './assets/approval-dark.webp';
import approvalLight from './assets/approval-light.webp';
import changesDark from './assets/changes-dark.webp';
import changesLight from './assets/changes-light.webp';
import newDark from './assets/new-dark.webp';
import newLight from './assets/new-light.webp';

const shots = {
  new: { dark: newDark, light: newLight, alt: 'A new thread in Yokai, with a box to describe a task' },
  approval: { dark: approvalDark, light: approvalLight, alt: 'Claude Code asking to edit a file, with the changed lines and buttons to deny or allow' },
  changes: { dark: changesDark, light: changesLight, alt: 'A finished reply in Yokai, with the changed lines and a commit button beside it' },
};
export type ShotName = keyof typeof shots;
/** The part of a picture to show, as fractions of it: left, top and width. */
export type Crop = [left: number, top: number, width: number];

/** A real Yokai window. */
export function Shot({ name, crop, className = '' }: { name: ShotName; crop?: Crop; className?: string }) {
  const { dark, light, alt } = shots[name];
  return <div className={`shot ${className}`}>
    <picture>
      <source media="(prefers-color-scheme: light)" srcSet={light} />
      <img src={dark} alt={alt} width={2040} height={1275}
        style={crop && { position: 'absolute', width: `${100 / crop[2]}%`, translate: `${-crop[0] * 100}% ${-crop[1] * 100}%` }} />
    </picture>
  </div>;
}
