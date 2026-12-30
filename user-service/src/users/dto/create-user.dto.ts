import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// Local-development placeholder for Keycloak `sub`; replaced by verified JWT identity later.
export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  keycloakId: string;

  @IsEmail()
  @MaxLength(255)
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?[\d\s()-]{7,30}$/)
  phone?: string;
}
