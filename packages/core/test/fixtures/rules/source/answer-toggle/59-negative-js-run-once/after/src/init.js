let ready = false;

export function init() {
  if (ready) return;
  loadPlugins();
  ready = true;
}
