import type { NewUser, User } from '../database/schema/users.schema.js';

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

export interface PaginationParams {
  page: number;
  pageSize: number;
}

export interface PaginatedUsers {
  items: User[];
  total: number;
  page: number;
  pageSize: number;
}

export type UpdateUserInput = Partial<
  Pick<NewUser, 'email' | 'firstName' | 'lastName' | 'phone'>
>;

export interface UserRepository {
  create(input: NewUser): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByKeycloakId(keycloakId: string): Promise<User | null>;
  findAll(pagination: PaginationParams): Promise<PaginatedUsers>;
  update(id: string, input: UpdateUserInput): Promise<User | null>;
  delete(id: string): Promise<boolean>;
}
