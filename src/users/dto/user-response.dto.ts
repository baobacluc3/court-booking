import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../role.enum.js';
import type { User } from '../user.entity.js';

/** The fields of a user that may leave the server. Never the password hash. */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'an@example.com' })
  email: string;

  @ApiProperty({ example: 'Nguyễn Văn An' })
  fullName: string;

  @ApiProperty({ enum: Role })
  role: Role;

  @ApiProperty()
  createdAt: Date;

  static from(user: User): UserResponseDto {
    const dto = new UserResponseDto();
    dto.id = user.id;
    dto.email = user.email;
    dto.fullName = user.fullName;
    dto.role = user.role;
    dto.createdAt = user.createdAt;
    return dto;
  }
}
