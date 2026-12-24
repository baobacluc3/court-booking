import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { Role } from './role.enum.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOkResponse({ type: UserResponseDto })
  async me(@CurrentUser() current: AuthUser): Promise<UserResponseDto> {
    const user = await this.users.findById(current.id);
    // The token is valid but its user no longer exists.
    if (!user) {
      throw new UnauthorizedException();
    }
    return UserResponseDto.from(user);
  }

  @Roles(Role.ADMIN)
  @Patch(':id/role')
  @ApiOkResponse({ type: UserResponseDto })
  async changeRole(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ): Promise<UserResponseDto> {
    return UserResponseDto.from(
      await this.users.changeRole(current, id, dto.role),
    );
  }
}
