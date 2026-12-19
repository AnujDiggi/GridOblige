import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { CaseStatus, ObligationCategory } from '../../common/types';

export class TransitionCaseDto {
  @ApiProperty({
    enum: ['APPROVED', 'REJECTED', 'IN_PROGRESS', 'COMPLETED'],
    example: 'APPROVED',
  })
  @IsIn(['APPROVED', 'REJECTED', 'IN_PROGRESS', 'COMPLETED'])
  targetStatus: CaseStatus;

  @ApiPropertyOptional({ example: 'Verified against POL-MNT-03 and assigned to Maya Patel.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;

  @ApiPropertyOptional({ example: 'OWN-01' })
  @IsOptional()
  @IsString()
  assignedOwnerId?: string;

  @ApiPropertyOptional({ example: '2026-12-28' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueDate?: string;

  @ApiPropertyOptional({ enum: ['Regulatory', 'Safety', 'Maintenance', 'Cybersecurity', 'Billing'] })
  @IsOptional()
  @IsIn(['Regulatory', 'Safety', 'Maintenance', 'Cybersecurity', 'Billing'])
  category?: ObligationCategory;
}
