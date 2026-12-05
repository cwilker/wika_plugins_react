/** Public, unauthenticated discussion reads. Never sends wallet tokens or upload signatures. */
export type PublicComment={id:string;author:string;parentId:string|null;revision:string;publishedAt:string;status:'active'|'deleted'|'unavailable';text?:string;type?:string|null;quote?:unknown};
export type DiscussionPage={enabled:boolean;canPublish?:boolean;comments:PublicComment[];nextCursor:string|null};
export function createDiscussionReader(options:{serviceUrl:string;genesisHash:string;fetch?:typeof fetch}){
 const base=new URL(options.serviceUrl);
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error('The comment service must use HTTPS or localhost.');
 if(base.username||base.password||base.search||base.hash)throw Error('Use a comment service base URL without credentials or query.');
 const request=options.fetch??globalThis.fetch;
 async function read(path:string,signal?:AbortSignal){
  const response=await request(new URL(path,base.origin),{credentials:'omit',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('The comment service is unavailable ('+response.status+').');
  // Stream and bound the bytes, including responses without Content-Length.
  if(Number(response.headers.get('content-length'))>600000)throw Error('Discussion response is too large.');
  const reader=response.body?.getReader();if(!reader)throw Error('Empty discussion response.');
  let size=0,text='';const decoder=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>600000)throw Error('Discussion response is too large.');text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
  return JSON.parse(text);
 }
 return {async discussion(input:{url:string;after?:string;sort?:'oldest'|'newest'|'active'|'discussed';period?:'day'|'week'|'month'|'year'|'all';signal?:AbortSignal}):Promise<DiscussionPage>{
  const config=await read('/api/wika-config',input.signal);
  if(config.genesisHash!==options.genesisHash)throw Error('The comment service belongs to a different network.');
  const query=new URLSearchParams({url:input.url,sort:input.sort??'oldest',period:input.period??'all'});if(input.after){if(input.after.length>2048)throw Error('Invalid discussion cursor.');query.set('after',input.after);}
  const result=await read('/api/discussion?'+query,input.signal);
  if(typeof result.enabled!=='boolean'||!Array.isArray(result.comments)||result.comments.length>20||(result.nextCursor!==null&&typeof result.nextCursor!=='string'))throw Error('Invalid discussion response.');
  for(const item of result.comments)if(typeof item.id!=='string'||typeof item.author!=='string'||item.author.length>66||typeof item.revision!=='string'||!['active','deleted','unavailable'].includes(item.status)||(item.text!==undefined&&(typeof item.text!=='string'||item.text.length>4096)))throw Error('Invalid comment response.');
  return result;
 }};
}
