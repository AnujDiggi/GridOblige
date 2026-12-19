import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from './roles.decorator';
import { RequestUser, UserRole } from './types';

const VALID_ROLES: UserRole[] = ['REQUESTER', 'APPROVER', 'AUDITOR'];

export function extractUser(req: any): RequestUser {
  const rawRole = String(req.headers?.['x-user-role'] || 'REQUESTER').toUpperCase();
  const role: UserRole = VALID_ROLES.includes(rawRole as UserRole)
    ? (rawRole as UserRole)
    : 'REQUESTER';

  const defaultNames: Record<UserRole, string> = {
    REQUESTER: 'Jordan FieldOps',
    APPROVER: 'Rina Verma (Contract Manager)',
    AUDITOR: 'Marcus Lee (Compliance Auditor)',
  };

  const name = String(req.headers?.['x-user-name'] || defaultNames[role]);
  const defaultRegion = role === 'REQUESTER' ? 'North Grid' : 'ALL';
  const region = String(req.headers?.['x-user-region'] || defaultRegion);

  return { role, name, region };
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = extractUser(req);
    req.user = user;

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    if (!requiredRoles.includes(user.role)) {
      throw new ForbiddenException(
        `Access denied for role '${user.role}'. Required role: ${requiredRoles.join(' or ')}.`,
      );
    }

    return true;
  }
}
