import 'reflect-metadata';
import { DatabaseService } from '../database/database.service';
import { DatabricksAuthService } from '../database/databricks-auth.service';
import { DatabricksService } from '../database/databricks.service';
import { DatabricksRepoService } from '../database/databricks-repo.service';
import { RiskService } from '../risk/risk.service';
import { AuditService } from '../audit/audit.service';
import { EtlService } from './etl.service';

const forceReset = process.argv.includes('--reset');
const db = new DatabaseService();
const dbx = new DatabricksService(new DatabricksAuthService());
const repo = new DatabricksRepoService(dbx);
const risk = new RiskService();
const audit = new AuditService(db, repo);
const etl = new EtlService(db, risk, audit);

const result = etl.runFullPipeline(forceReset);
console.log('=== GridOblige Bronze -> Silver -> Gold ETL Result ===');
console.log(JSON.stringify(result, null, 2));
db.close();
