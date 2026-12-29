import * as THREE from 'three'
import { NOISE, shared } from '../materials'
import { skylight } from '../sky'

/** What a stretch of wall is. The shader reads it from the first number of `look`. */
export const WALL = { punched: 0, corridor: 1, hostel: 2, stair: 3, plain: 4, tall: 5, ribbon: 6, glass: 7, granite: 8, frame: 9, sheet: 10, triple: 11, wide: 12 } as const
export type WallKind = (typeof WALL)[keyof typeof WALL]
export const PAINT = { 'old-white': 0, 'blue-white': 1, 'new-white': 2, concrete: 3, 'red-tile': 4, sheet: 5 } as const

/** Where each kind of wall has its openings, as fractions of one bay and one floor: left, bottom, right, top. */
export const OPENING: Record<WallKind, [number, number, number, number] | null> = {
  0: [0.12, 0.3, 0.88, 0.74], 1: [0.05, 0.3, 0.95, 0.93], 2: [0.3, 0.36, 0.7, 0.72], 3: [0.3, 0, 0.7, 1], 4: null,
  5: [0.2, 0.14, 0.8, 0.86], 6: [0, 0.36, 1, 0.8], 7: [0, 0.03, 1, 0.97], 8: null, 9: [0.07, 0, 0.93, 0.86], 10: null, 11: [0.14, 0.24, 0.86, 0.8], 12: [0.08, 0.2, 0.92, 0.78],
}

const rect = (kind: WallKind) => `vec4(${(OPENING[kind] ?? [2, 2, 2, 2]).map(n => n.toFixed(3)).join(',')})`

const HEAD = /* glsl */ `
  uniform float uNight,uWet,uDetail,uAwake;uniform vec3 uSky;uniform samplerCube uCube;flat varying vec4 vLook;varying vec3 vWorld,vWallN;varying vec2 vBay;${NOISE}
  bool within(vec2 p,vec4 r){return p.x>r.x&&p.x<r.z&&p.y>r.y&&p.y<r.w;}
  vec4 opening(float k,bool railed){
    return k<.5?${rect(0)}:k<1.5?(railed?vec4(.05,.04,.95,.93):${rect(1)}):k<2.5?${rect(2)}:k<3.5?vec4(.3,-9.,.7,9.):k<4.5?vec4(2.):
      k<5.5?${rect(5)}:k<6.5?vec4(-1.,.36,2.,.8):k<7.5?vec4(-1.,.03,2.,.97):k<8.5?vec4(2.):k<9.5?vec4(.07,-1.,.93,.86):k<10.5?vec4(2.):k<11.5?${rect(11)}:${rect(12)};}
  // A pair of windows has a pier between them.
  bool open(vec2 p,vec4 r,float k){return within(p,r)&&(k>.5||abs(p.x-.5)>.035)&&(k<10.5||k>11.5||abs(fract((p.x-r.x)/(r.z-r.x)*3.)-.5)<.4);}`

const BODY = /* glsl */ `
  float kind=floor(vLook.x+.5),packed=floor(vLook.y+.5),levels=floor(packed/8.),paintId=packed-levels*8.,seed=floor(vLook.z*255.+.5)/255.,bay=max(vLook.w,1.);
  vec2 cell=floor(vBay),f=fract(vBay);
  vec3 wn=normalize(vWallN),wt=vec3(-wn.z,0.,wn.x),wv=normalize(vWorld-cameraPosition);
  vec3 ray=vec3(dot(wv,wt),wv.y,max(-dot(wv,wn),.04));
  float along=dot(vWorld.xz,wt.xz);
  // Close up the real sunshades and bands are there; far off the wall has to draw its own.
  float distant=smoothstep(uDetail*.55,uDetail*.9,distance(vWorld,cameraPosition));
  float h1=hash21(cell+seed*91.7),h2=hash21(cell*1.7+seed*13.1+5.);
  vec3 paint=paintId<.5?vec3(.87,.86,.82):paintId<1.5?vec3(.84,.89,.93):paintId<2.5?vec3(.93,.93,.92):paintId<3.5?vec3(.55,.54,.51):paintId<4.5?vec3(.9,.84,.7):vec3(.6,.64,.68);
  vec3 bar=paintId<.5?vec3(.2,.17,.15):paintId<1.5?vec3(.72,.73,.74):paintId<2.5?vec3(.13,.14,.15):vec3(.35);
  float age=paintId>1.5&&paintId<2.5?.3:paintId>2.5&&paintId<3.5?.6:1.;
  #ifdef LOW
    float grime=.5,blotch=.5;
  #else
    float grime=noise2(vec2(along*1.3,vWorld.y*.1)+seed*40.),blotch=fbm(vec2(along,vWorld.y)*.23+seed*17.);
  #endif
  vec3 wall=paint*(.92+.12*blotch*age)*(1.+(seed-.5)*.05);
  bool rooms=kind<.5||(kind>1.5&&kind<2.5)||(kind>4.5&&kind<7.5)||kind>10.5,gallery=kind>.5&&kind<1.5,railed=gallery&&seed>.5,site=kind>8.5&&kind<9.5;
  vec4 win=opening(kind,railed);float depth=gallery?2.4:site?9.:5.,recess=kind>6.5&&kind<7.5?.06:gallery||site?.3:.22;
  bool body=vBay.y>0.&&vBay.y<levels;
  vec2 g=f+ray.xy/ray.z*recess/vec2(bay,3.6);
  bool hole=body&&open(f,win,kind),through=hole&&open(g,win,kind);
  bool rails=railed&&hole&&f.y<.3&&(fract(along/.13)<.2||abs(f.y-.29)<.012||abs(f.y-.165)<.008);
  if(rails){wall=vec3(.22,.24,.27);}
  else if(!hole){
    if(vBay.y<=0.)wall=mix(vec3(.5,.49,.46),paint*.8,.3)*(.85+.3*blotch);
    else if(vBay.y>=levels){wall=paint*(.94+.08*blotch);if(vBay.y>levels+.21)wall=mix(paint,vec3(.96),.5);}
    else{
      if(kind>7.5&&kind<8.5){
        // Dark polished granite in big slabs.
        vec2 q=vec2(along,vWorld.y)/vec2(1.2,.6);vec2 e=abs(fract(q)-.5);
        wall=vec3(.12,.12,.13)*(.8+.5*hash21(floor(q)+seed))*mix(.7,1.,step(max(e.x,e.y),.485));glow=uSky*.12*pow(1.-ray.z,3.);
      }else if(kind>9.5&&kind<10.5){
        wall=paint*(.8+.2*smoothstep(.2,.8,abs(fract(along/.18)-.5)*2.))*(.9+.2*blotch);
      }else if(paintId>2.5&&paintId<3.5){
        wall=paint*(.86+.2*blotch)*(1.-.12*step(.94,fract(vWorld.y/.6)));
      }
      // Hostels: a strip of pale blue tile running up through each column of windows.
      // Hostels: a thin dark blue line at every floor.
      if(paintId>.5&&paintId<1.5&&f.y>.955&&f.y<.985)wall=vec3(.16,.26,.46);
      
      if(kind>1.5&&kind<2.5&&within(f,vec4(.78,.58,.92,.72)))wall=mix(vec3(.2),vec3(.55),step(.5,fract(f.y*40.)));
      if(win.x<1.5){
        // What the sunshade and the sill would look like from here, for when they are too far off to be drawn.
        float shade=step(win.w,f.y)*step(f.y,win.w+.035)*step(win.x-.03,f.x)*step(f.x,win.z+.03);
        wall=mix(wall,paint*.62,shade*distant);
        wall*=1.-.16*age*smoothstep(.45,.9,grime)*smoothstep(win.y,win.y-.3,f.y)*step(win.x,f.x)*step(f.x,win.z);
      }
    }
    wall*=1.-.2*age*smoothstep(.4,.9,grime)*smoothstep(levels-.5,levels+.25,vBay.y)*smoothstep(levels+.4,levels+.25,vBay.y);
    wall=mix(wall,vec3(.45,.27,.17),.45*age*smoothstep(.26,0.,vBay.y)*smoothstep(.3,.7,blotch+.2));
  }else if(!through){
    wall=paint*(g.y>win.w?.5:g.y<win.y?.95:.7);
  }else if(kind>2.5&&kind<3.5){
    // A stair tower: concrete louvres with the dark of the stairwell between them.
    if(fract(vWorld.y/.3)<.42)wall=paint*.82;
    else{wall=vec3(0.);glow=vec3(.03)+uNight*vec3(1.,.9,.72)*.5;}
  }else if(gallery||site){
    wall=vec3(0.);
    #ifdef LOW
      // A phone gets the dark of the opening and a lit ceiling at night, not the room.
      glow=site?vec3(.08)*(1.-uNight):vec3(.2,.19,.17)*(1.-uNight)+uNight*vec3(.6,.55,.45)*step(.6,f.y);
    #else
    vec3 p0=vec3(f.x*bay,f.y*3.6,0.);
    float ty=(ray.y>0.?3.3-p0.y:-p0.y)/(abs(ray.y)<1e-4?1e-4:ray.y),tz=depth/ray.z,t=min(ty,tz);vec3 q=p0+ray*t;
    float bx=cell.x+q.x/bay;vec2 b=vec2(fract(bx),q.y);float hb=hash21(vec2(floor(bx),cell.y)+seed*7.);
    vec3 c;
    if(site){
      // An unfinished floor: bare slab, props and the dark beyond.
      c=t==tz?vec3(.1):ray.y>0.?vec3(.42):vec3(.36,.34,.31);
      if(t==tz&&b.x>.44&&b.x<.56)c=vec3(.4);
      glow=c*mix(.55,.12,q.z/depth)*(1.-uNight*.92);
    }else{
      if(t==tz){
        c=vec3(.82,.8,.74);if(q.y<.12)c=vec3(.3,.25,.22);
        if(hb>.45){if(within(b,vec4(.36,0.,.64,2.1)))c=mix(vec3(.4,.26,.16),vec3(.3,.36,.42),step(.8,hb));}
        else if(within(b,vec4(.18,1.05,.82,2.2)))c=vec3(.12,.15,.17)+step(abs(fract(b.x*6.)-.5),.06)*.3;
        if(hb<.14&&within(b,vec4(.3,1.2,.7,1.9)))c=vec3(.2,.3,.22)+hash21(floor(b*vec2(14.,8.))+hb)*vec3(.55,.5,.35);
      }else if(ray.y>0.){c=vec3(.85);if(abs(fract(bx)-.5)<.16&&abs(q.z-1.2)<.07)c=vec3(1.+3.*uNight);}
      else c=vec3(.5,.48,.45)*(.9+.2*hash21(floor(vec2(bx*bay,q.z)*3.)));
      float on=uNight*step(hash21(vec2(cell.y,seed)),.93);
      glow=c*(mix(.6,.3,q.z/depth)*(1.-uNight)+on*vec3(1.,.95,.84)*.9*mix(1.,.6,q.z/depth));
    }
    #endif
  }else{
    vec2 u=(g-win.xy)/(win.zw-win.xy);
    float panes=2.;
    if(kind<.5){u.x=g.x<.5?(g.x-win.x)/(.465-win.x):(g.x-.535)/(win.z-.535);}
    else if(kind>11.5){panes=4.;}
    else if(kind>10.5){u.x=fract((g.x-win.x)/(win.z-win.x)*3.);u.x=(u.x-.1)/.8;panes=1.;}
    else if(kind>5.5){u.x=g.x;panes=kind>6.5?3.:4.;if(kind>6.5)u.y=fract(g.y*2.);}
    else if(kind>4.5)panes=3.;
    float thin=.5*fwidth(u.x*panes);
    float frame=max(step(abs(fract(u.x*panes+.5)-.5),.035+thin),step(abs(u.y-.68),.012));
    frame=max(frame,step(u.y,.03)+step(.97,u.y));
    if(kind<5.5||kind>10.5)frame=max(frame,step(u.x,.03)+step(.97,u.x));
    if(frame>.5)wall=bar;
    else{
      wall=vec3(0.);
      vec3 room=mix(vec3(.74,.72,.64),vec3(.6,.7,.7),step(.6,h2)),c=room*.8;
      #ifndef LOW
        vec3 p0=vec3(g.x*bay,g.y*3.6,0.);
        float tx=(ray.x>0.?bay-p0.x:-p0.x)/(abs(ray.x)<1e-4?1e-4:ray.x),ty=(ray.y>0.?3.3-p0.y:-p0.y)/(abs(ray.y)<1e-4?1e-4:ray.y),tz=depth/ray.z;
        float t=min(tz,min(tx,ty));vec3 q=p0+ray*t;
        if(t==tz){
          vec2 b=vec2(q.x/bay,q.y);c=room;
          if(kind<.5&&h2>.3){if(within(b,vec4(.12,.95,.88,2.15)))c=vec3(.08,.16,.12);}
          else if(within(b,vec4(.55,0.,.85,2.1)))c=vec3(.36,.24,.15);
          if(abs(q.y-2.62)<.05&&abs(b.x-.5)<.2)c=vec3(.95+2.*uNight);
        }else if(t==ty)c=ray.y>0.?vec3(.82):vec3(.42,.4,.37);
        else c=room*.85;
        c*=mix(1.,.5,q.z/depth);
      #endif
      bool home=kind>1.5&&kind<2.5;
      // Neighbours keep different hours: h1 by itself has whole blocks turn in together.
      float on=step(1.-(home?uAwake:.16),home?fract(h1*37.+h2*11.):h1)*uNight;
      vec3 lamp=mix(vec3(1.,.9,.7),vec3(.85,.93,1.),step(.45,h2));
      // Some rooms keep the curtain drawn.
      if(home&&h2<.34)c=mix(vec3(.5,.2,.2),vec3(.2,.3,.5),step(.5,h1))*(.75+.25*sin(u.x*44.))*.7;
      float fres=.07+.93*pow(1.-ray.z,4.);
      // Tinted glass: little of the room shows by day, most of what you see is sky.
      float tint=kind>6.5?.35:paintId<.5?.45:.6;
      // What the glass shows of the sky: the real one where the device can afford to look it up.
      vec3 mirror=uSky;
      #ifndef LOW
        vec3 seen=min(textureCube(uCube,reflect(wv,wn)).rgb,vec3(4.));
        if(seen.r+seen.g+seen.b>1e-4)mirror=seen;
      #endif
      glow=c*(.2*(1.-uNight)*tint+on*lamp)*(1.-fres)+mirror*(fres+.1*(1.-tint))*1.1*vec3(.86,.95,1.);
      glow*=1.-.45*smoothstep(.72,1.,u.y)*(1.-uNight)*step(kind,5.5);
    }
  }
  diffuseColor.rgb=wall*(1.-.3*uWet*(.4+.6*grime));`

/** Every wall on campus is one mesh: windows, open corridors, the rooms behind the glass and the weather on the paint are all drawn by the shader. */
export function wallMaterial(light: boolean) {
  // Pushed back a hair, so the sunshades and bands laid against it never flicker.
  const material = new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2, shadowSide: THREE.BackSide })
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uNight: shared.night, uAwake: shared.awake, uWet: shared.wet, uSky: shared.sky, uDetail: shared.detail, uCube: skylight.cube })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 look;flat varying vec4 vLook;varying vec3 vWorld,vWallN;varying vec2 vBay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook=look;vWorld=position;vWallN=normal;vBay=uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${light ? '#define LOW' : ''}${HEAD}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 glow=vec3(0.);{${BODY}}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=glow;')
  }
  material.customProgramCacheKey = () => `wall-${light}`
  return material
}
