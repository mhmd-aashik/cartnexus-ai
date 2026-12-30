import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UsersService } from './users.service.js';

const UUID_PARAM = {
  name: 'id',
  format: 'uuid',
  description: 'User profile UUID.',
};

// Thin HTTP layer: JWT guard ensures auth, business rules live in UsersService.
// Listing and deletion stay disabled until RBAC is implemented.
@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @ApiOperation({ summary: 'Create the caller’s user profile' })
  @ApiCreatedResponse({ description: 'Profile created.' })
  @ApiBadRequestResponse({ description: 'Invalid payload.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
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

  @Get(':id')
  @ApiOperation({ summary: 'Get the caller’s user profile by UUID' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile found.' })
  @ApiBadRequestResponse({ description: 'Invalid UUID.' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({ description: 'Profile belongs to another user.' })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.usersService.getOwnProfile(id, user.sub);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update the caller’s user profile' })
  @ApiParam(UUID_PARAM)
  @ApiOkResponse({ description: 'Profile updated.' })
  @ApiBadRequestResponse({
    description: 'Invalid payload, UUID, or immutable field.',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token.' })
  @ApiForbiddenResponse({ description: 'Profile belongs to another user.' })
  @ApiNotFoundResponse({ description: 'Profile not found.' })
  @ApiConflictResponse({ description: 'Email already exists.' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.updateOwnProfile(id, user.sub, dto);
  }
}
