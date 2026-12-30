import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { CreateUserDto } from './dto/create-user.dto.js';
import { PaginationDto } from './dto/pagination.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

const UUID_PARAM = {
  name: 'id',
  format: 'uuid',
  description: 'User profile UUID.',
};

// Thin HTTP layer: validation runs in the pipe, business rules live in UsersService.
@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create a user profile' })
  @ApiCreatedResponse({ description: 'Profile created.' })
  @ApiBadRequestResponse({ description: 'Invalid payload.' })
  @ApiConflictResponse({ description: 'Email or Keycloak ID already exists.' })
  create(@Body() dto: CreateUserDto) {
    return this.usersService.createProfile({
      keycloakId: dto.keycloakId,
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
    });
  }

  @Get()
  @ApiOperation({ summary: 'List user profiles with pagination' })
  @ApiOkResponse({
    description: 'Paginated list: { items, total, page, pageSize }.',
  })
  @ApiBadRequestResponse({ description: 'Invalid pagination parameters.' })
  findAll(@Query() pagination: PaginationDto) {
    return this.usersService.getProfiles(pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a user profile by UUID' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile found.' })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.usersService.getProfileById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a user profile' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile updated.' })
  @ApiBadRequestResponse({
    description: 'Invalid payload, UUID, or immutable field.',
  })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  @ApiConflictResponse({ description: 'Email already exists.' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.updateProfile(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a user profile' })
  @ApiParam(UUID_PARAM)
  @ApiNoContentResponse({ description: 'Profile deleted.' })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.usersService.deleteProfile(id);
  }
}
