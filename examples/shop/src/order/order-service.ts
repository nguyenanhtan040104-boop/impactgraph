import { emitConfirm } from "../events.js";
import { registry } from "../registry.js";

const handlers: Record<string, () => void> = {};

export class OrderService {
  confirm(orderId: string, kind: string): string {
    const mailer = registry.get("mailer");
    mailer.send(orderId);
    handlers[kind]();
    emitConfirm(orderId);
    return `order:${orderId}`;
  }
}
