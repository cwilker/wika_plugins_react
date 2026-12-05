import {beforeEach,expect,it,vi} from 'vitest';
import {createWikaBrowser,WikaWebsiteError,type BrowserProvider} from './browser';
const genesisHash='0x'+'12'.repeat(32);
let provider:BrowserProvider;
beforeEach(()=>{provider={getWebsiteCapabilities:vi.fn(async()=>({apiMajor:1 as const,features:['like','operations','connect']})),websiteRequest:vi.fn(async intent=>({id:'handle',intentId:intent.id,state:'review-required' as const,revision:1})),websiteOperation:vi.fn(async()=>({id:'handle',intentId:'intent',state:'finalized' as const,revision:2})),websiteConnect:vi.fn(async()=>({accounts:[]}))};});
it('imports in SSR and requires explicit public capabilities, never guesses an older provider',async()=>{
 const absent=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>undefined});await expect(absent.prepare()).rejects.toMatchObject({code:'UNSUPPORTED_API'});
 expect(()=>absent.like({url:'https://example.org'})).toThrow();expect(provider.websiteRequest).not.toHaveBeenCalled();
});
it('prepares read-only, never queues the click made before ready, and creates immutable request terms',async()=>{
 const wallet=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>provider});const pending=wallet.prepare();
 expect(()=>wallet.like({url:'https://example.org'})).toThrow();await pending;expect(provider.websiteRequest).not.toHaveBeenCalled();
 const intent=wallet.createIntent({kind:'like',url:'https://example.org',units:1}),copy=structuredClone(intent);await wallet.request(intent);expect(intent).toEqual(copy);
 expect(provider.websiteConnect).not.toHaveBeenCalled();expect(provider.websiteRequest).toHaveBeenCalledTimes(1);
});
it('never retries a write and attaches the original intent to an uncertain transport error',async()=>{
 vi.mocked(provider.websiteRequest).mockRejectedValue(Error('Disconnected'));const wallet=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>provider});await wallet.prepare();
 const intent=wallet.createIntent({kind:'like',url:'https://example.org',units:1});let error:WikaWebsiteError|undefined;
 try{await wallet.request(intent);}catch(e){error=e as WikaWebsiteError;}
 expect(error).toMatchObject({code:'OUTCOME_UNKNOWN',submission:'may-have-occurred',intent});expect(provider.websiteRequest).toHaveBeenCalledTimes(1);
});
it('does not call unsupported features and disposal cannot submit anything',async()=>{
 const wallet=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>provider});await wallet.prepare();expect(()=>wallet.savePage({url:'https://example.org'})).toThrow();wallet.dispose();expect(()=>wallet.like({url:'https://example.org'})).toThrow();expect(provider.websiteRequest).not.toHaveBeenCalled();
});
it('status subscriptions deliver once and stop on terminal state',async()=>{
 const wallet=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>provider});await wallet.prepare();const listener=vi.fn();wallet.subscribeOperation('handle',listener);await vi.waitFor(()=>expect(listener).toHaveBeenCalledTimes(1));expect(listener.mock.calls[0][0].state).toBe('finalized');wallet.dispose();
});
it('keeps explicit personal-like permission separate from the default account connection',async()=>{
 const wallet=createWikaBrowser({appName:'Blog',genesisHash,getProvider:()=>provider});await wallet.prepare();await wallet.connect();expect(provider.websiteConnect).toHaveBeenCalledWith({appName:'Blog',genesisHash,permissions:['accounts']});
 await wallet.connect({permissions:['accounts','personalLikes']});expect(provider.websiteConnect).toHaveBeenLastCalledWith({appName:'Blog',genesisHash,permissions:['accounts','personalLikes']});
});
