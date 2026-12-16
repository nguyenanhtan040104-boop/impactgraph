import { AfterLoad, BeforeInsert, Entity } from "./orm-shims.js";

@Entity()
export class Order {
  id = "";
  total = 0;

  @BeforeInsert()
  normalizeTotal(): void {
    this.total = Math.round(this.total);
  }

  @AfterLoad()
  hydrateCache(): void {}
}

@Entity()
export class AuditLog {
  id = "";
  message = "";
}
