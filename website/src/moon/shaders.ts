/** Everything on the landing page's canvas is computed here. No pictures or models are loaded. */

const HEAD = `#version 300 es
precision highp float;precision highp int;
`;
export const VERTEX = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;

// "none" is always 0. Loops that depend on it aren't unrolled, which makes compiling several times faster.
const NOISE = `uniform int none;
vec3 hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
vec2 e=vec2(0,1);return mix(mix(mix(hash(i).x,hash(i+e.yxx).x,f.x),mix(hash(i+e.xyx).x,hash(i+e.yyx).x,f.x),f.y),mix(mix(hash(i+e.xxy).x,hash(i+e.yxy).x,f.x),mix(hash(i+e.xyy).x,hash(i+e.yyy).x,f.x),f.y),f.z);}
float fbm(vec3 p,int n){float s=0.,a=.5;for(int i=0;i<n+none;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
`;

/** The shape of the ground: craters in seven sizes, dark plains and rough highlands. Red is height, green is brightness. */
export const HEIGHT = `${HEAD}uniform vec4 area;uniform vec2 size;uniform float fine;out vec4 o;${NOISE}
float craters(vec3 p,float keep){vec3 i=floor(p),f=fract(p);float s=0.;
for(int c=0;c<27+none;c++){vec3 b=vec3(c%3,(c/3)%3,c/9)-1.,r=hash(i+b);if(fract(r.x*7.)>keep)continue;
float R=mix(.12,.46,r.y*r.y),d=length(b+.5+(r-.5)*.8-f)/R;if(d>2.)continue;
float bowl=d<1.?max((d*d-1.)*.9,-.62):0.,peak=R>.3?.22*exp(-d*d*60.):0.;
s+=(bowl+peak+exp(-pow((d-1.02)*4.2,2.))*.42+.12*smoothstep(2.,1.,d)*step(1.,d))*R;}return s;}
// Bright streaks thrown out by a few young craters.
const vec3 young[5]=vec3[5](vec3(-.25,-.72,.62),vec3(-.5,.12,.8),vec3(.62,.35,.6),vec3(.2,.68,.7),vec3(.45,-.35,.8));
float rays(vec3 p){float s=0.;for(int i=0;i<5+none;i++){vec3 c=normalize(young[i]);float d=acos(clamp(dot(p,c),-1.,1.)),k=i==0?1.:.5;
vec3 u=normalize(cross(c,vec3(0,1,.1))),v=cross(c,u);float a=atan(dot(p,u),dot(p,v));float n=fbm(vec3(cos(a)*6.,sin(a)*6.,d*2.+float(i)*9.),3)*1.22;s+=k*(smoothstep(.55,.95,n)*exp(-d*(2.6+2.*(1.-k)))*smoothstep(.02,.09,d)+.8*exp(-d*d*900.*k));}return s;}
float plain(vec3 p){return smoothstep(.43,.6,fbm(p*1.35+vec3(3.1,1.7,8.2),4)+.06*(noise(p*9.)-.5));}
void main(){vec2 q=mix(area.xy,area.zw,gl_FragCoord.xy/size);float r=dot(q,q);if(r>1.){o=vec4(0);return;}
vec3 N=vec3(q,sqrt(1.-r));const float a=.62,b=.35;vec3 P=mat3(cos(a),0,sin(a),0,1,0,-sin(a),0,cos(a))*mat3(1,0,0,0,cos(b),-sin(b),0,sin(b),cos(b))*N;
float m=plain(P),k=1.-.72*m;vec3 w=P+.012*vec3(noise(P*17.),noise(P*17.+5.),noise(P*17.+9.));
float h=fbm(P*7.,7)*.03*(1.-.55*m)+fbm(P*60.,4)*.0022+fine*fbm(P*420.,4)*.0004;
// Scale, offset, how many, and height. One loop, because browsers are slow to compile seven copies.
const vec4 S[7]=vec4[7](vec4(2.7,4.,.34,.034),vec4(5.6,1.,.5,.02),vec4(12.,2.,.55,.0095),vec4(27.,3.,.6,.0043),vec4(61.,0.,.6,.0018),vec4(131.,6.,.55,.0009),vec4(290.,8.,.5,.0004));
int n=fine>0.?7:5;for(int i=0;i<n+none;i++)h+=craters(w*S[i].x+S[i].y,S[i].z)*S[i].w*(i<2?k:i==2?1.-.5*m:1.);
o=vec4(h,mix(.8,.3,m)*(.86+.18*fbm(P*14.,5)+.2*fbm(P*48.,4))+.34*rays(P)*(1.-.35*m)+clamp(h,-.02,.03)*2.2,0,1);}`;

/** Slopes from the heights, so the light pass stays cheap. */
export const SLOPE = `${HEAD}uniform sampler2D heights;uniform vec4 area;uniform vec2 size;out vec4 o;
vec3 at(ivec2 c,vec3 N0){c=clamp(c,ivec2(0),ivec2(size)-1);vec2 q=mix(area.xy,area.zw,(vec2(c)+.5)/size);float r=dot(q,q);if(r>.9999)return N0;return vec3(q,sqrt(1.-r))*(1.+texelFetch(heights,c,0).r*1.05);}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec2 q=mix(area.xy,area.zw,gl_FragCoord.xy/size);float r=dot(q,q);vec3 N=vec3(q,sqrt(max(0.,1.-r)));vec4 h=texelFetch(heights,c,0);
vec3 M=N*(1.+h.r*1.05),n=cross(at(c+ivec2(1,0),M)-at(c-ivec2(1,0),M),at(c+ivec2(0,1),M)-at(c-ivec2(0,1),M));
n=dot(n,n)>0.?normalize(n):N;if(dot(n,N)<0.)n=-n;n=normalize(mix(n,N,smoothstep(.985,1.,r)));o=vec4(n.xy,h.g,h.r);}`;

/** Space, the moon, the Earth and the crescent of light, lit for this moment. */
export const SCENE = `${HEAD}uniform vec2 R;uniform float px,t,stars,near,ring,done,corona,exposure,earth;uniform vec2 lod;uniform vec3 M,E,L,shade;uniform vec4 capArea;uniform sampler2D face,cap;out vec4 o;${NOISE}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec4 ground(vec2 q){vec4 a=textureLod(face,q*.5+.5,lod.x);if(near<=0.)return a;vec2 u=(q-capArea.xy)/(capArea.zw-capArea.xy);vec2 e=smoothstep(vec2(0),vec2(.04),u)*smoothstep(vec2(0),vec2(.04),1.-u);return mix(a,textureLod(cap,u,lod.y),near*e.x*smoothstep(0.,.04,u.y));}
vec3 starfield(vec2 f){vec3 c=vec3(0);for(int k=0;k<2;k++){float s=k==0?46.:19.;vec2 g=f/px/s+float(k)*17.,i=floor(g),u=fract(g)-.5;float r=h2(i+3.);if(r<(k==0?.72:.86))continue;vec2 j=vec2(h2(i+7.),h2(i+11.))-.5;float b=pow(h2(i+5.),k==0?5.:7.);float d=length(u-j*.8)*s;c+=mix(vec3(.72,.82,1.),vec3(1.,.9,.78),h2(i+9.))*b*exp(-d*d*(k==0?1.1:2.2))*(k==0?1.3:.7)*(.86+.14*sin(t*.9+r*90.));}return c;}
void main(){vec2 f=gl_FragCoord.xy,q=(f-M.xy)/M.z;float r=length(q),aa=1.2/M.z;vec3 C=starfield(f)*stars*smoothstep(1.,1.02,r);
// the Earth
if(earth>0.){vec2 e=(f-E.xy)/E.z;float d=length(e);vec3 S=normalize(vec3(.72,.34,.3));
if(d<1.){vec3 N=vec3(e,sqrt(1.-d*d));float s=t*.006,c0=cos(s),s0=sin(s);vec3 P=mat3(c0,0,s0,0,1,0,-s0,0,c0)*N;P=mat3(.92,.39,0,-.39,.92,0,0,0,1)*P;
float land=fbm(P*1.9+vec3(2.2,5.1,.4),6),g=smoothstep(.5,.535,land),ice=smoothstep(.8,.9,abs(P.y)+.12*(land-.5));
vec3 w=P*2.6+.55*vec3(fbm(P*3.+3.,3),fbm(P*3.+8.,3),0);float cl=smoothstep(.46,.72,fbm(w*vec3(1.,1.9,1.)+4.,6));
vec3 A=mix(vec3(.012,.05,.13),mix(vec3(.07,.12,.045),vec3(.34,.25,.13),smoothstep(.55,.68,land+.12*(1.-abs(P.y)*2.))),g);A=mix(A,vec3(.8),ice);A=mix(A,vec3(.86,.9,.95),cl*.92);
float l=smoothstep(-.12,.9,dot(N,S));vec3 H=normalize(S+vec3(0,0,1));vec3 c=A*l*2.1+vec3(1.,.86,.62)*pow(max(dot(N,H),0.),70.)*(1.-g)*(1.-cl)*.8*l;
float rim=pow(1.-N.z,3.2);c+=vec3(.2,.45,1.)*rim*l*1.35;C=mix(C,c,earth*smoothstep(1.,1.-2./E.z,d));}
else C+=vec3(.16,.38,.95)*earth*exp(-(d-1.)*13.)*.5*smoothstep(-.5,.9,dot(normalize(vec3(e,0)),S));}
// light around the dark moon: 24 rays between two circles, the logo
if(ring>0.){float O=M.z/.66;vec2 g=(f-M.xy)/O+vec2(.194);float a=atan(g.y,g.x),k=6.2831853/24.,n=length(g);float side=abs(mod(a,k)-k*.5);
float d=max(max(n-1.,.66-length(g-vec2(.194))),.025-n*sin(k*.5-side));float id=mod(floor((1.5707963-a)/k)+24.,24.);float on=smoothstep(id-.2,id+1.,done*24.);
float turn=fract((1.5707963-a)/6.2831853),glow=done>.995?1.:max(smoothstep(done+.045,done-.03,turn),smoothstep(.94,1.,turn)*smoothstep(0.,.04,done));
float w=1.3/O,far=length(g-vec2(.194))-.66;float body=smoothstep(w,-w,d),halo=exp(-max(d,0.)*30.)*.34+exp(-max(d,0.)*6.)*.13;vec3 sun=mix(vec3(1.,.97,.92),vec3(1.,.8,.58),smoothstep(0.,.62,far));
float beam=(.34+1.5*exp(-far*5.5))*(.82+.36*noise(vec3(a*22.,far*2.-t*.12,1.)));
C+=ring*(sun*(body*mix(.022,beam,on)+halo*glow*(1.-body))*step(1.,r+.0001)+body*vec3(.02,.025,.04)*step(1.,r));}
if(r>1.){float edge=max(0.,dot(normalize(vec3(q/r,.0)),L));C+=vec3(.55,.63,.85)*edge*.13*exp(-(r-1.)*8.)*(1.-near)*step(.0001,exposure);
if(corona>0.){float a=atan(q.y,q.x);float st=.55+.45*noise(vec3(cos(a)*2.4,sin(a)*2.4,t*.03))+.35*noise(vec3(cos(a)*9.,sin(a)*9.,t*.05));C+=corona*vec3(.93,.95,1.)*(.5*exp(-(r-1.)*7.)*st+.55*exp(-(r-1.)*42.));}}
// the moon
if(r<1.+aa){vec2 u=q*min(1.,.9995/max(r,1e-4));float z=sqrt(max(0.,1.-dot(u,u)));vec3 N=vec3(u,z);vec4 g=ground(u);vec3 B=vec3(g.xy,sqrt(max(0.,1.-dot(g.xy,g.xy))));
float g0=dot(N,L),d=max(dot(B,L),0.)*smoothstep(-.1,.1,g0),sh=1.;
if(g0>-.1&&g0<.5&&d>0.){float h=1.+g.w*1.05,s=.0035+.004*h2(f);vec3 p=N*h;for(int i=0;i<11+none;i++){p+=L*s;if(p.z<0.||dot(p.xy,p.xy)>1.)break;float over=1.+ground(p.xy/length(p)).w*1.05-length(p);sh=min(sh,1.-smoothstep(0.,.0035,over));s*=1.28;}}
float lit=d*sh/(d*.5+max(z,.12)*.5+.2);
vec3 c=g.z*(vec3(1.,.982,.95)*lit*1.38*exposure+vec3(.026,.036,.066)*(.35+.65*max(dot(B,normalize(vec3(-.5,.6,.8))),0.)));
C=mix(C,c,smoothstep(1.+aa,1.-aa,r));}
vec2 v=f/R;C*=mix(1.,mix(shade.x,1.,smoothstep(.1,.62,v.x)),step(shade.x,.999));C*=mix(1.,mix(shade.y,1.,smoothstep(.96,.5,v.x)),step(shade.y,.999));C*=mix(shade.z,1.,smoothstep(0.,.42,v.y));
C=1.-exp(-C*1.6);o=vec4(pow(C,vec3(.88)),1);}`;

export const PANES = 12;
/** Glass: each pane bends, splits and blurs what's behind it, and catches the sun on its edge. */
export const GLASS = `${HEAD}uniform sampler2D scene;uniform vec2 R,sun,mouse;uniform float px,t;uniform int count;uniform vec4 box[${PANES}],look[${PANES}];out vec4 o;
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sd(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return min(max(q.x,q.y),0.)+length(max(q,0.))-r;}
vec3 blur(vec2 u,vec2 split,float w){vec3 c=vec3(0);float l=max(0.,log2(max(w,1.))-1.),a=h2(gl_FragCoord.xy)*6.28;for(int i=0;i<10;i++){float k=(float(i)+.5)/10.;a+=2.39996;vec2 p=u+vec2(cos(a),sin(a))*sqrt(k)*w;c+=vec3(textureLod(scene,(p+split)/R,l).r,textureLod(scene,p/R,l).g,textureLod(scene,(p-split)/R,l).b);}return c/10.;}
void main(){vec2 f=gl_FragCoord.xy;vec3 C=textureLod(scene,f/R,0.).rgb;
for(int i=0;i<count;i++){vec2 b=box[i].zw,p=f-box[i].xy;float a=look[i].w;if(a<=.002||abs(p.x)>b.x+70.*px||abs(p.y)>b.y+70.*px)continue;
float r=min(look[i].x,min(b.x,b.y)),d=sd(p,b,r);
if(d>0.)C*=1.-.34*a*exp(-d/(20.*px))*step(.01,look[i].z);
if(d<1.){vec2 e=vec2(1,0);vec2 n=vec2(sd(p+e,b,r)-sd(p-e,b,r),sd(p+e.yx,b,r)-sd(p-e.yx,b,r));n=length(n)>0.?normalize(n):vec2(0,1);
float w=min(min(b.x,b.y),mix(18.,30.,smoothstep(40.,200.,b.y/px))*px),k=clamp(1.+d/w,0.,1.),bend=k*k*k*(1.-sqrt(max(0.,1.-k*k))*.35);vec2 off=-n*bend*w*2.1;
float fr=look[i].y*px*(1.-.72*k*k);vec3 c;c=blur(f+off,off*.1,fr);
c=mix(c,vec3(.035,.042,.062),look[i].z)*(1.+.1*k);c+=vec3(.02,.023,.032)*(1.-look[i].z*.4);
float s=dot(n,sun),line=smoothstep(2.4*px,.4*px,abs(d+1.2*px)),soft=smoothstep(w*.7,0.,-d);
c+=line*(.13+.75*pow(max(s,0.),2.5)+.32*pow(max(-s,0.),4.))*vec3(1.,.985,.96)+soft*soft*(.10*max(s,0.)+.045*max(-s,0.));
float m=length(f-mouse)/(190.*px);c+=exp(-m*m)*(.045+line*.35)*vec3(.9,.95,1.);c+=.035*smoothstep(b.y,-b.y*.4,b.y-p.y);
C=mix(C,c,smoothstep(.7,-.7,d)*a);}}
C+=(h2(f+fract(t)*91.)-.5)*.018;o=vec4(C,1);}`;
