import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// Mutable profile fields only; id and Keycloak identity are not accepted.
export class UpdateUserDto {
  @ApiPropertyOptional({
    description: 'New customer email address.',
    example: 'customer@example.com',
    maxLength: 255,
  })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({
    description: 'New first name.',
    example: 'Aisha',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional({
    description: 'New last name.',
    example: 'Khan',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional({
    description: 'New phone number, or null to clear it.',
    example: '+971 50 123 4567',
    maxLength: 30,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[\d\s()-]{7,30}$/)
  phone?: string | null;
}
