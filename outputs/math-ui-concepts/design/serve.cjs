const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const allowed = new Set([".html", ".jpg", ".png", ".md", ".txt", ".json"]);
const mime = {".html":"text/html; charset=utf-8",".jpg":"image/jpeg",".png":"image/png",".md":"text/plain; charset=utf-8",".txt":"text/plain; charset=utf-8",".json":"application/json"};
const server = http.createServer((req,res)=>{
  try {
    const parsed = new URL(req.url,"http://localhost");
    const relative = decodeURIComponent(parsed.pathname).replace(/^\/+/,"") || "index.html";
    const target = path.resolve(root,relative);
    if (!target.startsWith(root+path.sep) || !allowed.has(path.extname(target)) || !fs.statSync(target).isFile()) {
      res.writeHead(404);res.end("Not found");return;
    }
    res.writeHead(200,{"Content-Type":mime[path.extname(target)],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
    fs.createReadStream(target).pipe(res);
  } catch {res.writeHead(404);res.end("Not found")}
});
server.listen(0,"127.0.0.1",()=>{
  const info={pid:process.pid,url:`http://127.0.0.1:${server.address().port}/index.html`,root};
  fs.writeFileSync(path.join(__dirname,"preview-server.json"),JSON.stringify(info,null,2));
  console.log(info.url);
});
