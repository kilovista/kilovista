// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

export const wire = `
    vec3 amber=vec3(1.,.51,.045);
    vec3 cyan=vec3(.0,.85,1.);
  vec4 wire(float d,float power,vec3 tint){
    float r=.12+.59*power;
    float core=1.-smoothstep(r-.15,r+.15,d);
    float glow=.78*exp(-d/(.55+power*.95));
    vec3 paint=mix(tint,vec3(1.),1.-smoothstep(.0,r*.78,d));
    return vec4(paint,min(1.,core+glow)*smoothstep(0.,.04,power));
  }`;

// One service line. Distance to the nearest tap gives the two oven feeds
// and the three charging leads without five separate animated meshes.
export const bakeryCable = `
  varying vec2 p;
  uniform float shop;
  uniform float vans;
  uniform float offset;

  ${wire}
  void main(){
    vec2 q=p+vec2(0.,15.);
    float x=abs(q.x);
    float branch=abs(x-33.);
    float lead=abs(mod(p.x+8.1,42.)-21.);
    float a=length(vec2(branch,q.y-clamp(q.y,-10.,0.)));
    float b=length(vec2(lead,q.y-clamp(q.y,0.,48.)));
    float trunk=length(vec2(max(0.,x-59.),q.y*.72));
    float warm=smoothstep(-.2,.2,shop-vans);
    vec4 line=wire(trunk,min(1.,shop+vans),mix(cyan,amber,warm));
    vec4 bakery=wire(a,shop,amber);
    vec4 van=wire(b,vans,cyan);
    if(bakery.a>line.a) line=bakery;
    if(van.a>line.a) line=van;

    float tap=q.y<0.?branch:lead;
    float power=q.y<0.?shop:vans;
    float travel=q.y<0.?5.:23.;
    float y=(abs(q.y)-travel)*.65+sin(offset)*.95;
    float dist=max(tap-1.42,abs(abs(y+tap*.84-.75)-.85)*.73);
    float ink=(1.-smoothstep(.64,.9,dist))*smoothstep(.10,.52,power);
    vec3 arrow=mix(vec3(1.),vec3(.001,.012,.03),smoothstep(.22,.48,dist));
    gl_FragColor=vec4(mix(line.rgb,arrow,ink),max(line.a,ink));
    #include <colorspace_fragment>
  }`;
