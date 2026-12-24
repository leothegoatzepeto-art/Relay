/* Reads a page's title, description and picture for link previews.
   Only public internet addresses are allowed, so nobody can use it to probe your host's network. */
const http=require('http'),https=require('https'),dns=require('dns'),net=require('net');
const block=new net.BlockList();
for(const[a,p]of[['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',3]])block.addSubnet(a,p,'ipv4');
/* IPv6: only ordinary global addresses (2000::/3), minus tunnels that can wrap private IPv4 */
const global6=new net.BlockList();global6.addSubnet('2000::',3,'ipv6');
block.addSubnet('2001::',32,'ipv6');block.addSubnet('2002::',16,'ipv6');
const local=!!process.env.ALLOW_LOCAL; /* for testing only */
const publicIp=ip=>local||(net.isIP(ip)===4?!block.check(ip,'ipv4'):global6.check(ip,'ipv6')&&!block.check(ip,'ipv6'));
function lookup(host,opts,cb){
 dns.lookup(host,{...opts,all:true},(err,list)=>{
  if(err)return cb(err);
  if(!list.length||!list.every(a=>publicIp(a.address)))return cb(new Error('private address'));
  if(opts.all)cb(null,list);else cb(null,list[0].address,list[0].family)})}
function get(url,hops=0){
 return new Promise((done,fail)=>{
  let u;try{u=new URL(url)}catch(e){return fail(e)}
  const host=u.hostname.replace(/^\[|\]$/g,'');
  if(!/^https?:$/.test(u.protocol)||u.username||(!local&&u.port)||(net.isIP(host)&&!publicIp(host)))return fail(new Error('not allowed'));
  const req=(u.protocol==='https:'?https:http).get(u,{lookup,headers:{'user-agent':'Mozilla/5.0 (compatible; RelayBot/1.0; +link preview)',accept:'text/html','accept-language':'en'}},res=>{
   if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){res.destroy();if(hops>=3)return fail(new Error('redirects'));
    let next;try{next=new URL(res.headers.location,u).href}catch(e){return fail(e)}return done(get(next,hops+1))}
   if(res.statusCode!==200||!/text\/html/i.test(res.headers['content-type']||'')){res.destroy();return fail(new Error('not a page'))}
   let body='';res.setEncoding('utf8');
   const end=()=>done({url:u.href,body});
   res.on('data',d=>{body+=d;if(body.length>600000){res.destroy();end()}});res.on('end',end);res.on('error',fail)});
  const t=setTimeout(()=>req.destroy(new Error('timeout')),6000);
  req.on('close',()=>clearTimeout(t));req.on('error',fail)})}
const NAMED={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
const decode=s=>s.replace(/&(#x?[0-9a-f]+|\w+);/gi,(all,e)=>{if(e[0]!=='#')return NAMED[e.toLowerCase()]||all;const n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):+e.slice(1);return n<0x110000?String.fromCodePoint(n):all});
function meta(html,names){
 const tags=html.match(/<meta\b[^>]{0,2000}>/gi)||[];
 for(const name of names)for(const tag of tags){
  const attr=k=>{const m=tag.match(new RegExp('\\b'+k+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')','i'));return m?m[1]??m[2]:''};
  if((attr('property')||attr('name')).toLowerCase()===name&&attr('content'))return decode(attr('content'))}
 return ''}
module.exports=async function unfurl(url){
 const{url:final,body}=await get(url);
 const title=(meta(body,['og:title','twitter:title'])||decode(body.match(/<title[^>]*>([^<]{0,300})/i)?.[1]||'')).trim().slice(0,200);
 if(!title)return null;
 let image=meta(body,['og:image','og:image:url','twitter:image']);
 try{image=image?new URL(image,final).href:''}catch{image=''}
 return{url,title,desc:meta(body,['og:description','twitter:description','description']).slice(0,300),site:meta(body,['og:site_name']).slice(0,60)||new URL(final).hostname,image:/^https?:/.test(image)&&image.length<1000?image:''}};
