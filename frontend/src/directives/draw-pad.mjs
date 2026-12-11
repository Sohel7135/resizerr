import { app } from '../app.module.mjs';

app.directive('drawPad',() => ({link(scope,element) {
  const canvas = element[0], context = canvas.getContext('2d');
  let stroke;
  context.strokeStyle = '#26234e'; context.lineWidth = 4; context.lineCap = 'round'; context.lineJoin = 'round';
  const point = event => {
    const box = canvas.getBoundingClientRect();
    return [Math.max(0,Math.min(1,(event.clientX-box.left)/box.width)),Math.max(0,Math.min(1,(event.clientY-box.top)/box.height))];
  };
  element.on('pointerdown',event => {
    canvas.setPointerCapture(event.pointerId); stroke = [point(event)];
    scope.tool.strokes.push(stroke);
  });
  element.on('pointermove',event => {
    if (!stroke || scope.tool.strokes.flat().length >= 3500) return;
    const [x,y] = stroke.at(-1), [nextX,nextY] = point(event);
    stroke.push([nextX,nextY]); context.beginPath(); context.moveTo(x*canvas.width,y*canvas.height);
    context.lineTo(nextX*canvas.width,nextY*canvas.height); context.stroke();
  });
  element.on('pointerup pointercancel',() => stroke = null);
  scope.$watch('tool.strokes',value => { if (!value.length) context.clearRect(0,0,canvas.width,canvas.height); });
}}));
