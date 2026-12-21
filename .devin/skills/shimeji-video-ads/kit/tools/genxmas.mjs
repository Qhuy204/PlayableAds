import { execFile } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.join(HERE, 'gen/xmas'); const REF = path.join(HERE, 'assets/x-miku.png');
const CODEX = process.env.CODEX_BIN || 'codex'; // on Windows set CODEX_BIN to codex.exe's full path if it is not on PATH
fs.mkdirSync(root, { recursive: true });
const X = 'wearing a Christmas outfit (Santa hat or reindeer antlers or elf hat, red/green/white festive clothes, scarf), keeping the character recognisable';
const SPR = {
 S1: ['Hatsune Miku (long teal twin-tails)','Kagamine Rin (blond hair, big white bow)','Kagamine Len (blond ponytail)','Megurine Luka (long pink hair)','KAITO (blue hair, blue scarf)','GUMI (short green hair, goggles)'],
 S2: ['Naruto Uzumaki (orange, spiky blond hair, whisker marks)','Sasuke Uchiha (spiky black hair)','Sakura Haruno (pink short hair)','Monkey D. Luffy (One Piece, straw hat, scar under eye)','Roronoa Zoro (One Piece, green hair, three swords)','Nami (One Piece, orange hair)'],
 S3: ['Goku (Dragon Ball, spiky black hair)','Vegeta (Dragon Ball, spiky black hair, stern)','Bulma (Dragon Ball, teal hair)','Ash Ketchum with Pikachu on shoulder (Pokemon)','Misty (Pokemon, orange side ponytail)','Brock (Pokemon, spiky brown hair, squinting)'],
 S4: ['Tanjiro Kamado (Demon Slayer, scar on forehead, checkered haori colours)','Nezuko Kamado (Demon Slayer, bamboo muzzle, pink kimono)','Zenitsu Agatsuma (Demon Slayer, yellow hair)','Yuji Itadori (Jujutsu Kaisen, pink-brown spiky hair)','Satoru Gojo (Jujutsu Kaisen, white hair, black blindfold)','Nobara Kugisaki (Jujutsu Kaisen, short orange-brown hair)'],
 S5: ['Anya Forger (Spy x Family, pink hair, black hair cones)','Loid Forger (Spy x Family, blond hair)','Yor Forger (Spy x Family, long black hair)','Sailor Moon (blond odango twin-tails)','Sailor Mercury (short blue hair)','Sailor Mars (long black hair)'],
};
const BGS = {
 B1: ['snowy Christmas village at night, warm glowing windows, falling snow, big decorated pine tree, deep blue sky with stars','bright sunny winter day, snow-covered mountains and pines, sparkling snow, blue sky, red cabin, cheerful'],
 B2: ['cozy living room by a fireplace, decorated Christmas tree with lights, stockings, wrapped gifts, warm golden glow, bokeh','candy-cane and gingerbread wonderland, pastel pink and mint sky, giant lollipops, snow frosting, sweet and bright'],
 B3: ['northern lights aurora over a frozen lake and snowy pine forest, night, magical green and purple sky, stars','snowy pine forest at golden sunset, orange pink sky, soft snow, string lights on trees, warm and dreamy'],
 B4: ['Christmas market street at dusk, string lights, wooden stalls, snow falling, bokeh lights, warm and festive','Santa workshop sky scene, fluffy clouds, flying sleigh silhouette, crescent moon, bright night sky with snowflakes'],
};
const jobs = [];
for (const [k, list] of Object.entries(SPR)) jobs.push([k, () => { const n = list.length, cols = 3, rows = Math.ceil(n/cols);
 return `Use the image generation tool to generate ONE image: a ${cols}x${rows} grid sheet (${cols} columns, ${rows} rows, ${n} characters, reading order left-to-right then top-to-bottom) of chibi stickers. Match the art style, chibi proportions, line weight and pose of this reference: ${REF} (flying/swinging, RIGHT arm raised straight up with a clenched fist gripping, other arm out to the side, legs bent). Characters in order: ${list.map((d,i)=>`${i+1}) ${d}`).join('; ')}. EVERY character is ${X}. Each in the same pose: right fist raised high above the head, body hanging below, cute open-mouth smile, facing the viewer, full body not cropped, wide empty margins so none overlap or touch. Background: perfectly flat solid pure green #00FF00 everywhere, no shadows, no text, no grid lines. After generation copy the final PNG into the current working directory as sheet-${k}.png and print DONE.`; }]);
for (const [k, list] of Object.entries(BGS)) jobs.push([k, () => `Use the image generation tool to generate ONE image, portrait-ratio phone wallpapers laid side by side: 2 panels (left and right), each a tall vertical 9:16 scene, separated by a thin white gap. Panel 1: ${list[0]}. Panel 2: ${list[1]}. Painterly anime-style illustration, no characters, no text, no UI, empty center area. After generation copy the final PNG into the current working directory as sheet-${k}.png and print DONE.`]);
const only = process.argv.slice(2); const run = jobs.filter(([k]) => !only.length || only.includes(k));
let idx = 0; const worker = async () => { while (idx < run.length) { const [k, p] = run[idx++]; const out = path.join(root, `sheet-${k}.png`); if (fs.existsSync(out)) continue;
  await new Promise(res => { const c = execFile(CODEX, ['exec','--skip-git-repo-check','-m','gpt-6-luna','-'], { cwd: root, maxBuffer: 64*1024*1024, timeout: 900000 }, (e, so, se) => { console.log(k, fs.existsSync(out) ? 'OK' : 'FAIL ' + String(se).slice(-300)); res(); }); c.stdin.end(p()); }); } };
await Promise.all([worker(), worker(), worker(), worker()]); console.log('ALLDONE');
