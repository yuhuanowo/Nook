/*
 * The first paint of the room, from the HTML alone. The room proper (Room.tsx) renders only after mount, because its
 * language, clock face and font live in localStorage; until its JavaScript has loaded this stand-in shows the date and
 * the time where the real ones will appear, so the largest content is on screen with the first CSS, not 1-2 s later.
 *
 * It is a server component with one inline script. The script reads the same two localStorage records the stores
 * persist (nook-room, nook-bridge), sets <html lang> and the backdrop flag, writes the date/time in the saved language,
 * face and 12/24-hour setting, and keeps the seconds ticking. Room.tsx marks it data-done once it has mounted; the CSS
 * cross-fades it out over the real clock's entrance. React never hydrates its children (dangerouslySetInnerHTML), so
 * what the script writes cannot mismatch. The CSP allows inline scripts (next.config.ts).
 *
 * Keep the face names, date formats and week names in step with room/store.ts, i18n/lang.ts and messages room.clock.
 */
const SCRIPT = `(function(){try{
var d=document,h=d.documentElement,b=d.getElementById("boot-paint");if(!b)return;
var P=function(k){try{return JSON.parse(localStorage.getItem(k)).state||{}}catch(e){return{}}},r=P("nook-room"),s=P("nook-bridge");
var f=(navigator.languages&&navigator.languages[0])||navigator.language||"",l=r.lang||(!f||/^zh/i.test(f)?"zh-TW":"en");
h.lang=l=="en"?"en":"zh-Hant-TW";
h.dataset.backdrop=s.sceneId=="minimal"?"minimal":"scene";
if(r.mode&&r.mode!="home"){b.hidden=true;return}
var st=r.clockStyle||"classic",ft=r.clockFont||"geist",c=b.querySelector("[data-clock-style]"),face=b.querySelector(".nook-face"),dl=b.querySelector(".nook-dateline");
c.dataset.clockStyle=st;
var text=st=="classic"||st=="focused"||st=="stacked";
face.hidden=!text;face.className+=" font-clock-"+ft;
/* i18n: keep (the same strings as messages room.clock) */
var W="日一二三四五六",roll=function(t){return'<span class="nook-roll">'+String(t).padStart(2,"0").replace(/./g,'<span class="nook-digit"><span>$&</span></span>')+"</span>"},co='<span class="nook-colon" aria-hidden="true"></span>';
var tick=function(){if(b.dataset.done){clearInterval(iv);return}
var n=new Date(),H=r.hour12?n.getHours()%12||12:n.getHours();
/* i18n: keep */
dl.textContent=l=="en"?n.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"}):(n.getMonth()+1)+" 月 "+n.getDate()+" 日 星期"+W[n.getDay()];
if(!text)return;
var ap=r.hour12?'<span class="ml-[.1em] align-top text-[.22em] font-medium tracking-normal opacity-70">'+(n.getHours()<12?"AM":"PM")+"</span>":"";
face.innerHTML='<span class="nook-hours">'+roll(H)+"</span>"+(st=="stacked"?"":co)+roll(n.getMinutes())+(st=="classic"?co+'<span class="nook-secs">'+roll(n.getSeconds())+"</span>":"")+ap};
var iv=setInterval(tick,1000);tick()
}catch(e){}})()`;

const MARKUP = `<div class="nook-home absolute inset-0"><div data-clock-style="classic" class="absolute inset-0 grid place-items-center"><p class="nook-face nook-boot-face on-scene" hidden></p></div><div class="on-scene absolute inset-x-0 bottom-[calc(50%+var(--face-half)+1.25rem)] flex flex-col items-center gap-3 px-4 text-center"><p class="nook-dateline text-base font-medium text-white/80"></p></div></div><script>${SCRIPT}</script>`;

export function BootPaint() {
  // aria-hidden: the real clock and date take over a moment later; a screen reader should hear them once
  return <div id="boot-paint" aria-hidden suppressHydrationWarning className="pointer-events-none fixed inset-0 z-10 text-white" dangerouslySetInnerHTML={{ __html: MARKUP }} />;
}
