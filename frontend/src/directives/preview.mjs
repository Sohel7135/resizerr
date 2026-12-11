import { app } from '../app.module.mjs';

app.directive('pdfPreview',() => ({link(scope,element) {
  const canvas = element[0];
  let serial = 0, loaded, task, active;
  async function draw() {
    const id = ++serial, vm = scope.tool, file = vm.previewFile();
    vm.previewError = '';
    if (active) { active.cancel(); active = null; }
    if (!file || vm.previewType() !== 'pdf') { vm.pageCount = 0; return; }
    try {
      if (file !== loaded) {
        if (task) task.destroy().catch(() => {});
        const {openPdf} = await import('../lib/pdf-preview.mjs');
        const data = await file.arrayBuffer();
        if (serial !== id) return;
        task = openPdf(data); loaded = file;
      }
      const doc = await task.promise;
      if (serial !== id) return;
      scope.$applyAsync(() => { if (serial === id) vm.loaded(doc.numPages); });
      const page = await doc.getPage(Math.max(1,Math.min(doc.numPages,vm.previewPage)));
      if (serial !== id) return;
      const natural = page.getViewport({scale:1});
      const viewport = page.getViewport({scale:Math.min(1.55,900/natural.width,1200/natural.height)});
      canvas.width = viewport.width; canvas.height = viewport.height;
      active = page.render({canvasContext:canvas.getContext('2d'),viewport});
      await active.promise;
    } catch(error) {
      if (serial === id) scope.$applyAsync(() => { vm.previewError = scope.t('Preview could not be opened.'); });
    }
  }
  scope.$watchGroup(['tool.previewFile()','tool.previewPage'],draw);
  scope.$on('$destroy',() => { serial++; active?.cancel(); task?.destroy().catch(() => {}); });
}}));
app.directive('imagePreview',() => ({link(scope,element) {
  let url;
  const clear = () => { if (url) URL.revokeObjectURL(url); url = null; };
  scope.$watch('tool.previewFile()',file => {
    clear();
    if (file && ['jpg','jpeg','png'].includes(scope.tool.previewType())) {
      url = URL.createObjectURL(file); element.attr('src',url);
    } else element.removeAttr('src');
  });
  scope.$on('$destroy',clear);
}}));
