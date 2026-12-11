import { Module } from '@nestjs/common';
import { TermDraftSweeper } from './term-draft.sweeper.js';
import { TermAnalysisController, TermDraftController } from './term-wizard.controller.js';
import { TermWizardService } from './term-wizard.service.js';

/** 용어 자동분석(T-P3-602b) */
@Module({ controllers: [TermAnalysisController, TermDraftController], providers: [TermWizardService, TermDraftSweeper] })
export class TermWizardModule {}
