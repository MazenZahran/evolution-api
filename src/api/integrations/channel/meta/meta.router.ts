import { RouterBroker } from '@api/abstract/abstract.router';
import { metaController } from '@api/server.module';
import { ConfigService, WaBusiness } from '@config/env.config';
import { Logger } from '@config/logger.config';
import crypto from 'crypto';
import { Request, Router } from 'express';

const logger = new Logger('MetaRouter');

/**
 * E1: يتحقّق من توقيع Meta (X-Hub-Signature-256) على الجسم الخام بمفتاح App Secret.
 * يُفعَّل فقط حين يُضبط WA_BUSINESS_APP_SECRET؛ بدونه يُسجَّل تحذير ويُمرَّر الطلب
 * (توافق خلفي للنشرات التي لا تستخدم Business API).
 */
function verifyMetaSignature(req: Request & { rawBody?: Buffer }, appSecret: string): boolean {
  if (!appSecret) {
    logger.warn('WA_BUSINESS_APP_SECRET غير مضبوط — توقيع webhook Meta غير مُتحقَّق منه');
    return true;
  }

  const signature = req.get('x-hub-signature-256') || '';
  const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(raw).digest('hex');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);

  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

export class MetaRouter extends RouterBroker {
  constructor(readonly configService: ConfigService) {
    super();
    this.router
      .get(this.routerPath('webhook/meta', false), async (req, res) => {
        if (req.query['hub.verify_token'] === configService.get<WaBusiness>('WA_BUSINESS').TOKEN_WEBHOOK)
          res.send(req.query['hub.challenge']);
        else res.send('Error, wrong validation token');
      })
      .post(this.routerPath('webhook/meta', false), async (req, res) => {
        const appSecret = configService.get<WaBusiness>('WA_BUSINESS').APP_SECRET;
        if (!verifyMetaSignature(req, appSecret)) {
          logger.warn('webhook Meta مرفوض — توقيع غير صالح');
          return res.status(401).json({ error: 'invalid signature' });
        }

        const { body } = req;
        const response = await metaController.receiveWebhook(body);

        return res.status(200).json(response);
      });
  }

  public readonly router: Router = Router();
}
