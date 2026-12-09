export function notifyShipping(orderId: string): string {
  return `ship:${orderId}`;
}
