import tempfile
import unittest
from pathlib import Path

import studio as s


class StudioTest(unittest.TestCase):
    def test_scene_direction(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)/"scenes"
            folder.mkdir()
            s.Image.new("RGB",(40,40),"blue").save(folder/"plate.png")
            s.run("-f","lavfi","-i","color=red:size=320x180:rate=30:duration=1",folder/"clip.mp4")
            p = s.plan("com.ovelo.app","family","9:16")
            p.update(evidence="Synthetic test",endSeconds=.6)
            p["shots"] = [dict(source="clip.mp4",start=0,seconds=.8,caption="",background=bg,
                               anchorY=y,style=style) for bg,y,style in [
                ({"image":"plate.png"},0,"cinema"),("blur",.5,"plain"),("#00ff00",1,"headline")]]
            s.write(folder/"test.json",p)
            s.render(folder/"test.json",folder,False)
            pixels = s.subprocess.check_output(["ffmpeg","-v","error","-i",str(folder/"scenes-test-cut.mp4"),
                "-vf","select=eq(n\\,16)+eq(n\\,40)+eq(n\\,64),scale=10:20","-fps_mode","passthrough","-pix_fmt","rgb24","-f","rawvideo","-"])
            self.assertEqual(len(pixels),10*60*3)
            im = s.Image.frombytes("RGB",(10,60),pixels)
            self.assertGreater(im.getpixel((5,17))[2],200)
            self.assertGreater(im.getpixel((5,1))[0],200)
            self.assertGreater(im.getpixel((5,21))[0],90)
            self.assertGreater(im.getpixel((5,41))[1],200)
            self.assertGreater(im.getpixel((5,57))[0],200)

    def test_registry(self):
        self.assertEqual(54, len(s.APPS))
        used = set()
        for app in s.APPS.values():
            recipes = [k for k,r in s.RECIPES.items() if r["category"]==app["category"]]
            self.assertTrue(recipes, app)
            for key in recipes:
                used.add(key)
                p = s.plan(app["id"],key,"9:16")
                self.assertTrue(all(shot["caption"] for shot in p["shots"]))
        self.assertEqual(used,set(s.RECIPES))
        with self.assertRaises(ValueError):
            s.plan("com.ovelo.app","reveal","9:16")

    def test_media(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)/"qa"
            folder.mkdir()
            board = folder/"out"
            s.run("-f","lavfi","-i","testsrc2=size=320x180:rate=24:duration=3",
                  "-f","lavfi","-i","sine=d=3",folder/"source.mp4")
            s.run("-f","lavfi","-i","color=red:size=180x320:duration=2",folder/"silent.mp4")
            for ratio,style in zip(s.SIZES,s.STYLES,strict=True):
                p = s.plan("com.ovelo.app","family",ratio)
                p.update(evidence="Synthetic QA only",endSeconds=.8,music="source.mp4",style=style)
                p["shots"] = [
                    dict(source="source.mp4",start=.5,seconds=.8,caption="Kiểm tra"),
                    dict(source="silent.mp4",start=.2,seconds=1,caption="")
                ]
                path = folder/(ratio.replace(":","-")+".json")
                s.write(path,p)
                s.render(path,board,False)
                with self.assertRaises(FileExistsError):
                    s.render(path,board,False)
            p["shots"][0]["start"] = 100
            s.write(folder/"bad.json",p)
            with self.assertRaisesRegex(ValueError,"outside source"):
                s.render(folder/"bad.json",board,False)


if __name__=="__main__":
    unittest.main()
