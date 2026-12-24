import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Opens a route: JwtAuthGuard lets it through without a token. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
