import { APP_GUARD, Module } from "./nest-shims.js";
import { AuthGuard } from "./guards.js";
import { ALT_PAYMENT_TOKEN, CACHE_TOKEN, DynamicCache, MAILER_TOKEN, MockMailer, PAYMENT_TOKEN, SmtpMailer, StripeGateway } from "./services.js";

@Module({
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: PAYMENT_TOKEN, useClass: StripeGateway },
    { provide: ALT_PAYMENT_TOKEN, useExisting: PAYMENT_TOKEN },
    // Ambiguous multi-provider for MAILER_TOKEN: must stay unresolved!
    { provide: MAILER_TOKEN, useClass: SmtpMailer },
    { provide: MAILER_TOKEN, useClass: MockMailer },
    // Dynamic useFactory for CACHE_TOKEN: must stay unresolved!
    { provide: CACHE_TOKEN, useFactory: () => new DynamicCache() },
  ],
})
export class AppModule {}
