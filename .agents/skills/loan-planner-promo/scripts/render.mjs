import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

const [out, ...flags]=process.argv.slice(2);
const palettes=flags.filter(f=>['--navy','--sky','--lime'].includes(f));
if(!out?.endsWith('.mp4') || palettes.length>1 || flags.some(f=>!['--mockup','--chromium','--original-ui',...palettes].includes(f)))
  throw Error('node scripts/render.mjs output.mp4 [--mockup | --original-ui [--lime | --sky | --navy]] [--chromium]');
if(palettes.length&&!flags.includes('--original-ui'))throw Error('Use palette options with --original-ui');
if(existsSync(out))throw Error('Choose a new output filename');
if(flags.includes('--original-ui')){
  if(flags.includes('--mockup'))throw Error('Choose only one UI');
  const {renderOriginal}=await import('./original.mjs');
  await renderOriginal(resolve(out),palettes[0]);
  process.exit(0);
}
const {chromium}=await import('playwright');
const local=name=>fileURLToPath(new URL(name,import.meta.url));
const cues=JSON.parse(readFileSync(local('../assets/cues.json'),'utf8'));
const browser=await chromium.launch({headless:true,channel:flags.includes('--chromium')?undefined:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:942,height:2048}});
  await page.addInitScript(data=>{window.cues=data},cues);
  await page.goto(new URL('screen.html',import.meta.url).href);
  await page.addStyleTag({path:local('mockup.css')});
  await page.addScriptTag({path:local('store.js')});
  if(!flags.includes('--mockup'))await page.addStyleTag({path:local('fullscreen.css')});
  await page.evaluate(async()=>{
    const frame=new Image();
    frame.src='../assets/frame.png';
    await Promise.all([...document.images,frame].map(img=>img.decode()));
    await document.fonts.ready;
  });
  async function* frames(){
    let last,image;
    for(let f=0;f<929;f++){
      const state=await page.evaluate(frame=>{
        const tap=taps.find(([i])=>i===frame);
        if(tap)el('m'+tap[1]).click();
        return JSON.stringify(window.draw(frame));
      },f);
      if(last!==state)image=await page.screenshot();
      last=state;
      yield image;
    }
  }
  const ff=spawn('ffmpeg',['-n','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','png','-i','-',
    '-i',local('../assets/reference.m4a'),'-map','0:v','-map','1:a','-c:v','libx264',
    '-preset','fast','-crf','16','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',resolve(out)],
    {stdio:['pipe','inherit','inherit']});
  const [[code]]=await Promise.all([once(ff,'close'),pipeline(Readable.from(frames()),ff.stdin)]);
  if(code!==0)throw Error(`FFmpeg exited ${code}`);
  console.log(resolve(out));
} finally {await browser.close()}
