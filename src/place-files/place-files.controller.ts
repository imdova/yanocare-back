import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { AreasService } from '../areas/areas.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles, RolesGuard } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { UserDocument } from '../auth/user.schema.js';
import { UsersService } from '../auth/users.service.js';
import { ApiException } from '../infrastructure/http/api-error.js';
import { maxPrescriptionBytes } from '../lab-scan-requests/prescription-file.js';
import type { PaperKind } from '../providers/provider.schema.js';
import {
  ProvidersService,
  type BranchDetails,
} from '../providers/providers.service.js';
import { objectIdSchema } from '../shared/object-id.schema.js';
import {
  addPlaceSchema,
  branchDetailsSchema,
  changePlaceSchema,
  paperKindSchema,
  verifyBranchSchema,
  type AddPlace,
  type BranchInput,
  type ChangePlace,
  type VerifyBranch,
} from './place-files.schemas.js';
import {
  PlaceFilesService,
  type PlaceFile,
  type PlaceRow,
} from './place-files.service.js';
import { PlacePapersService } from './place-papers.service.js';

/** Labs, scan centres, clinics and pharmacies, and what each still needs. */
@Controller('admin/places')
@UseGuards(SessionGuard, RolesGuard)
@Roles('admin')
export class PlaceFilesController {
  constructor(
    private readonly files: PlaceFilesService,
    private readonly papers: PlacePapersService,
    private readonly providers: ProvidersService,
    private readonly areas: AreasService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Every place, and how complete its file is' })
  list(): Promise<PlaceRow[]> {
    return this.files.list();
  }

  @Post()
  @ApiOperation({ summary: 'A new place. Its file is filled in after this' })
  async add(
    @CurrentUser() admin: UserDocument,
    @Body({ schema: addPlaceSchema }) { type, name, licenceNumber }: AddPlace,
  ): Promise<{ id: string }> {
    const id = (
      await this.providers.add({
        type,
        licenceNumber,
        nameAr: name.ar,
        nameEn: name.en,
      })
    ).toString();
    await this.audit.record(admin._id, 'place_changed', id);
    return { id };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Everything about one place' })
  get(@Param('id', { schema: objectIdSchema }) id: string): Promise<PlaceFile> {
    return this.files.get(id);
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change only the fields that are sent' })
  async change(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: changePlaceSchema }) { name, ...fields }: ChangePlace,
  ): Promise<void> {
    const provider = await this.providers.require(id);
    provider.set({
      ...Object.fromEntries(
        Object.entries(fields).map(([key, value]) => [key, value ?? undefined]),
      ),
      ...(name && { nameAr: name.ar, nameEn: name.en }),
    });
    await provider.save();
    await this.audit.record(admin._id, 'place_changed', id);
  }

  @Post(':id/papers/:kind')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: maxPrescriptionBytes } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'A licence, tax card or contract. Replaces the last',
  })
  async savePaper(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Param('kind', { schema: paperKindSchema }) kind: PaperKind,
    @UploadedFile() file?: Express.Multer.File,
  ): Promise<void> {
    if (!file) throw new ApiException('file_invalid');
    await this.papers.save(id, kind, file);
    await this.audit.record(admin._id, 'place_changed', id);
  }

  @Get(':id/papers/:kind')
  async openPaper(
    @Param('id', { schema: objectIdSchema }) id: string,
    @Param('kind', { schema: paperKindSchema }) kind: PaperKind,
  ): Promise<StreamableFile> {
    const { content, type } = await this.papers.open(id, kind);
    return new StreamableFile(content, { type, disposition: 'inline' });
  }

  @Post(':id/branches')
  @HttpCode(HttpStatus.NO_CONTENT)
  async addBranch(
    @CurrentUser() admin: UserDocument,
    @Param('id', { schema: objectIdSchema }) id: string,
    @Body({ schema: branchDetailsSchema }) input: BranchInput,
  ): Promise<void> {
    const { _id: providerId } = await this.providers.require(id);
    const before = await this.providers.listBranches({ providerId });
    const added = await this.providers.addBranch(
      id,
      await this.toDetails(input),
    );
    await this.users.giveManagers(
      added,
      before.map(({ branch }) => branch._id),
    );
    await this.audit.record(admin._id, 'branch_changed', id);
  }

  @Put('branches/:branchId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeBranch(
    @CurrentUser() admin: UserDocument,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @Body({ schema: branchDetailsSchema }) input: BranchInput,
  ): Promise<void> {
    await this.providers.changeBranch(branchId, await this.toDetails(input));
    await this.audit.record(admin._id, 'branch_changed', branchId);
  }

  @Put('branches/:branchId/verified')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Open a branch after a licence check, or close it' })
  async verify(
    @CurrentUser() admin: UserDocument,
    @Param('branchId', { schema: objectIdSchema }) branchId: string,
    @Body({ schema: verifyBranchSchema }) { verified }: VerifyBranch,
  ): Promise<void> {
    await this.providers.setVerified(branchId, verified);
    await this.audit.record(
      admin._id,
      verified ? 'branch_opened' : 'branch_closed',
      branchId,
    );
  }

  private async toDetails({
    name,
    address,
    area,
    ...rest
  }: BranchInput): Promise<BranchDetails> {
    return {
      ...rest,
      areaId: (await this.areas.requireBySlug(area))._id,
      nameAr: name.ar,
      nameEn: name.en,
      addressAr: address.ar,
      addressEn: address.en,
    };
  }
}
