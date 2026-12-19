import { Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DatabricksService } from './databricks.service';
import { DatabricksAuthService } from './databricks-auth.service';

@ApiTags('Databricks Connection')
@ApiHeader({
  name: 'x-forwarded-access-token',
  required: false,
  description: 'Optional Databricks Apps OBO user OAuth token',
})
@Controller('api/databricks')
export class DatabricksController {
  constructor(
    private readonly dbx: DatabricksService,
    private readonly auth: DatabricksAuthService,
  ) {}

  @Get('auth-status')
  @ApiOperation({ summary: 'Check active Databricks auth mode (OBO header, PAT, or CLI OAuth U2M)' })
  authStatus(@Headers('x-forwarded-access-token') oboToken?: string) {
    return this.auth.describeAuth(oboToken);
  }

  @Get('me')
  @ApiOperation({ summary: 'Get the current Databricks Apps user identity' })
  async identity(
    @Headers('x-forwarded-user') name?: string,
    @Headers('x-forwarded-email') email?: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    const forwardedName = name?.trim() || null;
    const forwardedEmail = email?.trim() || null;
    if (forwardedName || forwardedEmail) {
      return { name: forwardedName, email: forwardedEmail };
    }

    const connection = await this.dbx.testConnection(oboToken);
    const currentUser =
      'user' in connection && typeof connection.user === 'string' ? connection.user : null;
    return {
      name: null,
      email: currentUser,
    };
  }

  @Get('status')
  @ApiOperation({ summary: 'Test Databricks SQL Warehouse connection (OBO / OAuth CLI / PAT)' })
  status(@Headers('x-forwarded-access-token') oboToken?: string) {
    return this.dbx.testConnection(oboToken);
  }

  @Get('tables')
  @ApiOperation({ summary: 'List tables inside anuj_kumar.utilityflow' })
  tables(@Headers('x-forwarded-access-token') oboToken?: string) {
    return this.dbx.listTables(oboToken);
  }

  @Get('tables/:tableName/schema')
  @ApiOperation({ summary: 'Describe columns of an existing Databricks table' })
  describe(
    @Param('tableName') tableName: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    return this.dbx.describeTable(tableName, oboToken);
  }

  @Get('tables/:tableName/preview')
  @ApiOperation({ summary: 'Preview up to 50 rows from a Databricks table' })
  preview(
    @Param('tableName') tableName: string,
    @Query('limit') limit?: string,
    @Headers('x-forwarded-access-token') oboToken?: string,
  ) {
    const safeName = tableName.replace(/[^a-zA-Z0-9_.-]/g, '');
    const qualified = safeName.includes('.')
      ? safeName
      : `\`${this.dbx.catalog}\`.\`${this.dbx.schema}\`.\`${safeName}\``;
    const lim = Math.min(50, Math.max(1, Number(limit || 20)));
    return this.dbx.execute(`SELECT * FROM ${qualified} LIMIT ${lim}`, undefined, oboToken);
  }

  @Post('init-schema')
  @ApiOperation({ summary: 'Create all 15 Delta tables + Gold KPI view in anuj_kumar.utilityflow' })
  initSchema(@Headers('x-forwarded-access-token') oboToken?: string) {
    return this.dbx.ensureAppTables(oboToken);
  }
}
