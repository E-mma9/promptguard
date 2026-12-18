import os
import spot as s
from spot import *
here=os.path.dirname(os.path.abspath(__file__))
visuals=os.path.normpath(os.path.join(here,'..','visuals'))
def poster(n,width,height,a,k=2):
 data=svg(width,height,a,k)
 base=os.path.join(visuals,n)
 open(base+'.svg','w').write(data)
 im=render(data,width*k,height*k)
 im.save(base+'.png')
 if 'Hero' in n:im.save(base+'.webp',lossless=True)
 im.thumbnail((455,400));im.save(os.path.join(here,'small'+n+'.png'))
s.mobile=True;s.w=1080;s.h=1350;s.X=540;s.Y=675
poster('PG-Cover',1080,1350,intro(1),1)
a=rect(0,0,1080,1080,0,'url(#deep)')+waves(.9)+brand(359,78,56,True)
a+=cen(318,'Wat plak je mee?',105,W)
a+=g(key('Ctrl',391,False,0),128,438)+mid(603,'+',94,M,590)+g(key('V',290,True,0),662,438)
a+=cen(934,'Eén keer plakken in een AI-chat.',51,'#CCE8E5')
poster('PG-Plakken',1080,1080,a)
a=rect(0,0,1200,628,0,'url(#light)')+brand(67,58,50)
a+=txt(65,218,'De vraag gaat door.',77,N,1)+txt(65,307,'De naam blijft hier.',77,T,1)
a+=shadow(65,390,1070,141,32)+rect(65,390,1070,141,32,W)+rect(104,418,425,85,18,'#FFEFCE')+mid(477,'Sanne de Vries',49,N,317)
a+=path('M577 461 h95 m-19 -18 19 18 -19 18','none',T,5)+rect(727,418,363,85,18,'#D6F8EE')+mid(477,'[NAAM-1]',49,T,908)
poster('PG-Naam',1200,628,a)
a=rect(0,0,1080,1080,0,'url(#light)')+brand(66,56,52)+txt(64,238,'Eén klik vóór je',85,N,1)+txt(64,332,'prompt vertrekt.',85,T,1)+g(panel(1.3),67,422,.815)
poster('PG-Klik',1080,1080,a)
a=rect(0,0,1350,1000,0,'url(#light)')+g(panel(1.3),95,68)+rect(95,810,1160,139,36,N)+txt(147,893,'De AI ziet',37,W,1)+txt(413,894,'[NAAM-1]    [BSN-1]    [IBAN-1]',46,M,1)
poster('PG-Hero',1350,1000,a)
