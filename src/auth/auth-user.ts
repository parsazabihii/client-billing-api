import { UserRole } from '../database/entities';

export type AuthUser = {
  userId: string;
  email: string;
  role: UserRole;
  customerId: string | null;
};

export type JwtPayload = {
  sub: string;
  email: string;
  role: UserRole;
  customerId: string | null;
};
