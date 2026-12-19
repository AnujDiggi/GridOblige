import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';
import { CasesService } from './cases.service';
import { CreateCaseDto } from './dto/create-case.dto';
import { TransitionCaseDto } from './dto/transition-case.dto';
import { AuditService } from '../audit/audit.service';

@ApiTags('Obligation Cases')
@ApiHeader({ name: 'x-user-role', required: false, description: 'REQUESTER | APPROVER | AUDITOR' })
@ApiHeader({ name: 'x-user-region', required: false, description: 'North Grid | West Metro | East Coastal | South Valley | ALL' })
@UseGuards(RolesGuard)
@Controller('api/cases')
export class CasesController {
  constructor(
    private readonly casesService: CasesService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List obligation cases filtered by RBAC role/region and query params' })
  list(
    @Req() req: any,
    @Query('status') status?: string,
    @Query('riskBand') riskBand?: string,
    @Query('category') category?: string,
    @Query('search') search?: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.casesService.listCases(req.user, { status, riskBand, category, search }, oboToken);
  }

  @Get(':caseId')
  @ApiOperation({ summary: 'Get full case detail including AI proposal, DS rationale, and audit trail' })
  detail(
    @Param('caseId') caseId: string,
    @Req() req: any,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.casesService.getCaseDetail(caseId, req.user, oboToken);
  }

  @Post()
  @Roles('REQUESTER', 'APPROVER')
  @ApiOperation({ summary: 'Submit a new contract obligation request for validation, AI extraction, and DS scoring' })
  create(
    @Body() dto: CreateCaseDto,
    @Req() req: any,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.casesService.createCase(dto, req.user, oboToken);
  }

  @Post(':caseId/transition')
  @ApiOperation({ summary: 'Perform a deterministic workflow transition (Approve/Reject/Start/Complete)' })
  transition(
    @Param('caseId') caseId: string,
    @Body() dto: TransitionCaseDto,
    @Req() req: any,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.casesService.transitionCase(caseId, dto, req.user, oboToken);
  }

  @Get(':caseId/audit')
  @ApiOperation({ summary: 'Get append-only audit trail for a specific case' })
  caseAudit(
    @Param('caseId') caseId: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.auditService.listByCase(caseId, oboToken);
  }
}
