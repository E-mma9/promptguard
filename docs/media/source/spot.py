import design as D
from design import *
from multiprocessing import Pool
D.defs=D.defs.replace('</defs>','''<linearGradient id="top" x1=".2" y1="0" x2=".7" y2="1"><stop stop-color="#FFF"/><stop offset=".6" stop-color="#F1F6FA"/><stop offset="1" stop-color="#D1DDE6"/></linearGradient>
<linearGradient id="side"><stop stop-color="#527184"/><stop offset=".035" stop-color="#C9DDE3"/><stop offset=".13" stop-color="#99B4BE"/><stop offset=".7" stop-color="#9AACBE"/><stop offset=".96" stop-color="#7891A3"/><stop offset="1" stop-color="#3C5367"/></linearGradient>
<linearGradient id="emerald"><stop stop-color="#075954"/><stop offset=".06" stop-color="#23918A"/><stop offset=".45" stop-color="#0C7973"/><stop offset=".9" stop-color="#075951"/><stop offset="1" stop-color="#053F42"/></linearGradient>
<linearGradient id="mint" x1=".1" y1="0" x2=".8" y2="1"><stop stop-color="#ABFBE9"/><stop offset=".55" stop-color="#5EEAD4"/><stop offset="1" stop-color="#21B8AB"/></linearGradient>
<linearGradient id="line"><stop stop-color="#5EEAD4" stop-opacity="0"/><stop offset=".38" stop-color="#5EEAD4"/><stop offset=".72" stop-color="#7DDDD8"/><stop offset="1" stop-color="#7DDDD8" stop-opacity="0"/></linearGradient></defs>''')
mobile='feed' in sys.argv
w,h=(1080,1350) if mobile else (1920,1080)
X=w/2;Y=h/2
def q(a,b):return b if mobile else a
def e(x,d=.45):
 u=min(1,max(0,x/d));return u*u*u*(10-15*u+6*u*u)
def pop(x,d=.6):return 1-(1-min(1,max(0,x/d)))**4
def cen(y,t,s,c=N):return mid(y,t,s,c,X)
def waves(t):
 a=''
 for j in range(34):
  u=j/33; y=Y+140+u*244
  amp=100*math.sin(t*1.35+u*3)
  a+=path(f'M-80 {y+amp} C{w*.36} {y-460+u*460-amp} {w*.59} {y+395-u*490+amp} {w+80} {y-205+amp}','none','url(#line)',1.55,.09+.16*math.sin(u*math.pi))
 return a
def key(label,b,v,down):
 a=''
 for i in range(20):
  a+=rect(-i*2,42-i*1.4,b+4*i,298+3*i,54+2*i,'#030B16',o=.043)
 a+=rect(0,39,b,277,49,'url(#emerald)' if v else 'url(#side)')
 a+=rect(0,down*36,b,268,50,'url(#mint)' if v else 'url(#top)','#B6FFF3' if v else W,3)
 a+=rect(10,down*36+10,b-20,247,43,'none',W,1.4,.53)
 a+=mid(182+36*down,label,133,'#063739' if v else N,b/2)
 return a
def intro(t):
 a=rect(0,0,w,h,0,'url(#deep)')+waves(t)
 a+=brand(X-164,q(87,146),50,True)
 a+=cen(q(340,440),'Wat plak je mee?',q(141,105),W)
 z=q(1,.95)+.042*e(t,2.1)
 d=e(t-1.18,.15)-e(t-1.69,.2);v=e(t-1.47,.12)-e(t-1.7,.18)
 obj=g(key('Ctrl',391,False,d),-413,35*(1-pop(t)))+mid(159,'+',93,'#B2D3D7',52)+g(key('V',290,True,v),122,58*(1-pop(t-.04)))
 a+=g(obj,X,q(468,567),z)
 a+=g(txt(X,q(945,1080),'Eén keer plakken in een AI-chat.',q(42,43),'#C5DADA',0,True),0,17*(1-pop(t-.2)),1,e(t-.2))
 return a
values=['Sanne de Vries','123456782','NL91 ABNA 0417 1643 00']
labels=['Naam','BSN','IBAN'];tokens=['[NAAM-1]','[BSN-1]','[IBAN-1]']
def macro(t):
 a=rect(0,0,w,h,0,'url(#light)')
 i=min(2,int(t));u=t-i
 a+=brand(X-164,q(86,145),50)
 a+=cen(Y-205,'En ineens staat er ook…',q(75,63))
 a+=cen(Y-56,['een naam','een BSN','een IBAN'][i],q(61,56),T)
 size=q([146,151,108],[107,120,71])[i];length=q([1100,970,1410],[832,764,934])[i]
 a+=rect(X-length/2,Y+17,length*pop(u,.37),q(200,165),32,'#FFEDCD')
 a+=g(cen(Y+q(163,132)-[0,0,q(12,13)][i],values[i],size),0,35*(1-pop(u,.34)))
 a+=rect(X-length/2+24,Y+q(195,163),(length-48)*pop(u-.05,.4),4,2,A)
 for j in range(3):a+=rect(X-128+89*j,Y+344,76,7,4,T if j<=i else '#BFD4D6')
 return a
def pointer():return path('M0 0 L6 60 L21 45 L35 72 L49 65 L35 39 L56 37 Z',N,W,4)
def panel(t):
 p=e(t-3.54,.34);bar=e(t-.58,.52);press=e(t-3.32,.16)-e(t-3.49,.18)
 a=shadow(0,0,1160,708,42)+rect(0,0,1160,708,42,W,L,2)
 a+=rect(3,3,1154,89,41,'#F1F5F8')+rect(3,55,1154,37,0,'#F1F5F8')
 for j in range(3):a+=rect(37+j*29,40,16,16,8,'#B6C2CC')
 a+=rect(249,19,662,55,27,W)+txt(580,58,'chatgpt.com',30,G,0,True)+mark(1063,22,47)
 a+=txt(52,176,'Bevestig de IBAN-wijziging per mail.',51,N,1)
 for j,(l,val,tok) in enumerate(zip(labels,values,tokens)):
  y=273+j*90;wid=[360,282,605][j];b=e(t-.1-.12*j,.34);r=e(t-3.51-.08*j,.28)
  a+=txt(54,y,l,42,G)
  a+=g(rect(225,y-54,wid*b,71,14,'#FFEFCE')+txt(241,y,val,48),o=1-r)
  a+=g(rect(225,y-54,[270,218,237][j],71,14,'#D6F8EE')+txt(241,y,tok,48,T,1),20*(1-r),0,1,r)
 banner=rect(36,523,1088,148,30,'#EBF8F5','#B7E2DA',2)+mark(60,560,71)+txt(149,588,'PromptGuard',39,T,1)+txt(149,631,'3 gegevens gevonden',32,G)
 btn=rect(-267,-49,534,98,22,T if press<.45 else '#075953')+mid(13,'Anonimiseer en verstuur',39,W,0)
 banner+=g(btn,825,597,1-.041*press)
 a+=g(banner,0,24*(1-bar),1,bar*(1-p))
 a+=g(path('M72 594 l16 17 31 -38','none',T,7)+txt(147,610,'Geanonimiseerd en verstuurd',43,T,1),o=p)
 m=e(t-1.73,1.44)
 a+=g(pointer(),1045-173*m,725-104*m,1-.15*press,e(t-1.65)*(1-e(t-3.55,.3)))
 return a
def demo(t):
 a=rect(0,0,w,h,0,'url(#light)')
 zoom=e(t-1.37,1.5)-e(t-3.55,.72)
 z=q(1.026,.851)*(1+q(.29,.048)*zoom)
 a+=g(panel(t),X-580*z-zoom*q(94,0),q(254,408)-zoom*q(185,54)+80*(1-pop(t,.65)),z)
 head=(1-e(t-1.41,.4))+e(t-3.98,.44)
 a+=g(cen(q(165,280),'PromptGuard herkent ze meteen.' if t<3.6 else 'Eén klik. Klaar.',q(85,58)),o=head)
 if mobile:a+=g(cen(1176,'Vóór je prompt vertrekt.' if t<3.6 else 'Lokaal in je browser.',53,T),o=head)+g(cen(280,'Eén klik om te anonimiseren.',66,T),o=e(t-1.82,.26)*(1-e(t-3.66,.3)))
 return a
def result(t):
 a=rect(0,0,w,h,0,'url(#light)')+cen(q(196,287),'Dit ontvangt de AI.',q(104,87))
 b=shadow(0,0,1210,487,49)+rect(0,0,1210,487,49,N)+txt(70,113,'Bevestig de IBAN-wijziging per mail.',57,W,1)
 for j in range(3):
  b+=g(txt(72,224+j*91,labels[j],50,'#CFDBE5')+txt(321,224+j*91,tokens[j],56,M,1),0,30*(1-pop(t-.1*j)),1,pop(t-.1*j))
 z=q(1,.8)
 a+=g(b,X-605*z,q(290,420)+58*(1-pop(t)),z)
 a+=g(mark(X-285,0,60)+txt(X-205,47,'Lokaal vervangen',48,T,1),0,q(870,967),1,e(t-.5))
 return a
def endcard(t):
 a=rect(0,0,w,h,0,'url(#deep)')+waves(t)
 y=q(187,258)
 a+=g(path(shape,'url(#mint)')+path(br,'none',N,7),X-72,y-72+42*(1-pop(t)),1.44,pop(t))
 a+=cen(y+181,'PromptGuard',q(84,78),W)
 for i,(l,c) in enumerate([('De vraag gaat door.',W),('De naam blijft hier.',M)]):
  a+=g(cen(y+q(398,422)+i*121,l,q(111,95),c),0,42*(1-pop(t-.18-i*.16)),1,pop(t-.18-i*.16))
 a+=g(txt(X,y+q(752,818),'100% lokaal in je browser.',q(45,48),'#D6E4EB',0,True),o=e(t-.84,.66))
 return a
def scene(t):
 if t<2:return intro(t)
 if t<5:return macro(t-2)
 if t<11:return demo(t-5)
 if t<15:return result(t-11)
 return endcard(t-15)
def frame(i):
 t=i/30;a=scene(t)
 for cut in (2,15):
  if cut-.26<t<cut+.27:
   x=w*(e(t-cut+.26,.52)*2-1)
   a+=rect(x-1,0,w+2,h,0,M)
 return render(svg(w,h,a),w,h)
def export(i):return frame(i).tobytes()
if __name__=='__main__':
 if 'test' in sys.argv:
  for i,t in enumerate([.9,2.6,4.6,6.2,8.2,10,12,17]):
   im=frame(t*30);im.thumbnail((480,400));im.save(q('w','m')+str(i)+'.png')
 else:
  with Pool(5) as pool:
   for b in pool.imap(export,range(600)):sys.stdout.buffer.write(b)
