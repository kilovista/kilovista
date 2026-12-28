// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

// The street spans six pairs of chevrons. The end caps and the overload
// outline share the same distance field as the white-hot centre line.
export const cableVertex = `
  varying vec2 p;
  void main(){
    p=vec2(position.x,-position.y);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;

export const chevrons = `
  uniform float arrow;
  uniform float offset;
  vec4 movingArrows(vec4 line,float x,float y,float spacing,float fade){
    float phase=mod(x*arrow-offset,spacing)-spacing*.5;
    float chevron=abs(abs(phase+y-1.6)-2.);
    float shape=max(chevron*.71,y-3.0);
    float ink=(1.-smoothstep(1.3,1.9,shape))*fade;
    vec3 arrow=mix(vec3(1.),vec3(.001,.012,.03),smoothstep(.55,1.03,shape));
    return vec4(mix(line.rgb,arrow,ink),max(line.a,ink));
  }`;

export const cableFragment = `
  varying vec2 p;
  uniform float flow;
  ${chevrons}
  void main(){
    float power=min(1.,abs(flow));
    float outward=1.-smoothstep(-.04,.04,flow);
    vec3 cyan=vec3(.0,.91,1.);
    vec3 tint=mix(vec3(1.,.51,.045),cyan,outward);
    float alarm=step(1.000001,-flow);
    float end=max(0.,abs(p.x-3.)-146.);
    float d=length(vec2(end,p.y*.84));
    float r=.65+power*1.25;
    float core=1.-smoothstep(r-.45,r+.42,d);
    float glow=.72*exp(-d/(r*1.75));
    // Route the taps inside the footprint of either orientation.
    float tap=abs(mod(p.x+40.5,75.)-37.5);
    float line=(1.-smoothstep(46.,50.,abs(p.y)))*step(-85.,p.x)*step(p.x,158.);
    float branch=(.6*exp(-tap/1.2)+1.-smoothstep(.15,.55,tap))*line;
    vec3 color=mix(tint,vec3(1.,.005,.027),alarm);
    color=mix(color,vec3(1.),1.-smoothstep(.12,.65,d));
    float rim=alarm*(1.-smoothstep(5.,5.6,d));
    vec3 red=mix(vec3(.12,.002,.025),vec3(1.,.11,.15),smoothstep(3.9,4.4,d));
    color=mix(color,red,rim*smoothstep(2.,3.,d));
    color=mix(color,tint,step(core+glow+rim,branch)*(1.-rim));
    float alpha=max(branch,max(rim,core+glow));
    float y=abs(p.y)*.84;
    float fade=(1.-smoothstep(133.,140.,abs(p.x-3.)))*smoothstep(.0,.04,power);
    gl_FragColor=movingArrows(vec4(color,alpha),p.x-3.,y,48.666,fade);
    #include <colorspace_fragment>
  }`;
