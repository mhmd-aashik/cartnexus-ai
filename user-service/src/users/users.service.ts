import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { Role } from '../auth/role.enum.js';
import type { NewUser, User } from '../database/schema/users.schema.js';
import { traceOperation } from '../telemetry/tracing.js';
import {
  USER_REPOSITORY,
  type PaginatedUsers,
  type PaginationParams,
  type UpdateUserInput,
  type UserRepository,
} from './user.repository.js';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const IMMUTABLE_FIELDS = ['id', 'keycloakId'] as const;

// Drizzle wraps driver errors; inspect the cause chain for PostgreSQL code 23505.
function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;

  for (
    let depth = 0;
    depth < 5 && typeof current === 'object' && current !== null;
    depth += 1
  ) {
    if ('code' in current && (current as { code?: unknown }).code === '23505') {
      return true;
    }

    current =
      'cause' in current ? (current as { cause?: unknown }).cause : undefined;
  }

  return false;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @Inject(USER_REPOSITORY)
    private readonly userRepository: UserRepository,
  ) {}

  async createProfile(input: NewUser): Promise<User> {
    return traceOperation('UsersService.createProfile', async () => {
      try {
        return await this.userRepository.create(input);
      } catch (error) {
        this.throwIfUniqueViolation(error);
        throw error;
      }
    });
  }

  async getProfileById(id: string): Promise<User> {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundException(`User profile "${id}" was not found.`);
    }
    return user;
  }

  async getProfileForUser(id: string, actor: AuthenticatedUser): Promise<User> {
    return traceOperation('UsersService.getProfileForUser', async () => {
      const user = await this.getProfileById(id);
      this.assertCanAccess(user, actor);
      return user;
    });
  }

  async getProfileByKeycloakId(keycloakId: string): Promise<User> {
    const user = await this.userRepository.findByKeycloakId(keycloakId);
    if (!user) {
      throw new NotFoundException(
        `User profile for Keycloak ID "${keycloakId}" was not found.`,
      );
    }
    return user;
  }

  async getProfiles(
    pagination: Partial<PaginationParams> = {},
  ): Promise<PaginatedUsers> {
    return traceOperation('UsersService.getProfiles', async () => {
      const page = pagination.page ?? DEFAULT_PAGE;
      const pageSize = pagination.pageSize ?? DEFAULT_PAGE_SIZE;

      if (!Number.isInteger(page) || page < 1) {
        throw new BadRequestException('page must be a positive integer.');
      }

      if (
        !Number.isInteger(pageSize) ||
        pageSize < 1 ||
        pageSize > MAX_PAGE_SIZE
      ) {
        throw new BadRequestException(
          `pageSize must be an integer between 1 and ${MAX_PAGE_SIZE}.`,
        );
      }

      return this.userRepository.findAll({ page, pageSize });
    });
  }

  async updateProfile(id: string, input: UpdateUserInput): Promise<User> {
    this.rejectImmutableFields(input);

    let user: User | null;
    try {
      user = await this.userRepository.update(id, input);
    } catch (error) {
      this.throwIfUniqueViolation(error);
      throw error;
    }

    if (!user) {
      throw new NotFoundException(`User profile "${id}" was not found.`);
    }
    return user;
  }

  async deleteProfile(id: string): Promise<void> {
    const deleted = await this.userRepository.delete(id);
    if (!deleted) {
      throw new NotFoundException(`User profile "${id}" was not found.`);
    }
  }

  async updateProfileForUser(
    id: string,
    input: UpdateUserInput,
    actor: AuthenticatedUser,
  ): Promise<User> {
    return traceOperation('UsersService.updateProfileForUser', async () => {
      const user = await this.getProfileById(id);
      this.assertCanAccess(user, actor);
      return this.updateProfile(id, input);
    });
  }

  async deleteProfileForUser(
    id: string,
    actor: AuthenticatedUser,
  ): Promise<void> {
    return traceOperation('UsersService.deleteProfileForUser', async () => {
      const user = await this.getProfileById(id);
      this.assertCanAccess(user, actor);
      await this.deleteProfile(id);
    });
  }

  // Admins may manage any profile; customers only their own (verified sub).
  private assertCanAccess(profile: User, actor: AuthenticatedUser): void {
    const isAdmin = actor.roles.includes(Role.Admin);
    if (!isAdmin && profile.keycloakId !== actor.sub) {
      this.logger.warn('Profile access denied: caller is not owner or admin.');
      throw new ForbiddenException('You can only access your own profile.');
    }
  }

  // Identity fields are immutable through profile updates.
  private rejectImmutableFields(input: UpdateUserInput): void {
    const forbidden = IMMUTABLE_FIELDS.filter((field) =>
      Object.hasOwn(input, field),
    );

    if (forbidden.length > 0) {
      throw new BadRequestException(
        `Immutable fields cannot be updated: ${forbidden.join(', ')}.`,
      );
    }
  }

  // Map PostgreSQL unique violations (email, keycloak_id) to HTTP 409.
  private throwIfUniqueViolation(error: unknown): void {
    if (isUniqueViolation(error)) {
      this.logger.warn(
        'Profile conflict: email or Keycloak ID already exists.',
      );
      throw new ConflictException(
        'A user profile with this email or Keycloak ID already exists.',
      );
    }
  }
}
