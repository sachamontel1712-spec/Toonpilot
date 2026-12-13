(function(){
  var etats=document.querySelectorAll("[data-etat]");
  var btns=document.querySelectorAll("a.btn-principal");
  function dire(m){for(var i=0;i<etats.length;i++){etats[i].textContent=m;etats[i].removeAttribute("data-vide");}}
  btns.forEach(function(b){b.addEventListener("click",function(){
    dire("Appel en cours. Si rien ne se passe, copiez le numéro affiché plus bas.");
  });});
  var nums=document.querySelectorAll("a[href^=\"tel:\"]");
  nums.forEach(function(n){n.addEventListener("click",function(){
    dire("Numéro prêt à appeler : "+n.textContent+".");
  });});
})();
