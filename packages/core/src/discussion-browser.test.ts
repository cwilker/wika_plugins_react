import {expect,it,vi} from 'vitest';
import {createDiscussionReader} from './discussion-browser';
const genesisHash='0x'+'12'.repeat(32);
it('reads public discussion with no credentials and checks the service network before reading text',async()=>{
 const fetch=vi.fn(async(url:unknown,init?:RequestInit)=>{expect(init?.credentials).toBe('omit');expect(init?.redirect).toBe('error');return Response.json(String(url).endsWith('/api/wika-config')?{genesisHash}:{enabled:true,comments:[],nextCursor:null});});
 const reader=createDiscussionReader({serviceUrl:'https://comments.example',genesisHash,fetch:fetch as typeof globalThis.fetch});expect(await reader.discussion({url:'https://article.example'})).toEqual({enabled:true,comments:[],nextCursor:null});expect(fetch).toHaveBeenCalledTimes(2);
});
it('does not read from a wrong-network service and bounds responses without content-length',async()=>{
 const mismatch=vi.fn(async()=>Response.json({genesisHash:'wrong'}));await expect(createDiscussionReader({serviceUrl:'https://comments.example',genesisHash,fetch:mismatch}).discussion({url:'https://article.example'})).rejects.toThrow('different network');expect(mismatch).toHaveBeenCalledTimes(1);
 const fetch=vi.fn(async()=>new Response('x'.repeat(600001)));await expect(createDiscussionReader({serviceUrl:'https://comments.example',genesisHash,fetch}).discussion({url:'https://article.example'})).rejects.toThrow('too large');
});
