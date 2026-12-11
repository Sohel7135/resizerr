import { app } from '../app.module.mjs';

app.directive('fileSelect',() => ({link(scope,element,attr) {
  if (attr.fileMultiple) scope.$watch(attr.fileMultiple,value => { element[0].multiple = Boolean(value); });
  element.on('change',event => {
    const files = [...event.target.files]; event.target.value = '';
    if (files.length) scope.$applyAsync(() => scope.$eval(attr.fileSelect,{$files:files}));
  });
}}));
app.directive('fileDrop',() => ({link(scope,element,attr) {
  for (const event of ['dragover','dragenter']) element.on(event,value => {
    value.preventDefault(); scope.$applyAsync(() => scope.dragging = true);
  });
  element.on('dragleave',event => {
    if (!element[0].contains(event.relatedTarget)) scope.$applyAsync(() => scope.dragging = false);
  });
  element.on('drop',event => {
    event.preventDefault();
    const files = [...event.dataTransfer.files];
    scope.$applyAsync(() => { scope.dragging = false; if (files.length) scope.$eval(attr.fileDrop,{$files:files}); });
  });
}}));
