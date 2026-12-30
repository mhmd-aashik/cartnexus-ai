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
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Role } from '../auth/role.enum.js';
import { Roles } from '../auth/roles.decorator.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { PaginationDto } from './dto/pagination.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

const UUID_PARAM = {
  name: 'id',
  format: 'uuid',
  description: 'User profile UUID.',
};

// Thin HTTP layer: guards handle auth/RBAC, business rules live in UsersService.
@ApiTags('users')
@ApiBearerAuth()
@Roles(Role.Customer, Role.Admin)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create the caller’s user profile' })
  @ApiCreatedResponse({ description: 'Profile created.' })
  @ApiBadRequestResponse({ description: 'Invalid payload.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({ description: 'Customer or admin role required.' })
  @ApiConflictResponse({
    description: 'Profile already exists for this identity or email.',
  })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateUserDto) {
    return this.usersService.createProfile({
      keycloakId: user.sub,
      email: dto.email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
    });
  }

  @Get()
  @Roles(Role.Admin)
  @ApiOperation({ summary: 'List all user profiles (admin only)' })
  @ApiOkResponse({
    description: 'Paginated list: { items, total, page, pageSize }.',
  })
  @ApiBadRequestResponse({ description: 'Invalid pagination parameters.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({ description: 'Admin role required.' })
  findAll(@Query() pagination: PaginationDto) {
    return this.usersService.getProfiles(pagination);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a profile (own profile or admin)' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile found.' })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({
    description: 'Insufficient role or another user’s profile.',
  })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.getProfileForUser(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a profile (own profile or admin)' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile updated.' })
  @ApiBadRequestResponse({
    description: 'Invalid payload, UUID, or immutable field.',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({
    description: 'Insufficient role or another user’s profile.',
  })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  @ApiConflictResponse({ description: 'Email already exists.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateProfileForUser(id, dto, user);
  }

  @Delete(':id')
  @Roles(Role.Admin)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a user profile (admin only)' })
  @ApiParam(UUID_PARAM)
  @ApiNoContentResponse({ description: 'Profile deleted.' })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({ description: 'Admin role required.' })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.usersService.deleteProfileForUser(id, user);
  }
}
