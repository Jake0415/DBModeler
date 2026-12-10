import { Body, Controller, Get, Headers, HttpCode, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBody, ApiExtension, ApiHeader, ApiOkResponse, ApiOperation, ApiQuery } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { SSE_LIMITS, isNotifyId, type Actor } from '@neodb/domain';
import { CurrentActor } from '../auth/guards.js';
import { SessionOnly } from '../auth/perm-meta.js';
import { PassiveSession } from '../auth/passive-session.js';
import { Errors } from '../common/error-meta.js';
import { ref } from '../openapi/schemas.js';
import { EventsHub } from './events.hub.js';
import { NOTIFY_OPS as OPS } from './notify-contract.js';
import { NotifyService, type NotifyPrefsDto } from './notify.service.js';

const withEtag = async (reply: FastifyReply, p: Promise<NotifyPrefsDto>): Promise<NotifyPrefsDto> => {
  const r = await p;
  void reply.header('ETag', String(r.rev));
  return r;
};

/** 알림 목록 · 읽음 · 설정(T-P3-702) — 계약 조각 notify.openapi.json 그대로. 세션 본인 것만(@session) */
@Controller()
export class NotifyController {
  constructor(private readonly svc: NotifyService) {}

  @SessionOnly()
  @Errors('VALIDATION_FORMAT')
  @ApiOperation({ tags: ['notify'], summary: OPS.notifyList.summary, description: OPS.notifyList.description })
  @ApiQuery(OPS.notifyList.params.chip as never)
  @ApiQuery(OPS.notifyList.params.cursor as never)
  @ApiQuery(OPS.notifyList.params.limit as never)
  @ApiOkResponse({ description: OPS.notifyList.ok.description, schema: ref('NotificationPage') })
  @Get('notifications')
  list(@CurrentActor() me: Actor, @Query() q: Record<string, unknown>) {
    return this.svc.list(me, q ?? {});
  }

  @SessionOnly()
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED')
  @ApiOperation({ tags: ['notify'], summary: OPS.notifyMarkRead.summary, description: OPS.notifyMarkRead.description })
  @ApiBody({ required: true, schema: ref('NotifyReadBody') })
  @ApiOkResponse({ description: OPS.notifyMarkRead.ok.description, schema: ref('NotifyReadResult') })
  @HttpCode(200)
  @Post('notifications/read')
  markRead(@CurrentActor() me: Actor, @Body() body: unknown) {
    return this.svc.markRead(me, body);
  }

  @SessionOnly()
  @ApiOperation({ tags: ['notify'], summary: OPS.notifyGetPrefs.summary, description: OPS.notifyGetPrefs.description })
  @ApiOkResponse({ description: OPS.notifyGetPrefs.ok.description, schema: ref('NotifyPrefs'), headers: OPS.notifyGetPrefs.ok.headers as never })
  @Get('notify-prefs')
  getPrefs(@CurrentActor() me: Actor, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.getPrefs(me));
  }

  @SessionOnly()
  @Errors('VALIDATION_FORMAT', 'VALIDATION_MALFORMED', 'VALIDATION_REQUIRED_INPUT', 'CONFLICT_STALE_REVISION')
  @ApiOperation({ tags: ['notify'], summary: OPS.notifySetPrefs.summary, description: OPS.notifySetPrefs.description })
  @ApiHeader(OPS.notifySetPrefs.params['If-Match'])
  @ApiBody({ required: true, schema: ref('NotifyPrefsBody') })
  @ApiOkResponse({ description: OPS.notifySetPrefs.ok.description, schema: ref('NotifyPrefs'), headers: OPS.notifySetPrefs.ok.headers as never })
  @Put('notify-prefs')
  setPrefs(@CurrentActor() me: Actor, @Headers('if-match') ifMatch: string | undefined, @Body() body: unknown, @Res({ passthrough: true }) reply: FastifyReply) {
    return withEtag(reply, this.svc.setPrefs(me, ifMatch, body));
  }
}

/** 실시간 이벤트(SSE) — operationId 접두사가 달라(events) 컨트롤러를 나눈다 */
@Controller()
export class EventsController {
  constructor(private readonly hub: EventsHub) {}

  @SessionOnly()
  @PassiveSession()
  @ApiOperation({ tags: ['notify'], summary: OPS.eventsSubscribe.summary, description: OPS.eventsSubscribe.description })
  @ApiHeader(OPS.eventsSubscribe.params['Last-Event-ID'])
  @ApiExtension('x-sse', OPS.eventsSubscribe.sse)
  @ApiOkResponse({ description: OPS.eventsSubscribe.ok.description, content: OPS.eventsSubscribe.ok.content as never })
  @Get('events')
  subscribe(@Req() req: FastifyRequest, @Res() reply: FastifyReply): void {
    // Fastify가 GET마다 만드는 HEAD — 본문이 없으니 스트림을 열지 않는다
    if (req.method === 'HEAD') { void reply.send(); return; }
    const s = req.session!;
    const last = req.headers['last-event-id'];
    reply.hijack(); // 이 뒤의 응답은 우리가 쓴다 — 머리글(X-Request-Id 등)은 지금까지 정해진 것을 함께 보낸다
    reply.raw.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>),
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    });
    reply.raw.write(`retry: ${SSE_LIMITS.retryMs}\n\n`);
    this.hub.open({ userId: s.actor.id, sessionId: s.sessionId, rev: s.rev, lastEventId: isNotifyId(last) ? last : null, out: reply.raw });
  }
}
