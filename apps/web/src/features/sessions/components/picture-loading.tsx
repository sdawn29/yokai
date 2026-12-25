import { Loading } from '@yokai/ui';
import { rememberedSize } from './remembered-sizes';

/** `max-h-96`, the tallest a picture is shown. */
const tallest = 384;

/** The box a picture will take, once it has been seen. */
export function pictureBox(sizeKey: string) {
  const [width, height] = rememberedSize(sizeKey) ?? [];
  return width && height ? { width: width * Math.min(1, tallest / height), aspectRatio: `${width} / ${height}` } : undefined;
}

/** Holds a loading picture's place: at its own size once it has been seen, and a block before that. */
export function PictureLoading({ sizeKey }: { sizeKey: string }) {
  const box = pictureBox(sizeKey);
  if (!box) return <Loading className="min-h-40">Loading picture</Loading>;
  return <div className="flex max-w-full items-center justify-center overflow-hidden" style={box}>
    <Loading size="line">Loading picture</Loading>
  </div>;
}
