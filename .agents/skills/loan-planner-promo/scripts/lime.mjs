import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {pipeline} from 'node:stream/promises';

const clamp=x=>Math.max(0,Math.min(1,x));
const navy=[16,28,45], lime=[193,235,80], ivory=[249,246,242];

// Use the original pixels as coverage masks so labels, zoom and taps stay in place.
function recolor(row,y){
  const buttonRow=y>=453 && y<=506 && row[181]-row[180]>80;
  for(let i=0;i<row.length;i+=3){
    const r=row[i],g=row[i+1],b=row[i+2],x=i/3;
    const green=clamp((g-r-7)/101);
    const accent=clamp((Math.min(r,g)-b-7)/158);
    const cta=y>=450 && y<=508;
    const label=buttonRow && x>=118 && x<=280;
    const ink=clamp((g-124)/128);
    const shade=clamp((245-g)/190);
    const selected=y>=284 && y<=311 && g>210 && r<247 && g-r>=8 && g>b;
    for(let c=0;c<3;c++){
      const paper=ivory[c]+(g-255)*0.93;
      const base=paper*(1-shade)+navy[c]*shade;
      let value=base+(navy[c]-base)*green;
      if(y<91 && r>70 && b>105)value=navy[c]+(ivory[c]-navy[c])*clamp((r-13)/242);
      if(selected)value=lime[c];
      if(cta)value=label?lime[c]+(navy[c]-lime[c])*ink:base+(lime[c]-base)*green;
      value+=(lime[c]-value)*accent;
      row[i+c]=Math.max(0,Math.min(255,Math.round(value)));
    }
  }
}

export async function renderLime(input,filters,cwd,encode){
  const decode=spawn('ffmpeg',['-v','error','-i',input,'-vf',filters,'-pix_fmt','rgb24','-f','rawvideo','-'],
    {cwd,stdio:['ignore','pipe','inherit']});
  const output=spawn('ffmpeg',['-n','-v','error','-f','rawvideo','-video_size','360x640','-pix_fmt','rgb24',
    '-framerate','30','-i','-','-i',input,'-map','0:v','-map','1:a',...encode],{stdio:['pipe','inherit','inherit']});
  const [[reader],[writer]]=await Promise.all([once(decode,'close'),once(output,'close'),
    pipeline(decode.stdout,async function* (source){
      let pending=Buffer.alloc(0),y=0;
      for await(const chunk of source){
        const bytes=Buffer.concat([pending,chunk]);
        const end=bytes.length-bytes.length%1080;
        for(let i=0;i<end;i+=1080)recolor(bytes.subarray(i,i+1080),y++%640);
        pending=bytes.subarray(end);
        yield bytes.subarray(0,end);
      }
      if(pending.length||y!==835*640)throw Error('Unexpected reference length');
    },output.stdin)]);
  if(reader||writer)throw Error('FFmpeg failed');
}
