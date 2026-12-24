import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { NormalizeEmail } from './normalize-email.decorator.js';

export class RegisterDto {
  @ApiProperty({ example: 'an@example.com' })
  @NormalizeEmail()
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 72, example: 'mat-khau-cua-an' })
  @IsString()
  @Length(8, 72)
  password: string;

  @ApiProperty({ minLength: 1, maxLength: 100, example: 'Nguyễn Văn An' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  // PostgreSQL text cannot hold the NUL character.
  @Matches(/^\P{Cc}*$/u, {
    message: 'fullName must not contain control characters',
  })
  fullName: string;
}
