import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {dirname,join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {renderLime} from './lime.mjs';

export function renderOriginal(output,palette){
  const input=fileURLToPath(new URL('../assets/original.mp4',import.meta.url));
  const font=process.env.PROMO_FONT || join(process.env.WINDIR || 'C:/Windows','Fonts','segoeuib.ttf');
  if(!existsSync(font))throw Error('Set PROMO_FONT to a bold TrueType font file');
  // The source zooms slowly; the header moves but the two subtitle boxes stay fixed.
  const text=`drawtext=fontfile='${basename(font)}':fontcolor=white`;
  const filters=[
    'drawbox=x=40:y=21:w=82:h=26:color=0x0d7b5b:t=fill',
    `${text}:text='Loan Planner':fontsize=16:x='round(44-4*n/834)':y='round(31-7*n/834)'`
  ];
  for(const [start,end,x,width,label] of [
    [209,348,24,304,'Loan Planner lets you apply for up to'],
    [737,826,26,308,'Search Loan Planner on Google Play.']
  ]){
    const when=`enable='between(n,${start},${end})'`;
    filters.push(`drawbox=x=${x}:y=516:w=${width}:h=22:color=0x2b2b2b:t=fill:${when}`,
      `${text}:text='${label}':fontsize=17:x=${x+width/2}-tw/2:y=520:${when}`);
  }
  if(palette==='--navy')filters.push("format=rgb24","selectivecolor=greens='-0.2 0.65 -0.65 0':cyans='-0.09 0.53 -0.42 0':yellows='-1 0.37 -0.15 0':reds='0 0.15 0 0'");
  if(palette==='--sky')filters.push("format=rgb24","selectivecolor=greens='-0.62 0.12 -0.9 0':cyans='-0.32 0.02 -0.7 0':yellows='-0.25 -0.02 -0.88 0':reds='0 -0.18 -0.34 0'",
    "selectivecolor=blues='-0.3 -0.24 -0.35 0':cyans='-0.25 -0.22 -0.25 0':enable='1'");
  const encode=['-c:v','libx264','-crf','12','-preset','fast',
    '-profile:v','main','-pix_fmt','yuv420p','-level:v','3.0','-c:a','copy',
    '-movflags','+faststart',output];
  if(palette==='--lime')return renderLime(input,filters.join(','),dirname(font),encode);
  execFileSync('ffmpeg',['-n','-v','error','-i',input,'-map','0:v:0','-map','0:a:0',
    '-vf',filters.join(','),...encode],{cwd:dirname(font),stdio:'inherit'});
  console.log(output);
}
