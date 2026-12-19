import { Controller, Get, Headers, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../database/database.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { AuditService } from '../audit/audit.service';
import { EtlService } from '../etl/etl.service';
import { RolesGuard } from '../common/roles.guard';
import { Roles } from '../common/roles.decorator';

@ApiTags('Reference Data & Audit')
@ApiHeader({ name: 'x-user-role', required: false })
@UseGuards(RolesGuard)
@Controller('api')
export class ReferenceController {
  constructor(
    private readonly db: DatabaseService,
    private readonly repo: DatabricksRepoService,
    private readonly auditService: AuditService,
    private readonly etlService: EtlService,
  ) {}

  private get useDatabricks(): boolean {
    return (process.env.DATA_SOURCE || 'databricks').toLowerCase() === 'databricks';
  }

  @Get('reference/contracts')
  @ApiOperation({ summary: 'List active utility contracts from Databricks anuj_kumar.utilityflow' })
  contracts(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) {
      return this.repo.getContracts(oboToken);
    }
    return this.db.all(`SELECT * FROM contracts ORDER BY contract_id ASC`);
  }

  @Get('reference/owners')
  @ApiOperation({ summary: 'List utility obligation owners (users + teams) and open workload' })
  owners(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) {
      return this.repo.getOwners(oboToken);
    }
    return this.db.all(
      `SELECT o.*,
              (SELECT COUNT(*) FROM obligations ob
               WHERE ob.assigned_owner_id = o.owner_id
                 AND ob.status NOT IN ('COMPLETED', 'REJECTED')) AS open_cases
       FROM owners o
       ORDER BY o.owner_id ASC`,
    );
  }

  @Get('reference/policies')
  @ApiOperation({ summary: 'List approved utility compliance policies used for AI grounding' })
  policies(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) {
      return this.repo.getPolicies(oboToken);
    }
    return this.db
      .all(`SELECT * FROM policies ORDER BY policy_id ASC`)
      .map((p: any) => ({
        policyId: p.policy_id,
        category: p.category,
        title: p.title,
        approvedGuidance: p.approved_guidance,
        defaultSlaDays: p.default_sla_days,
        keywords: JSON.parse(p.keywords_json || '[]'),
      }));
  }

  @Get('reference/roles')
  @ApiOperation({ summary: 'List normalized RBAC roles from Databricks anuj_kumar.utilityflow.roles' })
  roles(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) return this.repo.getRoles(oboToken);
    return this.db.all(`SELECT * FROM roles ORDER BY role_id ASC`);
  }

  @Get('reference/regions')
  @ApiOperation({ summary: 'List utility regions' })
  regions(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) return this.repo.getRegions(oboToken);
    return this.db.all(`SELECT * FROM regions ORDER BY region_id ASC`);
  }

  @Get('reference/vendors')
  @ApiOperation({ summary: 'List vendors' })
  vendors(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) return this.repo.getVendors(oboToken);
    return this.db.all(`SELECT * FROM vendors ORDER BY vendor_id ASC`);
  }

  @Get('reference/assets')
  @ApiOperation({ summary: 'List utility assets' })
  assets(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) return this.repo.getAssets(oboToken);
    return this.db.all(`SELECT * FROM assets ORDER BY asset_id ASC`);
  }

  @Get('reference/etl-runs')
  @ApiOperation({ summary: 'Inspect Bronze -> Silver -> Gold ETL ingest history' })
  async etlRuns(@Headers('x-forwarded-access-token') oboToken?: string) {
    if (this.useDatabricks) {
      return this.repo.query(
        `SELECT * FROM ${this.repo.t.etlRuns()} ORDER BY executed_at DESC LIMIT 10`,
        [],
        oboToken,
      );
    }
    return this.db.all(`SELECT * FROM bronze_ingest_runs ORDER BY executed_at DESC LIMIT 10`);
  }

  @Post('reference/etl-run')
  @Roles('APPROVER', 'AUDITOR')
  @ApiOperation({ summary: 'Rebuild Gold BI KPI snapshot (Approver/Auditor only)' })
  rebuildSnapshot() {
    if (this.useDatabricks) {
      return {
        message: 'Databricks Gold BI layer (`gold_kpi_daily_summary`) is a live SQL view — always up to date.',
      };
    }
    return this.etlService.rebuildGoldKpiSnapshot();
  }

  @Get('audit')
  @ApiOperation({ summary: 'List global append-only audit trail (region-scoped for Requesters)' })
  audit(
    @Req() req: any,
    @Query('limit') limit?: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    const parsedLimit = Math.min(250, Math.max(10, Number(limit || 100)));
    const regionFilter = req.user.role === 'REQUESTER' ? req.user.region : 'ALL';
    return this.auditService.listRecent(parsedLimit, regionFilter, oboToken);
  }
}
