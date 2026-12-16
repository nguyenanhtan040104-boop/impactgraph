import type { EntityManager, PlainCache, Repository } from "./orm-shims.js";
import { AuditLog, Order } from "./entities.js";

export class OrderService {
  constructor(
    private readonly orderRepo: Repository<Order>,
    private readonly auditRepo: Repository<AuditLog>,
    private readonly manager: EntityManager,
    private readonly cache: PlainCache,
  ) {}

  async createOrder(order: Order): Promise<Order> {
    return this.orderRepo.save(order);
  }

  async loadOrder(id: string): Promise<Order | null> {
    return this.orderRepo.findOne(id);
  }

  async deleteOrder(order: Order): Promise<Order> {
    return this.orderRepo.remove(order);
  }

  async hardDeleteOrder(id: string): Promise<void> {
    return this.orderRepo.delete(id);
  }

  async saveViaManager(order: Order): Promise<Order> {
    return this.manager.save(Order, order);
  }

  async writeAudit(log: AuditLog): Promise<AuditLog> {
    return this.auditRepo.save(log);
  }

  // Non-TypeORM calls that must NEVER trigger TypeORM subscriber edges:
  nonOrmCalls(orders: Order[], byId: Map<string, Order>, order: Order): Order | undefined {
    this.cache.save(order);
    byId.delete(order.id);
    return orders.find((o) => o.id === order.id);
  }
}
