import { app } from './app.module.mjs';

app.config(($routeProvider) => {
  const map = {
    '/':['home','Home'], '/tools/:category':['gallery','Gallery'], '/tool/:id':['tool','Tool'],
    '/dashboard':['dashboard','Dashboard'], '/history':['dashboard','Dashboard'], '/help':['help']
  };
  Object.entries(map).forEach(([route,[template,controller]]) => {
    $routeProvider.when(route,{templateUrl:'/views/'+template+'.html',...(controller ? {controller,controllerAs:controller.toLowerCase()} : {})});
  });
  $routeProvider.otherwise('/');
});
