/** The Yokai spirit: a squircle with two eyes cut out, so one path serves every color and size. */
export function YokaiMark({ size = 20 }: { size?: number }) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
    <path fillRule="evenodd" d="M12 2C20 2 22 4 22 12S20 22 12 22 2 20 2 12 4 2 12 2ZM9 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6ZM15 8.7a1.4 2.8 0 1 0 0 5.6a1.4 2.8 0 1 0 0-5.6Z" />
  </svg>;
}
