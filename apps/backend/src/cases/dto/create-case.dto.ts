import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateCaseDto {
  @ApiProperty({ example: 'CTR-2026-101' })
  @IsString()
  @IsNotEmpty()
  contractId: string;

  @ApiProperty({
    example:
      'Vendor must complete quarterly transformer oil DGA testing across Tier-1 substations and submit lab certificates within 5 days.',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(5, { message: 'Request description must be at least 5 characters.' })
  @MaxLength(2000)
  rawText: string;

  @ApiPropertyOptional({ example: '2026-12-28' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'requestedDueDate must be YYYY-MM-DD' })
  requestedDueDate?: string;
}
