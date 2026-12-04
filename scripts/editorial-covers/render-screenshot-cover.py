"""Compose the approved screenshot-based cover without generated imagery."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont
from io import BytesIO
root=Path(__file__).resolve().parents[2]
source=root/'scripts/editorial-covers/photos/studystream-alternatives-ui.jpg'
canvas=Image.new('RGB',(1200,630),'#F3F1F1')
d=ImageDraw.Draw(canvas)
def inter(weight, size):
    face=TTFont(root/f'public/fonts/Inter-{weight}.woff2')
    face.flavor=None
    data=BytesIO()
    face.save(data)
    data.seek(0)
    return ImageFont.truetype(data,size)
font=inter('Bold',60)
small=inter('Regular',18)
brand=inter('ExtraBold',24)
d.text((48,30),'ONLINE STUDY ROOMS',font=small,fill='#5286F6')
d.text((1152-d.textlength('MySession',font=brand),30),'MySession',font=brand,fill='#2F2F2F')
d.text((44,70),'StudyStream alternatives',font=font,fill='#2F2F2F')
# Crop only public room cards, keeping personal profiles and scheduled events out.
shot=Image.open(source).convert('RGB').crop((62,185,1310,675))
shot=shot.resize((1104,434),Image.Resampling.LANCZOS)
mask=Image.new('L',shot.size,0);ImageDraw.Draw(mask).rounded_rectangle((0,0,1103,433),radius=20,fill=255)
canvas.paste(shot,(48,166),mask)
canvas.save(root/'public/blog/editorial/studystream-alternatives-cover.jpg',quality=92,optimize=True)
