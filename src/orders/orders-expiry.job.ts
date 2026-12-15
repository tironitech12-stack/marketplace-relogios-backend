import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { OrdersService } from './orders.service';

/** Rotina que libera reservas vencidas a cada minuto (desligada nos testes). */
@Injectable()
export class OrdersExpiryJob implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(OrdersExpiryJob.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly orders: OrdersService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      this.orders
        .expireUnpaid()
        .then((n) => n > 0 && this.log.log(`${n} pedido(s) expirado(s)`))
        .catch((e: Error) => this.log.error(e.message));
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
