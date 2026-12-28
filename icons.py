from PIL import Image, ImageDraw
import glob,os
def cube(s,bg=True,scale=1.0):
    im=Image.new('RGBA',(1024,1024),(13,16,32,255) if bg else (0,0,0,0)); d=ImageDraw.Draw(im)
    c=512;r=300*scale
    t=[(c,c-r),(c+r*.87,c-r*.5),(c,c),(c-r*.87,c-r*.5)]
    l=[(c-r*.87,c-r*.5),(c,c),(c,c+r),(c-r*.87,c+r*.5)]
    rr=[(c,c),(c+r*.87,c-r*.5),(c+r*.87,c+r*.5),(c,c+r)]
    d.polygon(t,fill=(255,194,51));d.polygon(l,fill=(255,61,129));d.polygon(rr,fill=(76,201,255))
    return im.resize((s,s),Image.LANCZOS)
for f in glob.glob('android/app/src/main/res/mipmap-*dpi/*.png'):
    s=Image.open(f).width
    cube(s,'foreground' not in f,.72 if 'foreground' in f else 1.0).save(f)
p='android/app/src/main/res/values/ic_launcher_background.xml'
x=open(p).read().replace('#FFFFFF','#0D1020');open(p,'w').write(x)
for f in glob.glob('android/app/src/main/res/drawable*/splash.png'):
    w,h=Image.open(f).size;im=Image.new('RGB',(w,h),(13,16,32));q=cube(min(w,h)//2,False);im.paste(q,((w-q.width)//2,(h-q.height)//2),q);im.save(f)
os.makedirs('store',exist_ok=True);cube(512).convert('RGB').save('store/icon-512.png')
