import { EventSubscriber } from "./orm-shims.js";
import { Order } from "./entities.js";

@EventSubscriber()
export class OrderSubscriber {
  listenTo(): typeof Order {
    return Order;
  }

  afterInsert(_order: Order): void {}

  beforeRemove(_order: Order): void {}
}

const dynamicTarget = (): unknown => Order;

@EventSubscriber()
export class DynamicSubscriber {
  listenTo(): unknown {
    return dynamicTarget();
  }

  afterInsert(_entity: unknown): void {}
}

@EventSubscriber()
export class GlobalSubscriber {
  afterInsert(_entity: unknown): void {}
}
