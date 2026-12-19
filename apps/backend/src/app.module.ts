import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { DatabaseService } from './database/database.service';
import { DatabricksAuthService } from './database/databricks-auth.service';
import { DatabricksService } from './database/databricks.service';
import { DatabricksRepoService } from './database/databricks-repo.service';
import { DatabricksController } from './database/databricks.controller';
import { AuditService } from './audit/audit.service';
import { RiskService } from './risk/risk.service';
import { AiService } from './ai/ai.service';
import { EtlService } from './etl/etl.service';
import { CasesService } from './cases/cases.service';
import { CasesController } from './cases/cases.controller';
import { ReferenceController } from './reference/reference.controller';
import { DashboardController } from './dashboard/dashboard.controller';

@Module({
  controllers: [CasesController, ReferenceController, DashboardController, DatabricksController],
  providers: [
    DatabaseService,
    DatabricksAuthService,
    DatabricksService,
    DatabricksRepoService,
    AuditService,
    RiskService,
    AiService,
    EtlService,
    CasesService,
  ],
})
export class AppModule implements OnModuleInit {
  private readonly logger = new Logger(AppModule.name);

  constructor(
    private readonly etlService: EtlService,
    private readonly dbx: DatabricksService,
    private readonly db: DatabaseService,
  ) {}

  async onModuleInit() {
    const dataSource = (process.env.DATA_SOURCE || 'databricks').toLowerCase();
    const autoCreate = (process.env.AUTO_CREATE_TABLES ?? 'true').toLowerCase() !== 'false';

    if (dataSource === 'databricks') {
      const status = await this.dbx.testConnection();
      if (!status.connected) {
        this.logger.warn(
          `Databricks not connected yet: ${status.message} (Tables will auto-create once apps/backend/.env is configured and backend restarts.)`,
        );
        return;
      }

      if (autoCreate) {
        try {
          const result = await this.dbx.ensureAppTables();
          this.logger.log(
            `Auto-created/verified ${result.tablesVerified} Delta tables + ${result.viewsVerified} Gold view in ${result.catalog}.${result.schema}.`,
          );
        } catch (err: any) {
          this.logger.error(`Failed to auto-create Databricks tables: ${err.message}`);
        }
      }
      return;
    }

    // SQLite mode: all tables & Gold view are automatically created by DatabaseService.initSchema()
    const objects = this.db.listSchemaObjects();
    const tables = objects.filter((o) => o.type === 'table').length;
    const views = objects.filter((o) => o.type === 'view').length;
    this.logger.log(`SQLite schema ready: ${tables} tables + ${views} Gold view verified automatically.`);

    // Only seed local sample JSON when explicitly requested via SEED_DEMO_DATA=true
    if (process.env.SEED_DEMO_DATA === 'true') {
      this.etlService.runFullPipeline(false);
    } else {
      this.logger.log('Dummy auto-seeding disabled (set SEED_DEMO_DATA=true only for local sample testing).');
    }
  }
}
