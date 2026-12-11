import { app } from '../app.module.mjs';
import { categories, tools } from '../catalog/tools.mjs';

app.controller('Gallery',function($routeParams,$location,$scope) {
  this.categories = categories;
  this.category = categories.some(item => item.id === $routeParams.category) ? $routeParams.category : 'all';
  this.query = $location.search().q || '';
  this.title = categories.find(item => item.id === this.category)?.name || 'All tools';
  this.matches = () => {
    const query = this.query.trim().toLowerCase();
    return tools.filter(item => (this.category === 'all' || item.category === this.category) &&
      [item.name,item.es,item.description,item.descriptionEs].some(value => value.toLowerCase().includes(query)));
  };
  $scope.shell.query = this.query;
});
