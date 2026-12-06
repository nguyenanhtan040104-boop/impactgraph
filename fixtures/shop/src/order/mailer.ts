export function sendMail(orderId: string): string {
  return `mail:${orderId}`;
}
