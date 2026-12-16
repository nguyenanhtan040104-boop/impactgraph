import { Controller, Inject, UseGuards } from "./nest-shims.js";
import { RoleGuard } from "./guards.js";
import { ALT_PAYMENT_TOKEN, CACHE_TOKEN, MAILER_TOKEN, PAYMENT_TOKEN, type CacheService, type MailerService, type PaymentGateway } from "./services.js";

@Controller("orders")
export class OrderController {
  constructor(
    @Inject(PAYMENT_TOKEN) private readonly payment: PaymentGateway,
    @Inject(ALT_PAYMENT_TOKEN) private readonly altPayment: PaymentGateway,
    @Inject(MAILER_TOKEN) private readonly mailer: MailerService,
    @Inject(CACHE_TOKEN) private readonly cache: CacheService,
  ) {}

  checkout(amount: number): boolean {
    this.cache.get("promo");
    this.mailer.send("user@example.com");
    return this.payment.charge(this.formatAmount(amount));
  }

  checkoutViaAlias(amount: number): boolean {
    return this.altPayment.charge(amount);
  }

  @UseGuards(RoleGuard)
  refund(amount: number): boolean {
    return amount > 0;
  }

  private formatAmount(amount: number): number {
    return Math.round(amount * 100) / 100;
  }
}
