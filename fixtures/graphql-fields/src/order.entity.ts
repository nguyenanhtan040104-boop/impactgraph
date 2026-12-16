import { Field, ObjectType } from "./gql-shims.js";

@ObjectType()
export class Order {
  subTotal = 0;
  shipping = 0;

  @Field()
  get total(): number {
    return this.subTotal + this.shipping;
  }

  private get internalSecret(): string {
    return "hidden";
  }

  readSecret(): string {
    return this.internalSecret;
  }
}

@ObjectType()
export class Customer {
  firstName = "";
  lastName = "";

  @Field()
  get fullName(): string {
    return `${this.firstName} ${this.lastName}`;
  }

  // Public getter on @ObjectType WITHOUT @Field(): must NOT be treated as serialized in code-first mode.
  get unexposedHelper(): string {
    return this.firstName;
  }
}
