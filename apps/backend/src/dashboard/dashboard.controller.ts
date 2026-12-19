import { Controller, Get, Headers, Req, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabaseService } from '../database/database.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { RolesGuard } from '../common/roles.guard';

@ApiTags('BI Dashboard')
@ApiHeader({ name: 'x-user-role', required: false })
@UseGuards(RolesGuard)
@Controller('api/dashboard')
export class DashboardController {
  constructor(
    private readonly db: DatabaseService,
    private readonly repo: DatabricksRepoService,
  ) {}

  private get useDatabricks(): boolean {
    return (process.env.DATA_SOURCE || 'databricks').toLowerCase() === 'databricks';
  }

  @Get('metrics')
  @ApiOperation({ summary: 'Get live operational BI KPIs, volumes, status breakdown, turnaround, and bottlenecks' })
  async metrics(
    @Req() req: any,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    const user = req.user;
    const isRegionScoped = user.role === 'REQUESTER' && user.region && user.region !== 'ALL';
    const today = new Date().toISOString().slice(0, 10);

    let rows: any[] = [];
    let blockedCount = 0;
    let lastEtl: any = null;
    let lastSnapshot: any = null;

    if (this.useDatabricks) {
      const regionWhere = isRegionScoped
        ? `WHERE COALESCE(r.region_name, o.region_id) = ${this.repo.sqlNullable(user.region)}`
        : '';
      const [caseRows, blockedRows, etlRows] = await Promise.all([
        this.repo.query(
          `SELECT o.*, COALESCE(r.region_name, o.region_id) AS region,
                  CAST(COALESCE(c.sla_penalty_usd, 0) AS DOUBLE) AS sla_penalty_usd
           FROM ${this.repo.t.obligations()} o
           LEFT JOIN (SELECT DISTINCT region_id, region_name FROM ${this.repo.t.regions()}) r ON o.region_id = r.region_id
           LEFT JOIN ${this.repo.t.contracts()} c ON o.contract_id = c.contract_id
           ${regionWhere}`,
          [],
          oboToken,
        ),
        this.repo.query(
          `SELECT COUNT(*) AS c FROM ${this.repo.t.audit()}
           WHERE action IN ('INVALID_REQUEST_BLOCKED','RBAC_TRANSITION_DENIED','RBAC_READ_DENIED','RBAC_SUBMIT_DENIED')`,
          [],
          oboToken,
        ),
        this.repo.query(
          `SELECT * FROM ${this.repo.t.etlRuns()} ORDER BY executed_at DESC LIMIT 1`,
          [],
          oboToken,
        ),
      ]);
      rows = caseRows;
      blockedCount = Number(blockedRows[0]?.c || 0);
      lastEtl = etlRows[0] || {
        run_id: 'UC-VOLUME-COPY-INTO',
        raw_count: 41,
        accepted_count: 41,
        deduped_count: 0,
        notes: 'Loaded directly into Databricks Unity Catalog anuj_kumar.utilityflow via Volume + COPY INTO.',
      };
    } else {
      const whereClause = isRegionScoped ? `WHERE region = ?` : '';
      const params = isRegionScoped ? [user.region] : [];
      rows = this.db.all<any>(`SELECT * FROM obligations ${whereClause}`, params);
      blockedCount =
        this.db.get<{ c: number }>(
          `SELECT COUNT(*) as c FROM audit_events WHERE action IN ('INVALID_REQUEST_BLOCKED', 'RBAC_TRANSITION_DENIED', 'RBAC_READ_DENIED', 'RBAC_SUBMIT_DENIED')`,
        )?.c ?? 0;
      lastSnapshot = this.db.get<any>(
        `SELECT * FROM gold_kpi_snapshots ORDER BY generated_at DESC LIMIT 1`,
      );
      lastEtl = this.db.get<any>(
        `SELECT * FROM bronze_ingest_runs ORDER BY executed_at DESC LIMIT 1`,
      );
    }

    const totalCases = rows.length;
    const pendingApproval = rows.filter((r) => r.status === 'PENDING_APPROVAL').length;
    const inProgress = rows.filter((r) => r.status === 'IN_PROGRESS' || r.status === 'APPROVED').length;
    const completed = rows.filter((r) => r.status === 'COMPLETED').length;
    const rejected = rows.filter((r) => r.status === 'REJECTED').length;
    const overdue = rows.filter(
      (r) => String(r.due_date).slice(0, 10) < today && !['COMPLETED', 'REJECTED'].includes(r.status),
    ).length;
    const dueSoon = rows.filter((r) => {
      const days = Math.ceil((new Date(String(r.due_date).slice(0, 10)).getTime() - Date.now()) / 86400000);
      return days >= 0 && days <= 7 && !['COMPLETED', 'REJECTED'].includes(r.status);
    }).length;
    const criticalOrHigh = rows.filter(
      (r) => ['CRITICAL', 'HIGH'].includes(r.ds_risk_band) && !['COMPLETED', 'REJECTED'].includes(r.status),
    ).length;

    const completedRows = rows.filter((r) => r.completed_at);
    const avgTurnaroundHours =
      completedRows.length > 0
        ? Number(
            (
              completedRows.reduce(
                (acc, r) =>
                  acc +
                  (new Date(r.completed_at).getTime() - new Date(r.created_at).getTime()) /
                    3600000,
                0,
              ) / completedRows.length
            ).toFixed(1),
          )
        : 0;

    const countBy = (key: string, orderedKeys?: string[]) => {
      const map: Record<string, number> = {};
      if (orderedKeys) orderedKeys.forEach((k) => (map[k] = 0));
      for (const r of rows) {
        const val = r[key] || 'Unknown';
        map[val] = (map[val] || 0) + 1;
      }
      return Object.entries(map).map(([name, count]) => ({ name, count }));
    };

    const byStatus = countBy('status', [
      'PENDING_APPROVAL',
      'APPROVED',
      'IN_PROGRESS',
      'COMPLETED',
      'REJECTED',
    ]);
    const byCategory = countBy('category', [
      'Regulatory',
      'Safety',
      'Maintenance',
      'Cybersecurity',
      'Billing',
    ]);
    const byRiskBand = countBy('ds_risk_band', ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']);

    const regionMap: Record<string, { region: string; total: number; pending: number; overdue: number; completed: number }> = {};
    for (const r of rows) {
      const reg = r.region || 'Unknown';
      if (!regionMap[reg]) {
        regionMap[reg] = { region: reg, total: 0, pending: 0, overdue: 0, completed: 0 };
      }
      regionMap[reg].total++;
      if (r.status === 'PENDING_APPROVAL') regionMap[reg].pending++;
      if (r.status === 'COMPLETED') regionMap[reg].completed++;
      if (String(r.due_date).slice(0, 10) < today && !['COMPLETED', 'REJECTED'].includes(r.status)) {
        regionMap[reg].overdue++;
      }
    }

    const stageAges: Record<string, { totalHrs: number; count: number }> = {};
    for (const r of rows) {
      if (['COMPLETED', 'REJECTED'].includes(r.status)) continue;
      const ageHrs = Math.max(0, (Date.now() - new Date(r.created_at).getTime()) / 3600000);
      if (!stageAges[r.status]) stageAges[r.status] = { totalHrs: 0, count: 0 };
      stageAges[r.status].totalHrs += ageHrs;
      stageAges[r.status].count++;
    }
    const bottlenecks = Object.entries(stageAges)
      .map(([stage, val]) => ({
        stage,
        openCases: val.count,
        avgAgeHours: Number((val.totalHrs / val.count).toFixed(1)),
      }))
      .sort((a, b) => b.openCases - a.openCases);

    const topBottleneck = bottlenecks[0] || { stage: 'NONE', openCases: 0, avgAgeHours: 0 };
    const estimatedHoursSaved = Number((totalCases * 0.42).toFixed(1));
    const totalExposureUsd = rows
      .filter((r) => !['COMPLETED', 'REJECTED'].includes(r.status))
      .reduce((sum, r) => sum + Number(r.sla_penalty_usd || 0), 0);

    return {
      scope: isRegionScoped
        ? `${user.region} (Databricks Live)`
        : this.useDatabricks
          ? 'Enterprise • anuj_kumar.utilityflow (Live)'
          : 'Enterprise (SQLite)',
      kpis: {
        totalCases,
        pendingApproval,
        inProgress,
        completed,
        rejected,
        overdue,
        dueSoon,
        criticalOrHigh,
        avgTurnaroundHours,
        estimatedHoursSaved,
        blockedEvents: blockedCount,
        openSlaExposureUsd: totalExposureUsd,
        topBottleneckStage: topBottleneck.stage,
        topBottleneckCount: topBottleneck.openCases,
        topBottleneckAvgAgeHours: topBottleneck.avgAgeHours,
      },
      charts: {
        byStatus,
        byCategory,
        byRiskBand,
        byRegion: Object.values(regionMap),
        bottlenecks,
      },
      governance: {
        lastSnapshot,
        lastEtl,
      },
    };
  }
}
