(function(){
function demarrer(){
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
  document.documentElement.className+=" js";
  var barre=document.querySelector("[data-progres]");
  var liens=Array.prototype.slice.call(document.querySelectorAll(".menu a[href^=\"#\"]"));
  var cibles=liens.map(function(a){return document.getElementById(a.getAttribute("href").slice(1));});
  var calme=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var attente=false;
  var entete=document.querySelector(".barre");
  function dessine(){
    attente=false;
    var h=document.documentElement.scrollHeight-window.innerHeight;
    var p=h>0?Math.min(1,Math.max(0,window.pageYOffset/h)):0;
    if(barre)barre.style.transform="scaleX("+p.toFixed(4)+")";
    if(entete)entete.toggleAttribute("data-defile",window.pageYOffset>8);
    var actif=-1;
    for(var i=0;i<cibles.length;i++){if(cibles[i]&&cibles[i].getBoundingClientRect().top<=140)actif=i;}
    for(var j=0;j<liens.length;j++){if(j===actif)liens[j].setAttribute("aria-current","true");else liens[j].removeAttribute("aria-current");}
  }
  function demande(){if(!attente){attente=true;window.requestAnimationFrame(dessine);}}
  window.addEventListener("scroll",demande,{passive:true});
  window.addEventListener("resize",demande);
  dessine();
  if(entete)document.documentElement.style.setProperty("--decalage",Math.round(entete.getBoundingClientRect().height+14)+"px");
  if(!calme&&"IntersectionObserver" in window){
    var blocs=[].slice.call(document.querySelectorAll("main section,main .carte,main .formule,main .avis"));
    var file=[],pas=0;
    function suite(){pas=0;var e=file.shift();if(e)e.classList.remove("attente");if(file.length)pas=setTimeout(suite,90);}
    var obs=new IntersectionObserver(function(es){var n=0;es.forEach(function(e){if(e.isIntersecting){obs.unobserve(e.target);file.push(e.target);n++;}});if(n&&!pas)pas=setTimeout(suite,0);},{threshold:.12,rootMargin:"0px 0px -8% 0px"});
    blocs.forEach(function(b){if(b.getBoundingClientRect().top>innerHeight+40)b.classList.add("attente");obs.observe(b);});
  }
  var b=document.querySelector("[data-mode-bouton]");
  if(b){
    var d=document.documentElement;
    var p=function(){var m=d.getAttribute("data-mode")==="sombre";b.setAttribute("aria-pressed",m?"true":"false");b.textContent=m?"Clair":"Sombre";b.title=m?"Passer en clair":"Passer en sombre";};
    b.onclick=function(){var m=d.getAttribute("data-mode")==="sombre"?"clair":"sombre";d.setAttribute("data-mode",m);try{localStorage.setItem("montaj-mode",m)}catch(e){}p();};
    p();
  }
}
if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',demarrer)}else{demarrer()}
})();
