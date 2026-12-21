"""Smoke tests for art direction, without a video download."""
from pathlib import Path
from tempfile import TemporaryDirectory
from PIL import Image, ImageDraw
import numpy as np
import art, direction, layout, score

def main():
    scene=Image.new('RGB',(640,420),(18,72,160))
    ImageDraw.Draw(scene).rectangle((100,80,350,290),fill=(30,170,220))
    palette=art.palette({'accent':'auto'},[scene])
    assert palette[0][2]>palette[0][0], palette
    icon=Image.new('RGB',(128,128),(35,170,220))
    plan=dict(game='TEST GAME',app='Test App',notice='',field=[0,0,640,420],
              cuts=[dict(left=None)],hits=[24],hook=['PICK A','MOVE'],
              challenge=['NEXT','TURN'],combo='')
    signatures=set()
    for style in direction.STYLES:
        p=dict(plan,style=style)
        view=layout.Layout(p,icon,None,True)
        signatures.add(view.compose(scene,{'left':None},24).tobytes())
        assert view.end(74).size==(1080,1920)
    assert len(signatures)==len(direction.STYLES)
    with TemporaryDirectory() as tmp:
        for music in direction.MUSIC:
            score.score(dict(music=music,cuts=[],combo='',hits=[],audio_gain=0),[],
                        Path(tmp)/(music+'.wav'))
    print('Direction and music smoke tests passed')

if __name__=='__main__':main()
