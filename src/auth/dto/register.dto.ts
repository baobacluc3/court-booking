import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length } from 'class-validator';
import { IsText } from '../../common/validation/is-text.decorator.js';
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
  @IsText(100)
  fullName: string;
}
