// Minimal self-contained NestJS-compatible decorator shims for the real TypeScript fixture.
export const APP_GUARD = "APP_GUARD";

export interface Provider {
  provide: unknown;
  useClass?: new (...args: never[]) => unknown;
  useExisting?: unknown;
  useFactory?: (...args: never[]) => unknown;
  useValue?: unknown;
}

export function Module(_meta: { providers?: Array<Provider | (new (...args: never[]) => unknown)> }): ClassDecorator {
  return () => {};
}

export function Injectable(): ClassDecorator {
  return () => {};
}

export function Controller(_prefix?: string): ClassDecorator {
  return () => {};
}

export function Resolver(): ClassDecorator {
  return () => {};
}

export function Inject(_token: unknown): ParameterDecorator {
  return () => {};
}

export function UseGuards(..._guards: Array<new (...args: never[]) => unknown>): ClassDecorator & MethodDecorator {
  return () => {};
}
