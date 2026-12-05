/** Lightweight website entry point: no React, chain connection, or account discovery on import. */
import type {WebsiteIntent,WebsiteAction,WebsiteOperation,WebsiteCapabilities,WebsiteErrorCode,WebsiteState} from '../../../../packages/shared/src/website-types';
export type {WebsiteIntent,WebsiteAction,WebsiteOperation,WebsiteCapabilities,WebsiteErrorCode,WebsiteState};
export type BrowserProvider={getWebsiteCapabilities:()=>Promise<WebsiteCapabilities>;websiteRequest:(intent:WebsiteIntent)=>Promise<WebsiteOperation>;websiteOperation:(id:string)=>Promise<WebsiteOperation>;websiteLikes?:(input:{genesisHash:string;urls:string[]})=>Promise<{address:string;genesisHash:string;liked:string[]}>;websiteConnect:(options:{appName:string;genesisHash:string;permissions:('accounts'|'personalLikes')[]})=>Promise<{accounts:{address:string;name?:string}[]}>};
export class WikaWebsiteError extends Error {
 constructor(public code:WebsiteErrorCode,message:string,public submission:'not-accepted'|'may-have-occurred'='not-accepted',public intent?:WebsiteIntent){super(message);this.name='WikaWebsiteError';}
}
export type WikaBrowserOptions={appName:string;genesisHash:string;getProvider?:()=>BrowserProvider|undefined};
export function createWikaBrowser(options:WikaBrowserOptions){
 if(!options.appName.trim()||options.appName.length>100||!/^0x[0-9a-f]{64}$/.test(options.genesisHash))throw new WikaWebsiteError('INVALID_REQUEST','Supply an app name and network genesis hash.');
 const getProvider=options.getProvider??(()=>typeof window==='undefined'?undefined:(window as unknown as {injectedWeb3?:{wika?:BrowserProvider}}).injectedWeb3?.wika);
 let ready:WebsiteCapabilities|undefined,provider:BrowserProvider|undefined,preparing:Promise<WebsiteCapabilities>|undefined,disposed=false;
 const subscriptions=new Set<()=>void>();
 function live(){if(disposed)throw new WikaWebsiteError('WALLET_UNAVAILABLE','This Wika integration has been disposed.');}
 function requireFeature(feature:string){live();if(!ready||provider!==getProvider())throw new WikaWebsiteError('WALLET_UNAVAILABLE','Connect to Wika Wallet first, then click again.');if(!ready.features.includes(feature))throw new WikaWebsiteError('UNSUPPORTED_CAPABILITY','Update Wika Wallet to use '+feature+'.');return provider!;}
 function prepare():Promise<WebsiteCapabilities>{
  live();if(preparing)return preparing;
  ready=undefined;provider=getProvider();
  const current=provider;
  preparing=(async()=>{
   if(!current?.getWebsiteCapabilities)throw new WikaWebsiteError('UNSUPPORTED_API','Install or update Wika Wallet, refresh this page, and reconnect.');
   for(let attempt=0;attempt<2;attempt++){
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{const result=await Promise.race([current.getWebsiteCapabilities(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new WikaWebsiteError('WALLET_UNAVAILABLE','Wika Wallet is not responding.')),5000);})]);
     if(result.apiMajor!==1||!Array.isArray(result.features))throw new WikaWebsiteError('UNSUPPORTED_API','Unsupported Wika website API.');
     live();ready=result;return result;
    }catch(error){if(attempt||error instanceof WikaWebsiteError&&error.code==='UNSUPPORTED_API')throw normalize(error);}finally{clearTimeout(timer);}
   }
   throw new WikaWebsiteError('WALLET_UNAVAILABLE','Reconnect Wika Wallet.');
  })().finally(()=>{preparing=undefined;});return preparing;
 }
 /** Creates immutable, serializable terms. Keep this object if a response is lost. Never mint a retry ID. */
 function createIntent(action:WebsiteAction):WebsiteIntent{
  live();const createdAt=Date.now();return {apiMajor:1,id:crypto.randomUUID(),createdAt,acceptBefore:createdAt+15*60000,appName:options.appName,genesisHash:options.genesisHash,action:structuredClone(action)};
 }
 function normalize(raw:unknown,intent?:WebsiteIntent):WikaWebsiteError{
  if(raw instanceof WikaWebsiteError)return raw;
  const value=raw as {code?:string;message?:string;data?:{websiteCode?:WebsiteErrorCode;submission?:'not-accepted'|'may-have-occurred'}};
  const code=value?.data?.websiteCode??(value?.code==='REJECTED'?'REJECTED':['FORBIDDEN','LOCKED','NO_VAULT'].includes(value?.code??'')?'PERMISSION_REQUIRED':value?.code==='BAD_REQUEST'?'INVALID_REQUEST':value?.code==='RATE_LIMITED'?'RATE_LIMITED':intent?'OUTCOME_UNKNOWN':'WALLET_UNAVAILABLE');
  return new WikaWebsiteError(code,value?.message??'Reconnect Wika Wallet before continuing.',value?.data?.submission??(intent&&code==='OUTCOME_UNKNOWN'?'may-have-occurred':'not-accepted'),intent);
 }
 function request(intent:WebsiteIntent):Promise<WebsiteOperation>{
  const current=requireFeature(intent.action.kind);
  if(intent.genesisHash!==options.genesisHash)throw new WikaWebsiteError('WRONG_NETWORK','This intent belongs to another integration network.');
  return current.websiteRequest(intent).catch((raw:unknown)=>{throw normalize(raw,intent);});
 }
 const action=(value:WebsiteAction)=>request(createIntent(value));
 function getOperation(id:string){return requireFeature('operations').websiteOperation(id).catch(raw=>{throw normalize(raw);});}
 function subscribeOperation(id:string,listener:(operation:WebsiteOperation)=>void,onError?:(error:Error)=>void){
  requireFeature('operations');if(subscriptions.size>=20)throw new WikaWebsiteError('RATE_LIMITED','Too many Wika status subscriptions.');
  let active=true,timer:ReturnType<typeof setTimeout>|undefined,revision=-1,failures=0;
  const stop=()=>{active=false;clearTimeout(timer);subscriptions.delete(stop);};subscriptions.add(stop);
  const poll=async()=>{
   if(!active)return;
   if(typeof document!=='undefined'&&document.hidden){timer=setTimeout(()=>void poll(),5000);return;}
   try{const result=await getOperation(id);if(!active)return;failures=0;if(result.revision>revision){revision=result.revision;listener(result);}if(['finalized','failed','rejected','completed','unknown'].includes(result.state)){stop();return;}}
   catch(error){if(!active)return;onError?.(error instanceof Error?error:Error(String(error)));if(++failures>=2){stop();return;}}
   if(active)timer=setTimeout(()=>void poll(),2000);
  };void poll();return stop;
 }
 return {prepare,createIntent,request,getOperation,subscribeOperation,
  like:(input:Omit<Extract<WebsiteAction,{kind:'like'}>,'kind'|'units'>&{units?:1})=>action({...input,kind:'like',units:1}),
  openComments:(input:Omit<Extract<WebsiteAction,{kind:'openComments'}>,'kind'>)=>action({...input,kind:'openComments'}),
  savePage:(input:Omit<Extract<WebsiteAction,{kind:'savePage'}>,'kind'>)=>action({...input,kind:'savePage'}),
  purchase:(input:Omit<Extract<WebsiteAction,{kind:'purchase'}>,'kind'>)=>action({...input,kind:'purchase'}),
  publishComment:(input:Omit<Extract<WebsiteAction,{kind:'publishComment'}>,'kind'>)=>action({...input,kind:'publishComment'}),
  editComment:(input:{action:Record<string,unknown>})=>action({kind:'publishComment',action:{...input.action,action:'edit'}}),
  deleteComment:(input:{action:Record<string,unknown>})=>action({kind:'publishComment',action:{...input.action,action:'delete'}}),
  openExplore:(input:Omit<Extract<WebsiteAction,{kind:'openExplore'}>,'kind'>)=>action({...input,kind:'openExplore'}),
  connect:(input:{permissions?:('accounts'|'personalLikes')[]}={})=>requireFeature('connect').websiteConnect({appName:options.appName,genesisHash:options.genesisHash,permissions:input.permissions??['accounts']}).catch(raw=>{throw normalize(raw);}),
  getLikes:(urls:string[])=>{const current=requireFeature('personalLikes');if(!current.websiteLikes)throw new WikaWebsiteError('UNSUPPORTED_CAPABILITY','Personal like status is unavailable.');return current.websiteLikes({genesisHash:options.genesisHash,urls}).catch(raw=>{throw normalize(raw);});},
  dispose:()=>{disposed=true;ready=undefined;for(const stop of subscriptions)stop();},
 };
}
export type WikaBrowser=ReturnType<typeof createWikaBrowser>;
/** Native DOM binding. Call prepare ahead of time; a click during connection never queues a write. */
export function bindWikaButton(button:HTMLButtonElement,wallet:WikaBrowser,action:WebsiteAction|(()=>WebsiteAction),onOperation:(operation:WebsiteOperation)=>void,onError:(error:Error)=>void):()=>void{
 let active=true,busy=false,previousDisabled=button.disabled,stop:(()=>void)|undefined,retained:WebsiteIntent|undefined,unresolved=false;
 const previous=button.getAttribute('data-wika-action');if(previous===null)button.setAttribute('data-wika-action',typeof action==='function'?'':action.kind);
 const click=(event:MouseEvent)=>{
  if(!event.isTrusted||busy||!active||unresolved)return;
  busy=true;previousDisabled=button.disabled;button.disabled=true;
  let intent:WebsiteIntent;
  try{intent=retained??wallet.createIntent(typeof action==='function'?action():action);retained=intent;
   void wallet.request(intent).then(operation=>{if(!active)return;const update=(next:WebsiteOperation)=>{unresolved=!['finalized','failed','rejected','completed'].includes(next.state);if(!unresolved)retained=undefined;onOperation(next);};update(operation);stop?.();stop=wallet.subscribeOperation(operation.id,update,error=>{if(active)onError(error);});},error=>{if(error instanceof WikaWebsiteError&&error.submission==='not-accepted')retained=undefined;if(active)onError(error);}).finally(()=>{busy=false;if(active)button.disabled=previousDisabled;});
  }catch(error){busy=false;button.disabled=previousDisabled;onError(error instanceof Error?error:Error(String(error)));}
 };
 button.addEventListener('click',click);
 return()=>{active=false;stop?.();button.removeEventListener('click',click);if(busy)button.disabled=previousDisabled;if(previous===null)button.removeAttribute('data-wika-action');else button.setAttribute('data-wika-action',previous);};
}
