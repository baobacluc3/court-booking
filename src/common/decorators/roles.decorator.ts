import { SetMetadata } from '@nestjs/common';
import type { Role } from '../../users/role.enum.js';

export const ROLES_KEY = 'roles';

/** Only these roles may call the route. Without it, any logged-in user may. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
