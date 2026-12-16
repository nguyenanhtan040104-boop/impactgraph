// Minimal self-contained TypeORM-compatible shims for the real TypeScript fixture.
export function Entity(): ClassDecorator { return () => {}; }
export function EventSubscriber(): ClassDecorator { return () => {}; }
export function BeforeInsert(): MethodDecorator { return () => {}; }
export function AfterLoad(): MethodDecorator { return () => {}; }

export interface Repository<T> {
  save(entity: T): Promise<T>;
  findOne(id: string): Promise<T | null>;
  remove(entity: T): Promise<T>;
  delete(id: string): Promise<void>;
}

export interface PlainCache {
  save(item: unknown): void;
}

export interface EntityManager {
  save<T>(target: new (...args: never[]) => T, entity: T): Promise<T>;
}
