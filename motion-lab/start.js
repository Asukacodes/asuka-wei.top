const $=id=>document.getElementById(id);
const info=$('status'),picker=$('file'),open=$('open');
open.onclick=()=>picker.click();
let busy=false;
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');
export async function readLibrary(file,expected){
 if(file.size!==expected.size)throw Error('请选择与当前版本配套的 .motionlab 文件。');
 const head=await file.slice(0,12).arrayBuffer(),length=new DataView(head).getUint32(8,true);
 if(new TextDecoder().decode(head.slice(0,8))!=='MLAB0001'||length>4e6)throw Error('文件格式无法识别。');
 const data=await file.slice(12,12+length).arrayBuffer();
 if(await hex(data)!==expected.index)throw Error('资源目录与当前版本不匹配。');
 const table=JSON.parse(new TextDecoder().decode(data));
 const read=path=>{
  if(!Object.hasOwn(table,path))throw Error('文件缺失 '+path);
  const [offset,n]=table[path],start=12+length+offset;
  return file.slice(start,start+n);
 };
 const code=await read('engine').arrayBuffer();
 if(await hex(code)!==expected.engine)throw Error('本地播放器版本验证失败。');
 return {read,code};
}
const progress=$('progress'), resources=$('resources');
const local=new URLSearchParams(location.search).has('local');
$('local').hidden=local;
$('online').hidden=!local;
async function demo(){
 const expected=await fetch("/motion-lab/demo.json").then(r=>r.json());
 const parts=[];
 let done=0;
 const bytes=expected.chunks.reduce((t,[,n])=>t+n,0);
 for(const [path,n] of expected.chunks){
  const response=await fetch('/motion-lab/'+path);
  if(!response.ok)throw Error("演示加载失败，请稍后重试。");
  const compressed=await response.blob();
  if(compressed.size!==n)throw Error("演示文件不完整，请重试。");
  parts.push(await new Response(compressed.stream().pipeThrough(new DecompressionStream('gzip'))).blob());
  done+=n;progress.value=Math.round(100*done/bytes); info.textContent='正在加载动作库 '+progress.value+'%';
 }
 return [new Blob(parts),expected];
}

async function load(file){
 if(!file||busy)return;
 busy=true;open.disabled=true;info.textContent=file===true?'正在载入在线演示…':'正在校验本地动作库…';
 try{
  const [[library,expected],html]=await Promise.all([file===true?demo():fetch('/motion-lab/fingerprint.json').then(r=>r.json()).then(meta=>[file,meta]),fetch('/motion-lab/workspace.html').then(r=>r.text())]);
  const {read,code}=await readLibrary(library,expected);
  const body=new DOMParser().parseFromString(html,'text/html').querySelector('template');
  if(!body)throw Error('工作区加载失败，请刷新重试。');
  const src=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  window.motionLibrary={read};
  const workspace=document.importNode(body.content,true);
  resources.open=false;
  workspace.querySelector('#library h3').after(resources);
  document.body.replaceChildren(workspace);
  try{await import(src)}finally{URL.revokeObjectURL(src)}
 }catch(e){
  progress.hidden=true;
  info.textContent='加载失败。'+e.message;
  $('online').hidden=false;
  $('online').textContent='重新加载在线动作库';
  if(!info.isConnected){
   resources.open=true;
   const boot=document.createElement('div');
   boot.id='boot'; boot.append(info,resources);
   document.body.replaceChildren(boot);
  }
 }finally{busy=false;open.disabled=false;picker.value=''}
}
picker.onchange=()=>load(picker.files[0]);
if(local){
 progress.hidden=true;open.hidden=false;
 info.textContent='解压完整动作库，选择或拖入 .motionlab 文件。文件仅在本机读取。';
 $('boot').ondragover=e=>e.preventDefault();
 $('boot').ondrop=e=>{e.preventDefault();load(e.dataTransfer.files[0])};
}else load(true);
