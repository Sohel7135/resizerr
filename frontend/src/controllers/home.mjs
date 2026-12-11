import { app } from '../app.module.mjs';
import { tools } from '../catalog/tools.mjs';

app.controller('Home',function() {
  this.category = 'all';
  this.visible = () => this.category === 'all' ? tools.slice(0,6) : tools.filter(item => item.category === this.category).slice(0,6);
});
