import { ApiProperty } from '@nestjs/swagger';

export class TokenPairDto {
  @ApiProperty({ description: 'JWT, valid for 15 minutes' })
  accessToken: string;

  @ApiProperty({ description: 'Valid for 7 days, can be used once' })
  refreshToken: string;
}
