import { SetMetadata } from '@nestjs/common';
import type { Role } from './role.enum.js';

export const ROLES_KEY = 'roles';

// Required roles; checked against verified JWT claims only.
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
