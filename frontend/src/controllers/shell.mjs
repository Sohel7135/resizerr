import { app } from '../app.module.mjs';
import { categories, tools } from '../catalog/tools.mjs';
import { es } from '../i18n/es.mjs';
import { allowed, bytes, ext, limit } from '../lib/files.mjs';

app.controller('Shell',function($scope,$rootScope,$location,library) {
  const vm = this;
  vm.categories = categories;
  vm.locale = localStorage.getItem('resizerr-locale') === 'es' ? 'es' : 'en';
  vm.dark = localStorage.getItem('resizerr-theme') === 'dark';
  const theme = () => document.documentElement.dataset.bsTheme = vm.dark ? 'dark' : 'light';
  theme(); document.documentElement.lang = vm.locale;
  vm.toggleTheme = () => { vm.dark = !vm.dark; localStorage.setItem('resizerr-theme',vm.dark?'dark':'light'); theme(); };
  vm.language = lang => { vm.locale = lang; document.documentElement.lang = lang; localStorage.setItem('resizerr-locale',lang); };
  $rootScope.t = value => vm.locale === 'es' ? es[value] || value : value;
  $rootScope.toolName = tool => vm.locale === 'es' ? tool.es : tool.name;
  $rootScope.toolDescription = tool => vm.locale === 'es' ? tool.descriptionEs : tool.description;
  $rootScope.bytes = bytes;
  vm.toast = message => {
    vm.notice = message;
    bootstrap.Toast.getOrCreateInstance(document.querySelector('#notice')).show();
  };
  vm.search = () => $location.path('/tools/all').search('q',vm.query?.trim() || null);
  vm.focusMain = event => { event.preventDefault(); document.querySelector('#main').focus(); };
  const key = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault(); document.querySelector('#site-search').focus();
  } };
  document.addEventListener('keydown',key);
  $scope.$on('$destroy',() => document.removeEventListener('keydown',key));
  $scope.$on('$routeChangeSuccess',() => {
    vm.path = $location.path(); vm.menu = false;
    vm.activeCategory = vm.path.startsWith('/tools/') ? vm.path.split('/')[2] : tools.find(item => '/tool/'+item.id === vm.path)?.category;
  });
  $scope.$on('$viewContentLoaded',() => window.scrollTo(0,0));
  vm.upload = async files => {
    vm.uploadError = '';
    if (files.length > 16 || files.reduce((sum,file) => sum+file.size,0) > limit || files.some(file => !allowed.includes(ext(file)))) {
      vm.uploadError = 'Choose up to 16 supported files totaling 40 MB or less.';
      return;
    }
    try {
      for (const file of files) await library.add(file,file.name,'file');
      $scope.$applyAsync(() => {
        bootstrap.Modal.getInstance(document.querySelector('#uploadModal'))?.hide();
        $location.path('/dashboard').search({}); vm.toast(vm.locale === 'es'?'Archivos añadidos.':'Files added to your workspace.');
      });
    } catch { $scope.$applyAsync(() => vm.uploadError = 'Browser storage is unavailable or full.'); }
  };
});
