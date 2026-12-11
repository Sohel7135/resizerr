import { startService } from '../../../packages/processing/src/http-service.mjs';
import { operations } from './operations.mjs';

startService('conversion',process.env.PORT || 4102,operations);
