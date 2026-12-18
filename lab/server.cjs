const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const types={'html':'text/html; charset=utf-8','svg':'image/svg+xml','css':'text/css','js':'application/javascript'}
const files=new Map(fs.readdirSync(__dirname).filter(n=>Object.hasOwn(types,n.split('.').pop())).map(n=>['/'+n,fs.readFileSync(path.join(__dirname,n))]))
http.createServer((req,res)=>{
 const url=req.url.split('?')[0]
 const key=url==='/'?'/index.html':url
 res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
 res.setHeader('X-Robots-Tag','noindex, nofollow')
 res.setHeader('Referrer-Policy','no-referrer')
 if(!files.has(key)||!['GET','HEAD'].includes(req.method)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',types[key.split('.').pop()])
 res.end(files.get(key))
}).listen(process.env.PORT||8080)
