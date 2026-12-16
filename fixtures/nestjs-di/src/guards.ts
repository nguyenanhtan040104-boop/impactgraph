import { Injectable } from "./nest-shims.js";

@Injectable()
export class AuthGuard {
  canActivate(token: string): boolean {
    return token.length > 0;
  }
}

@Injectable()
export class RoleGuard {
  canActivate(role: string): boolean {
    return role === "admin";
  }
}
