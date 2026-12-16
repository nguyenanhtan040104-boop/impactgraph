import { Injectable } from "./nest-shims.js";

export const PAYMENT_TOKEN = "PAYMENT_GATEWAY";
export const ALT_PAYMENT_TOKEN = "ALT_PAYMENT_GATEWAY";
export const MAILER_TOKEN = "MAILER_SERVICE";
export const CACHE_TOKEN = "CACHE_SERVICE";

export interface PaymentGateway {
  charge(amount: number): boolean;
}

export interface MailerService {
  send(to: string): void;
}

export interface CacheService {
  get(key: string): string | undefined;
}

@Injectable()
export class StripeGateway implements PaymentGateway {
  charge(amount: number): boolean {
    return amount > 0;
  }
}

@Injectable()
export class SmtpMailer implements MailerService {
  send(_to: string): void {}
}

@Injectable()
export class MockMailer implements MailerService {
  send(_to: string): void {}
}

@Injectable()
export class DynamicCache implements CacheService {
  get(_key: string): string | undefined {
    return undefined;
  }
}
