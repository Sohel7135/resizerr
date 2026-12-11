import { app } from '../app.module.mjs';

app.directive('sortRow',() => ({link(scope,element,attr) {
  element.on('dragstart',event => { event.dataTransfer.setData('application/x-resizerr-row',String(scope.$index)); });
  element.on('dragover',event => {
    if ([...event.dataTransfer.types].includes('application/x-resizerr-row')) event.preventDefault();
  });
  element.on('drop',event => {
    const from = event.dataTransfer.getData('application/x-resizerr-row');
    if (from) { event.preventDefault(); scope.$applyAsync(() => scope.$eval(attr.sortRow,{$from:Number(from)})); }
  });
}}));
