import { TeamRulesModule } from '../team-rules/team-rules.module.js';
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AreasModule } from '../areas/areas.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CareServicesModule } from '../care-services/care-services.module.js';
import { FinanceModule } from '../finance/finance.module.js';
import { LabScanRequestsModule } from '../lab-scan-requests/lab-scan-requests.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PersonalDataModule } from '../personal-data/personal-data.module.js';
import { ProvidersModule } from '../providers/providers.module.js';
import { MedicineOrder, MedicineOrderSchema } from './medicine-order.schema.js';
import {
  MedicineOrdersController,
  PharmacyOrdersController,
} from './medicine-orders.controller.js';
import { OrderDeskController } from './order-desk.controller.js';
import { OrderDeskService } from './order-desk.service.js';
import { PharmacyDeskService } from './pharmacy-desk.service.js';
import { MedicineOrdersService } from './medicine-orders.service.js';

@Module({
  imports: [
    TeamRulesModule,
    AreasModule,
    AuditModule,
    AuthModule,
    CareServicesModule,
    FinanceModule,
    LabScanRequestsModule,
    NotificationsModule,
    PersonalDataModule,
    ProvidersModule,
    MongooseModule.forFeature([
      { name: MedicineOrder.name, schema: MedicineOrderSchema },
    ]),
  ],
  controllers: [
    MedicineOrdersController,
    PharmacyOrdersController,
    OrderDeskController,
  ],
  providers: [MedicineOrdersService, OrderDeskService, PharmacyDeskService],
})
export class MedicineOrdersModule {}
