// Minimal self-contained NestJS GraphQL-compatible shims for the real TypeScript fixture.
export function ObjectType(): ClassDecorator { return () => {}; }
export function Field(_typeFn?: () => unknown): MethodDecorator & PropertyDecorator { return () => {}; }
export function Resolver(_typeFn?: string | (() => unknown)): ClassDecorator { return () => {}; }
export function Query(_typeFn?: () => unknown): MethodDecorator { return () => {}; }
export function Mutation(_typeFn?: () => unknown): MethodDecorator { return () => {}; }
export function ResolveField(_typeFn?: () => unknown): MethodDecorator { return () => {}; }
