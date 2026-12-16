import { Mutation, Query, ResolveField, Resolver } from "./gql-shims.js";
import { Customer, Order } from "./order.entity.js";

@Resolver(() => Order)
export class OrderResolver {
  @Query(() => Order)
  async activeOrder(): Promise<Order | null> {
    return new Order();
  }

  @Mutation()
  async addItem(): Promise<Order> {
    return new Order();
  }

  @ResolveField()
  formattedTotal(order: Order): string {
    return `$${order.subTotal}`;
  }

  @Query(() => Customer)
  async activeCustomer(): Promise<Customer> {
    return new Customer();
  }
}

@Resolver("Customer")
export class CustomerFieldResolver {
  @ResolveField()
  displayName(customer: Customer): string {
    return customer.fullName;
  }
}
