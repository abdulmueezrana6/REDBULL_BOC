const menuButton = document.querySelector('.menu-toggle');
const navigation = document.querySelector('#navigation');
const menuBackdrop = document.createElement('button');
menuBackdrop.className = 'menu-backdrop';
menuBackdrop.type = 'button';
menuBackdrop.tabIndex = -1;
menuBackdrop.setAttribute('aria-label','Menyuni yopish');
menuBackdrop.hidden = true;
document.body.append(menuBackdrop);
function closeMenu() {
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Menyuni ochish');
  navigation.removeAttribute('data-open');
  document.body.classList.remove('menu-open');
  menuBackdrop.hidden = true;
  document.querySelector('main').inert = false;
  document.querySelector('body>.footer').inert = false;
}
menuBackdrop.addEventListener('click', () => { closeMenu(); menuButton.focus(); });
menuButton.addEventListener('click', () => {
  const open = menuButton.getAttribute('aria-expanded') !== 'true';
  if (!open) return closeMenu();
  menuButton.setAttribute('aria-expanded', 'true');
  menuButton.setAttribute('aria-label', 'Menyuni yopish');
  navigation.setAttribute('data-open', 'true');
  document.body.classList.add('menu-open');
  menuBackdrop.hidden = false;
  document.querySelector('main').inert = true;
  document.querySelector('body>.footer').inert = true;
});
navigation.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
window.addEventListener('keydown', e => {
  if (menuButton.getAttribute('aria-expanded') !== 'true') return;
  if (e.key === 'Escape') { closeMenu(); menuButton.focus(); }
  if (e.key === 'Tab') {
    const items = [...document.querySelectorAll('.header a,.header button')].filter(el=>el.getClientRects().length);
    const first=items[0], last=items.at(-1);
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
  }
});
window.matchMedia('(min-width: 601px)').addEventListener('change', e => { if (e.matches) closeMenu(); });

document.querySelector('#year').textContent = new Date().getFullYear();

const heroVisibility = new IntersectionObserver(entries => {
  document.querySelector('.header').classList.toggle('is-scrolled', !entries[0].isIntersecting);
}, {rootMargin:'-140px 0px 0px 0px'});
heroVisibility.observe(document.querySelector('.hero-shell'));

function initMotion() {
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ignoreMobileResize:true});
  let introPlayed = false;
  const media = gsap.matchMedia();
  media.add({mobile:'(max-width: 800px)',desktop:'(min-width: 801px)',camera:'(min-width: 801px) and (min-height: 621px)',fine:'(hover: hover) and (pointer: fine)',reduce:'(prefers-reduced-motion: reduce)'}, context => {
    const {desktop,camera,fine,reduce} = context.conditions;
    if(reduce) return;
    const cleanup=[];
    if (!introPlayed) {
      introPlayed=true;
      gsap.timeline({defaults:{ease:'power3.out'}})
        .from('.camera-view>img',{scale:1.065,duration:1.6},0)
        .from('.header',{opacity:0,y:-12,duration:.65},.1)
        .from('.hero-kicker,.hero-editorial h1,.hero-summary,.hero-actions',{opacity:0,y:24,duration:.9,stagger:.1},.2);
    }
    if(camera){
      document.documentElement.classList.add('camera-enabled');
      // Kamera sahnasi qisqa tabiiy scroll oralig‘ida; wheel yoki scroll koordinatasi o‘zgartirilmaydi.
      const tl=gsap.timeline({scrollTrigger:{trigger:'.hero-shell',start:'top top',end:'bottom bottom',scrub:.65,invalidateOnRefresh:true}});
      tl.to('.hero-editorial',{y:-30,autoAlpha:0,duration:.25},0)
        .to('.hero-scene-footer',{autoAlpha:0,duration:.2},0)
        .to('.camera-view',{scale:.72,borderRadius:18,ease:'power2.inOut',duration:.65},.15)
        .fromTo('.window-frame',{autoAlpha:0,scale:1.35},{autoAlpha:1,scale:1,ease:'power2.inOut',duration:.55},.3)
        .to('.room-title',{autoAlpha:1,y:-12,duration:.25},.55)
        .fromTo('.room-card-one,.room-card-three',{x:-130,autoAlpha:0},{x:0,autoAlpha:1,duration:.35,stagger:.08,ease:'power2.out'},.65)
        .fromTo('.room-card-two,.room-card-four',{x:130,autoAlpha:0},{x:0,autoAlpha:1,duration:.35,stagger:.08,ease:'power2.out'},.7);
      cleanup.push(()=>document.documentElement.classList.remove('camera-enabled'));
    }
    gsap.utils.toArray('.service-row,.founder-copy,.tips-grid,.real-quote').forEach(el=>gsap.from(el,{y:24,opacity:0,duration:.65,ease:'power2.out',scrollTrigger:{trigger:el,start:'top 94%',once:true}}));
    if(desktop)gsap.utils.toArray('.film-card').slice(0,-1).forEach((card,i)=>gsap.to(card,{scale:1-(2-i)*.02,ease:'none',scrollTrigger:{trigger:card,start:'top 40px',end:'bottom top',scrub:.3}}));
    if(fine)document.querySelectorAll('.magnetic').forEach(el=>{
      const x=gsap.quickTo(el,'x',{duration:.4,ease:'power2.out'}),y=gsap.quickTo(el,'y',{duration:.4,ease:'power2.out'});
      const move=e=>{const r=el.getBoundingClientRect();x((e.clientX-r.left-r.width/2)/12);y((e.clientY-r.top-r.height/2)/8)};
      const leave=()=>{x(0);y(0)};
      el.addEventListener('pointermove',move);el.addEventListener('pointerleave',leave);
      cleanup.push(()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerleave',leave)});
    });
    return ()=>cleanup.forEach(fn=>fn());
  });
  document.fonts.ready.then(()=>ScrollTrigger.refresh());
  window.addEventListener('load',()=>ScrollTrigger.refresh(),{once:true});
}
initMotion();

document.querySelectorAll('.faq-list details').forEach(details => {
  const summary = details.querySelector('summary');
  let animation;
  let targetOpen = details.open;
  const settle = open => {
    details.open = open;
    details.style.removeProperty('overflow');
    details.dataset.expanded = String(open);
    summary.setAttribute('aria-expanded', String(open));
  };
  settle(targetOpen);
  summary.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) summary.click();
  });
  summary.addEventListener('click', event => {
    event.preventDefault();
    const from = details.getBoundingClientRect().height;
    targetOpen = !targetOpen;
    animation?.cancel();
    if (matchMedia('(prefers-reduced-motion:reduce)').matches || !details.animate) {
      animation = null;
      settle(targetOpen);
      window.ScrollTrigger?.refresh();
      return;
    }
    // Yopilish tugaguncha native details ochiq turadi; tez bosish joriy balandlikdan davom etadi.
    details.open = true;
    details.dataset.expanded = String(targetOpen);
    summary.setAttribute('aria-expanded', String(targetOpen));
    const style = getComputedStyle(details);
    const collapsed = summary.getBoundingClientRect().height + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    const to = targetOpen ? details.getBoundingClientRect().height : collapsed;
    details.style.overflow = 'hidden';
    const current = details.animate({height:[`${from}px`, `${to}px`]}, {
      duration:300, easing:'cubic-bezier(.22,1,.36,1)', fill:'both'
    });
    animation = current;
    current.onfinish = () => {
      if (animation !== current) return;
      settle(targetOpen);
      current.cancel();
      animation = null;
      window.ScrollTrigger?.refresh();
    };
  });
});

const navLinks = [...navigation.querySelectorAll('a')];
const navDrop = navigation.querySelector('.nav-drop');
let activeLink = null;
let navScrollLocked = false;
let dropMotion;
let dropGeometry;
function moveDrop(link) {
  navLinks.forEach(item => {
    item.toggleAttribute('data-highlight', item === link);
    if(item===link) item.setAttribute('aria-current','location');
    else item.removeAttribute('aria-current');
  });
  if (!link || matchMedia('(max-width:600px)').matches) {
    dropMotion?.cancel();
    dropMotion = null;
    dropGeometry = null;
    navDrop.style.opacity = '0';
    return;
  }
  const x = link.offsetLeft;
  const width = link.offsetWidth;
  if(dropGeometry?.x===x && dropGeometry?.width===width) return;
  const visible = getComputedStyle(navDrop).opacity > .1;
  const matrix = new DOMMatrixReadOnly(getComputedStyle(navDrop).transform);
  const fromX = matrix.m41;
  const fromWidth = matrix.a*100;
  dropMotion?.cancel();
  dropGeometry = {x,width};
  navDrop.style.opacity = '1';
  const target = `translateX(${x}px) scaleX(${width/100}) scaleY(1)`;
  navDrop.style.transform = target;
  if(!visible || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const dx = x-fromX;
  const stretch = Math.min(1.28, 1+Math.abs(dx)/950);
  // Tomchi faqat transform bilan cho‘zilib-yig‘iladi; blur filtri va doimiy animatsiya yo‘q.
  const current = navDrop.animate([
    {transform:`translateX(${fromX}px) scaleX(${fromWidth/100}) scaleY(${matrix.d})`,borderRadius:'40px',offset:0},
    {transform:`translateX(${fromX+dx*.38}px) scaleX(${((fromWidth+width)/200)*stretch}) scaleY(.84)`,borderRadius:dx>=0?'45px 28px 32px 48px':'28px 45px 48px 32px',offset:.38},
    {transform:`translateX(${x}px) scaleX(${width/100*.98}) scaleY(1.04)`,borderRadius:'38px 44px 42px 36px',offset:.8},
    {transform:target,borderRadius:'40px',offset:1}
  ],{duration:620,easing:'cubic-bezier(.22,1,.36,1)'});
  dropMotion = current;
  current.onfinish = () => { if(dropMotion===current){current.cancel();dropMotion=null;} };
}
// Bitta kuzatuvchi bo‘lim almashishini aniqlaydi; uzluksiz scroll handler kerak emas.
const sectionLinks = new Map(navLinks.map(link => [document.querySelector(link.hash), link]));
function syncActiveNavigation() {
  if(navScrollLocked) return;
  const probe = document.querySelector('.header').offsetHeight + innerHeight*.2;
  let current = null;
  sectionLinks.forEach((link, section) => {
    if(section && section.getBoundingClientRect().top<=probe) current=link;
  });
  activeLink=current;
  moveDrop(activeLink);
}
const navObserver = new IntersectionObserver(() => {
  syncActiveNavigation();
}, {rootMargin:'-20% 0px -60% 0px'});
sectionLinks.forEach((link, section) => { if(section) navObserver.observe(section); });
navObserver.observe(document.querySelector('.hero-shell'));
new ResizeObserver(() => moveDrop(activeLink)).observe(navigation);
document.fonts.ready.then(syncActiveNavigation);

let anchorFrame;
function cancelAnchorScroll() {
  if(anchorFrame==null) return;
  cancelAnimationFrame(anchorFrame);
  anchorFrame = null;
  navScrollLocked = false;
  syncActiveNavigation();
}
window.addEventListener('wheel', cancelAnchorScroll, {passive:true});
window.addEventListener('touchstart', cancelAnchorScroll, {passive:true});
window.addEventListener('pointerdown', cancelAnchorScroll, {passive:true});
window.addEventListener('keydown', event => {
  if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Escape'].includes(event.key)) cancelAnchorScroll();
});
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const hash = link.getAttribute('href');
  let target;
  try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return; }
  if (!target) return;
  event.preventDefault();
  cancelAnchorScroll();
  const clickedNav = navLinks.find(item=>item.hash===hash);
  if(clickedNav) {
    activeLink = clickedNav;
    moveDrop(activeLink);
  }
  navScrollLocked = true;
  closeMenu();
  const from = window.scrollY;
  const offset = document.querySelector('.header').getBoundingClientRect().height + 20;
  const to = Math.max(0, Math.min(target.getBoundingClientRect().top + from - offset, document.documentElement.scrollHeight - innerHeight));
  if (location.hash !== hash) history.pushState(null, '', hash);
  const finish = () => {
    anchorFrame = null;
    navScrollLocked = false;
    syncActiveNavigation();
    const temporary = !target.hasAttribute('tabindex');
    if (temporary) target.setAttribute('tabindex','-1');
    target.focus({preventScroll:true});
    if (temporary) target.addEventListener('blur', () => target.removeAttribute('tabindex'), {once:true});
  };
  if (matchMedia('(prefers-reduced-motion:reduce)').matches || link.classList.contains('skip-link') || Math.abs(to-from)<2) {
    window.scrollTo(0,to);
    finish();
    return;
  }
  // Animatsiya faqat havola bosilganda ishlaydi; wheel va touch tabiiy boshqaruvni darhol qaytaradi.
  const duration = Math.min(800, 450 + Math.abs(to-from)*.035);
  const started = performance.now();
  function step(now) {
    const t = Math.min(1, (now-started)/duration);
    const eased = t<.5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
    window.scrollTo(0, from+(to-from)*eased);
    if(t<1) anchorFrame=requestAnimationFrame(step);
    else finish();
  }
  anchorFrame=requestAnimationFrame(step);
});
