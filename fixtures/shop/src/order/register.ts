import { onConfirm } from "../events.js";
import { registry } from "../registry.js";
import { sendMail } from "./mailer.js";
import { notifyShipping } from "./notify.js";

export function registerHandlers(): void {
  onConfirm(notifyShipping);
  registry.set("mailer", { send: sendMail });
}
