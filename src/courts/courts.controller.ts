import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AuthUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { Role } from '../users/role.enum.js';
import { CourtsService } from './courts.service.js';
import { CourtListDto, CourtResponseDto } from './dto/court-response.dto.js';
import { CreateCourtDto } from './dto/create-court.dto.js';
import { ListCourtsDto } from './dto/list-courts.dto.js';
import { UpdateCourtDto } from './dto/update-court.dto.js';

@ApiTags('courts')
@Controller('courts')
export class CourtsController {
  constructor(private readonly courts: CourtsService) {}

  @Public()
  @Get()
  @ApiOkResponse({ type: CourtListDto })
  async list(@Query() query: ListCourtsDto): Promise<CourtListDto> {
    const [courts, total] = await this.courts.findPage(query);
    return {
      data: courts.map((court) => CourtResponseDto.from(court)),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  @Public()
  @Get(':id')
  @ApiOkResponse({ type: CourtResponseDto })
  async get(@Param('id', ParseUUIDPipe) id: string): Promise<CourtResponseDto> {
    return CourtResponseDto.from(await this.courts.findActive(id));
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Post()
  @ApiBearerAuth()
  @ApiCreatedResponse({ type: CourtResponseDto })
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateCourtDto,
  ): Promise<CourtResponseDto> {
    return CourtResponseDto.from(await this.courts.create(user, dto));
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Patch(':id')
  @ApiBearerAuth()
  @ApiOkResponse({ type: CourtResponseDto })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourtDto,
  ): Promise<CourtResponseDto> {
    return CourtResponseDto.from(await this.courts.update(user, id, dto));
  }

  @Roles(Role.OWNER, Role.ADMIN)
  @Delete(':id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiNoContentResponse({ description: 'Hidden, not deleted' })
  hide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.courts.hide(user, id);
  }
}
