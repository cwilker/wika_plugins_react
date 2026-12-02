/** Optional browser toolbar integration. No account access or signing permission. */
export type ExploreToolbarOptions = {
  genesisHash: string;
  pages: {url:string;title?:string}[];
  position?: number;
};
export type ExploreToolbarResult = {ok:true;count:number};
type ExploreProvider = {openExplore:(options:ExploreToolbarOptions)=>Promise<ExploreToolbarResult>};
function provider():ExploreProvider|undefined {
  if(typeof window==='undefined')return;
  return (window as unknown as {injectedWeb3?:{wika?:ExploreProvider}}).injectedWeb3?.wika;
}
export function isExploreToolbarAvailable():boolean {return typeof provider()?.openExplore==='function';}
/** Call from a real click on a <button data-wika-explore>. */
export async function openExploreToolbar(options:ExploreToolbarOptions):Promise<ExploreToolbarResult> {
  const wallet=provider();
  if(!wallet?.openExplore)throw Error('Install or update Wika Wallet to use the optional floating toolbar.');
  return wallet.openExplore(options);
}
/** Plain DOM convenience: adds the gesture marker and owns click/busy cleanup. */
export function bindExploreToolbar(button:HTMLButtonElement,options:ExploreToolbarOptions|(()=>ExploreToolbarOptions),onError:(error:Error)=>void):()=>void {
  const previous=button.getAttribute('data-wika-explore');
  button.setAttribute('data-wika-explore','');
  let busy=false,active=true,wasDisabled=button.disabled;
  const click=async(event:MouseEvent)=>{
    if(!event.isTrusted||busy||!active)return;
    busy=true;wasDisabled=button.disabled;button.disabled=true;
    try {await openExploreToolbar(typeof options==='function'?options():options);}
    catch(error){if(active)onError(error instanceof Error?error:Error(String(error)));}
    finally{busy=false;if(active)button.disabled=wasDisabled;}
  };
  button.addEventListener('click',click);
  return()=>{
    active=false;button.removeEventListener('click',click);
    if(busy)button.disabled=wasDisabled;
    if(previous===null)button.removeAttribute('data-wika-explore');else button.setAttribute('data-wika-explore',previous);
  };
}
