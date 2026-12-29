import * as THREE from 'three'
import type { Avatar } from '../ssn-live/avatar'
import { EMOTES } from '../ssn-live/protocol'
import { atOnce, bitByBit } from './bit-by-bit'
import { shared } from './materials'
import { ACT, DANCES, freeLegs, gait, POSTURE, SEAT, type ActName } from './people-acts'
import { body, JOINT, SPECIAL, type Detail } from './people-body'
import { suits, SUIT } from './people-costumes'
import { COLUMN, FEATURE, LOOK_WIDTH, lookFromAvatar, writeLook, type Look } from './people-looks'
import { GLSL_TURNS } from './people-mesh'
import type { Tier } from './stage'

export { ACT, DANCES, freeLegs, gait, POSTURE, SEAT, type ActName }

// How hard the music is hitting right now, and how much anybody dancing gives in to it.
const dance = { value: new THREE.Vector2(0, 0.35) }
/** Passes the beat on to everybody dancing: `pulse` is 0 to 1 and peaks on the beat, `energy` is 1 with music and less for a quiet sway. */
export const setDance = (pulse: number, energy: number) => dance.value.set(pulse, energy)

/** Emotes by the name the protocol gives them, and how long each lasts. Sitting and sleeping last until you move. */
const EMOTE: Record<string, { act: number; seconds: number }> = {
  wave: { act: ACT.wave, seconds: 2.6 }, dance: { act: ACT.dance, seconds: 7 }, sit: { act: ACT.floor, seconds: Infinity },
  clap: { act: ACT.clap, seconds: 2.6 }, point: { act: ACT.point, seconds: 2.6 }, cry: { act: ACT.cry, seconds: 4.5 },
  laugh: { act: ACT.laugh, seconds: 3.4 }, facepalm: { act: ACT.facepalm, seconds: 3.2 }, 'high five': { act: ACT.highfive, seconds: 2.4 },
  sleep: { act: ACT.asleep, seconds: Infinity }, shuffle: { act: ACT.shuffle, seconds: 7 }, kuthu: { act: ACT.kuthu, seconds: 8 },
}

/** The act for an emote, by its place in the protocol's list. Null for none, or for one this page does not know yet. */
export const emoteAct = (index: number) => EMOTE[(EMOTES as readonly string[])[index] ?? ''] ?? null

const n = (value: number) => value.toFixed(4)
const A = ACT
const is = (act: number) => `act<${act}.5`
const shown = (...acts: number[]) => `(${acts.map(act => `abs(act-${act}.)<.5`).join('||')})?step(.35,w):0.`

/** How a body is bent, worked out for each corner of it. Read by the tests as well as by the graphics card. */
export const POSE = /* glsl */ `
attribute vec3 aPart;
attribute vec4 aPose;
attribute vec4 aLook;
attribute vec4 aMore;
uniform sampler2D uLooks;
uniform float uTime;
uniform vec2 uDance;
${GLSL_TURNS}
// One foot's place in the stride: how far ahead of the hip the ankle is, how high, and how far the toe points down.
void footfall(float u,float reach,float share,float shift,float run,out float z,out float y,out float tip){
  float amt=min(1.,reach*4.);
  float tipOff=.5*amt*(1.+.6*run),tipOn=-.26*amt*(1.-run);
  float yOff=.13*sin(tipOff),yOn=.02*amt*(1.-run);
  u=fract(u);
  if(u<share){float k=u/share,off=smoothstep(.62,1.,k),on=1.-smoothstep(0.,.18,k);
    z=reach*(1.-2.*k)-shift;tip=tipOff*off+tipOn*on;y=yOff*off+yOn*on;}
  else{float k=(u-share)/(1.-share),e=k*k*(3.-2.*k);
    z=reach*(2.*e-1.)-shift;
    y=mix(yOff,yOn,e)+mix(.03+.2*reach,.3,run)*amt*sin(3.1416*pow(k,.72));
    tip=mix(tipOff,tipOn,e)+.35*amt*run*sin(3.1416*k);}
}
// Thigh and knee angles that put the ankle z ahead of the hip and drop below it. The drop is never nothing, so this needs
// no atan(z,drop): given a z of minus zero, which is a foot standing still, some drivers answer that with half a turn.
void reachLeg(float z,float drop,out float th,out float kn){
  float d=min(.7995,length(vec2(z,drop)));
  float b=acos(d/.8);
  th=atan(z/drop)+b;kn=2.*b;
}
void pose(inout vec3 P,inout vec3 N){
  float bone=aPart.x,feature=aPart.z,seed=aLook.y,t=uTime;
  float act=aPose.z,w=aPose.w;
  int row=int(aLook.x+.5);
  if(feature>.5){
    float on=1.;
    if(feature>${SUIT - 1}.5)on=step(abs(texelFetch(uLooks,ivec2(${COLUMN.cut},row),0).g-feature+${SUIT}.),.5);
    else if(feature>99.5){
      if(feature<${SPECIAL.umbrella}.5){on=step(.02,aLook.z);P=mix(vec3(-${n(JOINT.armX)},1.25,.31),P,min(1.,aLook.z));}
      else if(feature<${SPECIAL.phone}.5)on=max(step(.5,aLook.w),${shown(A.phone, A.call, A.share)});
      else if(feature<${SPECIAL.plate}.5)on=${shown(A.eat)};
      else if(feature<${SPECIAL.lip}.5)on=1.;
      else if(feature<${SPECIAL.cup}.5)on=${shown(A.sip)};
      else if(feature<${SPECIAL.book}.5)on=${shown(A.read)};
      else if(feature<${SPECIAL.cone}.5)on=${shown(A.cone)};
      else if(feature>${SPECIAL.gap}.5)on=feature<${SPECIAL.guitar}.5?${shown(A.strum)}:feature<${SPECIAL.cards}.5?${shown(A.cards)}:${shown(A.cake)};
    }else{
      bool late=feature>59.5;
      vec4 m=texelFetch(uLooks,ivec2(late?${COLUMN.wornB}:${COLUMN.wornA},row),0);
      float g=late?feature-60.:feature,ch=floor(g/15.),bit=g-15.*ch;
      float v=ch<.5?m.r:ch<1.5?m.g:ch<2.5?m.b:m.a;
      on=mod(floor((v+.5)/exp2(bit)),2.);
      // A furled umbrella is in the hand only until it is opened.
      if(late&&feature<${FEATURE.brolly}.5)on*=step(aLook.z,.02);
    }
    if(on<.5){P=vec3(0.);return;}
  }
  float u=aPose.x,stride=aPose.y,side=aMore.z,posture=floor(aMore.w*.25+.01),hold=aMore.w-4.*posture;
  float run=smoothstep(1.6,2.4,stride);
  float reach=min(stride*.25,mix(.34,.38,run));
  float share=stride>.02?min(.5,2.*reach/stride):.5;
  float amt=min(1.,reach*4.),idle=1.-amt;
  float v=fract(2.*u),c=cos(6.2832*u);
  float rise=mix(-.012*amt-max(0.,.788-sqrt(.64-reach*reach))*(.5+.5*cos(6.2832*v)),-.06-.04*cos(6.2832*(v-share)),run);
  float zL,yL,tipL,zR,yR,tipR;
  footfall(u,reach,share,.1*run,run,zL,yL,tipL);footfall(u+.5,reach,share,.1*run,run,zR,yR,tipR);
  // Standing still, the weight moves from one leg to the other and the free knee relaxes.
  float lazy=sin(t*.37+seed*40.);
  float easeL=idle*smoothstep(.2,1.,-lazy),easeR=idle*smoothstep(.2,1.,lazy);
  float sway=.016*sin(6.2832*u)*amt+.014*lazy*idle;
  float thL,knL,thR,knR;
  reachLeg(zL,.8+rise-yL,thL,knL);reachLeg(zR,.8+rise-yR,thR,knR);
  thL+=.1*easeL;knL+=.24*easeL;thR+=.1*easeR;knR+=.24*easeR;
  float ftL=-tipL+knL-thL,ftR=-tipR+knR-thR;
  float twist=.4*reach*c;
  float pitch=0.,turn=0.,roll=0.,spine=.02+run*.2+.012*sin(t*1.3+seed*40.),nod=0.,look=.2*sin(t*.21+seed*17.)*idle,tilt=0.,splay=0.;
  float swing=1.5*reach*(1.+.5*run);
  vec3 shL=vec3(-swing*c,.07+.01*sin(t*.9+seed*31.),0.),shR=vec3(swing*c,shL.y,0.);
  // Standing arms hang a little bent and a little forward, each person's in their own way, not straight down like a soldier's.
  float slack=idle*(.2+.16*sin(seed*91.)),drift=idle*(.05+.05*sin(seed*57.)+.02*sin(t*.5+seed*13.));
  shL.x+=drift;shR.x+=drift*.6;shL.z+=.12*idle;shR.z+=.12*idle;
  vec2 elL=vec2(.15+slack+.35*reach+1.25*run+.3*reach*max(0.,-c),0.),elR=vec2(.15+slack*.8+.35*reach+1.25*run+.3*reach*max(0.,c),0.);
  // A football is clamped under the left arm, and a balloon's string wants a still hand.
  if(hold>.5){shL=hold<1.5?vec3(.12,.34,0.):vec3(0.,.07,0.);elL=hold<1.5?vec2(.75,-.5):vec2(.15,0.);}
  float blink=step(.965,fract(t*.23+seed*7.)),talk=0.,joy=0.;

  float legs=0.,xthL=.035,xknL=.07,xftL=.035,xthR=.035,xknR=.07,xftR=.035,xrise=0.,xpitch=0.,xturn=0.,xroll=0.,xsway=0.,xsplay=0.;
  float xspine=.02,xnod=0.,xlook=0.,xtilt=0.,bob=0.;
  vec3 xshL=vec3(0.,.07,0.),xshR=xshL;vec2 xelL=vec2(.15,0.),xelR=xelL;
  if(act<.5){w=0.;}
  else if(${is(A.floor)}){legs=1.;xrise=-.74;xthL=2.2+.1*sin(seed*50.);xthR=2.2-.1*sin(seed*50.);xknL=xknR=1.5;xftL=xknL-xthL;xftR=xknR-xthR;xspine=.26;
    xshL=xshR=vec3(.95,.1,.1);xelL=xelR=vec2(.3,0.);xlook=.25*sin(t*.3+seed*9.);}
  else if(${is(A.seat)}){legs=1.;xthL=xthR=1.5;xknL=1.5+.1*sin(seed*31.);xknR=1.5-.1*sin(seed*31.);xftL=xknL-xthL;xftR=xknR-xthR;xspine=.07;xshL=xshR=vec3(.5,.06,.12);xelL=xelR=vec2(.65,0.);
    xlook=.2*sin(t*.27+seed*9.);}
  else if(${is(A.step)}){legs=1.;xthL=xthR=1.5;xknL=xknR=.62;xftL=xftR=-.88;xspine=.16;xshL=xshR=vec3(.52,.06,.1);xelL=xelR=vec2(.42,0.);xlook=.2*sin(t*.27+seed*9.);}
  else if(${is(A.wave)}){xshR=vec3(0.,2.45,0.);xelR=vec2(.1,.6+.45*sin(t*9.));xlook=-.1;xshL=shL;xelL=elL;joy=.5;}
  else if(${is(A.dance)}){legs=1.;float b=t*6.5,dip=.05+.04*cos(2.*b),bend=acos(1.-dip/.8);xrise=-dip;xthL=xthR=bend;xknL=xknR=2.*bend;xftL=xftR=bend;
    xturn=.3*sin(b*.5);xsway=.015*sin(b);xspine=.05+.04*sin(b);xlook=.25*sin(b*.5);joy=.5;
    xshL=vec3(1.9+.55*sin(b),.45,0.);xshR=vec3(1.9-.55*sin(b),.45,0.);xelL=xelR=vec2(1.+.4*sin(2.*b),0.);}
  else if(${is(A.clap)}){float k=.3+.11*sin(t*15.);xshL=xshR=vec3(1.1,0.,k);xelL=xelR=vec2(.9,0.);joy=.4;}
  else if(${is(A.point)}){xshR=vec3(1.5,.03,0.);xelR=vec2(.04,0.);xspine=.04;xshL=shL;xelL=elL;}
  else if(${is(A.cry)}){xshL=xshR=vec3(1.05,0.,.28);xelL=xelR=vec2(2.25,0.);xnod=.42;xspine=.24;bob=.006*sin(t*12.);blink=1.;joy=-1.;}
  else if(${is(A.cycle)}){legs=1.;xpitch=.3;xthL=1.05+.42*c;xthR=1.05-.42*c;xknL=1.3-.55*cos(6.2832*u-.6);xknR=1.3+.55*cos(6.2832*u-.6);
    xftL=-.2;xftR=-.2;xshL=xshR=vec3(1.,.12,0.);xelL=xelR=vec2(.3,0.);xnod=-.25;}
  else if(${is(A.buggy)}){legs=1.;xthL=xthR=1.42;xknL=xknR=1.15;xftL=xftR=-.27;xshL=xshR=vec3(1.,.05,.1);xelL=xelR=vec2(.5,0.);}
  // Slapstick. How far out the arm or the leg is comes from the weight, so each is one still picture.
  else if(act>${A.punch - 1}.5&&${is(A.punch)}){xturn=.42;xpitch=.1;xspine=.14;xshR=vec3(1.55,-.12,0.);xelR=vec2(.03,0.);xshL=vec3(.75,.05,.45);xelL=vec2(2.1,0.);xlook=-.35;xnod=.04;joy=.4;}
  else if(act>${A.kick - 1}.5&&${is(A.kick)}){legs=1.;xpitch=-.22;xspine=-.05;xthR=1.62;xknR=.08;xftR=-.35;xthL=-.2;xknL=.12;xftL=.1;xshL=vec3(.75,.55,0.);xshR=vec3(-.6,.6,0.);xelL=xelR=vec2(.5,0.);xnod=.12;joy=.4;}
  else if(act>${A.ouch - 1}.5&&${is(A.ouch)}){legs=1.;xpitch=-.3;xspine=-.22;xthR=.62;xknR=.35;xftR=-.3;xthL=.1;xknL=.2;xftL=.3;xshL=vec3(1.25,.75,0.);xshR=vec3(1.05,.85,0.);xelL=xelR=vec2(.45,0.);xnod=-.3;xtilt=.14;blink=1.;talk=1.;joy=-.9;}
  else if(act>${A.passenger - 1}.5&&${is(A.passenger)}){legs=1.;xthL=xthR=1.62;xknL=1.95+.08*sin(seed*31.);xknR=1.95-.08*sin(seed*31.);xftL=xknL-xthL;xftR=xknR-xthR;xspine=.04;xshL=xshR=vec3(.55,.06,.1);xelL=xelR=vec2(.6,0.);xlook=.35*sin(t*.3+seed*9.);}
  else if(act>${A.scooter - 1}.5&&act<${A.scooter}.5){legs=1.;xpitch=.12;xthL=xthR=1.64;xknL=xknR=1.47;xftL=xftR=-.05;xshL=xshR=vec3(.98,.2,0.);xelL=xelR=vec2(.18,0.);xnod=-.1;}
  else if(act>40.5){legs=1.;
    // Three ways to dance: the knees give on the beat, the body goes from side to side over two, everybody a little out of step.
    float bt=t*5.44+seed*1.3,s1=sin(bt),hit=uDance.x,e=uDance.y,dip=(.02+.04*hit)*e,bend=acos(1.-dip/.8);
    xrise=-dip;xthL=xthR=bend;xknL=xknR=2.*bend;xftL=xftR=bend;xsway=.045*s1*e;xroll=.07*s1*e;xtilt=-.05*s1*e;xlook=.15*s1;joy=.3+.4*e;
    if(${is(A.sway)}){xshL=vec3(.25+.22*s1*e,.12,0.);xshR=vec3(.25-.22*s1*e,.12,0.);xelL=xelR=vec2(.7+.25*hit*e,0.);}
    else if(${is(A.handsup)}){xshL=xshR=vec3(mix(1.25,2.75,e),.3+.12*s1,0.);xelL=xelR=vec2(mix(1.2,.35,e)+.35*hit*e,0.);bob=.02*hit*e;xnod=-.12*e;}
    else{float lift=.45*e;xthL+=lift*max(0.,s1);xknL+=1.6*lift*max(0.,s1);xthR+=lift*max(0.,-s1);xknR+=1.6*lift*max(0.,-s1);xsway=.08*s1*e;
      xshL=xshR=vec3(1.1,0.,.3+.14*(1.-hit));xelL=xelR=vec2(.9,0.);}
  }
  else if(${is(A.chat)}){float g=smoothstep(-.2,.6,sin(t*.9+seed*23.)),h=smoothstep(.3,.9,sin(t*.53+seed*5.));
    xshR=mix(shR,vec3(.4+.12*sin(t*2.1+seed*9.),.05,.2),g);xelR=mix(elR,vec2(1.35+.3*sin(t*3.3+seed*7.),0.),g);
    xshL=mix(shL,vec3(.3+.1*sin(t*1.7+seed*3.),.08,.15),h);xelL=mix(elL,vec2(1.2+.25*sin(t*2.9+seed*13.),0.),h);
    xlook=.12*sin(t*.7+seed*5.);xnod=.05*sin(t*1.9+seed*3.);talk=g*(.5+.5*sin(t*11.+seed*30.));joy=.25*h;}
  else if(${is(A.phone)}){xshR=vec3(.3,.02,.35);xelR=vec2(2.,0.);xnod=.38;xshL=shL;xelL=elL;}
  else if(${is(A.folded)}){xshL=xshR=vec3(.35,.04,.75);xelL=xelR=vec2(1.75,0.);}
  else if(${is(A.jump)}){legs=1.;xthL=.55;xthR=.2;xknL=.95;xknR=.5;xftL=-.4;xftR=-.3;xshL=xshR=vec3(.2,.5,0.);xelL=xelR=vec2(.6,0.);}
  else if(${is(A.eat)}){float bite=smoothstep(.2,.9,sin(t*1.3+seed*20.));xshL=vec3(.4,.04,.3);xelL=vec2(1.45,0.);xshR=vec3(.45+.3*bite,.05,.3);xelR=vec2(1.5+.75*bite,0.);xnod=.1*bite;talk=.6*bite;}
  else if(${is(A.laugh)}){float h=.5+.5*sin(t*13.+seed*9.);xnod=-.2-.05*h;xspine=-.04+.05*h;bob=.008*h;xshL=mix(shL,vec3(.3,.1,.2),.6);xshR=mix(shR,vec3(.5,.1,.35),.6);
    xelL=vec2(.7,0.);xelR=vec2(1.5,0.);talk=.7+.3*h;blink=.55;joy=1.;}
  else if(${is(A.lean)}){legs=1.;xpitch=-.13;xthL=.16;xknL=.1;xftL=-.19;xthR=.7;xknR=1.5;xftR=.95;xshL=xshR=vec3(.35,.04,.75);xelL=xelR=vec2(1.75,0.);xnod=.12;xlook=.3*sin(t*.2+seed*9.);xspine=.1;}
  else if(${is(A.guard)}){xshL=xshR=vec3(-.42,.02,-.5);xelL=xelR=vec2(.95,0.);xspine=-.03;xlook=.55*sin(t*.23+seed*9.);}
  else if(${is(A.watch)}){xshL=vec3(.75,.02,.55);xelL=vec2(1.65,0.);xnod=.36;xlook=.22;xshR=shR;xelR=elR;}
  else if(${is(A.hips)}){xshL=xshR=vec3(-.22,.62,-.35);xelL=xelR=vec2(1.7,0.);xspine=-.02;xlook=.3*sin(t*.25+seed*9.);}
  else if(${is(A.crouch)}){legs=1.;xrise=-.47;xthL=2.15;xthR=1.95;xknL=2.6;xknR=2.45;xftL=.5;xftR=.5;xspine=.55;xnod=-.1;
    xshL=vec3(1.15+.1*sin(t*2.3),.1,.1);xshR=vec3(1.3+.15*sin(t*3.1+1.),.05,.15);xelL=vec2(.5,0.);xelR=vec2(.35+.2*sin(t*3.1),0.);}
  else if(${is(A.cheer)}){float b=.5+.5*sin(t*10.+seed*20.);xshL=xshR=vec3(2.75,.28+.1*b,0.);xelL=xelR=vec2(.25+.3*b,0.);bob=.03*b;xnod=-.18;talk=.8;joy=1.;}
  else if(${is(A.pocket)}){xshL=xshR=vec3(-.08,.1,-.2);xelL=xelR=vec2(.5,0.);xlook=.25*sin(t*.19+seed*9.);xspine=.04;}
  else if(${is(A.call)}){xshR=vec3(.35,.3,.25);xelR=vec2(2.5,0.);xtilt=-.08;xlook=.2*sin(t*.3+seed*5.);xshL=shL;xelL=elL;talk=smoothstep(0.,.5,sin(t*.6+seed*11.))*(.5+.5*sin(t*10.));}
  else if(${is(A.sip)}){float s=smoothstep(.7,.95,sin(t*.7+seed*20.));xshR=vec3(.4+.35*s,.05,.25);xelR=vec2(1.55+.7*s,0.);xnod=-.12*s;xshL=shL;xelL=elL;}
  else if(${is(A.lounge)}){legs=1.;xrise=-.76;xthL=1.5;xthR=1.42;xknL=.12;xknR=.5;xftL=-1.2;xftR=-.6;xspine=-.36;xnod=.3;
    xshL=xshR=vec3(-.75,.25,0.);xelL=xelR=vec2(.1,0.);xlook=.3*sin(t*.17+seed*9.);}
  else if(${is(A.share)}){vec3 grip=vec3(.75,.3,.1);vec2 bend=vec2(1.5,0.);
    xshL=side>0.?grip:shL;xelL=side>0.?bend:elL;xshR=side>0.?shR:grip;xelR=side>0.?elR:bend;xnod=.22;xtilt=.08*side;joy=.3;}
  else if(${is(A.rest)}){xroll=.16*side;xtilt=.34*side;xnod=.1;xspine=.1;blink=.8;xshL=vec3(.45,.06,.2);xshR=xshL;xelL=xelR=vec2(.8,0.);joy=.3;}
  else if(${is(A.hand)}){vec3 grip=vec3(.05,.3,0.);xshL=side>0.?grip:shL;xshR=side>0.?shR:grip;xelL=side>0.?vec2(.2,0.):elL;xelR=side>0.?elR:vec2(.2,0.);}
  else if(${is(A.read)}){xshL=xshR=vec3(.5,.0,.3);xelL=xelR=vec2(1.55,0.);xnod=.42+.04*sin(t*.4+seed*8.);xspine=.14;}
  else if(${is(A.strum)}){xshL=vec3(.55,.5,.1);xelL=vec2(1.3,0.);xshR=vec3(.5,.12,.55);xelR=vec2(1.45+.22*sin(t*8.),0.);xnod=.2;xspine=.12;xlook=.15*sin(t*.5);bob=.004*sin(t*4.);}
  else if(${is(A.asleep)}){legs=1.;xrise=-.74;xpitch=-1.5;xthL=.25;xthR=.85;xknL=.3;xknR=1.5;xftL=-.5;xftR=-.2;xspine=.0;xnod=.1;xtilt=.25;blink=1.;
    xshL=vec3(.4,.2,.6);xshR=vec3(.3,.25,.5);xelL=xelR=vec2(1.5,0.);bob=.006*sin(t*1.1+seed*6.);}
  else if(${is(A.cone)}){float lick=smoothstep(.3,.9,sin(t*.9+seed*20.));xshR=vec3(.45+.25*lick,.05,.3);xelR=vec2(1.7+.5*lick,0.);xnod=.12*lick;xshL=shL;xelL=elL;}
  else if(${is(A.facepalm)}){xshR=vec3(1.02,0.,.3);xelR=vec2(2.32,0.);xnod=.36;xspine=.12;xlook=.1*sin(t*2.4);blink=1.;xshL=shL;xelL=elL;joy=-.4;}
  else if(${is(A.highfive)}){float slap=pow(max(0.,sin(t*2.8)),6.);xshR=vec3(2.05+.4*slap,.22,0.);xelR=vec2(.55-.4*slap,0.);xspine=-.03+.08*slap;xnod=-.1;xshL=shL;xelL=elL;joy=.7;}
  else if(${is(A.shuffle)}){legs=1.;float b=t*5.8,s1=sin(b),up=max(0.,s1),un=max(0.,-s1),dip=.045+.03*cos(2.*b),bend=acos(1.-dip/.8);
    xrise=-dip;xthL=bend+.75*up;xknL=2.*bend+1.3*up;xftL=bend+.35*up;xthR=bend+.75*un;xknR=2.*bend+1.3*un;xftR=bend+.35*un;
    xturn=.32*s1;xspine=.1;xsway=.03*s1;xlook=-.2*s1;xnod=.06*cos(2.*b);joy=.5;
    xshL=vec3(.25-.85*s1,.16,0.);xshR=vec3(.25+.85*s1,.16,0.);xelL=vec2(1.45-.3*s1,0.);xelR=vec2(1.45+.3*s1,0.);}
  else if(${is(A.kuthu)}){legs=1.;float b=t*8.4,s1=sin(b),up=max(0.,s1),un=max(0.,-s1),hi=smoothstep(.15,.5,sin(t*.85));
    // Kuthu: low and wide, a knee coming up hard on every beat, fists pumping, and now and then a hand whirling overhead.
    xrise=-.18;xsplay=.3;xthL=.62+.6*up;xknL=1.25+.85*up;xftL=xknL-xthL-.12*up;xthR=.62+.6*un;xknR=1.25+.85*un;xftR=xknR-xthR-.12*un;
    xspine=.3+.07*abs(s1);xroll=.11*s1;xturn=.2*sin(b*.5);xsway=.035*s1;xnod=.08+.09*cos(2.*b);xtilt=.1*s1;xlook=.22*sin(b*.5);joy=.8;
    xshL=vec3(.6+.4*s1,.55,.25);xelL=vec2(1.75+.25*cos(2.*b),0.);
    xshR=mix(vec3(.6-.4*s1,.55,.25),vec3(2.7,.25+.22*sin(b),0.),hi);xelR=mix(vec2(1.75+.25*cos(2.*b),0.),vec2(.55+.3*cos(b),.5*sin(b)),hi);}
  else if(${is(A.cake)}){xshL=xshR=vec3(.72,0.,.24);xelL=xelR=vec2(1.2,0.);xnod=.14;joy=.7;xlook=.2*sin(t*.6+seed*9.);}
  else{float play=smoothstep(.75,.98,sin(t*.8+seed*20.));xshR=vec3(.42,.05,.36);xelR=vec2(1.85,0.);xshL=vec3(.4+.3*play,.05,.3);xelL=vec2(1.3+.4*play,0.);xnod=.3-.2*play;xlook=.3*play*sin(seed*40.);}

  float wl=w*legs;
  thL=mix(thL,xthL,wl);knL=mix(knL,xknL,wl);ftL=mix(ftL,xftL,wl);thR=mix(thR,xthR,wl);knR=mix(knR,xknR,wl);ftR=mix(ftR,xftR,wl);
  rise=mix(rise,xrise,wl)+bob*w;pitch=mix(pitch,xpitch,w);turn=mix(turn,xturn,w);roll=mix(roll,xroll,w);sway=mix(sway,xsway,wl);splay=xsplay*wl;
  spine=mix(spine,xspine,w);nod=mix(nod,xnod,w);look=mix(look,xlook,w);tilt=mix(tilt,xtilt,w);twist*=1.-wl;
  shL=mix(shL,xshL,w);shR=mix(shR,xshR,w);elL=mix(elL,xelL,w);elR=mix(elR,xelR,w);
  if(posture>.5&&legs<.5){
    // Sitting underneath whatever the arms are doing: on a bench, on a step with the feet a step down, or cross-legged.
    float st=posture<1.5?1.5:posture<2.5?1.95:2.2,sk=posture<1.5?1.5:posture<2.5?1.24:1.5,fidget=.1*sin(seed*31.);
    thL=st+(posture>2.5?fidget:0.);thR=st-(posture>2.5?fidget:0.);knL=sk+fidget;knR=sk-fidget;
    ftL=knL-thL;ftR=knR-thR;
    rise=(posture>2.5?-.74:0.)+bob*w;sway=0.;twist=0.;splay=0.;spine+=posture<1.5?.05:posture<2.5?.14:.24;
    vec3 lap=posture>2.5?vec3(.95,.1,.1):vec3(.5,.06,.12);vec2 fold=vec2(posture>2.5?.3:.65,0.);
    float still=act<.5?1.:1.-w;shL=mix(shL,lap,still);shR=mix(shR,lap,still);elL=mix(elL,fold,still);elR=mix(elR,fold,still);
  }
  float brolly=min(1.,aLook.z);
  shR=mix(shR,vec3(.25,.04,0.),brolly);elR=mix(elR,vec2(1.95,0.),brolly);
  shR=mix(shR,vec3(1.5,.14,0.),aLook.w);elR=mix(elR,vec2(.14,0.),aLook.w);nod-=.06*aLook.w;
  look+=aMore.x;nod-=aMore.y;

  if(feature>${SPECIAL.plate}.5&&feature<${SPECIAL.gap}.5&&(feature<${SPECIAL.lip}.5||feature>${SPECIAL.cone}.5)){
    vec4 face=texelFetch(uLooks,ivec2(${COLUMN.face},row),0);
    if(feature<${SPECIAL.eye}.5){
      float shut=max(blink,max(0.,face.b));
      P.y=${n(JOINT.eyes)}+(P.y-${n(JOINT.eyes)})*(1.-.6*min(0.,face.b));
      P.y=mix(P.y,${n(JOINT.eyes + 0.004)},.9*shut);
    }else if(feature<${SPECIAL.brow}.5&&feature>${SPECIAL.lip}.5){
      float cocked=texelFetch(uLooks,ivec2(${COLUMN.cut},row),0).b>.5&&P.x>0.?.008:0.;
      P.y+=(.011*face.a+.004*max(0.,-joy)*w)*(.4+.6*(1.-abs(P.x)/.06))+cocked;
    }else{
      float smug=texelFetch(uLooks,ivec2(${COLUMN.cut},row),0).b;
      float grin=mix(face.r,joy>0.?1.:-.9,abs(joy)*w),gape=.016*face.g+.01*talk*w+.006*max(0.,joy)*w;
      // A round mouth for surprise: narrower as it opens, unless it is smiling.
      P.x*=1.-.4*face.g*step(face.r,0.);
      float e=P.x/.021,curve=.0075*grin*e*e*(smug>.5?(P.x>0.?1.5:.1):1.);
      if(feature>${SPECIAL.jaw}.5){
        // Teeth and the dark behind them: the top stays under the upper lip, the bottom follows the lower one down.
        P.y=${n(JOINT.mouth - 0.0004)}-(P.y<${n(JOINT.mouth)}?(feature<${SPECIAL.teeth}.5?.5*gape:gape*1.1):0.);
      }else if(feature>${SPECIAL.lip}.5)P.y-=gape;
      P.y+=curve;
    }
  }
  if(feature>${FEATURE.balloon - 1}.5&&feature<${FEATURE.balloon}.5){
    float high=max(0.,P.y-.84)/1.4;
    P.x+=high*high*(.09*sin(t*.7+seed*20.)+.03*sin(t*1.9+seed*7.));P.z+=high*high*(.07*sin(t*.53+seed*11.)-1.1*reach);
  }
  if(bone>6.5&&bone<12.5){
    bool left=mod(bone,2.)>.5;float s=left?1.:-1.;
    float th=left?thL:thR,kn=left?knL:knR,ft=left?ftL:ftR;
    vec3 hip=vec3(${n(JOINT.hipX)}*s,${n(JOINT.hip)},0.);
    if(bone>10.5){vec3 ankle=vec3(hip.x,${n(JOINT.ankle)},0.);P=fwd(P-ankle,ft)+ankle;N=fwd(N,ft);}
    if(bone>8.5){vec3 knee=vec3(hip.x,${n(JOINT.knee)},0.);P=fwd(P-knee,-kn)+knee;N=fwd(N,-kn);}
    P=lean(fwd(P-hip,th),s*splay)+hip;N=lean(fwd(N,th),s*splay);
  }else if(bone>2.5&&bone<6.5){
    bool left=mod(bone,2.)>.5;float s=left?1.:-1.;
    vec3 sh=left?shL:shR;vec2 el=left?elL:elR;
    if(bone>4.5){vec3 elbow=vec3(${n(JOINT.armX)}*s,${n(JOINT.elbow)},0.);P=lean(fwd(P-elbow,el.x),el.y*s)+elbow;N=lean(fwd(N,el.x),el.y*s);}
    vec3 joint=vec3(${n(JOINT.shoulderX)}*s,${n(JOINT.shoulder)},0.);
    P=spin(lean(fwd(P-joint,sh.x),sh.y*s),-sh.z*s)+joint;N=spin(lean(fwd(N,sh.x),sh.y*s),-sh.z*s);
  }else if(bone>1.5&&bone<2.5){
    vec3 neck=vec3(0.,${n(JOINT.neck)},0.);P=spin(lean(fwd(P-neck,-nod),tilt),look-twist)+neck;N=spin(lean(fwd(N,-nod),tilt),look-twist);
  }else if(bone>12.5){
    float sideways=smoothstep(-.09,.09,position.x),front=smoothstep(-.06,.06,position.z);
    float th=min(1.55,mix(mix(min(thL,thR),max(thL,thR),front),mix(thR,thL,sideways),.35))*smoothstep(.95,.72,position.y);
    float kn=min(knL,knR);
    if(position.y<${n(JOINT.knee)}){vec3 knee=vec3(P.x,${n(JOINT.knee)},0.);P=fwd(P-knee,-kn)+knee;N=fwd(N,-kn);}
    vec3 hip=vec3(P.x,${n(JOINT.hip)},0.);P=fwd(P-hip,th)+hip;N=fwd(N,th);
    P.x*=1.+1.6*splay*smoothstep(.9,.5,position.y);
  }
  if(bone>.5&&bone<6.5){vec3 waist=vec3(0.,${n(JOINT.waist)},0.);P=spin(lean(fwd(P-waist,-spine),roll),twist)+waist;N=spin(lean(fwd(N,-spine),roll),twist);}
  vec3 root=vec3(0.,${n(JOINT.hip)},0.);
  P=spin(fwd(P-root,-pitch),turn)+root;N=spin(fwd(N,-pitch),turn);
  P.y+=rise;if(bone<6.5||bone>12.5)P.x+=sway;
}`

const TINT = /* glsl */ `#include <color_vertex>
  int row=int(aLook.x+.5);
  vColor.rgb*=texelFetch(uLooks,ivec2(int(aPart.y+.5),row),0).rgb;
  #ifdef FIGURE_PATTERN
  float kind=texelFetch(uLooks,ivec2(${COLUMN.cut},row),0).r,cut=mod(kind,10.);
  bool shirt=aPart.y>1.5&&aPart.y<2.5||(kind>9.5&&aPart.y>6.5&&aPart.y<7.5);
  bool drape=aPart.y>4.5&&aPart.y<5.5;
  vPattern=vec3(cut>2.5&&cut<3.5?(drape?3.:0.):(shirt?cut:0.),position.x+.55*position.z,position.y);
  #endif`

const PATTERN = /* glsl */ `#include <color_fragment>
  #ifdef FIGURE_PATTERN
  if(vPattern.x>.5){
    float fade=1.-smoothstep(.25,.7,fwidth(vPattern.z)*24.);
    if(vPattern.x<1.5){vec2 g=fract(vPattern.yz*vec2(21.,19.));
      diffuseColor.rgb*=1.-fade*.2*(step(.5,g.x)+step(.5,g.y));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.86,.8),fade*.3*max(step(.9,g.x),step(.9,g.y)));}
    else if(vPattern.x<2.5)diffuseColor.rgb*=1.-fade*.26*step(.5,fract(vPattern.z*23.));
    else if(vPattern.x<3.5)diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.44,.1),fade*step(vPattern.z,.2)*step(.085,vPattern.z)*.9);
    else diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.85,.8),fade*.85*step(.5,fract(vPattern.y*8.5+.25)));
  }
  #endif`

type Number1 = { value: number }

function materials(looks: THREE.Texture, patterned: boolean, time: Number1, night: Number1) {
  const uniforms = (shader: { uniforms: Record<string, THREE.IUniform> }) => {
    shader.uniforms.uLooks = { value: looks }
    shader.uniforms.uTime = time
    shader.uniforms.uDance = dance
    shader.uniforms.uNight = night
  }
  const skin = new THREE.MeshLambertMaterial({ vertexColors: true })
  if (patterned) skin.defines = { FIGURE_PATTERN: '' }
  skin.onBeforeCompile = shader => {
    uniforms(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n#ifdef FIGURE_PATTERN\nvarying vec3 vPattern;\n#endif\n${POSE}`)
      .replace('#include <color_vertex>', TINT)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal;vec3 posed=position;pose(posed,objectNormal);')
      .replace('#include <begin_vertex>', 'vec3 transformed=posed;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\n#ifdef FIGURE_PATTERN\nvarying vec3 vPattern;\n#endif')
      .replace('#include <color_fragment>', PATTERN)
      // A little light of their own, so faces read in shade and nobody is a black shape at night.
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*(.05+.16*uNight);')
  }
  skin.customProgramCacheKey = () => (patterned ? 'figure-patterned' : 'figure')
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = shader => {
    uniforms(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE}`)
      .replace('#include <begin_vertex>', 'vec3 transformed=position;vec3 unused=vec3(0.,1.,0.);pose(transformed,unused);')
  }
  depth.customProgramCacheKey = () => 'figure-depth'
  return { skin, depth }
}

/** What everybody looks like, one row each, where the shader can read it. Rows are rewritten as people come and go. */
class LookTable {
  readonly texture: THREE.DataTexture
  readonly tall: Float32Array
  readonly broad: Float32Array
  /** 1 for a football under the arm, 2 for a balloon on a string. */
  readonly hold: Uint8Array
  readonly suit: Uint8Array
  private data: Float32Array

  constructor(readonly rows: number) {
    this.data = new Float32Array(rows * LOOK_WIDTH * 4)
    this.texture = new THREE.DataTexture(this.data, LOOK_WIDTH, rows, THREE.RGBAFormat, THREE.FloatType)
    this.tall = new Float32Array(rows).fill(1)
    this.broad = new Float32Array(rows).fill(1)
    this.hold = new Uint8Array(rows)
    this.suit = new Uint8Array(rows)
    this.texture.needsUpdate = true
  }

  set(row: number, look: Look) {
    if (row < 0 || row >= this.rows) return
    writeLook(this.data, row, look)
    this.tall[row] = look.tall
    this.broad[row] = look.broad
    this.hold[row] = look.has.includes('football') ? 1 : look.has.includes('balloon') ? 2 : 0
    this.suit[row] = look.costume ?? 0
    this.texture.needsUpdate = true
  }
}

/** A soft dark patch, darkest in the middle, to lie under each figure. */
function blot() {
  const rim = 10
  const positions = [0, 0, 0]
  const colours = [0, 0, 0, 1]
  const index: number[] = []
  for (let i = 0; i < rim; i++) {
    const angle = (i / rim) * Math.PI * 2
    positions.push(Math.cos(angle), 0, Math.sin(angle))
    colours.push(0, 0, 0, 0)
    index.push(0, 1 + ((i + 1) % rim), 1 + i)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4))
  geometry.setIndex(index)
  return geometry
}

const DRAWN = ['position', 'normal', 'aPart', 'color']
type Pattern = { name: string; make: () => Generator<undefined, THREE.BufferGeometry> }
const bodyOf = (detail: Detail, lean = false): Pattern => ({ name: `body ${detail} ${lean}`, make: () => body(detail, lean) })
const COSTUMES: Pattern = { name: 'costumes', make: suits }
const shapes = new Map<string, THREE.BufferGeometry>()
/** Makes a body or the costumes the first time anybody wants them. The campus, the rooms and the stage all have the same ones, so after that it is a copy. */
function* shapeOf({ name, make }: Pattern): Generator<undefined, THREE.BufferGeometry> {
  const known = shapes.get(name)
  if (known) return known.clone()
  const shape = yield* make()
  shapes.set(name, shape)
  return shape.clone()
}
/** Holds the place of a shape that is still being made. It has all that a shader is chosen by, so none is made twice. */
function standIn() {
  const geometry = new THREE.BufferGeometry()
  for (const name of DRAWN) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3))
  return geometry.setIndex([0, 1, 2])
}

type Batch = { mesh: THREE.InstancedMesh; matrix: Float32Array; pose: Float32Array; look: Float32Array; more: Float32Array; count: number; size: number; reach: number }

/** One shape, drawn up to `size` times, each with a pose and a look of its own. */
function batchOf(geometry: THREE.BufferGeometry, material: THREE.Material, size: number, reach: number, name: string): Batch {
  const arrays = { aPose: new Float32Array(size * 4), aLook: new Float32Array(size * 4), aMore: new Float32Array(size * 4) }
  for (const [key, array] of Object.entries(arrays)) {
    const attribute = new THREE.InstancedBufferAttribute(array, 4)
    attribute.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute(key, attribute)
  }
  const mesh = new THREE.InstancedMesh(geometry, material, size)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.visible = false
  mesh.name = name
  return { mesh, matrix: mesh.instanceMatrix.array as Float32Array, pose: arrays.aPose, look: arrays.aLook, more: arrays.aMore, count: 0, size, reach }
}

function flush({ mesh, count }: Batch) {
  mesh.count = count
  mesh.visible = count > 0
  if (!count) return
  for (const attribute of [mesh.instanceMatrix, mesh.geometry.getAttribute('aPose'), mesh.geometry.getAttribute('aLook'), mesh.geometry.getAttribute('aMore')] as THREE.InstancedBufferAttribute[]) {
    attribute.clearUpdateRanges()
    attribute.addUpdateRange(0, count * attribute.itemSize)
    attribute.needsUpdate = true
  }
}

/** One figure to draw this frame. Reused for every figure, so fill it in and hand it straight over. */
export type Draw = {
  x: number; y: number; z: number; yaw: number
  /** The ground under them, for the shade at their feet. */
  ground: number
  /** Their row in the table of looks: see Figures.setLook. */
  look: number
  seed: number
  /** Where in the walking cycle, 0 to 1, and how far one cycle carries a figure of standard height. */
  phase: number; stride: number
  act: number; weight: number
  /** 0 for none, up to 1 for an open umbrella. */
  umbrella: number
  /** 0 to 1: the right arm held out as if with a phone. */
  selfie: number
  /** Where the head is turned, in radians from straight ahead, and tipped up. */
  gazeYaw: number; gazePitch: number
  /** Which side a shared act leans or reaches towards: 1 for their left, -1 for their right. */
  side: number
  /** 1 normally; less while someone is arriving or leaving. */
  scale: number
  /** One of POSTURE: sitting, underneath whatever `act` the arms are doing. */
  posture: number
  /** Tipped sideways about the hips, in radians, as a bike leans in a turn. */
  lean: number
}

/** How many of each kind of body may be drawn, and out to how many metres. Nothing fine is built on a phone. */
const BUDGET: Record<Tier, { fine: [number, number]; plain: [number, number]; far: number; shade: number; suits: [number, number] }> = {
  low: { fine: [0, 0], plain: [4, 11], far: 80, shade: 30, suits: [2, 30] },
  mid: { fine: [5, 6], plain: [36, 28], far: 200, shade: 70, suits: [12, 70] },
  high: { fine: [9, 8], plain: [70, 36], far: 280, shade: 90, suits: [24, 110] },
}

/** How many looks the table holds. The crowd, the visitors and the player share them out between themselves. */
export const LOOK_ROWS = 288

/** Draws everyone in two or three calls: a detailed figure up close, a plainer one, and a few hundred triangles far off. */
export class Figures {
  private batches: Batch[] = []
  private suits: Batch | null = null
  private shade: { mesh: THREE.InstancedMesh; matrix: Float32Array; count: number; size: number; reach: number }
  private table = new LookTable(LOOK_ROWS)
  private furthest: number
  /** Inside this distance figures cast real shadows, so they need no patch at their feet. */
  private real: number
  private eye = new THREE.Vector3()
  private gaze = new THREE.Vector3()
  private cast = { x: 0, z: 0, long: 0 }
  private spare: { dispose: () => void }[]
  /** Makes a little more of the bodies, then of the costumes. Nobody is drawn before there is something to draw them with. */
  private making: ReturnType<typeof bitByBit>
  private made = { bodies: false, suits: false }

  constructor(scene: THREE.Scene, capacity: number, tier: Tier) {
    const { skin, depth } = materials(this.table.texture, tier !== 'low', shared.time, shared.night)
    this.spare = [this.table.texture, skin, depth]
    const budget = BUDGET[tier]
    this.furthest = budget.far
    const awaited: { batch: Batch; pattern: Pattern }[] = []
    const batch = (pattern: Pattern, size: number, reach: number, name: string, shadow: boolean) => {
      const made = batchOf(standIn(), skin, size, reach, name)
      awaited.push({ batch: made, pattern })
      made.mesh.receiveShadow = tier !== 'low'
      made.mesh.castShadow = shadow
      made.mesh.customDepthMaterial = depth
      scene.add(made.mesh)
      this.spare.push(made.mesh.geometry)
      return made
    }
    const lean = tier === 'low'
    const bodies = [
      budget.fine[0] > 0 ? batch(bodyOf(2), Math.min(capacity, budget.fine[0]), budget.fine[1], 'people-near', tier !== 'low') : null,
      batch(bodyOf(1, lean), Math.min(capacity, budget.plain[0]), budget.plain[1], 'people-mid', false),
      batch(bodyOf(0, lean), capacity, budget.far, 'people-far', false),
    ]
    for (const made of bodies) if (made) this.batches.push(made)
    this.suits = batch(COSTUMES, budget.suits[0], budget.suits[1], 'people-suits', tier === 'high')
    this.real = tier === 'low' ? 0 : budget.fine[1]

    const size = Math.min(capacity, tier === 'low' ? 32 : 120)
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    const mesh = new THREE.InstancedMesh(blot(), material, size)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.visible = false
    mesh.name = 'people-shade'
    mesh.renderOrder = 1
    scene.add(mesh)
    this.spare.push(mesh.geometry, material)
    this.shade = { mesh, matrix: mesh.instanceMatrix.array as Float32Array, count: 0, size, reach: budget.shade }
    // Copies are quick, so with every shape known it is all done here.
    const work = this.make(awaited)
    if (awaited.every(({ pattern }) => shapes.has(pattern.name))) atOnce(work)
    this.making = bitByBit(work)
  }

  private *make(awaited: { batch: Batch; pattern: Pattern }[]): Generator<undefined, void> {
    for (const { batch, pattern } of awaited) {
      if (batch === this.suits) this.made.bodies = true
      const shape = yield* shapeOf(pattern)
      const { geometry } = batch.mesh
      for (const name of DRAWN) geometry.setAttribute(name, shape.getAttribute(name))
      geometry.setIndex(shape.index)
    }
    this.made.suits = true
  }

  /** Says what the person in row `row` looks like from now on. Cheap enough to do whenever someone changes. */
  setLook(row: number, look: Look) {
    this.table.set(row, look)
  }

  setAvatar(row: number, avatar: Avatar | number) {
    this.table.set(row, lookFromAvatar(avatar))
  }

  /** How tall the person in a row stands, in metres over 1.7: their look, and a little of their own. */
  heightOf(row: number, seed: number) {
    return this.table.tall[row] * (0.975 + 0.05 * seed)
  }

  begin(camera: THREE.Camera) {
    this.making()
    this.eye.copy(camera.position)
    camera.getWorldDirection(this.gaze)
    for (const batch of this.batches) batch.count = 0
    if (this.suits) this.suits.count = 0
    this.shade.count = 0
    // The patch stretches away from the sun, longer as it gets low, and fades out at night.
    const sun = shared.sun.value
    const flat = Math.hypot(sun.x, sun.z) || 1
    this.cast.long = Math.min(1.5, (flat / Math.max(0.2, sun.y)) * 0.55)
    this.cast.x = -sun.x / flat
    this.cast.z = -sun.z / flat
  }

  /** True if someone standing there would be drawn at all. Lets the crowd skip work for people nobody can see. */
  sees(x: number, y: number, z: number) {
    const [dx, dy, dz] = [x - this.eye.x, y + 1 - this.eye.y, z - this.eye.z]
    const distance = Math.hypot(dx, dy, dz)
    return distance <= this.furthest && (distance < 8 || dx * this.gaze.x + dy * this.gaze.y + dz * this.gaze.z > distance * 0.42)
  }

  add(draw: Draw) {
    if (!this.made.bodies || (this.table.suit[draw.look] && !this.made.suits)) return
    const [dx, dy, dz] = [draw.x - this.eye.x, draw.y + 1 - this.eye.y, draw.z - this.eye.z]
    const distance = Math.hypot(dx, dy, dz)
    if (distance > this.furthest) return
    if (distance > 8 && dx * this.gaze.x + dy * this.gaze.y + dz * this.gaze.z < distance * 0.42) return
    let batch: Batch | undefined
    for (const candidate of this.batches) {
      if (distance <= candidate.reach && candidate.count < candidate.size) {
        batch = candidate
        break
      }
    }
    if (!batch) return
    this.write(batch, draw)
    const suits = this.suits
    if (suits && this.table.suit[draw.look] && suits.count < suits.size && distance <= suits.reach) this.write(suits, draw)

    const shade = this.shade
    if (shade.count >= shade.size || distance > shade.reach || distance < this.real) return
    const { cast } = this
    const low = draw.y - draw.ground < -0.2 ? 1.25 : 1
    const [wide, long] = [0.34 * low * draw.scale, (0.34 + cast.long * 0.5) * low * draw.scale]
    const s = shade.matrix
    const q = shade.count * 16
    s[q] = cast.x * long; s[q + 1] = 0; s[q + 2] = cast.z * long; s[q + 3] = 0
    s[q + 4] = 0; s[q + 5] = 1; s[q + 6] = 0; s[q + 7] = 0
    s[q + 8] = -cast.z * wide; s[q + 9] = 0; s[q + 10] = cast.x * wide; s[q + 11] = 0
    s[q + 12] = draw.x + cast.x * cast.long * 0.42; s[q + 13] = draw.ground + 0.035; s[q + 14] = draw.z + cast.z * cast.long * 0.42; s[q + 15] = 1
    shade.count++
  }

  private write(batch: Batch, draw: Draw) {
    const { table } = this
    const height = this.heightOf(draw.look, draw.seed) * draw.scale
    const wide = height * table.broad[draw.look]
    const [sin, cos] = [Math.sin(draw.yaw + Math.PI), Math.cos(draw.yaw + Math.PI)]
    const m = batch.matrix
    const o = batch.count * 16
    // A rider tips over with the bike, about the saddle, so the hips stay on it.
    const [tip, level] = draw.lean ? [Math.sin(draw.lean), Math.cos(draw.lean)] : [0, 1]
    const hips = SEAT * height * tip
    m[o] = cos * level * wide; m[o + 1] = -tip * wide; m[o + 2] = -sin * level * wide; m[o + 3] = 0
    m[o + 4] = cos * tip * height; m[o + 5] = level * height; m[o + 6] = -sin * tip * height; m[o + 7] = 0
    m[o + 8] = sin * height; m[o + 9] = 0; m[o + 10] = cos * height; m[o + 11] = 0
    m[o + 12] = draw.x - cos * hips; m[o + 13] = draw.y + SEAT * height * (1 - level); m[o + 14] = draw.z + sin * hips; m[o + 15] = 1
    const p = batch.count * 4
    batch.pose[p] = draw.phase - Math.floor(draw.phase); batch.pose[p + 1] = draw.stride; batch.pose[p + 2] = draw.act; batch.pose[p + 3] = draw.weight
    batch.look[p] = draw.look; batch.look[p + 1] = draw.seed; batch.look[p + 2] = draw.umbrella; batch.look[p + 3] = draw.selfie
    batch.more[p] = draw.gazeYaw; batch.more[p + 1] = draw.gazePitch; batch.more[p + 2] = draw.side; batch.more[p + 3] = table.hold[draw.look] + 4 * draw.posture
    batch.count++
  }

  end() {
    for (const batch of this.batches) flush(batch)
    if (this.suits) flush(this.suits)
    const shade = this.shade
    shade.mesh.count = shade.count
    shade.mesh.visible = shade.count > 0
    if (!shade.count) return
    ;(shade.mesh.material as THREE.MeshBasicMaterial).opacity = 0.34 * (1 - 0.7 * shared.night.value) * (1 - 0.5 * shared.rain.value)
    shade.mesh.instanceMatrix.clearUpdateRanges()
    shade.mesh.instanceMatrix.addUpdateRange(0, shade.count * 16)
    shade.mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    for (const { mesh } of [...this.batches, ...(this.suits ? [this.suits] : []), this.shade]) {
      mesh.removeFromParent()
      // The rows of an instanced mesh are its own: neither its geometry nor its material gives them back.
      mesh.dispose()
    }
    for (const item of this.spare) item.dispose()
  }

  /** How many figures were handed to the graphics card this frame. */
  get drawn() {
    return this.batches.reduce((sum, batch) => sum + batch.count, 0)
  }

  /** Triangles in one figure of each kind, nearest first, for anyone keeping count. */
  get weights() {
    return [...this.batches, ...(this.suits ? [this.suits] : [])].map(({ mesh }) => ({ name: mesh.name, triangles: (mesh.geometry.index?.count ?? 0) / 3, drawn: mesh.count }))
  }
}

export const blankDraw = (): Draw => ({
  x: 0, y: 0, z: 0, yaw: 0, ground: 0, look: 0, seed: 0, phase: 0, stride: 0, act: 0, weight: 0, umbrella: 0, selfie: 0, gazeYaw: 0, gazePitch: 0, side: 1, scale: 1, posture: 0, lean: 0,
})

/** One person on their own, for a mirror or a preview: add `object` to any scene and call `update` every frame. */
export type Figure = {
  /** Stands on its own origin facing +z, about 1.7 units tall. Move, turn and scale it as you like. */
  object: THREE.Group
  /** Change what they look like, as an Avatar or the number it packs into. Takes effect on the next frame, with no rebuild. */
  set(avatar: Avatar | number): void
  /** An emote by its name in the protocol ('wave', 'dance', 'kuthu'...), or any act; null to stand easy again. */
  play(name: string | null): void
  /** Walk on the spot at this many metres a second: 1.4 is a stroll, 4 a run, 0 stops. */
  walk(speed: number): void
  /** Turn the head, in radians: positive `yaw` is to their left, positive `pitch` is up. */
  gaze(yaw: number, pitch: number): void
  /** 0 to 1: hold the right arm out as if taking a selfie. */
  selfie(amount: number): void
  update(seconds: number): void
  dispose(): void
}

/**
 * A single figure with its own clock, so it also works on a page where the campus is not running.
 * Everything in AVATAR_PARTS is drawn; `set` only rewrites a few numbers, so it is safe to call on every click.
 */
export function createFigure(avatar: Avatar | number, options: { shadows?: boolean; night?: number } = {}): Figure {
  const table = new LookTable(1)
  const time = { value: 0 }
  const { skin, depth } = materials(table.texture, true, time, { value: options.night ?? 0 })
  const object = new THREE.Group()
  const batches = [atOnce(shapeOf(bodyOf(2))), atOnce(shapeOf(COSTUMES))].map(geometry => {
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.8)
    const batch = batchOf(geometry, skin, 1, Infinity, 'figure')
    batch.mesh.castShadow = batch.mesh.receiveShadow = !!options.shadows
    batch.mesh.customDepthMaterial = depth
    batch.mesh.frustumCulled = true
    batch.count = 1
    object.add(batch.mesh)
    return batch
  })
  const draw = blankDraw()
  const state = { act: 0, next: 0, weight: 0, speed: 0, suit: false }

  const set = (next: Avatar | number) => {
    table.set(0, lookFromAvatar(next))
    state.suit = table.suit[0] > 0
  }
  set(avatar)

  const update = (seconds: number) => {
    const dt = Math.min(0.1, Math.max(0, seconds))
    time.value += dt
    // One act fades out before the next fades in, so there is never a jump between two poses.
    const leaving = state.next !== state.act
    state.weight = Math.max(0, Math.min(1, state.weight + (leaving ? -dt : dt) / 0.22))
    if (leaving && state.weight <= 0) state.act = state.next
    const height = table.tall[0]
    draw.stride = gait(state.speed) / height
    if (draw.stride > 0) draw.phase = (draw.phase + (state.speed * dt) / (draw.stride * height)) % 1
    for (const batch of batches) {
      const shown = batch === batches[0] || state.suit
      batch.mesh.visible = shown
      batch.mesh.count = shown ? 1 : 0
      if (!shown) continue
      batch.matrix.set([height * table.broad[0], 0, 0, 0, 0, height, 0, 0, 0, 0, height, 0, 0, 0, 0, 1])
      batch.pose.set([draw.phase, draw.stride, state.act, state.act ? state.weight : 0])
      batch.look.set([0, 0.37, 0, draw.selfie])
      batch.more.set([draw.gazeYaw, draw.gazePitch, 1, table.hold[0]])
      for (const attribute of [batch.mesh.instanceMatrix, batch.mesh.geometry.getAttribute('aPose'), batch.mesh.geometry.getAttribute('aLook'), batch.mesh.geometry.getAttribute('aMore')]) attribute.needsUpdate = true
    }
  }
  update(0)

  return {
    object,
    set,
    play: name => (state.next = name === null ? 0 : EMOTE[name]?.act ?? ACT[name as ActName] ?? 0),
    walk: speed => (state.speed = Math.max(0, speed)),
    gaze: (yaw, pitch) => {
      draw.gazeYaw = Math.max(-1.2, Math.min(1.2, yaw))
      draw.gazePitch = Math.max(-0.6, Math.min(0.6, pitch))
    },
    selfie: amount => (draw.selfie = Math.max(0, Math.min(1, amount))),
    update,
    dispose: () => {
      object.removeFromParent()
      for (const { mesh } of batches) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      for (const item of [table.texture, skin, depth]) item.dispose()
    },
  }
}
