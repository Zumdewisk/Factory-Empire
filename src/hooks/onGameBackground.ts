// Mobile browsers can freeze a hidden tab without firing pagehide.
export function onGameBackground(save: () => void) {
  let hidden = false;
  const hide = () => {
    if (!hidden) save();
    hidden = true;
  };
  const show = () => { hidden = false; };
  const visibility = () => document.hidden ? hide() : show();

  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  return () => {
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
  };
}
