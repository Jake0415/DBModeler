import { Module } from '@nestjs/common';
import { PublicationsController } from './publications.controller.js';
import { PublicationsService } from './publications.service.js';

/** 공표 차수(T-P3-202b) */
@Module({ controllers: [PublicationsController], providers: [PublicationsService] })
export class PublicationsModule {}
