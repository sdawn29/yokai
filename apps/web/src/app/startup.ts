/** Fades the loading screen of index.html out, and takes it away. It is there only once: a reload brings it back. */
export function endStartup() {
  const screen = document.getElementById('startup');
  if (!screen) return;
  screen.dataset.leaving = '';
  void Promise.allSettled(screen.getAnimations().map((fade) => fade.finished)).then(() => screen.remove());
}
