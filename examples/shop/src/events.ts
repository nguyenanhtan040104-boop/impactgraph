const listeners: Array<(orderId: string) => void> = [];

export function onConfirm(handler: (orderId: string) => void): void {
  listeners.push(handler);
}

export function emitConfirm(orderId: string): void {
  for (const l of listeners) l(orderId);
}
