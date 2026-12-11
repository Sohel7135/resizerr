import { app } from '../app.module.mjs';

function roundHalf(value) {
  return Math.round(value * 2) / 2;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

app.directive('selectionBox', () => ({
  link(scope, element) {
    const el = element[0];
    let action = null;
    let startX = 0, startY = 0;
    let initial = null;

    element.on('pointerdown', (event) => {
      const handle = event.target.dataset?.handle;
      action = handle || 'move';
      const parent = el.parentElement.getBoundingClientRect();
      if (!parent.width || !parent.height) return;
      event.preventDefault();
      event.stopPropagation();
      el.setPointerCapture(event.pointerId);
      startX = event.clientX;
      startY = event.clientY;
      const s = scope.tool.settings;
      initial = {
        x: Number(s.x) || 0,
        y: Number(s.y) || 0,
        width: Number(s.width) || 10,
        height: Number(s.height) || 10,
        pw: parent.width,
        ph: parent.height
      };
    });

    element.on('pointermove', (event) => {
      if (!action || !initial) return;
      const dx = ((event.clientX - startX) / initial.pw) * 100;
      const dy = ((event.clientY - startY) / initial.ph) * 100;
      let { x, y, width, height } = initial;

      if (action === 'move') {
        x = clamp(x + dx, 0, 100 - width);
        y = clamp(y + dy, 0, 100 - height);
      } else {
        if (action.includes('w')) {
          const maxShift = width - 2;
          const shift = clamp(dx, -x, maxShift);
          x += shift;
          width -= shift;
        }
        if (action.includes('e')) {
          width = clamp(width + dx, 2, 100 - x);
        }
        if (action.includes('n')) {
          const maxShift = height - 2;
          const shift = clamp(dy, -y, maxShift);
          y += shift;
          height -= shift;
        }
        if (action.includes('s')) {
          height = clamp(height + dy, 2, 100 - y);
        }
      }

      scope.$applyAsync(() => {
        const s = scope.tool.settings;
        s.x = roundHalf(x);
        s.y = roundHalf(y);
        s.width = roundHalf(width);
        s.height = roundHalf(height);
      });
    });

    element.on('pointerup pointercancel', () => {
      action = null;
      initial = null;
    });
  }
}));

app.directive('selectionCanvas', () => ({
  link(scope, element) {
    const canvas = element[0];
    let drawing = false, originX = 0, originY = 0, box = null;

    element.on('pointerdown', (event) => {
      const vm = scope.tool;
      if (!vm.hasBox() || vm.showingResult() || !vm.pageCount) return;
      if (vm.settings.page && vm.settings.page !== vm.previewPage) return;
      box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      drawing = true;
      canvas.setPointerCapture(event.pointerId);
      originX = clamp(((event.clientX - box.left) / box.width) * 100, 0, 99);
      originY = clamp(((event.clientY - box.top) / box.height) * 100, 0, 99);
    });

    element.on('pointermove', (event) => {
      if (!drawing || !box) return;
      const curX = clamp(((event.clientX - box.left) / box.width) * 100, 0, 100);
      const curY = clamp(((event.clientY - box.top) / box.height) * 100, 0, 100);
      const x = Math.min(originX, curX);
      const y = Math.min(originY, curY);
      const w = Math.max(2, Math.abs(curX - originX));
      const h = Math.max(2, Math.abs(curY - originY));
      scope.$applyAsync(() => {
        const s = scope.tool.settings;
        s.x = roundHalf(clamp(x, 0, 99));
        s.y = roundHalf(clamp(y, 0, 99));
        s.width = roundHalf(clamp(w, 1, 100 - s.x));
        s.height = roundHalf(clamp(h, 1, 100 - s.y));
      });
    });

    element.on('pointerup pointercancel', () => {
      drawing = false;
      box = null;
    });
  }
}));
