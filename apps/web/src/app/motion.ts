/** Whether movement should be left out: chosen in Settings, or asked for by the system. */
export function reducedMotion() {
  return document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
