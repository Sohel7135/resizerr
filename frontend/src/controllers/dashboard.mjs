import { app } from '../app.module.mjs';
import { categories, tools } from '../catalog/tools.mjs';
import { download, ext } from '../lib/files.mjs';

app.controller('Dashboard', function($scope, $location, library) {
  const vm = this;
  vm.history = $location.path() === '/history';
  vm.items = [];
  vm.categories = categories;
  vm.tools = tools;
  vm.visible = () => vm.items.filter(item => item.type === (vm.history ? 'download' : 'file'));
  vm.available = item => tools.filter(tool => tool.formats.includes(ext(item)));
  vm.get = item => library.get(item.id).then(blob => { if (blob) download(blob, item.name); });
  vm.remove = item => library.remove(item.id).then(refresh);
  function refresh() {
    return library.list().then(items => { vm.items = items; }, () => { vm.error = 'Browser storage is unavailable.'; });
  }
  refresh();
});
