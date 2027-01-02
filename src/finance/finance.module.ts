import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import {
  CommissionLine,
  CommissionLineSchema,
} from './commission-line.schema.js';
import { CommissionsService } from './commissions.service.js';
import { Contract, ContractSchema } from './contract.schema.js';
import { Dispute, DisputeSchema } from './dispute.schema.js';
import { FinanceController } from './finance.controller.js';
import { AccountEntry, AccountEntrySchema } from './account-entry.schema.js';
import { AccountsService } from './accounts.service.js';
import { DisputesService } from './disputes.service.js';

@Module({
  imports: [
    AuditModule,
    AuthModule,
    ProvidersModule,
    MongooseModule.forFeature([
      { name: CommissionLine.name, schema: CommissionLineSchema },
      { name: AccountEntry.name, schema: AccountEntrySchema },
      { name: Contract.name, schema: ContractSchema },
      { name: Dispute.name, schema: DisputeSchema },
    ]),
  ],
  controllers: [FinanceController],
  providers: [CommissionsService, AccountsService, DisputesService],
  exports: [CommissionsService],
})
export class FinanceModule {}
