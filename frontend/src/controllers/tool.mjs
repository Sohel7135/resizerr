import { app } from '../app.module.mjs';
import { tools } from '../catalog/tools.mjs';
import { download, ext, limit } from '../lib/files.mjs';

app.controller('Tool', function($scope, $routeParams, $location, processor, library) {
  const vm = this;
  vm.info = tools.find(item => item.id === $routeParams.id);
  if (!vm.info) { $location.path('/tools/all'); return; }
  vm.files = []; vm.available = []; vm.selected = 0; vm.previewPage = 1;
  vm.settings = angular.copy(vm.info.settings);
  vm.strokes = []; vm.positions = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
  vm.accept = vm.info.formats.map(format => '.' + format).join(',');
  vm.hasBox = () => ['edit', 'crop'].includes(vm.info.id) || vm.info.id === 'sign' && vm.settings.mode !== 'digital';
  vm.assetNeeded = () => vm.info.id === 'sign' && ['upload', 'digital'].includes(vm.settings.mode) || vm.info.id === 'watermark' && vm.settings.mode === 'image';
  vm.canvasNeeded = () => vm.info.id === 'edit' && vm.settings.mode === 'draw' || vm.info.id === 'sign' && vm.settings.mode === 'draw';
  vm.assetFormats = () => vm.settings.mode === 'digital' ? '.p12,.pfx' : '.jpg,.jpeg,.png';
  vm.setAsset = files => { vm.asset = files[0]; };
  vm.modeChanged = () => { vm.asset = null; vm.strokes = []; };
  vm.fileType = file => file ? ext(file) : '';
  vm.showingResult = () => Boolean(vm.result && !vm.showInput);
  vm.previewFile = () => vm.showingResult() ? vm.result.blob : vm.files[vm.selected];
  vm.previewType = () => vm.showingResult() ? ext(vm.result) : vm.fileType(vm.files[vm.selected]);
  vm.useResult = () => { vm.showInput = !vm.showInput; vm.previewPage = 1; };
  vm.pageChange = change => {
    vm.previewPage += change;
    if (!vm.showingResult() && vm.settings.page !== undefined) vm.settings.page = vm.previewPage;
  };
  vm.loaded = count => {
    vm.pageCount = count;
    if (!vm.showingResult()) vm.inputPageCount = count;
    if (!vm.showingResult() && vm.info.id === 'organize' && !vm.settings.order)
      vm.settings.order = Array.from({ length: count }, (_, index) => ({ page: index + 1, rotation: 0 }));
  };
  vm.select = index => { vm.selected = index; vm.previewPage = 1; vm.result = null; };
  vm.add = incoming => {
    vm.error = ''; vm.result = null; vm.pageCount = 0;
    const next = vm.info.multiple ? [...vm.files, ...incoming] : incoming.slice(0, 1);
    if (next.length > 16 || next.some(file => !vm.info.formats.includes(ext(file))) || next.reduce((sum, file) => sum + file.size, 0) > limit) {
      vm.error = 'Choose up to 16 supported files totaling 40 MB or less.'; return;
    }
    vm.files = next; vm.select(0); vm.settings.order = undefined;
  };
  vm.remove = index => { vm.files.splice(index, 1); vm.select(0); vm.settings.order = undefined; };
  vm.move = (items, from, to) => {
    if (!Number.isInteger(from) || to < 0 || to >= items.length || from < 0 || from >= items.length) return;
    items.splice(to, 0, items.splice(from, 1)[0]); vm.result = null;
  };
  vm.choose = item => {
    if (!item) return;
    library.get(item.id).then(blob => {
      if (!blob) return;
      $scope.$applyAsync(() => {
        vm.add([new File([blob], item.name, { type: blob.type || item.mime || '' })]);
        vm.fromLibrary = null;
      });
    }, () => {});
  };
  function refreshLibrary() {
    return library.list().then(items => {
      vm.available = items.filter(item => item.type === 'file' && vm.info.formats.includes(ext(item)));
      return items;
    }, () => []);
  }
  refreshLibrary().then(() => {
    const initial = vm.available.find(item => item.id === $location.search().file);
    if (initial) vm.choose(initial);
  });

  vm.compatibleTools = () => {
    if (!vm.result) return [];
    const resultExt = ext(vm.result);
    return tools.filter(item => item.id !== vm.info.id && item.formats.includes(resultExt));
  };
  async function ensureSavedToFiles() {
    if (vm.result.savedId) return vm.result.savedId;
    const meta = await library.add(vm.result.blob, vm.result.name, 'file', vm.info.name);
    vm.result.savedId = meta.id;
    refreshLibrary();
    return meta.id;
  }
  vm.saveToFiles = () => {
    if (!vm.result) return;
    ensureSavedToFiles()
      .then(() => $scope.shell.toast($scope.t('Saved to My files')))
      .catch(() => $scope.shell.toast($scope.t('Browser storage is unavailable.')));
  };
  vm.openInTool = (target) => {
    if (!vm.result || !target) return;
    ensureSavedToFiles()
      .then(id => $scope.$applyAsync(() => $location.path('/tool/' + target.id).search('file', id)))
      .catch(() => $scope.shell.toast($scope.t('Browser storage is unavailable.')));
  };

  vm.save = () => {
    download(vm.result.blob, vm.result.name);
    if (vm.result.recorded) return;
    vm.result.recorded = true;
    library.add(vm.result.blob, vm.result.name, 'download', vm.info.name).catch(() => $scope.shell.toast('Downloaded. Browser history storage is unavailable.'));
  };
  vm.run = async valid => {
    if (vm.busy || !valid) return;
    vm.error = ''; vm.result = null; vm.previewPage = 1;
    if (!vm.files.length || vm.info.id === 'merge' && vm.files.length < 2) {
      vm.error = vm.info.id === 'merge' ? 'Add at least two PDF files.' : 'Add a file first.'; return;
    }
    let asset = vm.asset;
    if (vm.assetNeeded() && !asset) { vm.error = 'Choose the required image or certificate.'; return; }
    if (vm.info.id === 'organize' && !vm.settings.order) { vm.error = 'Wait for the PDF preview to load.'; return; }
    if (vm.canvasNeeded() && !vm.strokes.some(stroke => stroke.length > 1)) { vm.error = 'Draw on the canvas first.'; return; }
    vm.busy = true; vm.progress = 0; vm.processing = false;
    const settings = angular.copy(vm.settings);
    const endpoint = vm.info.id === 'sign' && settings.mode === 'digital' ? 'digital-sign' : vm.info.api;
    try {
      if (endpoint === 'digital-sign') {
        vm.progress = 60; vm.processing = true;
        const { signPdfClientSide } = await import('../lib/client-sign.mjs');
        const result = await signPdfClientSide(vm.files[0], asset, settings);
        $scope.$applyAsync(() => {
          vm.result = result; vm.busy = false; vm.showInput = false;
          $scope.shell.toast($scope.t('Ready to download'));
        });
        return;
      }
      if (vm.info.id === 'edit') settings.strokes = vm.strokes;
      if (vm.info.id === 'sign' && settings.mode === 'draw') {
        const canvas = document.querySelector('.draw-pad');
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        asset = new File([blob], 'signature.png', { type: 'image/png' });
      }
      vm.request = processor.run(endpoint, vm.files, settings, asset, (progress, processing) => $scope.$applyAsync(() => {
        vm.progress = progress; vm.processing = processing;
      }));
      const result = await vm.request.promise;
      $scope.$applyAsync(() => {
        vm.result = result; vm.busy = false; vm.showInput = false;
        if (result.previous) result.savings = Math.round((1 - result.current / result.previous) * 100);
        $scope.shell.toast($scope.t('Ready to download'));
      });
    } catch (error) {
      $scope.$applyAsync(() => {
        const hasTranslation = error.code && $scope.t(error.code) !== error.code;
        vm.error = hasTranslation ? error.code : error.message;
        vm.busy = false;
      });
    }
  };
  $scope.$on('$destroy', () => vm.request?.cancel());
});
