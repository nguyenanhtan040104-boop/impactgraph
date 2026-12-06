const services: Record<string, unknown> = {};

export const registry = {
  set(name: string, value: unknown): void {
    services[name] = value;
  },
  get(name: string): any {
    return services[name];
  },
};
