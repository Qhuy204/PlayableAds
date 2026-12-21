const assets='../assets/';
document.body.insertAdjacentHTML('beforeend',`
<style>
body{clip-path:inset(0 round 140px)}
main>*:not(header),#touch,#home{display:none}
header{position:relative;z-index:1}
#store{position:absolute;inset:0}
#store img{width:100%;height:100%}
#store::after{content:"";position:absolute;inset:1370px 0 100px;background:#eff5f3}
#store output{position:absolute;right:26px;width:250px;text-align:right;background:white;padding-right:25px;
  font:600 29px/51px "Segoe UI";letter-spacing:-.5px}
#store .due{left:44px;right:auto;text-align:left;font:700 55px/68px "Segoe UI";letter-spacing:-2px}
#store .mark{position:absolute;left:35px;width:650px;border:5px solid #ffbc00;background:#ffcf0020;border-radius:20px}
#captions{top:1396px;font-size:33px}
footer{bottom:66px;font-size:20px;line-height:1.35}
#install{position:absolute;inset:0;z-index:2;background:radial-gradient(ellipse at 50% 40%,#138e84,#003837);
  display:flex;flex-direction:column;justify-content:center;align-items:center;gap:40px;color:white;text-align:center}
#install img{width:218px;border-radius:51px;box-shadow:0 18px 35px #002f3055}
#install h1{font:64px/1.12 'Segoe UI Black';letter-spacing:-2px;margin:0}
#install small{display:block;font:600 43px 'Segoe UI';letter-spacing:-1px}
#install div{background:#ffdf54;color:#07342f;padding:19px 96px 24px;border-radius:60px;font:42px 'Segoe UI Black'}
#install p{margin:-18px 0 0;font-size:28px}
</style>
<div id="store">
  <img src="${assets}s3.png">
  <output style="top:351px"></output><output style="top:414px"></output>
  <output style="top:479px"></output><output class="due" style="top:782px"></output>
  <output style="top:899px"></output><output style="top:963px;color:#ed542b"></output>
  <output style="top:1027px"></output>
  <div class="mark"></div><div class="mark"></div>
</div>
<div id="install"><img src="${assets}icon.png"><h1>Loan Planner:<small>Loan Calculator</small></h1>
<div>Install</div><p>Get it on Google Play</p></div>`);
document.body.prepend(el('store'));
const outputs=document.querySelectorAll('#store output');
const marks=document.querySelectorAll('.mark');
const end=el('install');
const values=['Jan 5, 2027','Apr 5, 2027','Jul 5, 2027','Oct 5, 2027'];
const regions={principal:[343,65],rate:[408,65],term:[472,65],payment:[739,130],
  total:[891,66],schedule:[1141,106],compare:[1260,104,335]};
const screenDraw=window.draw;
window.draw=f=>{
  const state=screenDraw(f);
  const fields=[el('amount').textContent+'.00','29.0%',el('term').textContent,el('monthly').textContent,
    el('total').textContent,el('interest').textContent,values[months/3-1]];
  outputs.forEach((out,i)=>out.value=fields[i]);
  const focus=f<127?['principal']:f<209?['schedule']:f<349?['principal']:f<435?['payment','total']:
    f<489?['rate']:f<518?['payment']:f<552?['total']:f<668?['term','payment']:f<737?['compare']:['schedule'];
  marks.forEach((mark,i)=>{
    mark.hidden=!focus[i];
    if(mark.hidden)return;
    const [y,h,w=650]=regions[focus[i]];
    Object.assign(mark.style,{top:y+'px',height:h+'px',width:w+'px',borderRadius:y>1100?'60px':'20px'});
  });
  const progress=Math.min(1,Math.max(0,(f-839)/14));
  end.style.opacity=progress;
  for(const child of end.children)child.style.transform=`translateY(${36*(1-progress)**3}px)`;
  return [...state,focus,progress];
};
