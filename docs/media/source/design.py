import ctypes as c, math, sys, os
from PIL import Image
from html import escape
P,I,S=c.c_void_p,c.c_int,c.c_char_p
def bind(lib,name,result,*args):
 f=getattr(c.CDLL(lib),name);f.restype=result;f.argtypes=args;return f
def ca(n,*a):return bind('libcairo.so.2','cairo_'+n,*a)
new=bind('librsvg-2.so.2','rsvg_handle_new_from_data',P,S,c.c_size_t,P)
draw=bind('librsvg-2.so.2','rsvg_handle_render_cairo',I,P,P)
free=bind('libgobject-2.0.so.0','g_object_unref',None,P)
surf=ca('image_surface_create_for_data',P,P,I,I,I,I)
create=ca('create',P,P);destroy=ca('destroy',None,P);end=ca('surface_destroy',None,P)
def render(svg,w,h):
 b=svg.encode(); r=new(b,len(b),None);assert r
 buf=c.create_string_buffer(w*h*4);s=surf(buf,0,w,h,w*4);cr=create(s);assert draw(r,cr)
 destroy(cr);end(s);free(r)
 return Image.frombuffer('RGB',(w,h),buf.raw,'raw','BGRX',0,1)
N='#0F172A';T='#0F766E';M='#5EEAD4';W='#FFFFFF';G='#526277';L='#DFE6EB';A='#D97706';B='#F8F9FB'
defs='''<defs>
<linearGradient id="jade" x2=".8" y2="1"><stop stop-color="#22B8A4"/><stop offset=".62" stop-color="#0F766E"/><stop offset="1" stop-color="#085054"/></linearGradient>
<radialGradient id="light" cx=".62" cy=".87" r=".75"><stop stop-color="#C3E8E1"/><stop offset="1" stop-color="#F8F9FB"/></radialGradient>
<radialGradient id="deep" cx=".52" cy=".72" r=".6"><stop stop-color="#114E54"/><stop offset="1" stop-color="#0F172A"/></radialGradient>
<linearGradient id="glass" x2=".7" y2="1"><stop stop-color="#ACFFF0"/><stop offset=".45" stop-color="#36C9B6"/><stop offset="1" stop-color="#0B595B"/></linearGradient>
</defs>'''
def svg(w,h,a,k=1):return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w*k}" height="{h*k}" viewBox="0 0 {w} {h}">{defs}{a}</svg>'
def g(a,x=0,y=0,z=1,o=1):return f'<g transform="translate({x} {y}) scale({z})" opacity="{o}">{a}</g>'
def rect(x,y,w,h,r=0,f=W,s='none',b=1,o=1):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{f}" stroke="{s}" stroke-width="{b}" opacity="{o}"/>'
def path(d,f='none',s='none',b=1,o=1):return f'<path d="{d}" fill="{f}" stroke="{s}" stroke-width="{b}" stroke-linejoin="round" stroke-linecap="round" opacity="{o}"/>'
def txt(x,y,t,size,col=N,b=0,center=False,ls=None):
 if ls==None:ls=-size*(.044 if b else .018)
 return f'<text x="{x}" y="{y}" font-family="Inter" font-size="{size}" letter-spacing="{ls}" font-weight="{700 if b else 400}" text-anchor="{"middle" if center else "start"}" fill="{col}">{escape(t)}</text>'
def mid(y,t,size,col=N,x=960):return txt(x,y,t,size,col,1,True)
shape='M50 2 L92 17 Q96 18 96 23 V48 Q96 81 50 102 Q4 81 4 48 V23 Q4 18 8 17 Z'
br='M40 32 H30 V68 H40 M60 32 H70 V68 H60'
def mark(x,y,s,dark=False):
 return g(path(shape,M if dark else 'url(#jade)')+path(br,N if dark else W,'none',0,0)+path(br,'none',N if dark else W,7),x,y,s/100)
def brand(x,y,s,d=False):return mark(x,y,s,d)+txt(x+s*1.24,y+s*.81,'PromptGuard',s*.83,W if d else N,1)
def shadow(x,y,w,h,r):
 return ''.join(rect(x-i,y+16-i*.55,w+2*i,h+2*i,r+i,'#16394D',o=.006) for i in range(1,55,2))
