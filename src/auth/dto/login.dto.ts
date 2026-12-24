import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength } from 'class-validator';
import { NormalizeEmail } from './normalize-email.decorator.js';

export class LoginDto {
  @ApiProperty({ example: 'an@example.com' })
  @NormalizeEmail()
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'mat-khau-cua-an' })
  @IsString()
  @MaxLength(72)
  password: string;
}
