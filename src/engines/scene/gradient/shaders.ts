import type { GradientShader } from "./presets";

/**
 * GLSL ES 1.0 fragment shaders, one per look, sharing a header:
 * - gradient noise (quintic) and rotated fbm, iq-style domain warping;
 * - six palette stops given in OKLab and mixed there, converted to linear light;
 * - lighting done in linear light, then sRGB;
 * - every pixel finishes with rain / night, a faint film grain and interleaved-gradient
 *   dither, so the soft ramps never band.
 *
 * Uniforms: R (size, px), T (seconds × the preset's pace), RAIN 0..1, DIM (night),
 * P0..P5 (palette, OKLab).
 */
const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 R;uniform float T;uniform float RAIN;uniform float DIM;
uniform vec3 P0;uniform vec3 P1;uniform vec3 P2;uniform vec3 P3;uniform vec3 P4;uniform vec3 P5;
float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 float a=dot(hash22(i)*2.-1.,f),b=dot(hash22(i+vec2(1.,0.))*2.-1.,f-vec2(1.,0.));
 float c=dot(hash22(i+vec2(0.,1.))*2.-1.,f-vec2(0.,1.)),d=dot(hash22(i+vec2(1.,1.))*2.-1.,f-vec2(1.,1.));
 return mix(mix(a,b,u.x),mix(c,d,u.x),u.y)*1.6;}
const mat2 ROT=mat2(.8,.6,-.6,.8);
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*gn(p);p=ROT*p*2.02+vec2(3.1,1.7);a*=.5;}return v;}
float fbm3(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*gn(p);p=ROT*p*2.03+vec2(1.3,7.9);a*=.5;}return v;}
vec3 okl(vec3 c){float l=c.x+.3963377774*c.y+.2158037573*c.z,m=c.x-.1055613458*c.y-.0638541728*c.z,s=c.x-.0894841775*c.y-1.291485548*c.z;
 l=l*l*l;m=m*m*m;s=s*s*s;
 return max(vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s),0.);}
vec3 palOk(float x){x=clamp(x,0.,1.)*5.;
 if(x<1.)return mix(P0,P1,x);if(x<2.)return mix(P1,P2,x-1.);if(x<3.)return mix(P2,P3,x-2.);if(x<4.)return mix(P3,P4,x-3.);return mix(P4,P5,x-4.);}
vec3 pal(float x){return okl(palOk(x));}
vec3 C(vec3 ok){return okl(ok);}
vec3 srgb(vec3 c){c=clamp(c,0.,1.);return mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec4 finish(vec3 lin){
 float l=dot(lin,vec3(.2126,.7152,.0722));
 lin=mix(lin,vec3(l)*vec3(.82,.9,1.)*.7,RAIN*.45);
 lin*=DIM;
 lin=lin/(1.+lin*.18);
 vec3 c=srgb(lin);
 float g=hash12(gl_FragCoord.xy+floor(T*24.)*vec2(17.,31.))-.5;
 c+=g*.028*(1.-.6*dot(c,vec3(.333)));
 c+=(ign(gl_FragCoord.xy)-.5)/255.;
 return vec4(c,1.);}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
`;

/* 熱感: a thermal camera on drifting heat — iq's warp-of-a-warp gives the organic blobs,
   inferno colours, soft isotherm terraces and fine contour lines. */
const THERMAL = `
float heat(vec2 p,float t){
 p*=.72;
 vec2 q=vec2(fbm3(p+vec2(0.,t*.5)),fbm3(p+vec2(5.2,1.3)-vec2(t*.4,0.)));
 vec2 r=vec2(fbm3(p+1.9*q+vec2(1.7,9.2)+t*.22),fbm3(p+1.9*q+vec2(8.3,2.8)-t*.18));
 float h=.42+.62*fbm(p*.85+2.*r);
 vec2 a=vec2(.32*sin(t*.21),-.04+.1*cos(t*.17)),b=vec2(-.4+.15*cos(t*.13),.2*sin(t*.19));
 h+=.42*exp(-dot(p-a,p-a)*7.)+.28*exp(-dot(p-b,p-b)*8.);
 return clamp(h-.12,0.,1.);}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T*.05;
 float h=heat(p,t);
 float n=8.,f=fract(h*n);
 float terr=(floor(h*n)+smoothstep(.1,.9,f))/n;
 float hh=mix(h,terr,.5);
 vec3 col=pal(pow(hh,1.3));
 float px=1.2/R.y;
 float gx=heat(p+vec2(px,0.),t)-h,gy=heat(p+vec2(0.,px),t)-h;
 float w=length(vec2(gx,gy))*n+1e-4;
 float line=1.-smoothstep(0.,1.,min(f,1.-f)/w);
 col+=pal(min(1.,hh+.22))*line*.12*smoothstep(.15,.5,hh);
 col*=1.-.4*dot(p*vec2(.5,.85),p*vec2(.5,.85));
 gl_FragColor=finish(col);}
`;

/* 熔岩燈: wax blobs rising through warm liquid — smooth-min metaballs that merge and split,
   lit from a bulb below (glow through the wax, a rim, a soft specular), a pool at the bottom,
   heat glow in the liquid and the curve of the glass. */
const LAVA = `
float blob(vec2 p,float t){
 float asp=R.x/R.y;float d=1e4;
 for(int i=0;i<9;i++){float fi=float(i);
  float h1=hash12(vec2(fi,1.7)),h2=hash12(vec2(fi,8.3)),h3=hash12(vec2(fi,4.1));
  float x=(h1-.5)*min(asp,1.6)*.62+.07*sin(t*.31+fi*2.1);
  float ph=t*(.045+.035*h2)+h3*6.2832;
  float y=-.62+1.2*(.5-.5*cos(ph));
  float r=.055+.075*h3;
  float sp=abs(sin(ph));
  vec2 q=p-vec2(x,y);q.y*=1.-.25*sp;q.x*=1.+.12*sp;
  d=smin(d,length(q)-r,.14);}
 d=smin(d,p.y+.56+.025*sin(p.x*5.+t*.4),.18);
 d=smin(d,.58-p.y+.02*sin(p.x*4.-t*.3),.12);
 return d;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T*.6;
 float px=1.5/R.y;
 float d=blob(p,t);
 vec2 e=vec2(.004,0.);
 vec2 g=vec2(blob(p+e.xy,t)-blob(p-e.xy,t),blob(p+e.yx,t)-blob(p-e.yx,t))/(2.*e.x);
 float inside=clamp(-d/.07,0.,1.);
 float hgt=sqrt(inside*(2.-inside));
 vec3 n=normalize(vec3(-g*(1.-hgt)*1.2,.35+hgt));
 float glass=1.-smoothstep(.55,1.05,abs(p.x)/(R.x/R.y*.5));
 vec3 liq=mix(pal(.06),pal(.32),smoothstep(.6,-.75,p.y));
 liq+=pal(.62)*.55*exp(-pow(p.x*1.6,2.)-pow((p.y+.75)*2.6,2.));
 liq+=pal(.58)*.30*exp(-max(d,0.)*9.);
 liq*=.55+.45*glass;
 vec3 L=normalize(vec3(-.35,.55,.75));
 float dif=max(dot(n,L),0.);
 vec3 H=normalize(L+vec3(0.,0.,1.));
 float spec=pow(max(dot(n,H),0.),48.)*.9;
 float below=smoothstep(.5,-.65,p.y);
 vec3 wax=mix(pal(.5),pal(.74),below*.8+.2*hgt);
 wax*=.5+.5*dif;
 wax+=pal(.88)*hgt*hgt*(.22+.65*below);
 wax+=pal(.96)*pow(1.-hgt,3.)*.32;
 wax+=pal(1.)*(spec+pow(max(dot(n,H),0.),10.)*.12);
 float m=smoothstep(px,-px,d);
 vec3 col=mix(liq,wax,m);
 float ex=abs(p.x)/(R.x/R.y*.5);
 col+=pal(.75)*.07*smoothstep(.05,0.,abs(ex-.88))*smoothstep(.6,-.3,p.y);
 col*=1.-.25*dot(p,p);
 gl_FragColor=finish(col);}
`;

/* 黃昏: the sun just behind the hills — a sky ramp from indigo to gold, the sun's disc and
   halo, wind-stretched clouds lit on the side facing the sun, two ridges in haze. */
const DUSK = `
float ridge(float x,float base,float a,float s){return base+a*(fbm3(vec2(x*s,base*13.))+.35*fbm3(vec2(x*s*3.7,base*7.)));}
vec3 skyAt(vec2 p,float y0,vec2 sun,float t,bool clouds){
 float hy=clamp((p.y-y0)/.72,0.,1.);
 vec3 sky=pal(1.-pow(hy,.6));
 float ds=length(p-sun);
 sky+=pal(.95)*(exp(-ds*7.)*.8+exp(-ds*2.)*.32);
 sky+=pal(.9)*.35*exp(-max(p.y-y0,0.)*10.)*exp(-abs(p.x-sun.x)*1.1);
 sky=mix(sky,pal(1.)*1.8,smoothstep(.046,.04,ds));
 if(!clouds)return sky;
 vec2 q=vec2(p.x*.75+t*.008,p.y*4.2);
 float c=fbm(q+.55*vec2(fbm3(q*.5+t*.006),fbm3(q*.5+3.1)));
 float dens=smoothstep(.12,.55,c)*smoothstep(y0+.06,y0+.22,p.y)*smoothstep(.5,.2,p.y);
 vec2 tS=normalize(sun-p);
 vec2 q2=vec2((p.x+tS.x*.03)*.75+t*.008,(p.y+tS.y*.03)*4.2);
 float c2=fbm(q2+.55*vec2(fbm3(q2*.5+t*.006),fbm3(q2*.5+3.1)));
 float lit=clamp((c-c2)*5.+.45,0.,1.);
 float near=exp(-ds*1.5);
 vec3 sh=mix(pal(.16),pal(.45),smoothstep(.4,y0,p.y))*.95;
 vec3 li=mix(pal(.74),pal(.98),near)*(1.15+1.3*near);
 return mix(sky,mix(sh,li,lit),dens*.85);}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T;
 float y0=-.08;
 vec2 sun=vec2(.3,y0+.012);
 float px=1.2/R.y;
 float yw=y0-.17;
 vec3 col=skyAt(p,y0,sun,t,true);
 vec3 hz=pal(.78);
 float rf=ridge(p.x,y0+.01,.09,.9);
 float rm=ridge(p.x+4.,y0-.06,.11,.75);
 float rn=ridge(p.x+9.,yw+.035,.06,.6);
 vec3 far=mix(mix(hz,pal(.52),.4),pal(.3),smoothstep(rf,rf-.12,p.y))+pal(.95)*.14*exp(-length(p-sun)*4.);
 col=mix(col,far,smoothstep(px,-px,p.y-rf));
 col=mix(col,mix(far,hz,.35),exp(-max(p.y-rm,0.)*20.)*step(p.y,rf)*.65);
 vec3 mid=mix(pal(.3),pal(.13),smoothstep(rm,rm-.14,p.y))+pal(.6)*.08*exp(-length(p-sun)*3.);
 col=mix(col,mid,smoothstep(px,-px,p.y-rm));
 col=mix(col,pal(.5)*.8,exp(-max(p.y-rn,0.)*26.)*step(p.y,rm)*.5);
 col=mix(col,pal(.06)*.85,smoothstep(px,-px,p.y-rn));
 if(p.y<yw){
  float dw=yw-p.y;
  float rip=gn(vec2(p.x*3.+t*.02,dw*90./(dw*3.+.15)+t*.15));
  vec2 m=vec2(p.x+rip*.012*(dw*4.+.3),y0+(dw*1.6)+.01);
  vec3 refl=skyAt(m,y0,sun,t,false)*.55;
  float glint=exp(-abs(p.x-sun.x+rip*.02)*(9.+dw*20.))*smoothstep(.25,-.2,rip)*exp(-dw*2.);
  refl+=pal(1.)*glint*1.1;
  refl=mix(refl,pal(.05)*.7,smoothstep(0.,.3,dw)*.6);
  col=mix(col,refl,smoothstep(-px,px,yw-p.y));
  col=mix(col,pal(.7)*.6,exp(-dw*260.)*.6);
 }
 col*=1.-.16*dot(p*vec2(.55,1.),p*vec2(.55,1.));
 gl_FragColor=finish(col);}
`;

/* 極光: curtains of light over a dark ridge — three layers whose lower edges fold with fbm,
   fine vertical rays that fade upwards, green below shifting to violet on top, a star field
   that twinkles, and a faint glow on the horizon. */
const AURORA = `
vec3 curtain(vec2 p,float t,float k){
 float x=p.x+k*1.7;
 float base=.0+.16*k+.08*sin(x*2.1+t*.035+k*2.3)+.04*sin(x*4.3-t*.02+k)+.05*fbm(vec2(x*.9+t*.02,k*5.));
 float dy=p.y-base;
 float edge=smoothstep(-.003,.008,dy);
 float rx=x*42.+6.*fbm3(vec2(x*1.4,t*.03+k));
 float ray=.5+.5*gn(vec2(rx,t*.1+k*5.));
 float patch=smoothstep(.15,.85,.5+.85*gn(vec2(x*1.5-t*.03,k*7.)));
 float green=exp(-max(dy,0.)*14.)*(.55+.45*ray);
 float tail=exp(-max(dy,0.)*6.5)*.5*ray*ray*smoothstep(.0,.06,dy);
 float fringe=exp(-abs(dy)*120.)*.8;
 vec3 col=pal(.7)*(green+fringe)*1.3+mix(pal(.82),pal(1.),smoothstep(.04,.3,dy))*tail;
 return col*edge*patch*(1.-.3*k);}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T;
 float yh=-.26;
 vec3 sky=mix(pal(.1),pal(0.),smoothstep(yh,.55,p.y));
 sky+=pal(.3)*.06*exp(-(p.y-yh)*6.);
 vec3 au=curtain(p,t,0.)+curtain(p,t,1.)*.8;
 au*=1.-.6*RAIN;
 vec2 sp=gl_FragCoord.xy;vec2 cell=floor(sp/5.);vec2 f=fract(sp/5.)-.5;
 float hs=hash12(cell);
 float big=step(.996,hs);
 float star=step(.982,hs)*smoothstep(.18+.12*big,.0,length(f-(hash22(cell)-.5)*.55));
 star*=(.55+.45*sin(t*1.1*(.3+hs)+hs*40.))*smoothstep(yh+.03,yh+.25,p.y)*(1.-clamp(dot(au,vec3(.6))*2.5,0.,1.));
 vec3 col=sky+au+vec3(.85,.9,1.)*star*(.6+big*.8);
 float m=yh+.06*fbm3(vec2(p.x*1.3+2.,3.))+.02*fbm3(vec2(p.x*6.,1.));
 float px=1.2/R.y;
 vec3 ground=pal(0.)*.6+au*.05*exp(-(m-p.y)*14.);
 col=mix(col,ground,smoothstep(px,-px,p.y-m));
 gl_FragColor=finish(col);}
`;

/* 棉花: cumulus in a pastel evening — two layers of warped fbm clouds, shaded from fake
   normals (light from the upper right), lavender in the shadows, peach-white on top. */
const COTTON = `
float puffs(vec2 p,float t,float k,float n){
 float d=1e4;
 for(int i=0;i<14;i++){float fi=float(i);if(fi>=n)break;
  float h1=hash12(vec2(fi,k*7.+1.)),h2=hash12(vec2(fi,k*7.+4.)),h3=hash12(vec2(fi,k*7.+9.));
  float x=-1.15+2.3*(fi+.5*h1)/n+t*(.006+k*.004);
  x=mod(x+1.25,2.5)-1.25;
  float r=(.11+.13*h2)*(1.-k*.45);
  float y=(-.38+k*.34)+r*.35+.1*h3;
  d=smin(d,length((p-vec2(x,y))*vec2(.85,1.))-r,.09);}
 return d+.013*fbm3(p*7.+k*3.)+.005*gn(p*20.);}
vec3 bank(vec2 p,float t,float k,float n,vec3 bg){
 float d=puffs(p,t,k,n);
 float px=1.5/R.y;
 float m=smoothstep(px*2.,-px*2.,d);
 vec2 e=vec2(.006,0.);
 vec2 g=vec2(puffs(p+e.xy,t,k,n)-puffs(p-e.xy,t,k,n),puffs(p+e.yx,t,k,n)-puffs(p-e.yx,t,k,n));
 float inside=clamp(-d/.09,0.,1.);
 vec3 nn=normalize(vec3(-normalize(g+1e-5)*(1.-inside),.55+inside));
 vec3 L=normalize(vec3(-.45,.75,.5));
 float dif=clamp(dot(nn,L),0.,1.);
 float ao=smoothstep(-.32,.02,p.y-(-.5+k*.28))*.35+.65;
 vec3 shade=mix(pal(.16),pal(.36),ao);
 vec3 lit=mix(pal(.82),pal(1.)*1.12,dif);
 vec3 c=mix(shade,lit,smoothstep(.15,.85,dif))*ao;
 c+=pal(.9)*.35*pow(1.-inside,4.)*dif;
 return mix(bg,c,m*(1.-k*.15));}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T;
 vec3 sky=pal(mix(0.,.7,smoothstep(.55,-.45,p.y)));
 sky+=pal(.95)*.22*exp(-length(p-vec2(-.6,.45))*2.4);
 vec3 col=bank(p,t,1.,9.,sky);
 col=bank(p,t,0.,12.,col);
 col*=1.-.12*dot(p*vec2(.5,1.),p*vec2(.5,1.));
 gl_FragColor=finish(col);}
`;

/* 雨夜玻璃: rain on a window at night — three depths of out-of-focus lights (bokeh discs with
   brighter rims), drops on the glass acting as little lenses (a sharper, flipped view of the
   lights, a dark edge, a glint), a few drops sliding down with a trail, a faint mist. */
const RAINGLASS = `
vec3 lights(vec2 p,float t,float sharp){
 vec3 c=mix(pal(.04),pal(.16),smoothstep(.6,-.5,p.y));
 for(int L=0;L<3;L++){float fl=float(L);
  float sc=3.2+fl*2.6;
  vec2 q=p*sc+vec2(fl*7.3+t*.012*(1.+fl),fl*3.1);
  vec2 id=floor(q);vec2 f=fract(q)-.5;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   vec2 o=vec2(float(i),float(j));vec2 cid=id+o;
   float h=hash12(cid+fl*17.);
   if(h>.4+.32*smoothstep(-.45,.5,(cid.y+.5)/sc)){
    vec2 cc=o+(hash22(cid+fl*3.)-.5)*.7;
    float r=.16+.2*hash12(cid*1.7+fl);
    float d=length(f-cc);
    float soft=mix(.1,.02,sharp);
    float disc=smoothstep(r,r-soft,d);
    float rim=smoothstep(r-.07,r-.01,d)*disc;
    float hue=hash12(cid+9.1+fl);
    vec3 col=pal(.6+.4*hue);
    float fl2=.85+.15*sin(t*.6+h*30.);
    c+=col*(disc*.7+rim*.45)*(1.-fl*.2)*fl2*(.5+.6*smoothstep(.6,-.2,p.y+.1*fl));
   }
  }
 }
 return c;}
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T;
 vec2 g=p*11.;vec2 id=floor(g);vec2 f=fract(g)-.5;
 float h=hash12(id);
 vec2 cen=(hash22(id)-.5)*.55;float r=.1+.2*hash12(id+5.);
 vec2 dv=f-cen;float m=step(.68,h)*smoothstep(r,r*.85,length(dv));
 vec2 n=dv/r;
 vec2 g2=p*27.+3.;vec2 id2=floor(g2);vec2 f2=fract(g2)-.5;
 vec2 c2=(hash22(id2)-.5)*.5;float r2=.1+.16*hash12(id2+2.);
 vec2 dv2=f2-c2;float m2=step(.74,hash12(id2))*smoothstep(r2,r2*.8,length(dv2));
 float col_=floor(p.x*7.);float hc=hash12(vec2(col_,4.));
 float sx=(col_+.5+(hc-.5)*.4)/7.;
 float sy=.6-fract(t*(.012+.018*hc)+hc)*1.3;
 vec2 sd=(p-vec2(sx+.006*sin(p.y*40.),sy))*vec2(1.,.7);
 float ms=smoothstep(.022,.016,length(sd))*step(.35,hc);
 float trail=smoothstep(.006,.002,abs(p.x-sx-.006*sin(p.y*40.)))*step(sy,p.y)*exp(-(p.y-sy)*5.)*step(.35,hc);
 vec3 base=lights(p,t,0.);
 base+=vec3(.6,.65,.7)*.045;
 vec3 col=base;
 // the lens views cost a full lights() each: only where there is a drop
 if(m>0.){
  vec3 lens=lights(p-n*.06+vec2(0.,.01),t,0.)*1.5+vec3(.6,.65,.7)*.04;
  float edge=smoothstep(.78,1.,length(n));
  lens*=1.-.45*edge;
  lens+=pal(1.)*.85*pow(max(dot(normalize(n+1e-4),vec2(-.6,.75)),0.),8.)*smoothstep(.45,.9,length(n))*(1.-smoothstep(.92,1.,length(n)));
  col=mix(col,lens,m);
 }else if(m2>0.){
  vec3 lens2=lights(p-dv2*.12,t,0.)*1.4+vec3(.6,.65,.7)*.035;
  col=mix(col,lens2*(1.-.35*smoothstep(.7,1.,length(dv2/r2))),m2*.9);
 }
 if(ms>0.){
  vec3 lens3=lights(p-sd*.4,t,0.)*1.4+pal(1.)*.12;
  col=mix(col,lens3,ms);
 }
 col+=vec3(.6,.65,.7)*.05*trail;
 col*=1.-.22*dot(p*vec2(.55,.9),p*vec2(.55,.9));
 gl_FragColor=finish(col);}
`;

/* 深海: under the surface — depth fades to black, slanted god rays from above, a moving
   net of caustic light that fades with depth, and slow drifting motes. */
const DEEPSEA = `
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T;
 float depth=smoothstep(.55,-.55,p.y);
 vec3 col=pal(mix(.6,.02,pow(depth,.75)));
 col+=pal(.85)*.28*exp(-length(p-vec2(-.25,.62))*1.8);
 float sx=p.x+(p.y-.5)*.42;
 float rays=pow(.5+.5*gn(vec2(sx*3.,t*.03)),3.)*1.2+pow(.5+.5*gn(vec2(sx*7.+5.,t*.045)),6.)*.9;
 rays*=exp(-(.55-p.y)*1.25);
 col+=pal(.86)*rays*.42;
 float top=smoothstep(.08,.5,p.y);
 vec2 q=vec2(p.x*(3.2+p.y*1.5),(p.y-.5)*7.5);
 vec2 w=vec2(fbm3(q*.35+t*.05),fbm3(q*.35+3.3-t*.04));
 float c=pow(1.-abs(gn(q+w*1.4+t*.1)),14.)+pow(1.-abs(gn(q*1.7-w+t*.08+9.)),18.)*.8;
 col+=pal(1.)*c*.55*top;
 vec2 sp=gl_FragCoord.xy/R.y+vec2(0.,-t*.006);
 vec2 cell=floor(sp*34.);vec2 f=fract(sp*34.)-.5;
 float hs=hash12(cell);
 float mote=step(.986,hs)*smoothstep(.16,.0,length(f-(hash22(cell)-.5)*.6));
 col+=pal(.85)*mote*.28*(1.-depth*.6);
 col*=1.-.28*dot(p*vec2(.6,1.),p*vec2(.6,1.));
 gl_FragColor=finish(col);}
`;

/* 主色: a mesh gradient (the Stripe kind) — five colour points drifting on slow orbits,
   blended in OKLab with inverse-distance weights over domain-warped space, a soft light
   from above and grain. */
const MESH = `
void main(){
 vec2 p=(gl_FragCoord.xy-.5*R)/R.y;float t=T*.05;
 float v=.5+.5*(p.y*.95-p.x*.3);
 vec3 col=okl(palOk(.08+.18*v));
 col+=okl(P4)*.18*exp(-dot(p-vec2(-.45,.42),p-vec2(-.45,.42))*2.5);
 float px=1.2/R.y;
 for(int i=0;i<4;i++){
  float k=float(i);
  float y=.32-k*.21+.16*sin(p.x*(1.1+k*.25)+t*2.+k*1.9)+.07*fbm3(vec2(p.x*.8+k*3.,t*.6));
  float d=p.y-y;
  float body=smoothstep(px,-px,d);
  col*=1.-.38*exp(-max(d,0.)*26.)*(1.-body);
  vec3 lc=okl(palOk(.3+.17*k+.1*clamp(d+.15,0.,.3)));
  lc*=1.-.42*clamp(-d*1.6,0.,1.);
  col=mix(col,lc,body);
  col+=okl(P5)*.14*exp(-abs(d)*110.)*body;
 }
 gl_FragColor=finish(col);}
`;

const BODIES: Record<GradientShader, string> = { thermal: THERMAL, lava: LAVA, dusk: DUSK, aurora: AURORA, cotton: COTTON, rainglass: RAINGLASS, deepsea: DEEPSEA, mesh: MESH };

export const fragmentFor = (s: GradientShader) => HEAD + BODIES[s];
