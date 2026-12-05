export function onMessage(handler: (data: unknown) => void): void {
  window.addEventListener('message', (event) => handler(event.data));
}
