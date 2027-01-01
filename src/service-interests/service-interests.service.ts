import { Injectable } from '@nestjs/common';
import { AreasService } from '../areas/areas.service.js';
import { CareServicesService } from '../care-services/care-services.service.js';
import { isBookable } from '../care-services/service-state.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { ServiceInterestsRepository } from './service-interests.repository.js';
import {
  contactConsentVersion,
  type CreateServiceInterest,
} from './service-interests.schemas.js';

@Injectable()
export class ServiceInterestsService {
  constructor(
    private readonly interests: ServiceInterestsRepository,
    private readonly services: CareServicesService,
    private readonly areas: AreasService,
  ) {}

  async register(input: CreateServiceInterest): Promise<void> {
    const area = await this.areas.requireBySlug(input.area);
    const { service, state } = await this.services.requirePublic(
      input.service,
      input.area,
    );
    if (isBookable(state)) throw new ApiException('service_already_open');

    await this.interests.save({
      serviceId: service._id,
      areaId: area._id,
      name: input.name,
      mobile: input.mobile,
      locale: input.locale,
      consentVersion: contactConsentVersion,
      consentedAt: new Date(),
    });
  }
}
