import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TeamRules, TeamRulesSchema } from './team-rules.schema.js';
import { TeamRulesService } from './team-rules.service.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: TeamRules.name, schema: TeamRulesSchema },
    ]),
  ],
  providers: [TeamRulesService],
  exports: [TeamRulesService],
})
export class TeamRulesModule {}
