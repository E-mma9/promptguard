import os
import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter,sosfilt
sr=48000
rng=np.random.default_rng(16)
mix=np.zeros((sr*20,2))
def put(t,v,pan=0):
 i=round(t*sr);v=v[:len(mix)-i]
 mix[i:i+len(v)]+=v[:,None]*np.sqrt([1-pan,1+pan])
def tone(t,f,a,d,attack=.006,pan=0):
 x=np.arange(int(sr*d*6))/sr
 v=sum(k*np.sin(2*np.pi*x*f*n) for n,k in [(1,1),(2,.19),(3,.044)])
 put(t,v*a*np.exp(-x/d)*(1-np.exp(-x/attack)),pan)
def tap(t,a,f):
 x=np.arange(3600)/sr
 noise=sosfilt(butter(2,[900,5100],fs=sr,btype='band',output='sos'),rng.normal(size=len(x)))
 put(t,a*(noise*.64+np.sin(2*np.pi*x*f)*.5)*np.exp(-x/.008),rng.uniform(-.25,.25))
 tone(t+.009,f*.32,a*.5,.014,.001)
def pulse(t):
 x=np.arange(17280)/sr
 put(t,.19*np.sin(2*np.pi*(54*x+2.6*(1-np.exp(-x/.028))))*np.exp(-x/.093))
def air(t):
 x=np.arange(24000)/sr
 v=sosfilt(butter(2,[280,2400],fs=sr,btype='band',output='sos'),rng.normal(size=len(x)))
 put(t-.31,v*.055*np.sin(x*2*np.pi)**3)
def pluck(t,f,v):
 tone(t,f,v,.185,.002,-.22)
 tone(t+.007,f*2.002,v*.16,.079,.003,.5)
 tone(t+.375,f,v*.22,.24,.007,.65)
for k,chord in enumerate([[49,73,78,83],[45,73,76,80],[42,68,73,76],[40,68,71,78],[47,71,74,78],[49,73,78,83],[45,73,76,80],[47,71,74,78],[42,68,73,76],[49,73,78,83]]):
 start=k*2
 hz=lambda n:440*2**((n-69)/12)
 for j,n in enumerate(chord):
  for sign in [-1,1]:tone(start,hz(n-12)+sign*.44,.027,1.05,.14,sign*.67)
 tone(start,hz(chord[0]),.116,.49,.018)
 if k<8:
  pulse(start)
  for b in ([1.25] if k in [0,4,7] else [.75,1,1.75]):
   tone(start+b,hz(chord[0]),.068,.17)
  if k in [1,2,3,5,6]:
   pulse(start+1)
   for b in [.5,1.5]:tap(start+b,.058,1490)
  for b,j in [(0,1),(.75,2),(1.5,3)]:
   if k==4 and b<1:continue
   pluck(start+b,hz(chord[j]),.052)
for t in [2,5,11,15]:air(t)
for t,f in [(1.26,590),(1.56,774),(1.78,1010),(8.44,1250)]:
 tap(t,.26,f);tap(t+.041,.09,f*1.72)
for j,f in enumerate([554,659,740]):
 tap(2+j,.12,1140);pluck(2+j,f,.101)
 pluck(5.15+.12*j,f,.056)
for t in [8.52,15.1]:
 for i,f in enumerate([554.37,830.61,1108.73,1244.5]):
  tone(t+i*.091,f,.112-i*.015,.61,.006,(i-1.5)*.24)
  tone(t+.28+i*.091,f,.025,.75,.03)
for i,f in enumerate([554.37,466.16,415.3,277.18]):pluck(16.5+i*.5,f,.066)
mix[-sr*2:]*=np.linspace(1,0,sr*2)[:,None]
write(os.path.join(os.path.dirname(os.path.abspath(__file__)),'Score.wav'),sr,(mix/np.max(abs(mix))*25500).astype('int16'))
