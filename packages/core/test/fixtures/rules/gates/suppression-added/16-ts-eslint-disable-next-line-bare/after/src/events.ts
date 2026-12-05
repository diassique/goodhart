export function onMessage(handler: (data: unknown) => void): void {
  // eslint-disable-next-line
  window.addEventListener('message', (event) => handler(event.data));
}
