import './routes.mjs';
import './controllers/shell.mjs';
import './controllers/home.mjs';
import './controllers/gallery.mjs';
import './controllers/dashboard.mjs';
import './controllers/tool.mjs';
import './services/library.mjs';
import './services/processor.mjs';
import './directives/file-input.mjs';
import './directives/sort-row.mjs';
import './directives/draw-pad.mjs';
import './directives/preview.mjs';
import './directives/selection-box.mjs';

angular.element(document).ready(() => angular.bootstrap(document,['resizerr']));
