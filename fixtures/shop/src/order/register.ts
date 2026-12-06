import { onConfirm } from "../events.js";
import { notifyShipping } from "./notify.js";

export function registerHandlers(): void {
  onConfirm(notifyShipping);
}
