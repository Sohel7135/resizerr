import { startService } from '../../../packages/processing/src/http-service.mjs';
import { operations } from './operations.mjs';

startService('pdf',process.env.PORT || 4101,operations);
