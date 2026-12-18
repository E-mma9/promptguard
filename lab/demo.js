const examples=['Controleer deze salarisgegevens.\nNaam: Sanne de Vries\nBSN: 123456782\nIBAN: NL91 ABNA 0417 1643 00','Schrijf een betaalherinnering.\nNaam: Tim Jansen\nIBAN: NL91 ABNA 0417 1643 00','Maak een uitnodiging voor een gesprek.\nNaam: Eva Bakker\nE-mail: eva@example.com']
const $=s=>document.querySelector(s), tabs=[...document.querySelectorAll('.tabs button')]
const draft=$('#draft'),copy=$('#copy'),report=$('#report'),toggle=$('#toggle')
const detector=PromptGuardDetector,pseudo=PromptGuardPseudonym
let index=0,preview=false,scanId=0
function sync(){copy.scrollTop=draft.scrollTop}
function render(){
 const raw=draft.value
 const {matches,total}=detector.scan(raw)
 const spans=preview?[...raw.matchAll(/\[[A-Z]+-\d+\]/g)].map(m=>({start:m.index,end:m.index+m[0].length})):matches.slice().sort((a,b)=>a.start-b.start)
 copy.replaceChildren()
 copy.classList.toggle('done',preview)
 let pos=0
 for(const {start,end} of spans){
 if(start<pos)continue
 const mark=document.createElement('mark')
 mark.textContent=raw.slice(start,end)
 copy.append(raw.slice(pos,start),mark)
 pos=end
 }
 copy.append(raw.slice(pos)+'\n')
 sync()
 draft.readOnly=preview
 $('#count').textContent=preview?(total?'Controleer resterende meldingen':'Voorbeeld na controle'):total===1?'1 melding':total+' meldingen'
 toggle.textContent=preview?'Opnieuw proberen':total?'Anonimiseer en verstuur':'Toon voorbeeld'
 toggle.disabled=!raw.trim()
 $('#send').disabled=preview||toggle.disabled
 tabs.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
}
function choose(i){
 index=i;preview=false;scanId++
 draft.value=examples[i]||''
 report.textContent=''
 draft.scrollTop=0
 render()
 if(i===3)draft.focus()
}
function submit(){
 if(preview||!draft.value.trim())return
 const raw=draft.value
 const result=pseudo.apply(raw,detector.scan(raw).matches,pseudo.emptyStore())
 draft.value=result.text
 draft.scrollTop=0
 preview=true
 render()
}
tabs.forEach((b,i)=>b.onclick=()=>choose(i))
draft.oninput=render
draft.onscroll=sync
draft.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();submit()}}
$('#send').onclick=submit
toggle.onclick=()=>preview?choose(index):submit()
$('#clear').onclick=()=>choose(3)
$('#plus').onclick=()=>$('#file').click()
$('#file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 const id=++scanId
 e.target.value=''
 report.textContent='Bestand lokaal controleren…'
 try{
 const r=await PromptGuardExtract.extractFile(file)
 if(id!==scanId)return
 if(!r.extracted||!r.text.trim())throw Error()
 const result=detector.scan(r.text)
 const labels=Object.entries(result.counts).map(([k,n])=>n+'× '+detector.labelFor(k))
 report.textContent='Bestand · '+(labels.join(', ')||'Geen treffers in leesbare tekst')+'. Alleen de eerste 80.000 leesbare tekens zijn gecontroleerd. Bestand blijft ongewijzigd.'
 }catch{if(id===scanId)report.textContent='Controle niet gelukt. Kies een leesbaar testbestand van maximaal 8 MB (PDF, DOCX, XLSX, CSV of TXT).'}
}
const scenario=Number(new URLSearchParams(location.search).get("case"))
choose([1,2].includes(scenario)?scenario:0)
