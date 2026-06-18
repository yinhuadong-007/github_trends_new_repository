import {
  ConsoleTransport,
  FileTransport,
  loggers,
  type LoggerLevel,
  type TransportUnionOptions
} from '@midwayjs/logger';
import { formatLocalDateTimeWithMs } from './local-time.js';

type RequestLike = {
  method: string;
  originalUrl?: string;
  url?: string;
  ip?: string;
  get?: (header: string) => string | undefined;
};

type ResponseLike = {
  statusCode: number;
  on: (event: 'finish', listener: () => void) => unknown;
};

type NextFunction = () => void;

const APP_ENV_IS_DEV = !process.env.NODE_ENV || process.env.NODE_ENV === 'development';
const logLevel: LoggerLevel = APP_ENV_IS_DEV ? 'all' : 'warn';
const transports: TransportUnionOptions = APP_ENV_IS_DEV
  ? {
      console: new ConsoleTransport(),
      file: new FileTransport({
        dir: 'logs/',
        fileLogName: 'app.log'
      })
    }
  : {
      file: new FileTransport({
        dir: 'logs/',
        fileLogName: 'app.log'
      })
    };

const logger = loggers.createLogger('github-trending', {
  level: logLevel,
  transports,
  format: (info) => `${formatLocalDateTimeWithMs()} ${info.message}`,
  contextFormat: (info) => `${formatLocalDateTimeWithMs()} [${info.ctx.traceId}] ${info.message}`
});

export class LogHelper {
  static log(message: string, data?: unknown): void {
    this.info(message, data);
  }

  static info(message: string, data?: unknown): void {
    logger.info(message, data ?? '');
  }

  static warn(message: string, data?: unknown): void {
    logger.warn(message, data ?? '');
  }

  static error(message: string, error?: unknown): void {
    logger.error(message, error ?? '');
  }

  static debug(message: string, data?: unknown): void {
    logger.debug(message, data ?? '');
  }

  static requestLogger(req: RequestLike, res: ResponseLike, next: NextFunction): void {
    const start = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - start;
      this.info(`${req.method} ${req.originalUrl ?? req.url ?? ''}`, {
        statusCode: res.statusCode,
        duration: `${duration}ms`,
        userAgent: req.get?.('User-Agent'),
        ip: req.ip
      });
    });

    next();
  }
}

export default LogHelper;
