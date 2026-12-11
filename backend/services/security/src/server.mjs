import { startService } from '../../../packages/processing/src/http-service.mjs';
import { operations } from './operations.mjs';

startService('security',process.env.PORT || 4103,operations);
