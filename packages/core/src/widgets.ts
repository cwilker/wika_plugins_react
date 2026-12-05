import {createWikaBrowser,bindWikaButton,type WikaBrowser,type WebsiteAction,type WebsiteOperation} from './browser';
export {createWikaBrowser,bindWikaButton};
export {createDiscussionReader} from './discussion-browser';
/** Bind existing real buttons. Own styles remain with the host page. No HTML strings are inserted. */
export function mountWikaWidgets(root:ParentNode,wallet:WikaBrowser):()=>void{
 const cleanup:(()=>void)[]=[];
 for(const button of root.querySelectorAll<HTMLButtonElement>('button[data-wika-action]')){
  if(button.dataset.wikaBound)continue;button.dataset.wikaBound='true';
  const status=document.createElement('span');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.className='wika-widget-status';button.after(status);
  const kind=button.dataset.wikaAction;
  const value=():WebsiteAction=>{
   const url=button.dataset.wikaUrl??location.href.split('#')[0]!;
   if(kind==='like')return {kind:'like',url,units:1};
   if(kind==='comments')return {kind:'openComments',url};
   if(kind==='save')return {kind:'savePage',url,title:button.dataset.wikaTitle??document.title};
   throw Error('Unknown Wika button action.');
  };
  const label=button.textContent;
  const display=(operation:WebsiteOperation)=>{
   const states={pending:'Pending',included:'Pending',finalized:'Confirmed',failed:'Failed',rejected:'Cancelled',unknown:'Check Wallet Activity',completed:'Opened in Wika Wallet','review-required':'Review in Wika Wallet','awaiting-approval':'Review in Wika Wallet',approved:'Approved',submitting:'Sending'};
   status.textContent=operation.opened===false?'Open Wika Wallet from the browser toolbar.':states[operation.state];
   status.dataset.state=operation.state;
   if(kind==='like'&&operation.state==='finalized')button.textContent='Liked';
   if(kind==='like'&&operation.state==='failed')button.textContent=label;
  };
  const off=bindWikaButton(button,wallet,value,display,error=>{status.textContent=error.message;status.dataset.state='error';});
  cleanup.push(()=>{off();delete button.dataset.wikaBound;status.remove();button.textContent=label;});
 }
 return()=>{for(const off of cleanup)off();};
}
