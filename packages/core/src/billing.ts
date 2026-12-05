import type {ApiPromise} from '@polkadot/api';
import type {SubmittableExtrinsic} from '@polkadot/api/types';
import {blake2AsHex,decodeAddress} from '@polkadot/util-crypto';
import {u8aToHex,stringToU8a} from '@polkadot/util';
// Polkadot clients can come from distinct installations; keep nominal private types at this boundary.
export interface BillingTerms {version:1;origin:string;productId:string;resourceId:string;title:string;policy:string;}
export interface BillingMandate {id:string;payer:string;merchant:string;amount:string;termsHash:string;firstDue:number;interval:number;retryWindow:number;maxPayments:number;nextCycle:number;}
export interface BillingSnapshot {supported:boolean;checkedAt:number;mandates:BillingMandate[];availableBalance?:string;}
export function billingSchedule(m:BillingMandate,now=Date.now()/1000,availableBalance?:string):{message:string;nextDue:number|null;state:'scheduled'|'due'|'low-balance'|'missed'|'ended'} {
 const current=now<m.firstDue?-1:Math.floor((now-m.firstDue)/m.interval);
 if(current>=m.maxPayments)return {state:'ended',nextDue:null,message:'Payment permission has reached its end. Approve a new plan to continue.'};
 if(current<m.nextCycle)return {state:'scheduled',nextDue:m.firstDue+m.nextCycle*m.interval,message:'Automatic renewal is on.'};
 const due=m.firstDue+current*m.interval;
 if(now>=due+m.retryWindow){const next=current+1;return {state:next<m.maxPayments?'missed':'ended',nextDue:next<m.maxPayments?m.firstDue+next*m.interval:null,message:'This payment cycle was missed. No catch-up charge will be collected; paid access may expire.'};}
 if(availableBalance!==undefined&&BigInt(availableBalance)<BigInt(m.amount))return {state:'low-balance',nextDue:due,message:'Not enough spendable WIKA. Add funds before '+new Date((due+m.retryWindow)*1000).toLocaleString()+' to allow this renewal.'};
 return {state:'due',nextDue:due,message:'Renewal is due. Waiting for a confirmed merchant payment.'};
}
/** Domain-separated deterministic JSON array, never object property iteration order. */
export function hashBillingTerms(t:BillingTerms):string {
 if(t.version!==1||new URL(t.origin).origin!==t.origin||!(t.origin.startsWith('https:')||/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(t.origin)))throw Error('Invalid billing origin');
 for(const [value,max] of [[t.productId,128],[t.resourceId,128],[t.title,180],[t.policy,512]] as const)if(typeof value!=='string'||!value.trim()||stringToU8a(value).length>max)throw Error('Invalid billing terms');
 return blake2AsHex(stringToU8a(JSON.stringify(['WIKA_BILLING_TERMS_V1',t.origin,t.productId,t.resourceId,t.title,t.policy])));
}
export function billingCycle(m:BillingMandate,now:number):number|null {
 if(now<m.firstDue)return null;const cycle=Math.floor((now-m.firstDue)/m.interval);
 return cycle>=m.nextCycle&&cycle<m.maxPayments&&now<m.firstDue+cycle*m.interval+m.retryWindow?cycle:null;
}
/** Finalized state is the authority, independent of merchant availability. */
export async function readBilling(input:unknown,address:string):Promise<BillingSnapshot>{
 const api=input as ApiPromise;
 const view=await api.at(await api.rpc.chain.getFinalizedHead());
 if(!view.query.purchases?.walletMandates)return {supported:false,checkedAt:Date.now(),mandates:[]};
 const ids=(await view.query.purchases.walletMandates(address)).toJSON() as string[];
 const mandates:BillingMandate[]=[];
 for(const id of ids){
  const data=(await view.query.purchases.mandates!(id)).toJSON() as Record<string,unknown>|null;if(!data)continue;
  if(u8aToHex(decodeAddress(String(data.payer)))!==u8aToHex(decodeAddress(address)))throw Error('Wrong billing wallet');
  mandates.push({id,payer:String(data.payer),merchant:String(data.merchant),amount:BigInt(String(data.amount)).toString(),termsHash:String(data.termsHash),firstDue:Number(data.firstDue),interval:Number(data.interval),retryWindow:Number(data.retryWindow),maxPayments:Number(data.maxPayments),nextCycle:Number(data.nextCycle)});
 }
 let availableBalance:string|undefined;
 if(view.query.system?.account){const data=(await view.query.system.account(address)) as unknown as {data:{free:{toString():string};frozen?:{toString():string}}};const free=BigInt(data.data.free.toString()),frozen=BigInt(data.data.frozen?.toString()??'0'),minimum=BigInt(api.consts.balances?.existentialDeposit?.toString()??'0'),reserve=frozen>minimum?frozen:minimum;availableBalance=(free>reserve?free-reserve:0n).toString();}
 return {supported:true,checkedAt:Date.now(),mandates,availableBalance};
}
export function authorizeBilling(input:unknown,terms:BillingTerms,merchant:string,amount:string,schedule:{firstDue:number;interval:number;retryWindow:number;maxPayments:number}){
 const api=input as ApiPromise;
 if(!/^[1-9]\d{0,38}$/.test(amount)||BigInt(amount)>2n**128n-1n)throw Error('Invalid billing amount');
 const {firstDue,interval,retryWindow,maxPayments}=schedule;
 if(![firstDue,interval,retryWindow,maxPayments].every(Number.isSafeInteger)||firstDue<0||interval<60||interval>31536000||retryWindow<1||retryWindow>Math.min(interval,604800)||maxPayments<1||maxPayments>1200)throw Error('Invalid billing schedule');
 const call=api.tx.purchases?.authorizeSubscription;if(!call)throw Error('This network does not support automatic billing');
 return call(merchant,amount,hashBillingTerms(terms),firstDue,interval,retryWindow,maxPayments);
}
export function cancelBilling(input:unknown,id:string){
 const api=input as ApiPromise;
 if(!/^0x[0-9a-f]{64}$/.test(id)||!api.tx.purchases?.cancelSubscription)throw Error('Invalid or unsupported subscription');
 return api.tx.purchases.cancelSubscription(id);
}
/** Sign separately; callers can persist the exact signed bytes before broadcasting.
 * Never resubmits on timeout. A cancellation is effective only at finality. */
export async function broadcastBilling(tx:SubmittableExtrinsic<'promise'>,onStatus:(status:string)=>void=()=>{}):Promise<string>{
 return new Promise((resolve,reject)=>{
  let stop:(()=>void)|undefined,done=false;
  const finish=(error:Error|null,hash?:string)=>{if(done)return;done=true;clearTimeout(timer);stop?.();error?reject(error):resolve(hash!);};
  const timer=setTimeout(()=>finish(Error('Outcome unknown. Refresh the on-chain permissions before trying again.')),120000);
  tx.send(result=>{
   if(result.status.isFinalized){if(result.dispatchError)finish(Error('Billing transaction failed: '+result.dispatchError.toString()));else{onStatus('Confirmed');finish(null,result.status.asFinalized.toHex());}}
   else if(result.status.isInvalid||result.status.isDropped||result.status.isUsurped)finish(Error('Outcome unknown. Refresh the on-chain permissions.'));
   else onStatus(result.status.isInBlock?'Confirming…':'Pending…');
  }).then(fn=>{stop=fn;if(done)fn();},e=>finish(e));
 });
}
