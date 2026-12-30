import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
  @ApiProperty({
    description:
      'Temporary local-development Keycloak subject; will come from a verified token later.',
    example: '11111111-1111-4111-8111-111111111111',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  keycloakId: string;

  @ApiProperty({
    description: 'Customer email address.',
    example: 'customer@example.com',
    maxLength: 255,
  })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({
    description: 'Customer first name.',
    example: 'Aisha',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({
    description: 'Customer last name.',
    example: 'Khan',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName: string;

  @ApiPropertyOptional({
    description: 'Optional phone number.',
    example: '+971 50 123 4567',
    maxLength: 30,
  })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[\d\s()-]{7,30}$/)
  phone?: string;
}
